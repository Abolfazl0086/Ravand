# Inbound identity binding

Cloud UUIDs are generated on the first device and are not derivable from legacy IDs on another device. The identity map now exposes `bindRemote(accountId, entityType, localId, cloudId)` for a future pull/apply adapter.

The binding operation is transactional and fail-closed:
- existing local mapping to another UUID is rejected;
- UUID already mapped to a different local identity is rejected;
- exact existing binding is idempotent;
- a new binding is created only when neither key exists.

This does not create local entities, resolve entity references, or run pull. The inbound domain adapter must first safely allocate the local entity, then bind its cloud UUID in the same migration/apply design; if the app's localStorage rv1 mutation cannot be made atomic with IndexedDB, it needs a staged apply journal and crash recovery.
