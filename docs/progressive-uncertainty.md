# Progressive prediction-range learning

## Design

Keep all central FC/pH/TA forecasts and chemical constants unchanged. Replace
the FC/TA 20-check switch with gradual shrinkage toward the starting assumptions.
Six weighted checks' worth of prior error variance (matching the existing pH
regularization strength) is an explicit engineering
regularizer, not a minimum sample count or a coverage claim. Each eligible
held-out error contributes immediately. Learn variability of future outcomes,
not just uncertainty of a mean: the observation component does not divide by
the number of samples. Measurement floors remain independent of this learning.

Standardize errors by a frozen, unadapted reference scale captured when the
forecast is scored. Legacy records may use their original frozen range; never
recompute an old prediction or overwrite its inputs. Similar chemistry/activity
gets more weight; other fills and mismatched inventory/conditional/extended
forecast stages get less. Matching prior-based or extended forecasts can inform
their own future ranges without being permanently downweighted just for using
a prior. Age decay is 90 days.
Multiple tests of the same starting sample share at most one unit of evidence.
Reject future, invalidated, strip-only, tablet-confounded and unsupported checks.

Allow numeric historical-prior forecasts to be scored against later numeric
measurements. This validates their predictive errors; it does not promote old
rates, bounded pH or estimated CYA to measured chemistry. Continue excluding
unresolved tablet-release and ambiguous-air scenarios. Save additive provenance
and reference-scale fields only on newly logged tests; no historical migration.

Apply the shrinkage to FC rate/dose/soak variability, TA dose-response variability
and pH CO2-rate/dose sensitivity. Unexpected errors can expand the range. New
TA process-error allowance can widen a baseline-only range, while its 5-ppm
measurement floor cannot disappear. Existing progressive non-gas pH learning
is retained. Historical-prior chart shading must use the same adaptive source
as the parameter's range rather than permanently fixed sensitivity factors.

Ranges stay working prediction/sensitivity ranges, not validated 95% intervals.
Confidence in coefficients and irreducible outcome/measurement variability are
different; see NIST's prediction-interval explanation:
https://itl.nist.gov/div898/handbook/pmd/section5/pmd512.htm

## Verification

Reproduce first-check learning and historical-prior scoring before editing.
Test zero/one/few/many consistent and surprising checks, duplicate anchors,
context weighting, time cutoffs, invalidated histories, measurements versus
bounds, tablet/strip restrictions, floor retention, crossing/no-crossing states,
frozen-record immutability and source/guest parity. Review every changed range
against the prior release. No central curve or recorded dose may change.
Owner error-learning uses private frozen validation records. Guest payloads
continue excluding those records; guest uncertainty therefore retains its
conservative defaults rather than disclosing private forecast/audit history.
Guest/owner central forecasts and chemical inventories remain unchanged.

