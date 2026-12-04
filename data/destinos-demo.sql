-- Coberturas ficticias para desarrollo y pruebas. No representan servicios reales.
create table sources (id integer primary key, name text not null, carrier text not null, entries integer not null default 0);
create table places (id integer primary key, name text not null, department text not null, search text not null);
create table attributes (id integer primary key, fields text not null);
create table routes (
  id integer primary key, source integer not null, origin integer not null, destination integer not null,
  payment integer not null, attributes integer not null, source_row integer not null, source_column integer
);

insert into sources(id, name, carrier) values
  (1, 'COORDINADORA CON RECAUDO', 'Coordinadora'), (2, 'INTER RAPIDISIMO', 'Inter Rapidísimo'),
  (3, 'ENVIA', 'Envía'), (4, 'DOMINA', 'Domina'), (5, 'TCC', 'TCC'),
  (6, 'SERVIENTREGA CON RECAUDO', 'Servientrega');
insert into places values
  (0, '', '', ''), (1, 'BOGOTA', 'Bogotá D.C.', 'bogota'), (2, 'Acacías', 'Meta', 'acacias'),
  (3, 'CAJICA', 'Cundinamarca', 'cajica'), (4, 'Cali', 'Valle del Cauca', 'cali'),
  (5, 'Calarcá', 'Quindío', 'calarca'), (6, 'Albania Guajira', 'GUAJ', 'albania guajira'),
  (7, 'Albania Caquetá', 'Caquetá', 'albania caqueta'), (8, 'Maicao', 'GUAJ', 'maicao');
insert into attributes values
  (1, '{"Nota":"Cobertura ficticia"}'), (2, '{"ANS - TIEMPOS DE ENTREGA":"Ejemplo ficticio"}'),
  (3, '{"Regional en la matriz":"BOGOTÁ","Nota":"Cobertura ficticia"}'),
  (4, '{"TRAYECTO":"NACIONAL","CONTRAENTREGA":"NO"}'), (5, '{"TRAYECTO":"DIFICIL ACCESO","CONTRAENTREGA":"SI"}');
insert into routes values
  (1,1,0,2,1,1,1,null), (2,2,1,3,1,2,2,null), (3,2,1,4,1,1,3,null),
  (4,3,0,4,1,3,4,null), (5,3,0,4,0,1,5,null), (6,6,0,4,1,1,6,null),
  (7,2,1,5,-1,1,7,null), (8,2,1,6,-1,4,8,null), (9,2,1,7,1,5,9,null), (10,2,1,8,1,5,10,null);

with recursive sample(n) as (select 1 union all select n+1 from sample where n<60)
insert into places select 100+n, 'Destino de prueba ' || n, '', 'destino de prueba ' || n from sample;
insert into routes select id, 2, 1, id, 1, 1, id, null from places where id>100;
update sources set entries=(select count(*) from routes where routes.source=sources.id);
