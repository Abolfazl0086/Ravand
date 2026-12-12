# Encrypted outbox v1 primitive

Status: opt-in primitive only; not wired into rv1 mutations or scheduled network sync.

## Contract
- Requires a caller-supplied stable cloud UUID for each entity. Existing local IDs are not rewritten.
- Requires a non-extractable AES-GCM account DEK and the authoritative epoch.
- Encrypts the record through `RavandE2EEv1.encryptRecord` before opening the outbox write transaction.
- Stores only the encrypted record envelope (base64 JSON) and necessary routing/revision/retry metadata. Domain plaintext is not put in the row.
- Revision > 0 requires a base snapshot; revision 0 forbids one. The base is separately encrypted.
- A stable mutation UUID is generated at enqueue and retained across retries.
- Pending rows are removed only by explicit acknowledge(), which the future transport must call only after the server confirms the mutation IDs.

## Deliberate limitations
- This is not yet a full atomic local-domain-mutation + outbox transaction. The current rv1 save boundary is synchronous and catches storage errors; do not claim queued durability for UI changes.
- No automatic push/pull, retry scheduler, conflict policy, cloud identity mapping, rv1 codec, or attachment transfer.
- The transport must adapt the `wire` object to the exact `apply_sync_batch` RPC mutation schema and validate server-confirmed mutation IDs before acknowledge. Do not send unreviewed wire shape.
- Existing plaintext/local accounts are unaffected; no migration or feature flag is activated.
- Database version is upgraded to 3 while preserving the existing `deks` and `local-wraps` stores.

## Next integration gates
1. Inspect/confirm apply_sync_batch's exact mutation schema and response idempotency contract.
2. Build versioned rv1 domain codec and cloud UUID mapping with fixture coverage.
3. Introduce explicit async domain mutation service and atomic IndexedDB transaction for mutation metadata + encrypted outbox.
4. Implement authenticated push/pull staging, durable apply, cursor commit only after successful decrypt/apply, and server-confirmed ack.
5. Exercise WebCrypto X25519/AES-GCM and IndexedDB upgrade in supported Android WebViews before enabling rollout.
