# Save and render execution order · 6.50

This is a map of the existing wrapper architecture, not a rewrite. All registration finishes before the final `migrateLegacy(); fillNow(); render(); calculate(); connect();` call. Helpers may refer to later declarations only because user interaction and asynchronous continuations occur after initialization.

## Save pipeline

The final `save` enters these wrappers, outermost first:

1. Automatic forecast checks: freeze a prospective review from prior events, before adding the new sample.
2. Weather: attach available forecast context; schedule a separate asynchronous weather-note save if context arrives later.
3. Evaporation: snapshot top-off assumptions and previous water-level selection.
4. Environment: attach top-off reason and supplied source-water chemistry.
5. Test quality: attach Taylor defaults, explicit idle confirmation and test-before-dose relationship.
6. Form conditions: call the core, then reset conditions only after successful persistence.
7. Core: attach entered soak/chemistry conditions, merge immutable IDs, persist locally, call the **current final render once**, set success toast, optionally synchronize affected months.

The former feature wrapper called render a second time after core save. It was removed; `save-pipeline.test.cjs` proves one synchronous full render and no success/render after failed persistence. A later weather-note save remains a legitimate separate event/render, not a duplicate measurement.

Owner event upload is now owned by src/event-sync.js. The two superseded inline
syncMonth implementations and the busy-return syncMonths implementation were
removed. Save persists records first, then queues months; overlapping callers
join one drain. A final render is followed by another queue check before the
drain closes. Acknowledgements refer only to the submitted/read-back snapshot.
renderBackup delegates the compact status to updateEventSyncState so another
wrapper cannot claim Synced while the queue or unacknowledged records remain.
Guest mode still replaces owner write entry points with its restricted workflow.

Full-refill handling deliberately uses `save(..., false)` and then synchronizes config and months after staging its fill pointer. Dose calculator confirmation stages a draft only; it never calls save by itself. No recommendations are automatically recorded.

## Render pipeline

The final render traverses these wrappers from outside inward:

1. Configuration conflicts (render conflict controls after inner pipeline).
2. Product library (preserve dirty editor/default inputs and frozen dose rows).
3. Service settings (preserve dirty interval/name inputs).
4. Action guidance.
5. Streamlined header: water age/CYA and history time presentation.
6. Model beta summary.
7. Friendly history details and next-maintenance summary.
8. Final core history renderer plus `renderExtras`: fill summary, maintenance, charts and forecast checks.

The earlier simple render definition is replaced before this chain is installed. Wrapper closures capture the preceding implementation; core save calls the final live binding. Do not move initialization or replace a wrapper without checking this order. Environment/forecast functions do not write new measurements while rendering.

## Deliberately deferred

Phase 6 keeps tablet context additive when the underlying forecast is blocked
or has no current numeric value: preserve its specific status, interruption,
sample/dose history, partial-response bounds and model-limit state. Only a
supported numeric result receives the tablet-conditional scenario label.
Calibration exclusions and numeric predictions are unchanged. All six original
cleanup findings now have mandatory passing reproducers (no active allowances).

Phase 5 uses an invocation-local `parameterFrameworkView`: identifying a fill
or carrying unchanged TA no longer constructs all parameter and dose-response
fits. Reading a fit demands the existing full framework at that view's exact
event list and cutoff. Nothing is shared between historical cutoffs, and no
prediction cache survives a synchronous UI operation. Regression comparisons
require exact eager/demand-driven FC, pH and TA outputs across release journeys.

Do not split chemistry into runtime modules or add model memoization in this release. A future extraction should first isolate pure inputs and cache invalidation keys for events, corrections, settings, clock, weather and product snapshots. The small pure timezone helper is the first build-checked boundary; it stays bundled for both deployment paths.
