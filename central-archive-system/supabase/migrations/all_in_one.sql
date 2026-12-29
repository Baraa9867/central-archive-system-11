-- خذ نسخة احتياطية أولاً. لا يحذف بيانات ولا جداول. يعمل كمعاملة واحدة.
begin;
-- يقرأ الأعمدة عبر jsonb لأن مخطط user_companies/roles الفعلي غير متوفر
create or replace function public.ca_has(cid uuid, allowed text[]) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.user_companies uc
  left join public.roles r on r.id::text = to_jsonb(uc)->>'role_id'
  cross join lateral (select array[to_jsonb(r)->>'name',to_jsonb(r)->>'code',to_jsonb(r)->>'key',to_jsonb(r)->>'slug',to_jsonb(uc)->>'role',to_jsonb(uc)->>'role_name'] as n) x
  where to_jsonb(uc)->>'user_id' = auth.uid()::text
   and coalesce((to_jsonb(uc)->>'is_active')::boolean,true)
   and ('super_admin' = any(x.n) or (to_jsonb(uc)->>'company_id' = cid::text and x.n && allowed)))
$$;

create table if not exists public.ca_rls_before(table_name text primary key, rls boolean not null);
alter table public.ca_rls_before enable row level security;

do $$
declare t text; p record; ok boolean;
 m text := $q$public.ca_has(%s, array['company_admin','archivist','auditor','viewer'])$q$;
 w text := $q$public.ca_has(company_id, array['company_admin','archivist'])$q$;
 a text := $q$public.ca_has(company_id, array['company_admin'])$q$;
 s text := 'public.ca_has(null, array[]::text[])';
begin
 -- حماية من قفل حسابك: يجب التعرف على super_admin واحد على الأقل
 select exists(select 1 from public.user_companies uc left join public.roles r on r.id::text=to_jsonb(uc)->>'role_id'
  where coalesce((to_jsonb(uc)->>'is_active')::boolean,true) and 'super_admin' in
  (to_jsonb(r)->>'name',to_jsonb(r)->>'code',to_jsonb(r)->>'key',to_jsonb(r)->>'slug',to_jsonb(uc)->>'role',to_jsonb(uc)->>'role_name')) into ok;
 if not ok then raise exception 'لم يتم التعرف على أي super_admin؛ أُلغي الترحيل. أرسل ناتج 00_inspect'; end if;

 foreach t in array array['audit_logs','backups','categories','companies','departments','document_tags','document_versions','documents','notifications','permissions','retention_policies','role_permissions','roles','storage_accounts','system_settings','tags','upload_jobs','user_companies'] loop
  insert into public.ca_rls_before select t, relrowsecurity from pg_class where oid=('public.'||t)::regclass on conflict do nothing;
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', 'authenticated_all_'||t, t);
 end loop;

 for p in select * from (values
  ('companies','select',format(m,'id')), ('companies','insert',s), ('companies','update',s), ('companies','delete','false'),
  ('departments','select',format(m,'company_id')), ('departments','insert',w), ('departments','update',w), ('departments','delete','false'),
  ('categories','select',format(m,'company_id')), ('categories','insert',w), ('categories','update',w), ('categories','delete','false'),
  ('documents','select',format(m,'company_id')), ('documents','insert',w), ('documents','update',w), ('documents','delete','false'),
  ('storage_accounts','select',format(m,'company_id')), ('storage_accounts','insert',a), ('storage_accounts','update',a), ('storage_accounts','delete','false'),
  ('audit_logs','select',$q$public.ca_has(company_id, array['company_admin','auditor'])$q$),
  ('audit_logs','insert','user_id::text = auth.uid()::text and '||format(m,'company_id')),
  ('audit_logs','update','false'), ('audit_logs','delete','false'),
  ('user_companies','select','user_id::text = auth.uid()::text or '||s),
  ('user_companies','insert',s), ('user_companies','update',s), ('user_companies','delete','false'),
  ('roles','select','auth.uid() is not null'), ('permissions','select','auth.uid() is not null'), ('role_permissions','select','auth.uid() is not null'),
  ('roles','insert',s),('roles','update',s),('roles','delete',s),
  ('permissions','insert',s),('permissions','update',s),('permissions','delete',s),
  ('role_permissions','insert',s),('role_permissions','update',s),('role_permissions','delete',s),
  ('backups','all',s), ('document_tags','all',s), ('document_versions','all',s), ('notifications','all',s),
  ('retention_policies','all',s), ('system_settings','all',s), ('tags','all',s), ('upload_jobs','all',s)
 ) v(tb,cmd,e) loop
  -- permissive تمنح، و restrictive تمنع أي سياسة قديمة مفتوحة من توسيع الوصول
  for t in select unnest(array['permissive','restrictive']) loop
   execute format('drop policy if exists %I on public.%I', 'ca_'||t||'_'||p.cmd, p.tb);
   execute format('create policy %I on public.%I as %s for %s to %s %s %s', 'ca_'||t||'_'||p.cmd, p.tb, t, p.cmd,
    case t when 'permissive' then 'authenticated' else 'public' end,
    case when p.cmd<>'insert' then 'using ('||p.e||')' else '' end,
    case when p.cmd in('insert','update','all') then 'with check ('||p.e||')' else '' end);
  end loop;
 end loop;
end $$;

create or replace function public.ca_guard_hold() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is not null then
  if old.legal_hold and new.status='trash' then raise exception 'المستند خاضع للحفظ القانوني'; end if;
  if (new.legal_hold is distinct from old.legal_hold or new.company_id is distinct from old.company_id)
     and not public.ca_has(old.company_id, array['company_admin']) then raise exception 'غير مصرح'; end if;
 end if;
 return new;
end $$;
drop trigger if exists ca_guard_hold on public.documents;
create trigger ca_guard_hold before update on public.documents for each row execute function public.ca_guard_hold();
-- إدارة العضويات على جدول user_companies الحالي. نفّذ بعد 01.
create or replace function public.ca_role_name(uc jsonb) returns text language sql stable security definer set search_path='' as $$
 select coalesce((select coalesce(to_jsonb(r)->>'name',to_jsonb(r)->>'code',to_jsonb(r)->>'key',to_jsonb(r)->>'slug') from public.roles r where r.id::text=uc->>'role_id'), uc->>'role', uc->>'role_name') $$;
revoke all on function public.ca_role_name(jsonb) from public, anon, authenticated;

create or replace function public.ca_list_members(cid uuid) returns table(id text,user_id text,company_id uuid,role text,is_active boolean)
language sql stable security definer set search_path='' as $$
 select cid::text||':'||(to_jsonb(uc)->>'user_id'), to_jsonb(uc)->>'user_id', cid, public.ca_role_name(to_jsonb(uc)), coalesce((to_jsonb(uc)->>'is_active')::boolean,true)
 from public.user_companies uc where to_jsonb(uc)->>'company_id'=cid::text and public.ca_has(cid,array['company_admin']) $$;

create or replace function public.ca_add_member(cid uuid, uid uuid, new_role text) returns void
language plpgsql security definer set search_path='' as $$
declare rid text; j jsonb;
begin
 if not public.ca_has(cid,array['company_admin']) or new_role not in('company_admin','archivist','auditor','viewer') then raise exception 'غير مصرح'; end if;
 if exists(select 1 from public.user_companies uc where to_jsonb(uc)->>'company_id'=cid::text and to_jsonb(uc)->>'user_id'=uid::text) then raise exception 'المستخدم عضو مسبقاً'; end if;
 j := jsonb_build_object('user_id',uid,'company_id',cid);
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='user_companies' and column_name='role_id') then
  select r.id::text into rid from public.roles r where new_role in (to_jsonb(r)->>'name',to_jsonb(r)->>'code',to_jsonb(r)->>'key',to_jsonb(r)->>'slug') limit 1;
  if rid is null then raise exception 'الدور % غير موجود في جدول roles', new_role; end if;
  insert into public.user_companies(user_id,company_id,role_id) select x.user_id,x.company_id,x.role_id from jsonb_populate_record(null::public.user_companies, j||jsonb_build_object('role_id',rid)) x;
 else
  insert into public.user_companies(user_id,company_id,role) select x.user_id,x.company_id,x.role from jsonb_populate_record(null::public.user_companies, j||jsonb_build_object('role',new_role)) x;
 end if;
end $$;

create or replace function public.ca_set_member_active(mid text, active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare cid uuid := split_part(mid,':',1)::uuid; uid text := split_part(mid,':',2); cur text;
begin
 if not public.ca_has(cid,array['company_admin']) then raise exception 'غير مصرح'; end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 select public.ca_role_name(to_jsonb(uc)) into cur from public.user_companies uc where to_jsonb(uc)->>'company_id'=cid::text and to_jsonb(uc)->>'user_id'=uid;
 if cur is null or cur='super_admin' or uid=auth.uid()::text then raise exception 'لا يمكن تعديل هذه العضوية'; end if;
 if not active and cur='company_admin' and (select count(*) from public.user_companies uc where to_jsonb(uc)->>'company_id'=cid::text and coalesce((to_jsonb(uc)->>'is_active')::boolean,true) and public.ca_role_name(to_jsonb(uc))='company_admin')<=1 then raise exception 'لا يمكن إيقاف آخر مدير شركة'; end if;
 update public.user_companies uc set is_active=active where to_jsonb(uc)->>'company_id'=cid::text and to_jsonb(uc)->>'user_id'=uid;
end $$;
revoke all on function public.ca_list_members(uuid), public.ca_add_member(uuid,uuid,text), public.ca_set_member_active(text,boolean) from public, anon;
grant execute on function public.ca_list_members(uuid), public.ca_add_member(uuid,uuid,text), public.ca_set_member_active(text,boolean) to authenticated;
commit;
