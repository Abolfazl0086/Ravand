# rv1 canonical domain codec v1

The codec is an explicit extractor only; it has no localStorage, network, UI, or scheduling side effects. It receives a parsed rv1 snapshot and the identity-map module and returns allowlisted canonical records. Caller must encrypt each payload with the account DEK and enqueue it.

## Entity allowlist
- Project: name/description/color/icon, ISO start/due dates, status/archive/star, parent cloud UUID, createdAt.
- Category: parent project cloud UUID, name/description/color. Local category identity is parent-qualified to avoid collisions.
- Milestone: parent project cloud UUID, title/date/completed. Local identity is parent-qualified.
- Task: title, project/category cloud references, priority, absolute scheduled date, time/start/end, completed, repeat, notes, recurrence override dates.
- Note: title/body/color.

Task `day` is an rv1 day offset, so it is normalized using the snapshot's `d0` anchor to a date before serialization. Recurrence override keys are interpreted as absolute day ordinals and normalized likewise.

## Deliberate exclusions
- UI state, theme, current view, modal/sidebar and profile/preferences.
- Attachment binary data and attachment metadata pending a dedicated attachment schema and encrypted file-key transfer contract.
- Project knowledge board `kb`, which needs a reviewed schema before serialization.
- Legacy `karha-v1`; only rv1 is input.
- No delete/tombstone inference from absent array items. Absence can mean filtered/corrupt/partial snapshot and must not trigger remote deletion.

## Limits
The codec does not persist revision baselines, build atomic local mutation/outbox transactions, detect deletions, or auto-run. Existing tasks/projects are not yet synced. The next step is a staged opt-in export preview + backup and per-entity revision state, then mutation-service integration.
