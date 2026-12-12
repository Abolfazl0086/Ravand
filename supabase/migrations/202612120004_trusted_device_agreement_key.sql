create or replace function public.get_trusted_device_agreement_key(p_user_id uuid,p_device_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d uuid; pub bytea;
begin
 d:=private.assert_active_sync_device(p_user_id,p_device_id);
 select agreement_public_key into pub from private.sync_devices
 where id=d and user_id=p_user_id and status='active' and revoked_at is null;
 if pub is null then raise exception 'trusted_device_agreement_key_unavailable' using errcode='42501'; end if;
 return jsonb_build_object('device_id',p_device_id,'agreement_public_key_base64',encode(pub,'base64'));
end $$;
revoke all on function public.get_trusted_device_agreement_key(uuid,uuid) from public,anon,authenticated;
grant execute on function public.get_trusted_device_agreement_key(uuid,uuid) to service_role;
