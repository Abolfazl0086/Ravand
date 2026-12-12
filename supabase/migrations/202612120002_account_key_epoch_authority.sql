-- E2EE v1 account epoch authority. Epochs are monotonic and envelope writes are pinned to current_epoch.
create table private.account_key_epochs(
 user_id uuid primary key references auth.users(id) on delete cascade,
 current_epoch integer not null check(current_epoch>=1),
 updated_by_device_pk uuid not null references private.sync_devices(id) on delete restrict,
 updated_at timestamptz not null default now()
);
alter table private.account_key_epochs enable row level security;
revoke all on private.account_key_epochs from anon,authenticated;
grant select,insert,update,delete on private.account_key_epochs to service_role;

create or replace function public.set_account_key_epoch(p_user_id uuid,p_device_id uuid,p_epoch integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d uuid; currentv integer;
begin
 if p_epoch is null or p_epoch<1 then raise exception 'invalid_key_epoch' using errcode='22023'; end if;
 d:=private.assert_active_sync_device(p_user_id,p_device_id);
 insert into private.account_key_epochs(user_id,current_epoch,updated_by_device_pk) values(p_user_id,1,d) on conflict(user_id) do nothing;
 select current_epoch into currentv from private.account_key_epochs where user_id=p_user_id for update;
 if p_epoch=currentv then return jsonb_build_object('current_epoch',currentv,'idempotent',true); end if;
 if p_epoch<>currentv+1 then raise exception 'epoch_must_advance_by_one' using errcode='23514'; end if;
 update private.account_key_epochs set current_epoch=p_epoch,updated_by_device_pk=d,updated_at=now() where user_id=p_user_id;
 return jsonb_build_object('current_epoch',p_epoch,'idempotent',false);
end $$;
revoke all on function public.set_account_key_epoch(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.set_account_key_epoch(uuid,uuid,integer) to service_role;

create or replace function public.put_account_key_envelope(
 p_user_id uuid,p_source_device_id uuid,p_target_device_id uuid,p_epoch integer,
 p_envelope_version integer,p_algorithm_suite_version integer,p_encrypted_dek_envelope bytea
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid; t uuid; eid uuid; existing_sender uuid; existing_cipher bytea; currentv integer;
begin
 if p_epoch is null or p_epoch<1 or p_envelope_version<>1 or p_algorithm_suite_version<>1 or p_encrypted_dek_envelope is null or octet_length(p_encrypted_dek_envelope)<128 or octet_length(p_encrypted_dek_envelope)>4096 then raise exception 'invalid_account_key_envelope' using errcode='22023'; end if;
 s:=private.assert_active_sync_device(p_user_id,p_source_device_id); t:=private.assert_active_sync_device(p_user_id,p_target_device_id);
 if s=t then raise exception 'sender_target_must_differ' using errcode='22023'; end if;
 select current_epoch into currentv from private.account_key_epochs where user_id=p_user_id for update;
 if currentv is null or p_epoch<>currentv then raise exception 'account_key_epoch_not_current' using errcode='23514'; end if;
 insert into private.account_key_envelopes(user_id,epoch,recipient_device_pk,sender_device_pk,envelope_version,algorithm_suite_version,encrypted_dek_envelope)
 values(p_user_id,p_epoch,t,s,p_envelope_version,p_algorithm_suite_version,p_encrypted_dek_envelope)
 on conflict(user_id,epoch,recipient_device_pk) do nothing returning id into eid;
 if eid is null then
  select id,sender_device_pk,encrypted_dek_envelope into eid,existing_sender,existing_cipher from private.account_key_envelopes where user_id=p_user_id and epoch=p_epoch and recipient_device_pk=t for update;
  if existing_cipher is distinct from p_encrypted_dek_envelope or existing_sender is distinct from s then raise exception 'account_key_envelope_immutable_epoch' using errcode='23505'; end if;
 end if;
 return jsonb_build_object('stored',true,'envelope_id',eid,'epoch',p_epoch,'idempotent',existing_sender is not null);
end $$;
