-- إدارة العضويات على جدول user_companies الحالي. نفّذ بعد 01.
begin;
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
