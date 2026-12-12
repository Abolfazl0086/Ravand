-- Draft migration: account-level E2EE envelopes (not applied to live Supabase).
-- Review security model and deploy through approved migration process.
create table if not exists private.account_key_envelopes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  epoch integer not null check (epoch > 0),
  recipient_device_pk uuid not null references private.sync_devices(id) on delete cascade,
  sender_device_pk uuid not null references private.sync_devices(id) on delete restrict,
  envelope_version integer not null check (envelope_version = 1),
  algorithm_suite_version integer not null check (algorithm_suite_version = 1),
  encrypted_dek_envelope bytea not null check (octet_length(encrypted_dek_envelope) between 96 and 4096),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, epoch, recipient_device_pk)
);

create index if not exists account_key_envelopes_recipient_idx
  on private.account_key_envelopes(user_id, recipient_device_pk, epoch)
  where revoked_at is null;

alter table private.account_key_envelopes enable row level security;
revoke all on private.account_key_envelopes from anon, authenticated;
grant select, insert, update, delete on private.account_key_envelopes to service_role;

-- The Edge Function must verify JWT user_id and active source device before RPC.
-- Security-definer RPCs must additionally call private.assert_active_sync_device
-- for BOTH sender and recipient, verify same user and recipient agreement key,
-- enforce epoch monotonicity/immutable envelope replacement policy, and restrict
-- listing to the requesting active recipient device. Never expose table directly.
