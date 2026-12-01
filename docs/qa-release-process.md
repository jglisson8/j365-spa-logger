# Release QA

## What went wrong

Many earlier checks covered individual fixes, but did not consistently replay
one log through FC, pH, TA, Home and Trends together. The app could also publish
from main before the independent regression workflow finished. Passing 68
commands did not establish that the whole user-visible workflow was correct.

## Required gates

1. Generated app/offline files and Worker source must match their authored files.
2. The complete existing model, sync, guest, inventory and UI regression suite.
3. Synthetic acceptance journeys, each checking all three forecast
   parameters, Home/API/chart consistency, immutable stored events, expected
   unsupported states and visible measured history. Measured baselines on Home
   are allowed to differ from a newer forecast, but must match their actual
   source sample. Unsupported values must never be invented just to pass.
4. Before/after forecast report against the last successfully deployed commit
   (or PR base). A failed intermediate push is never the production baseline. Changed
   values, availability, Home estimates, history, future trajectories, threshold
   crossings and uncertainty ranges require a written
   reason scoped to the exact index.html SHA-256. Passing tests do not substitute
   for explaining a changed result. Independent expected ranges still apply;
   an explanation cannot override a failed acceptance contract.
5. Chromium and WebKit mobile browser runs: real execution, expansion, touch
   inspection, landscape geometry, reload persistence, no JavaScript errors,
   no live data and no remote writes. Screenshots and reports are CI artifacts.
6. Only then package the public runtime and publish. Compare exact live HTML
   and offline-worker bytes at both app URLs; verify private routes reject
   unauthenticated requests. A failed verification fails the deployment job.

The canary suite deliberately injects the prior failure classes in memory and
requires the gate to reject them. This protects against tests that accidentally
stop checking the very behavior they were added to cover.

## Phase 1: stronger contracts without changing the live app

The replay report captures each existing as-of projection at now, +1h, +6h,
+24h, +72h, +7d and +14d. It also samples immediately before, at and after
model anchors, logged doses, soaks/mixing, support boundaries and model limits.
It never refits using future observations. Existing uncertainty estimators use
the fixed projection and projected value at future checkpoints, not fabricated
future measurements. Missing values, bounds and non-crossing times remain
distinct; non-finite curve values fail. Curve/range/domain mutations that leave
the current value unchanged must still be detected. Parameter removal also fails.

All active generators require unique, correctly ordered marker blocks and
exactly one occurrence of every Worker injection hook and offline version token.
Missing/duplicate markers cannot silently pass even when generated text looks
unchanged. Mutation tests exercise the real builders in memory, without writes.

The nine supported acceptance journeys compare owner, Worker-redacted guest and
preview FC/pH/TA/CYA results with aligned settings, including future curves.
They do not establish that every guest event shape is already correct.

At phase 1, five existing failures from the review were explicitly recorded in
qa/known-issues.json for phases 2–6: overlapping sync, guest aeration/lifecycle
inputs, corrupted-history handling, repeated framework building, and overwritten
forecast status. These are NOT passing feature contracts or skipped tests.
Deterministic reproducers must match the exact acknowledged observations; a
changed/worse result fails. A resolved issue also fails until its allowance is
removed, promoting the reproducer to a mandatory passing contract. Never edit
the registry simply to bless a newly failing observation. The Actions summary
and artifacts list these outstanding failures separately from passing release gates.
Performance is tracked with deterministic build counts, not a flaky wall-clock
budget. The numerical/model implementation and production records are unchanged.

## Phase 2: durable owner event synchronization

The sync overlap reproducer is now a mandatory passing contract, removed from
the known-failure allowances. Four unrelated findings remain tracked for phases
3–6. The queue is authored in src/event-sync.js and bundled into the same app;
there is no new deployed asset or Worker change. Schema-v2 spa events are unchanged.

Requested months have durable local queue tokens. New saves during a request
renew the token and join the drain. Only the exact uploaded/read-back snapshot
is acknowledged, never a fresh local read containing an unsent entry. Failed
months remain pending without starving successful months. Reload recovery also
derives pending months from legacy unacknowledged IDs. Writes remain immutable
merge + SHA-checked monthly PUTs, with one immediate conflict refetch/retry.

Requests have a 20-second abort deadline (including older AbortController-only
browsers). Transient failures use up to three delayed retries (5/15/60 seconds,
respecting Retry-After); authentication/validation and quota failures do not loop.
Online/foreground transitions resume pending work. Queue, acknowledgements and
backup status remain separate from event history; guests cannot drain owner data.
Interrupted or unacknowledged writes can be retried/read back without new event
IDs or duplicate doses. A rollback can ignore the additive queue key while still
reading the same event and acknowledgement formats.

## Phase 3: one guest forecast disclosure contract

src/guest-model-context.js is bundled unchanged into both the app and Worker.
Real guest responses and owner previews use the same event, product and config
allowlists. Active aeration, confirmed duration/air minutes/seat capacity and
seat count, tablet lifecycle checkpoints/removal/exhaustion, source-water and
saved evaporation context, interval confirmations and frozen acid-dose inputs
are retained. Config shares only the supported model settings, including
custom seat defaults; unknown keys are not automatically disclosed.

Nested objects are filtered field-by-field. Notes, repair costs, credentials,
raw imports, removed records, forecast validation snapshots and arbitrary
custom activity strings remain private. This is read-side context only: guest
write validation, expiry, one-browser activation, dose limits, OAuth and CSRF
are unchanged. Neither records nor chemistry constants are rewritten.

The original phase-3 reproducer is a mandatory passing check. Expanded role
comparisons cover numeric/future curves for FC/pH/TA/CYA, active/finished/legacy
jets, mixed seats, water-only jets, tablet removal/exhaustion and fill boundaries.
Real Chromium/WebKit journeys load owner, real-guest and preview modes, compare
forecasts, inspect expanded/touch/landscape Trends, and prohibit remote writes.
Three unrelated known findings remain in the registry (phases 4–6).

The app is backward-compatible with the prior Worker; omitted fields cannot
be recovered from an old guest response. Deploy Worker 4.5 separately to enable
the complete context for real invitations. Pages publishing does not deploy it.

## Phase 4: non-destructive local-history recovery

The early bundled src/local-history.js boundary validates the existing v2 list
shape before consumers run. Valid records, IDs, time zones, corrections and
unknown additive fields are preserved without migration or rewriting. Each
successful save keeps a last-readable snapshot in a separate local key.
Checkpoint failure after the primary save cannot report a false failed dose.

Malformed JSON, wrong list/record shapes, duplicate IDs, a missing primary with
a surviving backup, and unavailable storage do not authorize replacing history
with an empty list. Exact damaged bytes are retained under unique local keys,
with a separate recovery index. A corrupt secondary copy is protected before
being replaced too. If storage quota prevents protecting a copy, recovery stops;
the original primary remains unchanged. Protected copies are not auto-deleted.

The normal workflow gains no confirmation. Only an exceptional unreadable log
shows recovery controls and pauses saves/uploads. A readable backup can still
be viewed, explicitly marked incomplete; it is not dosing guidance. Recovery
preparation uses owner-only GETs for the complete month archive, rejects failed,
invalid or conflicting responses, and never marks unknown entries acknowledged.
The user can then restore that merged snapshot or a nonempty device backup.
The original copy must be protected and the primary must still match the
preparation snapshot before replacement. Existing form drafts survive recovery.

This is not a fragment-repair algorithm: unknown unsynced records inside
unparseable bytes cannot be reconstructed reliably. They remain in the protected
download and may need reconciliation. The existing v5 legacy import is unchanged
but cannot run through a blocked v2 log. Settings storage is outside this boundary.
Guest/preview storage remains memory-only and cannot access owner recovery copies.

The phase-4 reproducer is now a mandatory passing check; only phases 5 and 6
remain known failures. Tests cover quota/access failures, changed-during-recovery
protection, interrupted/conflicting archives, sync/migration guards and real
Android/iPhone draft-preserving recovery. Chemistry constants, model equations,
event schema, private GitHub records and Worker code are unchanged.

The stricter boundary exposed an existing correction-editor issue: assigning a
UTC ISO timestamp directly to datetime-local produces an empty input. The editor
now displays Mountain time and retains the exact original timestamp/offset and
precision unless the user changes that displayed time. Unchanged fall-back-hour
times must not require a new ambiguity choice.

## Local commands

Install development dependencies with npm ci, then install official browsers
using npx playwright install chromium webkit. A temporary browser location can
be selected with PLAYWRIGHT_BROWSERS_PATH.

Run QA_BASE_REF=<starting-commit-sha> npm run qa. Read the ignored local
artifacts/forecast-qa.json, artifacts/known-issues.json and artifacts/browser
screenshots. With no baseline,
the report explicitly says no comparison was performed; CI resolves the last
successful deployment automatically and requires a supplied fallback SHA if
there is no deployment history. Do not describe a no-baseline report as a
before/after review.

Before changing independent expected ranges, identify the source equation,
table, or deliberately documented modeling assumption. Never copy new output
into expectations without that review. Every user-visible regression should
join a shared journey when it represents a cross-layer failure.

## Activation and recovery

GitHub Pages must use GitHub Actions as its publishing source, not legacy
main-branch publishing. The deploy job depends on the model/replay job and both
mobile engines. Main pushes and manual dispatch can publish; PRs cannot. No
private-data tokens are provided to these jobs. Public artifacts contain only
index.html, sw.js, manifest.webmanifest and assets.
Release package names include the run attempt, so retrying a failed deployment
cannot collide with an earlier upload. A bounded availability check waits for
GitHub's artifact list to catch up; missing or duplicate packages block publishing.

If any pre-deploy gate fails, the existing live app stays in place. If a
post-deploy smoke test fails, investigate immediately and revert the faulty
source commit through the same pipeline; no automatic reset or data rollback
is performed. The workflow reports failure rather than silently claiming a
successful release. Keep the last known-good commit available for recovery.

Cloudflare dashboard Worker changes remain a separate manual deployment step:
test and review the source diff, preserve bindings/secrets, verify the deployed
health version, authentication guards, and owner/guest metadata compatibility.

## Limits

These checks do not prove forecast accuracy, test every possible chemistry
combination, cover every physical phone, or replace independent scientific
review of changed equations. The real-browser tests isolate network access and
block service workers; offline caching still has its dedicated automated suite
and exact live-file checks. Human visual review and real-device spot checks are
still appropriate for substantial UI changes. No chemistry equations or
production data were changed to introduce this process.
