create or replace function public.get_account_key_epoch(p_user_id uuid,p_device_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d uuid; currentv integer;
begin
 d:=private.assert_active_sync_device(p_user_id,p_device_id);
 select current_epoch into currentv from private.account_key_epochs where user_id=p_user_id;
 return jsonb_build_object('current_epoch',currentv);
end $$;
revoke all on function public.get_account_key_epoch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.get_account_key_epoch(uuid,uuid) to service_role;
