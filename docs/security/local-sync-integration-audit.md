# Ravand local data / encrypted-sync integration audit

Date: 2026-12-12
Branch: feature/auth-email-otp-guest
Status: read-only audit; no sync activation or user-data migration performed.

## Existing authoritative local model

The current web shell in `index.html` and `app.html` keeps its live application model in the closure variable `S`. The current save function serializes the whole model synchronously to localStorage key `rv1`:

```js
const save=()=>{if(window.__ravandStorageWriteBlocked)return;try{localStorage.setItem("rv1",JSON.stringify(S))}catch(e){}};
```

The same model contains at least:
- `tasks`: task records with `id,t,p,cat,pr,day,rep,done,n,files` and additional scheduling fields.
- `projects`: project records, including nested `categories` and milestones.
- `kb`: project knowledge/column-board data, keyed by project id.
- `nts`: notes.
- `ex`, `fm`, profile/preferences and view state.

A compatibility writer `persistLegacy()` separately serializes a reduced legacy representation to `karha-v1`. That legacy shape is lossy relative to rv1 and must not be used as the sync source of truth.

Task attachments are blobs in IndexedDB database `karha-files`, object store `f`; metadata is embedded in task `files`. The existing file DB is unrelated to the DEK key store and must not be repurposed for encrypted mutations.

## Mutation/write behavior

Most task/project UI handlers mutate objects in `S`, then call `save(); persistLegacy(); render()`. There is no single asynchronous transaction boundary around domain mutation + local snapshot + sync outbox. `save()` is synchronous and catches storage exceptions without surfacing them. Some project handlers call render and rely on the renderer's persistence path. A listener attached only to DOM events would miss internal state transitions and be brittle.

## IDs and migration hazards

- Project creation currently assigns string IDs such as `p${Date.now()}`; imported/legacy IDs can be other strings.
- Task IDs are not uniformly UUIDs: newly-created records may use timestamp/random numeric IDs; legacy/import paths retain IDs or synthesize numeric values.
- Project categories are nested under project objects; project normalization also folds legacy child-project structures into categories.
- Tasks reference projects by `p` and categories by `cat`; board tasks may additionally live under `kb`.
- Repeatedly deriving a UUID from display fields is unsafe (renames, collisions, duplicate names). A sync migration needs explicit stable server UUIDs or a local-to-cloud identity map with transactionally persisted mappings and referential rewrites.
- Uploading the whole `S` snapshot as one entity would create excessive conflicts and include UI-only state. Conversely, extracting tasks alone misses `kb`, notes, project/category references, recurring completion maps, and attachment metadata.

## Safe next integration design (not implemented)

1. Define a versioned domain export/import codec that excludes view/theme/modal/UI state and explicitly covers projects, tasks, categories, board tasks, notes, recurring occurrence overrides, and attachment metadata.
2. Add stable cloud UUID mapping for every synced entity; never change existing local IDs in place until a verified backup and rollback path exists.
3. Introduce a domain mutation service (or explicit save boundary) that computes before/after domain records. Do not monkey-patch localStorage or infer mutations by polling the whole rv1 JSON.
4. Commit local domain mutation, revision metadata, and encrypted outbox item in one IndexedDB transaction. If the existing synchronous UI must remain, stage an explicit pending operation and surface durable-write failures; do not silently claim queued sync.
5. Encrypt payload before durable outbox insertion. Store no plaintext sync payload in IndexedDB/localStorage. Keep retry mutation IDs stable and delete only after acknowledged push.
6. Pull into a staging area, decrypt/validate all records, apply through a domain import transaction, then advance cursor. A failed record must not advance the cursor.
7. Design conflict rules per entity type and project/task relationship; merged payloads must be encrypted before the Edge Function.
8. Add fixture-based migration tests from representative rv1 and karha-v1 snapshots, including duplicate IDs, category mapping, recurring tasks, and attachment references.
9. Keep rollout feature-flagged and opt-in. Existing accounts with legacy/plaintext sync must not be switched to epoch enforcement until an explicit migration plan and backup/rollback test exist.

## Explicit non-goals in this audit

- No changes to the rv1 schema or save behavior.
- No automatic account binding or upload of local records.
- No activation of E2EE sync for existing accounts.
- No OTA/self-update changes.
- No merge of PR #62.
