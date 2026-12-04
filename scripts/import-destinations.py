"""Convert the supplied coverage workbook to a compact, read-only app catalog."""

import argparse
import json
from pathlib import Path
import re
import sqlite3
import unicodedata
from zipfile import ZipFile

from lxml import etree


NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

# Sheet, carrier, and the row that names its columns.
SHEETS = {
    "ENVIA": ("Envía", 2),
    "DOMINA": ("Domina", 2),
    "COORDINADORA": ("Coordinadora", 2),
    "COORDINADORA CON RECAUDO": ("Coordinadora", 2),
    "INTER RAPIDISIMO": ("Inter Rapidísimo", 1),
    "SERVIENTREGA CON RECAUDO": ("Servientrega", 2),
    "COORDINADORA SIN RECAUDO": ("Coordinadora", 2),
    "SERVIENTREGA SIN RECAUDO": ("Servientrega", 2),
    "TCC TIPOLOGIA": ("TCC", 2),
    "TCC": ("TCC", 2),
}
MATRICES = {"ENVIA": 3, "COORDINADORA": 4}
FLAT = {
    "DOMINA": (1, 2, 3, 4, 0),
    "COORDINADORA CON RECAUDO": (0, 0, 2, 1, 3),
    "COORDINADORA SIN RECAUDO": (0, 0, 2, 1, 3),
    "SERVIENTREGA CON RECAUDO": (2, 1, 4, 3, 9),
    "SERVIENTREGA SIN RECAUDO": (2, 1, 4, 3, 9),
    "TCC TIPOLOGIA": (1, 2, 3, 4, 0),
    "TCC": (0, 0, 1, 2, 5),
}
INTER_FIELDS = ("ciudad origen", "ciudad destino", "dpto", "contraentrega")


def normalize(value):
    letters = unicodedata.normalize("NFKD", value.lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in letters if not unicodedata.combining(c))).strip()


def column_id(reference):
    column = 0
    for letter in reference:
        if not letter.isalpha():
            return column
        column = column * 26 + ord(letter) - 64
    return column


def sheet_paths(book):
    workbook = etree.fromstring(book.read("xl/workbook.xml"))
    links = etree.fromstring(book.read("xl/_rels/workbook.xml.rels"))
    targets = {node.get("Id"): node.get("Target") for node in links}
    return {
        sheet.get("name"): (
            target.lstrip("/") if target.startswith("/") else "xl/" + target
        )
        for sheet in workbook.find(NS + "sheets")
        for target in [targets[sheet.get(REL + "id")]]
    }


def rows(book, path, shared):
    with book.open(path) as stream:
        for _, row in etree.iterparse(stream, events=("end",), tag=NS + "row"):
            values = {}
            for cell in row:
                if not len(cell):
                    continue
                cell_type = cell.get("t")
                if cell_type == "inlineStr":
                    value = "".join(part.text or "" for part in cell.iter(NS + "t"))
                else:
                    cached = cell[-1]
                    value = cached.text if cached.tag == NS + "v" else None
                    if value is not None and cell_type == "s":
                        value = shared[int(value)]
                if value and value.strip():
                    values[column_id(cell.get("r"))] = value.replace("\n", " / ").strip()
            if values:
                yield int(row.get("r")), values
            row.clear()
            while row.getprevious() is not None:
                del row.getparent()[0]


def payment_status(value):
    key = normalize(value)
    if key in {"si", "con recaudo", "rr"}:
        return 1
    if key in {"no", "sin recaudo"}:
        return -1
    return 0


def label_details(values, headers, columns):
    return {headers.get(col, f"Columna {col}"): values[col] for col in columns if col in values}


def build(source, output):
    temp = output.with_suffix(".importing")
    if temp.exists():
        raise RuntimeError(f"Existe una importación temporal: {temp}")
    output.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(temp)
    try:
        db.executescript("""
          pragma journal_mode = off;
          pragma synchronous = off;
          create table sources (id integer primary key, name text not null, carrier text not null, entries integer not null);
          create table places (id integer primary key, name text not null, department text not null, search text not null);
          create table attributes (id integer primary key, fields text not null);
          create table routes (
            id integer primary key, source integer not null, origin integer not null, destination integer not null,
            payment integer not null, attributes integer not null, source_row integer not null, source_column integer
          );
        """)
        places, attributes = {}, {}
        db.execute("insert into places values(0,'','','')")

        def place(name, department=""):
            if not name and not department:
                return 0
            key = (name, department)
            if key not in places:
                places[key] = len(places) + 1
                db.execute("insert into places values(?,?,?,?)", (places[key], name, department, normalize(name)))
            return places[key]

        def fields(details):
            key = json.dumps(details, ensure_ascii=False, separators=(",", ":"))
            if key not in attributes:
                attributes[key] = len(attributes) + 1
                db.execute("insert into attributes values(?,?)", (attributes[key], key))
            return attributes[key]

        with ZipFile(source) as book:
            paths = sheet_paths(book)
            if set(paths) != set(SHEETS):
                raise ValueError(f"El libro tiene pestañas inesperadas: {list(paths)}")
            shared = ["".join(node.text or "" for node in item.iter(NS + "t"))
                      for item in etree.fromstring(book.read("xl/sharedStrings.xml"))]
            for source_id, (sheet, (carrier, header_row)) in enumerate(SHEETS.items(), 1):
                stream = rows(book, paths[sheet], shared)
                headers = next((values for row, values in stream if row == header_row), None)
                if not headers:
                    raise ValueError(f"Sin encabezado esperado: {sheet}")
                if sheet == "INTER RAPIDISIMO":
                    by_name = {normalize(label): column for column, label in headers.items()}
                    if not set((*INTER_FIELDS, "trayecto")).issubset(by_name):
                        raise ValueError("La hoja de Inter no contiene los encabezados esperados de ruta y recaudo")
                    origin_col, destination_col, department_col, payment_col = (by_name[name] for name in INTER_FIELDS)
                    flat = (origin_col, 0, destination_col, department_col, payment_col)
                else:
                    flat = FLAT.get(sheet)
                matrix_start = MATRICES.get(sheet)
                entries, incomplete, outside, batch = 0, 0, set(), []
                for row_index, values in stream:
                    if matrix_start:
                        if 1 not in values:
                            incomplete += 1
                            continue
                        destination = place(values[1], values.get(2, "") if sheet == "COORDINADORA" else "")
                        extras = label_details(values, headers, range(2, matrix_start))
                        status = payment_status(values.get(2, "")) if sheet == "ENVIA" else 0
                        for column in values.keys() - headers.keys():
                            outside.add(column)
                        for column in range(matrix_start, max(headers) + 1):
                            if column not in headers or column not in values:
                                continue
                            details = {**extras, "Código de ruta": values[column]}
                            if sheet == "ENVIA":
                                details["Regional en la matriz"] = headers[column]
                            origin = place(headers[column]) if sheet == "COORDINADORA" else 0
                            batch.append((source_id, origin, destination, status, fields(details), row_index, column))
                    else:
                        o, od, d, dd, pay = flat
                        if d not in values or (o and o not in values):
                            incomplete += 1
                        origin = place(values.get(o, ""), values.get(od, ""))
                        destination = place(values.get(d, ""), values.get(dd, ""))
                        details = label_details(values, headers, (col for col in values if col not in {o, od, d, dd}))
                        batch.append((source_id, origin, destination, payment_status(values.get(pay, "")), fields(details), row_index, None))
                    if len(batch) >= 4096:
                        db.executemany("insert into routes values(null,?,?,?,?,?,?,?)", batch)
                        entries += len(batch)
                        batch.clear()
                db.executemany("insert into routes values(null,?,?,?,?,?,?,?)", batch)
                entries += len(batch)
                if entries == 0:
                    raise ValueError(f"Sin registros de cobertura: {sheet}")
                db.execute("insert into sources values(?,?,?,?)", (source_id, sheet, carrier, entries))
                db.commit()
                print(f"{sheet}: {entries} entradas; {incomplete} filas sin destino u origen esperado; columnas fuera de matriz: {sorted(outside)}", flush=True)
        db.executescript("""
          create index places_search on places(search);
          create index routes_destination on routes(destination, source);
          create index routes_origin on routes(origin, source);
          create index routes_source on routes(source);
          analyze;
        """)
        assert db.execute("pragma quick_check").fetchone() == ("ok",)
    finally:
        db.close()
    temp.replace(output)
    print(f"{output}: {output.stat().st_size:,} bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--output", type=Path, default=Path("data/destinos.sqlite"))
    args = parser.parse_args()
    build(args.workbook, args.output)
