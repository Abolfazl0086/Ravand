# rv1 cloud identity map v1

The current rv1 snapshot uses mixed legacy IDs (for example numeric task IDs and string project IDs). Sync records require UUID entity IDs. This module adds a stable, local-only mapping rather than rewriting the user's snapshot.

## Contract
- Identity tuple: authenticated account UUID + entity type + local ID type + local ID string.
- A generated UUID is stored once in IndexedDB and reused on subsequent resolve calls.
- Reverse lookup is account-scoped and reconstructs numeric versus string local IDs.
- The legacy identifier remains in local IndexedDB only; transport receives the cloud UUID.
- Mapping is intentionally not seeded from sample data and does not enumerate rv1 by itself.

## IndexedDB schema
The shared `ravand-e2ee-v1` database advances to v4, preserving `deks`, `local-wraps`, and `sync-outbox`, and adds `cloud-identities` with unique cloud UUID index and account/type index. The E2EE and account-key readers now open the latest database version (without a fixed lower version) to avoid VersionError after an upgrade.

## Integration remains gated
No snapshot extractor, domain field allowlist, local mutation interception, or automatic migration has been activated. The next codec must define canonical per-type payloads and omit UI/preferences/profile/session fields. Mapping resolve must be called only after the user opts in and local backup/rollback strategy is established.
