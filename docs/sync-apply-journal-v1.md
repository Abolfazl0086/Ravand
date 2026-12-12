# Durable inbound apply journal v1

- IndexedDB database `ravand-e2ee-v1` advances to schema version 5, preserving prior stores and adding `sync-apply-journal` and `sync-entity-revisions`.
- Journal rows retain ciphertext only, plus account/entity routing, operation, remote revision, and recovery status. No plaintext canonical payload is persisted here.
- Apply sequence: decrypt/validate outside the journal; `prepare` (requires exactly prior revision + 1); idempotently apply the domain operation locally; `markLocalApplied`; `finalize` (atomically records the revision and removes journal row).
- If a crash occurs after local mutation but before mark/finalize, caller must replay the same operation idempotently. This is necessary because rv1 localStorage and IndexedDB cannot share an atomic transaction.
- If a crash occurs after markLocalApplied, recover by finalizing without reapplying local state.
- Revision gaps/duplicates are rejected, not silently skipped. Conflicts require explicit policy; no auto-overwrite.
- This is a persistence primitive only. No inbound transport, local rv1 mutation, automatic sync, or feature activation is wired by this PR.
- All fixed-version shared IndexedDB openers are updated to schema 5; versionless E2EE/account-key/device stores remain compatible.
