-- Central Archive System V10
-- Apply to a fresh Supabase project. For an existing installation, back up first
-- and use a reviewed migration rather than blindly re-running this file.

create extension if not exists pgcrypto;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_ar text not null,
  name_en text not null,
  storage_quota_bytes bigint not null default 16106127360 check (storage_quota_bytes >= 0),
  storage_used_bytes bigint not null default 0 check (storage_used_bytes >= 0),
  alert_threshold_1 integer not null default 70 check (alert_threshold_1 between 1 and 100),
  alert_threshold_2 integer not null default 85 check (alert_threshold_2 between 1 and 100),
  alert_threshold_3 integer not null default 95 check (alert_threshold_3 between 1 and 100),
  trash_retention_days integer not null default 30 check (trash_retention_days >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('company_admin', 'archivist', 'auditor', 'viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index if not exists idx_company_memberships_user on public.company_memberships(user_id, company_id) where is_active;

-- Prevent accidentally removing or disabling the final active company administrator.
create or replace function public.prevent_last_company_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_company uuid;
  remaining_admins integer;
begin
  if tg_op = 'DELETE' then
    target_company := old.company_id;
  else
    target_company := old.company_id;
  end if;

  if old.role = 'company_admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'company_admin' or not new.is_active) then
    perform pg_advisory_xact_lock(hashtextextended(target_company::text, 0));
    select count(*) into remaining_admins
    from public.company_memberships
    where company_id = target_company
      and role = 'company_admin'
      and is_active
      and id <> old.id;

    if remaining_admins = 0 then
      raise exception 'Cannot remove or deactivate the last active company administrator'
        using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_last_company_admin_removal on public.company_memberships;
create trigger trg_prevent_last_company_admin_removal
before update or delete on public.company_memberships
for each row execute function public.prevent_last_company_admin_removal();

revoke all on function public.prevent_last_company_admin_removal() from public;

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name_ar text not null,
  code text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name_ar text not null,
  code text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

create table if not exists public.storage_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  provider text not null default 'google_drive',
  role_type text not null default 'expansion' check (role_type in ('primary', 'expansion')),
  priority_order integer not null default 1 check (priority_order >= 1),
  fill_threshold_pct integer not null default 95 check (fill_threshold_pct between 1 and 100),
  owner_email text,
  account_label text not null,
  drive_root_folder_id text,
  quota_total_bytes bigint not null default 16106127360 check (quota_total_bytes >= 0),
  quota_used_bytes bigint not null default 0 check (quota_used_bytes >= 0),
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  document_number text not null,
  original_name text not null,
  display_name text not null,
  document_type text not null default 'مستند مؤرشف',
  department_id uuid,
  category_id uuid,
  storage_account_id uuid,
  external_file_id text,
  storage_path text not null,
  file_size bigint not null default 0 check (file_size >= 0),
  mime_type text not null default 'application/octet-stream',
  sha256 text not null check (sha256 ~ '^[0-9a-fA-F]{64}$'),
  ocr_text text,
  ocr_corrected_text text,
  ocr_is_manually_corrected boolean not null default false,
  ocr_confidence numeric(5, 2) check (ocr_confidence is null or ocr_confidence between 0 and 100),
  search_keywords text[] not null default '{}',
  current_version integer not null default 1 check (current_version >= 1),
  status text not null default 'active' check (status in ('quarantine', 'active', 'archived', 'trash')),
  legal_hold boolean not null default false,
  description text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, document_number),
  unique (company_id, id),
  foreign key (company_id, department_id) references public.departments(company_id, id) on delete set null (department_id),
  foreign key (company_id, category_id) references public.categories(company_id, id) on delete set null (category_id),
  foreign key (company_id, storage_account_id) references public.storage_accounts(company_id, id) on delete set null (storage_account_id)
);
create index if not exists idx_documents_company_status on public.documents(company_id, status);
create index if not exists idx_documents_company_created on public.documents(company_id, created_at desc);
create index if not exists idx_documents_company_sha256 on public.documents(company_id, sha256);
create index if not exists idx_documents_search_keywords on public.documents using gin(search_keywords);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_company_created on public.audit_logs(company_id, created_at desc);

insert into public.companies (id, code, name_ar, name_en, is_active)
values
  ('11111111-1111-4111-8111-111111111111', 'SIVARA', 'سيفارا', 'SIVARA', true),
  ('22222222-2222-4222-8222-222222222222', 'ODORATA', 'أودوراتا', 'ODORATA', true),
  ('33333333-3333-4333-8333-333333333333', 'ZENIX', 'زينكس', 'ZENIX', true)
on conflict (code) do update set name_ar = excluded.name_ar, name_en = excluded.name_en, is_active = excluded.is_active;

-- Security-definer helpers avoid recursive membership-table RLS evaluation.
create or replace function public.is_company_member(target_company uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.company_memberships m
    where m.company_id = target_company and m.user_id = auth.uid() and m.is_active
  );
$$;

create or replace function public.has_company_role(target_company uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.company_memberships m
    where m.company_id = target_company and m.user_id = auth.uid()
      and m.is_active and m.role = any(allowed_roles)
  );
$$;

revoke all on function public.is_company_member(uuid) from public;
revoke all on function public.has_company_role(uuid, text[]) from public;
grant execute on function public.is_company_member(uuid) to authenticated;
grant execute on function public.has_company_role(uuid, text[]) to authenticated;

alter table public.companies enable row level security;
alter table public.company_memberships enable row level security;
alter table public.departments enable row level security;
alter table public.categories enable row level security;
alter table public.storage_accounts enable row level security;
alter table public.documents enable row level security;
alter table public.audit_logs enable row level security;

-- Explicit table grants; RLS policies remain the row-level authorization boundary.
revoke all on public.companies, public.company_memberships, public.departments,
  public.categories, public.storage_accounts, public.documents, public.audit_logs from anon;
grant select, update on public.companies to authenticated;
grant select, insert, update, delete on public.company_memberships to authenticated;
grant select, insert, update, delete on public.departments, public.categories to authenticated;
grant select, insert, update, delete on public.storage_accounts, public.documents to authenticated;
grant select, insert on public.audit_logs to authenticated;

-- Remove legacy permissive policies if this schema is applied over an older setup.
drop policy if exists authenticated_all_companies on public.companies;
drop policy if exists authenticated_all_departments on public.departments;
drop policy if exists authenticated_all_categories on public.categories;
drop policy if exists authenticated_all_storage_accounts on public.storage_accounts;
drop policy if exists authenticated_all_documents on public.documents;
drop policy if exists authenticated_all_audit_logs on public.audit_logs;

create policy companies_member_read on public.companies for select to authenticated
  using (public.is_company_member(id));
create policy companies_admin_update on public.companies for update to authenticated
  using (public.has_company_role(id, array['company_admin']))
  with check (public.has_company_role(id, array['company_admin']));

create policy memberships_self_or_admin_read on public.company_memberships for select to authenticated
  using (user_id = auth.uid() or public.has_company_role(company_id, array['company_admin']));
create policy memberships_admin_insert on public.company_memberships for insert to authenticated
  with check (public.has_company_role(company_id, array['company_admin']));
create policy memberships_admin_update on public.company_memberships for update to authenticated
  using (public.has_company_role(company_id, array['company_admin']))
  with check (public.has_company_role(company_id, array['company_admin']));
create policy memberships_admin_delete on public.company_memberships for delete to authenticated
  using (public.has_company_role(company_id, array['company_admin']));

create policy departments_member_read on public.departments for select to authenticated
  using (public.is_company_member(company_id));
create policy departments_staff_write on public.departments for all to authenticated
  using (public.has_company_role(company_id, array['company_admin', 'archivist']))
  with check (public.has_company_role(company_id, array['company_admin', 'archivist']));

create policy categories_member_read on public.categories for select to authenticated
  using (public.is_company_member(company_id));
create policy categories_staff_write on public.categories for all to authenticated
  using (public.has_company_role(company_id, array['company_admin', 'archivist']))
  with check (public.has_company_role(company_id, array['company_admin', 'archivist']));

create policy storage_accounts_member_read on public.storage_accounts for select to authenticated
  using (public.is_company_member(company_id));
create policy storage_accounts_admin_write on public.storage_accounts for all to authenticated
  using (public.has_company_role(company_id, array['company_admin']))
  with check (public.has_company_role(company_id, array['company_admin']));

create policy documents_member_read on public.documents for select to authenticated
  using (public.is_company_member(company_id));
create policy documents_staff_insert on public.documents for insert to authenticated
  with check (public.has_company_role(company_id, array['company_admin', 'archivist']));
create policy documents_staff_update on public.documents for update to authenticated
  using (public.has_company_role(company_id, array['company_admin', 'archivist']))
  with check (public.has_company_role(company_id, array['company_admin', 'archivist']));
create policy documents_admin_delete on public.documents for delete to authenticated
  using (public.has_company_role(company_id, array['company_admin']));

create policy audit_logs_member_read on public.audit_logs for select to authenticated
  using (public.has_company_role(company_id, array['company_admin', 'auditor']));
create policy audit_logs_member_insert on public.audit_logs for insert to authenticated
  with check (public.is_company_member(company_id) and (user_id is null or user_id = auth.uid()));
-- Intentionally no UPDATE/DELETE policies: audit records are append-only for clients.

-- Bootstrap: after creating the first auth user, grant membership explicitly, for example:
-- insert into public.company_memberships (company_id, user_id, role)
-- values ('11111111-1111-4111-8111-111111111111', '<AUTH_USER_UUID>', 'company_admin');
