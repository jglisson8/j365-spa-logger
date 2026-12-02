# Independent review alerts

Next steps now separates identifying out-of-target values from selecting a
chemical adjustment sequence. An unresolved pH bound must not hide low TA.
FC, pH, TA and CH alerts appear in a compact, always-visible list, even when a
higher-priority action is shown first or its detailed suggestions are deferred.
The existing priority and treatment holds remain unchanged.

Full ranges below/above a limit produce a definite review alert. A finite
range crossing a limit, a held value or a display-only conditional estimate
uses “may be.” Unsupported projections without a numeric display value never
reuse stale sample bounds as a current alert. Selected device thresholds are
used directly. The shared balancing card names supported alerts while keeping
the sequence conditional when either pH or TA is unresolved; it never logs a
dose or changes chemistry equations, model inputs, recorded data or permissions.

Synthetic regression coverage includes simultaneous low FC and low TA with
bounded pH, other pH states, ranges crossing thresholds, custom limits, held
values, deferral visibility, resolution after new chemistry, immutable events,
and compact/expanded mobile Trends. The alert list is presentation/planning,
not a measured result, dosing instruction or water-safety clearance.
