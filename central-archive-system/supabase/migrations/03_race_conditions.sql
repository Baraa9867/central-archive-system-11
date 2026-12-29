-- نفّذه بعد all_in_one.sql (أو 01 و02). لا يحذف بياناتك.
begin;
create table if not exists public.ca_reservations(
 id uuid primary key, company_id uuid not null, account_id uuid not null, bytes bigint not null check(bytes>=0),
 sha256 text not null, created_by uuid not null, created_at timestamptz not null default now(), unique(company_id,sha256));
create table if not exists public.ca_drive_folders(key text primary key, folder_id text not null);
alter table public.ca_reservations enable row level security;
alter table public.ca_drive_folders enable row level security;

create or replace function public.ca_reserve(rid uuid, acc uuid, size bigint, hash text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.storage_accounts; used bigint;
begin
 select * into a from public.storage_accounts where id=acc and is_active;
 if a.id is null or not public.ca_has(a.company_id,array['company_admin','archivist']) then raise exception 'غير مصرح'; end if;
 perform pg_advisory_xact_lock(hashtextextended(a.company_id::text,1));
 delete from public.ca_reservations where created_at < now()-interval '2 hours';
 if exists(select 1 from public.documents where company_id=a.company_id and sha256=hash)
  or exists(select 1 from public.ca_reservations where company_id=a.company_id and sha256=hash) then raise exception 'الملف مرفوع مسبقاً أو قيد الرفع'; end if;
 select * into a from public.storage_accounts where id=acc for update;
 used := greatest(a.quota_used_bytes,0) + coalesce((select sum(bytes) from public.ca_reservations where account_id=acc),0);
 if size<0 or used+size > a.quota_total_bytes*a.fill_threshold_pct/100 then raise exception 'لا توجد مساحة كافية'; end if;
 insert into public.ca_reservations values(rid,a.company_id,acc,size,hash,auth.uid());
end $$;

create or replace function public.ca_release(rid uuid) returns void language sql security definer set search_path='' as $$
 delete from public.ca_reservations where id=rid and created_by=auth.uid() $$;

create or replace function public.ca_on_document() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.company_id::text,1));
 if exists(select 1 from public.documents where company_id=new.company_id and sha256=new.sha256) then raise exception 'ملف مكرر'; end if;
 delete from public.ca_reservations where id=new.id;
 update public.storage_accounts set quota_used_bytes=quota_used_bytes+new.file_size where id=new.storage_account_id and company_id=new.company_id;
 update public.companies set storage_used_bytes=storage_used_bytes+new.file_size where id=new.company_id;
 return new;
end $$;
drop trigger if exists ca_on_document on public.documents;
create trigger ca_on_document before insert on public.documents for each row execute function public.ca_on_document();

-- تصحيح العدادات التي لم تكن تُحفظ
update public.storage_accounts s set quota_used_bytes=greatest(s.quota_used_bytes,coalesce((select sum(file_size) from public.documents d where d.storage_account_id=s.id),0));
update public.companies c set storage_used_bytes=greatest(c.storage_used_bytes,coalesce((select sum(file_size) from public.documents d where d.company_id=c.id),0));

create or replace function public.ca_one_primary() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.is_primary then
  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text,2));
  update public.storage_accounts set is_primary=false, role_type='expansion' where company_id=new.company_id and id<>new.id and is_primary;
 end if;
 return new;
end $$;
drop trigger if exists ca_one_primary on public.storage_accounts;
create trigger ca_one_primary before insert or update of is_primary on public.storage_accounts for each row execute function public.ca_one_primary();

create or replace function public.ca_one_membership() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.company_id::text,3));
 if exists(select 1 from public.user_companies where company_id=new.company_id and user_id=new.user_id) then raise exception 'المستخدم عضو مسبقاً'; end if;
 return new;
end $$;
drop trigger if exists ca_one_membership on public.user_companies;
create trigger ca_one_membership before insert on public.user_companies for each row execute function public.ca_one_membership();

create or replace function public.ca_claim_folder(k text, fid text) returns text language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.user_companies where user_id=auth.uid()) then raise exception 'غير مصرح'; end if;
 insert into public.ca_drive_folders values(k,fid) on conflict (key) do nothing;
 return (select folder_id from public.ca_drive_folders where key=k);
end $$;
revoke all on function public.ca_reserve(uuid,uuid,bigint,text), public.ca_release(uuid), public.ca_claim_folder(text,text) from public, anon;
grant execute on function public.ca_reserve(uuid,uuid,bigint,text), public.ca_release(uuid), public.ca_claim_folder(text,text) to authenticated;
commit;
