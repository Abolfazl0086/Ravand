create table private.account_key_envelopes (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 epoch integer not null check(epoch>0),
 recipient_device_pk uuid not null references private.sync_devices(id) on delete cascade,
 sender_device_pk uuid not null references private.sync_devices(id) on delete restrict,
 envelope_version integer not null check(envelope_version=1),
 algorithm_suite_version integer not null check(algorithm_suite_version=1),
 encrypted_dek_envelope bytea not null check(octet_length(encrypted_dek_envelope) between 128 and 4096),
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 unique(user_id,epoch,recipient_device_pk)
);
create index account_key_envelopes_recipient_idx on private.account_key_envelopes(user_id,recipient_device_pk,epoch) where revoked_at is null;
alter table private.account_key_envelopes enable row level security;
revoke all on private.account_key_envelopes from anon,authenticated;
grant select,insert,update,delete on private.account_key_envelopes to service_role;

create or replace function public.put_account_key_envelope(
 p_user_id uuid,p_source_device_id uuid,p_target_device_id uuid,p_epoch integer,
 p_envelope_version integer,p_algorithm_suite_version integer,p_encrypted_dek_envelope bytea
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid; t uuid; eid uuid; existing_sender uuid; existing_cipher bytea;
begin
 if p_epoch is null or p_epoch<1 or p_envelope_version<>1 or p_algorithm_suite_version<>1
   or p_encrypted_dek_envelope is null or octet_length(p_encrypted_dek_envelope)<128
   or octet_length(p_encrypted_dek_envelope)>4096 then
   raise exception 'invalid_account_key_envelope' using errcode='22023';
 end if;
 s:=private.assert_active_sync_device(p_user_id,p_source_device_id);
 t:=private.assert_active_sync_device(p_user_id,p_target_device_id);
 if s=t then raise exception 'sender_target_must_differ' using errcode='22023'; end if;
 insert into private.account_key_envelopes(user_id,epoch,recipient_device_pk,sender_device_pk,envelope_version,algorithm_suite_version,encrypted_dek_envelope)
 values(p_user_id,p_epoch,t,s,p_envelope_version,p_algorithm_suite_version,p_encrypted_dek_envelope)
 on conflict(user_id,epoch,recipient_device_pk) do nothing returning id into eid;
 if eid is null then
   select id,sender_device_pk,encrypted_dek_envelope into eid,existing_sender,existing_cipher
   from private.account_key_envelopes where user_id=p_user_id and epoch=p_epoch and recipient_device_pk=t
   for update;
   if existing_cipher is distinct from p_encrypted_dek_envelope or existing_sender is distinct from s then
     raise exception 'account_key_envelope_immutable_epoch' using errcode='23505';
   end if;
 end if;
 return jsonb_build_object('stored',true,'envelope_id',eid,'epoch',p_epoch,'idempotent',existing_sender is not null);
end $$;

create or replace function public.get_account_key_envelopes(p_user_id uuid,p_device_id uuid,p_epoch integer default null)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare d uuid; items jsonb;
begin
 d:=private.assert_active_sync_device(p_user_id,p_device_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'epoch',e.epoch,'envelope_version',e.envelope_version,
 'algorithm_suite_version',e.algorithm_suite_version,'encrypted_dek_envelope_base64',encode(e.encrypted_dek_envelope,'base64'),
 'sender_device_id',s.device_id,'created_at',e.created_at) order by e.epoch),'[]'::jsonb)
 into items from private.account_key_envelopes e
 join private.sync_devices s on s.id=e.sender_device_pk
 where e.user_id=p_user_id and e.recipient_device_pk=d and e.revoked_at is null
 and (p_epoch is null or e.epoch=p_epoch);
 return jsonb_build_object('envelopes',items);
end $$;
revoke all on function public.put_account_key_envelope(uuid,uuid,uuid,integer,integer,integer,bytea) from public,anon,authenticated;
revoke all on function public.get_account_key_envelopes(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.put_account_key_envelope(uuid,uuid,uuid,integer,integer,integer,bytea) to service_role;
grant execute on function public.get_account_key_envelopes(uuid,uuid,integer) to service_role;
