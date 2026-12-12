# Ravand E2EE Protocol v1 (Draft / Client Crypto Contract)

Status: implementation baseline, not yet enabled for production sync.
Branch: feature/auth-email-otp-guest
Date: 2026-12-12

## Security goals and boundaries

- Encrypt entity contents on the client before they enter the sync API.
- Keep the account data-encryption key (DEK) unavailable to Supabase.
- Authenticate ciphertext to its logical record and operation through AES-GCM AAD.
- Permit trusted-device key transfer using ephemeral X25519 + HKDF-SHA-256 + AES-256-GCM.
- Keep public routing metadata (entity type/id, revision, operation, epoch, device identifiers) visible to the sync service as required by its conflict/revision model. This is not metadata-hiding.

Threat boundary: a trusted device that has received a DEK can retain it and decrypt data copied while trusted. Revocation cannot claw back old plaintext or old epochs; revocation requires a new epoch and rewrapping/re-encryption for remaining devices.

## Suite identifiers

- Protocol version: 1
- Entity payload suite: AES-256-GCM, 96-bit random nonce, 128-bit tag.
- Device agreement: X25519.
- KDF: HKDF-SHA-256, 256-bit output.
- DEK wrapping: AES-256-GCM, 96-bit random nonce, 128-bit tag.
- Device signatures/approval remain Ed25519 in the existing device registration workflow.
- Randomness: WebCrypto crypto.getRandomValues only.

## Account key lifecycle

1. A newly bootstrapped account creates a random 32-byte DEK for epoch 1.
2. Import DEK as a non-extractable AES-GCM CryptoKey for ordinary encrypt/decrypt use.
3. For device enrollment, export the 32-byte DEK only in the transient wrapping operation; wrap it to the approved target's X25519 public key. Do not persist raw DEK or plaintext export.
4. Persist the imported non-extractable key in IndexedDB (structured-clone CryptoKey support required) keyed by account UUID + epoch. If unsupported, fail closed and do not silently fall back to localStorage.
5. On recovery, derive a separate wrapping key from recovery secret via HKDF (never use recovery secret directly as AES key). A concrete recovery-envelope format and recovery UX must be reviewed before implementation; current device-registration recovery secret handling is not that protocol.
6. Maintain an epoch counter. On device revocation, create a fresh DEK epoch, distribute to remaining active devices, and re-encrypt current records or create new epoch-bound versions. Historical ciphertext policy must be explicit.

## Entity ciphertext envelope

JSON transport shape:
```json
{
  "protocolVersion": 1,
  "suite": "A256GCM",
  "keyEpoch": 1,
  "nonceBase64": "<12 bytes>",
  "ciphertextBase64": "<ciphertext followed by 16-byte GCM tag>"
}
```

Canonical AAD is UTF-8 JSON array in this exact order:
`["ravand-e2ee",1,accountId,entityType,entityId,revision,operation,keyEpoch]`

All values are validated strings/integers; operation is one of upsert/delete/restore. Do not serialize arbitrary objects as AAD. Payload JSON is UTF-8 and should be canonicalized by a stable JSON canonicalization implementation before encryption if byte-level reproducibility is needed; GCM itself does not require deterministic plaintext serialization.

Tombstones should encrypt minimal content or use authenticated empty payload; the operation remains in AAD and sync metadata.

## Device DEK envelope

Binary envelope v1 (base64 transport):
- magic ASCII `RVE1`
- 32-byte ephemeral X25519 public key (raw)
- 32-byte HKDF salt
- 12-byte AES-GCM nonce
- AES-GCM ciphertext (32-byte DEK + 16-byte tag)

HKDF info: UTF-8 `ravand/e2ee/account-dek-wrap/v1`.
AAD canonical UTF-8 JSON array:
`["ravand-e2ee-wrap",1,accountId,epoch,senderDeviceId,targetDeviceId]`

Sender generates a fresh ephemeral X25519 keypair and salt+nonce per envelope. Recipient derives shared secret using its private agreement key and envelope ephemeral public key, then HKDF and GCM-decrypts. Verify sender/recipient identity and active-device approval outside this primitive before accepting envelope. This format is account-DEK envelope, not attachment-key envelope.

## Sync integration contract

- Push only encrypted payload fields: encryptedPayloadBase64, encryptionVersion=1, keyEpoch. No plaintext payload fallback for E2EE-enabled account.
- Outbox records must be durable IndexedDB records with stable mutationId/batchId; retries reuse IDs. Delete only after server idempotent acknowledgement.
- Apply pulled ciphertext to local state only after successful GCM verification/decryption and durable local write; acknowledge cursor only after local application is durable.
- AAD mismatch, unknown epoch, malformed nonce/tag, or unsupported protocol must quarantine the record and block cursor advancement past it until explicit recovery/resolution.
- Conflict strategies keep_server/keep_client/merged must operate on decrypted local models, then re-encrypt merged payload under the active epoch; never send merged plaintext to the Edge Function.
- Local rv1 snapshot migration and anonymous-to-email upgrade must preserve account binding and must not upload pre-auth local data to a different authenticated account without explicit confirmation.

## Current backend gap (verified against live project)

The dedicated `private.account_key_envelopes` table and account-envelope RPCs are present in migrations `202612120001` and `202612120002`; attachment envelope storage is separate and must not be overloaded. The account RPCs enforce active sync-device membership, recipient scoping, sender audit, immutable recipient/epoch rows, and service-role-only execution. Account envelopes are pinned to the authoritative current epoch. Device revocation/row cleanup and rotation orchestration remain operational policy work.

## Implementation status (main branch as of 2026-12-12)

- Email OTP sign-in/account creation and anonymous guest sign-in are implemented in the account overlay.
- The client calls the idempotent `bootstrap_current_user` RPC after restored sessions, OTP verification, and guest creation; this provisions profile, preferences, and sync-account rows.
- First-device trusted registration is available to guest and email-authenticated identities only when the database confirms no device/trust record exists. The recovery secret is user-confirmed; existing accounts must use approved-device/recovery paths.
- Trusted-device registration, account DEK primitives/coordinator, IndexedDB non-extractable CryptoKey persistence, and strict E2EE sync adapter are present.
- The auth/device/E2EE groundwork was merged to `main` in PRs #62–#65. The live Sync Edge Function is ACTIVE v12 and device-registration is ACTIVE v6; JWT verification is enabled.
- Explicit UI actions now initialize epoch 1 on a trusted first device, share the current DEK to an active approved device, and accept a recipient envelope. Actual `rv1` task/project data is not yet converted into encrypted per-entity mutations; there is no durable encrypted outbox or automatic push/pull scheduler.
- Recovery-secret-to-DEK recovery, epoch rotation/re-encryption, historical epoch transfer, and real browser/Android WebView + multi-device E2E tests remain incomplete. Therefore do not advertise Ravand's existing task/project data as E2EE-synced yet.


## Account-key envelope API (Edge Function source contract)

The sync Edge Function source exposes service-mediated account-key and envelope actions:

- `account_envelope_put`: `deviceId`, `targetDeviceId`, `epoch`, `envelopeVersion: 1`, `algorithmSuiteVersion: 1`, and `encryptedDekEnvelopeBase64`.
- `account_envelopes_get`: `deviceId`, optional `epoch`; returns envelopes only for the active requesting device.

Each recipient/epoch envelope is immutable. Repeating the exact ciphertext from the same sender is idempotent; different bytes or sender for an already-populated recipient+epoch are rejected. Rotation must use a new epoch, never overwrite a prior envelope.

Operational status: account-envelope, epoch authority, and trusted-device agreement-key lookup migrations are applied to the configured Supabase project. The Sync Edge Function is ACTIVE v12 with JWT verification enabled; device-registration is ACTIVE v6 with JWT verification enabled. Account UI now provides explicit first-device DEK initialization and trusted-device DEK send/receive actions. Accepting a DEK persists the recipient non-extractable CryptoKey and a recipient-local self-envelope atomically. These changes do not activate encrypted rv1/outbox sync. A reviewed recovery-secret-to-DEK protocol, account-wide rotation/re-encryption workflow, and authenticated multi-device E2E tests remain outstanding. A reviewed recovery-secret format, account-wide rotation/re-encryption workflow, and authenticated multi-device E2E tests remain outstanding.


## Account epoch authority and local DEK persistence

- `private.account_key_epochs` stores a per-account monotonic current epoch.
- `account_epoch_set` delegates to `set_account_key_epoch`: first initialization is epoch 1; later advances must be exactly current+1. Repeating the current epoch is idempotent; arbitrary jumps and rollback are rejected.
- Envelope writes are now restricted to the account's current epoch. The envelope row for a recipient+epoch remains immutable (exact same sender+ciphertext retry is idempotent).
- `RavandSync.setAccountKeyEpoch`, `putAccountKeyEnvelope`, `getAccountKeyEnvelopes`, and `getTrustedDeviceAgreementKey` expose the client calls. The last call routes through Sync Edge Function to a service-role-only RPC that returns only the agreement public key of an active trusted device; authenticated/anon direct execution is revoked.
- `RavandE2EEv1.persistAccountDek/loadAccountDek/listAccountDekEpochs` persist only non-extractable AES-GCM CryptoKey objects in IndexedDB. Raw DEK bytes are not persisted by these methods. IndexedDB structured-clone support is a platform requirement; failure must stop E2EE rather than downgrade.

Supabase live project was migrated for epoch authority and the sync Edge Function was deployed (active version 11, JWT verification remains enabled). This still does not activate encrypted entity sync: no application-level DEK bootstrap/rotation coordinator or rv1 payload conversion has been wired into the UI/data store, and no authenticated multi-device E2E test has been run.


## Coordinator implementation note (2026-12-12)

- `ravand-account-keys.js` is loaded by both web entry documents but is inert until explicitly called.
- First-device initialization is confirmation-gated, creates epoch 1, stores a non-extractable CryptoKey, and retains a device-local self-envelope encrypted to that device's X25519 public key. This allows later controlled rewrapping without persisting raw DEK bytes.
- `shareEpochWithApprovedDevice` requires the caller to explicitly assert approval and the server independently requires both source and target device IDs to be active. It must only be called after the app's trusted-device approval flow has verified the target.
- `acceptEnvelope` accepts the server RPC's snake_case fields or normalized camelCase records, stores the non-extractable key and recipient-local self-envelope in one IndexedDB transaction, and never marks a device trusted by itself.
- This is key lifecycle plumbing, not end-to-end sync activation. Do not claim user data is currently E2EE at rest or in transit beyond transport TLS.


## Encrypted sync adapter contract

`ravand-e2ee-sync.js` is loaded by both web entry documents. It translates the v1 AES-GCM record envelope into the existing sync RPC binary field (12-byte nonce concatenated with ciphertext+tag, base64 transport), and reverses that representation on pull. It builds record AAD from the account UUID, entity type/id, server-assigned revision (expected revision + 1), operation, and epoch. Mutations use stable caller-provided mutation IDs and include encrypted base snapshots for revisions above zero; absent base snapshots are rejected to avoid silently creating incomplete conflict records.

The adapter's `applyPageAndAck` decrypts the entire page, awaits a host-provided durable local-transaction callback, and only then acknowledges the cursor. The host callback must commit before resolving. Ciphertext-only page handling is fail-closed: a plaintext record, missing key epoch, malformed ciphertext, unsupported suite, or authentication failure prevents the callback and therefore prevents acknowledgement. This adapter is plumbing; the app's local task/project persistence has not yet been connected to it, and there is no automatic background sync enabled.


## Epoch enforcement (2026-12-12)

- A device-gated `get_account_key_epoch` RPC is deployed; it is executable by service_role only and calls the active-device assertion.
- When an account epoch exists, the Sync Edge Function rejects plaintext mutations, wrong/missing encryption version or key epoch, and revision>0 mutations without an encrypted base snapshot bound to the same current epoch. Legacy accounts without an initialized account-key epoch retain their existing sync mode until explicitly bootstrapped.
- Encrypted conflict merges are also required to carry v1 ciphertext at the authoritative current epoch; plaintext merge payloads are refused.
- First-device DEK and local self-envelope are persisted in a single IndexedDB transaction before epoch 1 is initialized. Retry repairs the case where local persistence succeeded but the server epoch RPC did not. If server epoch exists but local epoch-1 material is absent, bootstrap refuses to mint a replacement key and signals recovery instead.
- Device enrollment imports only the envelope for the server-authoritative current epoch; it does not silently fall back to a stale historical envelope.


## Local application model audit (2026-12-12)

The current shell's authoritative working state is the closure model `S`, persisted synchronously to `localStorage.rv1`. The legacy `karha-v1` writer is lossy and is not a suitable sync source. Attachments are stored separately in IndexedDB `karha-files` object store `f`; their metadata is referenced from task records. The local model includes projects, tasks, nested project categories, project board/knowledge data (`kb`), notes, recurring-task overrides, and UI/preferences. Existing local IDs are mixed-format rather than UUIDs, and task→project/category relationships rely on those IDs.

A detailed audit and staged integration plan is in `docs/security/local-sync-integration-audit.md`. No local-to-cloud identity migration, outbox, import/apply transaction, or user-facing sync activation has been performed. Do not upload whole rv1 snapshots or enable encrypted sync on existing accounts until the codec, identity mapping, durable encrypted outbox, rollback, and legacy-data migration have been implemented and tested.


## First-device bootstrap for email identities

The first trusted device bootstrap is available to any authenticated account identity (anonymous guest or email-authenticated). The Edge Function derives the user solely from the validated JWT. The security-definer database challenge RPC requires the account to have no existing sync device and no established recovery/trust record; completion serializes on the sync-account row and rejects a second first-device registration. The client generates and asks the user to confirm a random 32-byte recovery secret before storing key material. Existing accounts with registered/revoked devices must use their established trusted-device/recovery path; this first-device path is not a bypass for them.
