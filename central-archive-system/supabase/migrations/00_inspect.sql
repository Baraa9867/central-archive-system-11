-- قراءة فقط: لا يغير شيئاً. نفّذه وأرسل الناتج.
select jsonb_build_object(
 'columns',(select jsonb_agg(concat_ws(' ',table_name,column_name,data_type,is_nullable,column_default) order by table_name,ordinal_position) from information_schema.columns where table_schema='public'),
 'policies',(select jsonb_agg(to_jsonb(p)) from pg_policies p where schemaname in('public','storage')),
 'functions',(select jsonb_agg(pg_get_functiondef(oid)) from pg_proc where pronamespace='public'::regnamespace and prokind='f' and proname in('is_super_admin','has_company_permission')),
 'constraints',(select jsonb_agg(conrelid::regclass||' '||pg_get_constraintdef(oid)) from pg_constraint where connamespace='public'::regnamespace),
 'roles',(select jsonb_agg(to_jsonb(r)) from public.roles r)
) as report;
