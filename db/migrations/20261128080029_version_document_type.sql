-- migrate:up

-- The type a version is extracted under. A type change adds a version, so each version keeps the
-- type its values were extracted for; documents.type stays the current version's type.
alter table document_versions add column document_type text;

update document_versions v
set document_type = d.type
from documents d
where d.id = v.document_id;

alter table document_versions
  alter column document_type set not null,
  add constraint document_versions_document_type_check
    check (document_type in ('invoice', 'lease', 'market_report'));

-- migrate:down
alter table document_versions drop column document_type;
