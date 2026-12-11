-- Fixes from `supabase db advisors --type security`:
--  * pin search_path on the date-change trigger function
--  * trigger functions must not be callable via /rest/v1/rpc (triggers don't need EXECUTE)

alter function public.log_release_date_change() set search_path = '';

create or replace function public.log_release_date_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.release_date is distinct from new.release_date)
     or (old.date_precision is distinct from new.date_precision) then
    insert into public.release_date_changes (game_id, old_date, old_precision, new_date, new_precision)
    values (new.id, old.release_date, old.date_precision, new.release_date, new.date_precision);
  end if;
  return new;
end $$;

revoke execute on function public.log_release_date_change() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
