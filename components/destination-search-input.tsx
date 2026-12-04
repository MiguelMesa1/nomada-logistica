"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { DestinationOption } from "@/lib/destination-coverage";

export function DestinationSearchInput({ initialValue, initialDepartment }: { initialValue: string; initialDepartment: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const department = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<DestinationOption[]>([]);
  const [active, setActive] = useState(-1);
  const visible = open && options.length > 0;

  useEffect(() => {
    const text = value.trim();
    if (!open || text.length < 2 || text.length > 64) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/logistica/destinos?" + new URLSearchParams({ q: text }), { signal: controller.signal });
        if (response.ok) {
          const results: DestinationOption[] = await response.json();
          if (!controller.signal.aborted) setOptions(results);
        }
      } catch {
        // The regular coverage search remains available.
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, value]);

  function select(option: DestinationOption) {
    if (!input.current || !department.current) return;
    input.current.value = option.name;
    department.current.value = option.department;
    setValue(option.name);
    setOpen(false);
    input.current.form?.requestSubmit();
  }

  return <div className="coverage-autocomplete" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={id}>Municipio de destino</label>
    <span className="coverage-search-field"><Search size={19} aria-hidden="true" />
      <input id={id} ref={input} name="buscar" type="search" role="combobox" aria-autocomplete="list"
        aria-expanded={visible} aria-controls={id + "-suggestions"} aria-activedescendant={visible && active >= 0 ? id + "-" + active : undefined}
        enterKeyHint="search" maxLength={120} autoComplete="off" placeholder="Ej. Cajicá, Medellín, La Guajira" value={value}
        onFocus={() => setOpen(true)} onChange={(event) => {
          setValue(event.target.value);
          setOptions([]);
          setActive(-1);
          setOpen(true);
          if (department.current) department.current.value = "";
        }} onKeyDown={(event) => {
          if (event.key === "Escape") { setOpen(false); setActive(-1); return; }
          if (!visible) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const next = event.key === "ArrowDown" ? active + 1 : active < 0 ? options.length - 1 : active - 1;
            setActive((next + options.length) % options.length);
          } else if (event.key === "Enter" && active >= 0) {
            event.preventDefault();
            select(options[active]);
          }
        }} />
    </span>
    <input name="departamento" type="hidden" ref={department} defaultValue={initialDepartment} />
    <ul id={id + "-suggestions"} role="listbox" aria-label="Destinos sugeridos" hidden={!visible}>
      {options.map((option, index) => <li id={id + "-" + index} key={option.kind + ":" + option.name + ":" + option.department}
        role="option" aria-selected={active === index} onMouseDown={(event) => event.preventDefault()} onClick={() => select(option)}>
        <strong>{option.name}</strong><small>{option.kind === "departamento" ? "Departamento" : option.department}</small>
      </li>)}
    </ul>
  </div>;
}
