alter table logistica.evidence
  drop constraint evidence_content_check,
  add constraint evidence_content_check check (octet_length(content) between 1 and 5242880);
