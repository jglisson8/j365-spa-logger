# Timestamp-corrected forecast comparisons — 6.80.6

Previously, any mismatch between a saved review's `scored_at` and the corrected
measurement timestamp permanently excluded that comparison. Intentional time
corrections now cause a derived, prefix-only replay with the current model.
Explicit instant changes are detected from saved prediction-basis timestamps too.

The frozen `forecast_review` object is never replaced, and no migration or writes
to spa-data are needed. Returned comparison rows identify `review_origin`, the
original scored time/app version, current replay version/evidence digest, and
when the correction became available. Eligible replay errors can inform existing
prediction-error learning after that availability time. This refines uncertainty;
it does not introduce new chemistry constants or a new central forecasting model.

Only active records preceding the corrected measurement may contribute. Remove
the held-out test's entire supersession chain from both the active prefix and the
acid/aeration audit ledger. Explicit dose snapshots sourced from that held-out
test cannot be used as independent earlier evidence. Keep the existing scoring
rules for strips, historical records, bounded pH, chlorine interference, tablet
intervals, unsupported additions and unavailable numeric forecasts. Reject stale
cross-fill assignments and future-dated observations rather than repairing them
silently. Ordinary changed-evidence reviews with unchanged test times retain the
existing invalidation rule.

Replay collection uses a scoped cache and the existing synchronous UI memoizer,
not a long-lived model cache that could survive changes to readings or settings.
Nested replays use strictly shorter prefixes; only earlier qualifying comparisons
can inform their uncertainty. Model details disclose replay counts and distinguish
them from original prospective forecasts; corrected bands are not labelled frozen.

Regressions cover all three parameters, in-place and superseding corrections,
multiple corrections, self/future leakage, source-linked doses, changed inputs,
learning availability, strip/bound/unsupported/tablet/chlorine exclusions, refill
isolation, removal, charts, touch interaction, reload and original-byte preservation.
They also cover explicit-instant corrections across the repeated DST hour and
reject zero-elapsed-time comparisons at a coincident refill baseline.
Mobile Chromium and WebKit validate one synthetic corrected check per parameter.
Production records and original forecasts must remain untouched.
