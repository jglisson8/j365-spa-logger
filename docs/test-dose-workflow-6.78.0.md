# Owner Test / dose flow · 6.78.0

Three paths share the existing chemistry form and final save pipeline:

- Test only: enter any readings, then Save test. Showing a calculation does not
  create an addition.
- Dose only: the top Log a dose shortcut opens a blank actual-dose row directly.
  No reading is required or generated. Repeat taps reuse a blank row. Product,
  units and timestamps retain their existing behavior.
- Test + calculated dose: choose a suggestion, adjust actual amount/unit/time,
  check I added this dose, then Save test + dose. The existing confirmation
  handler stages the dose during this final submit; existing timestamp/fill
  validation and the guarded save pipeline remain authoritative. Unconfirmed
  suggestions block saving instead of disappearing. Remove dose saves only the
  test. Keep dose & calculate another supports multiple calculated additions.

Actual additions appear before optional calculators in the dose section;
entering relevant test values opens the calculators without staging a dose.
Inputs are not hidden/cleared by switching between these paths. The final button
and receipt describe what will be/is saved. Whole-batch Undo is unchanged.

`src/test-dose-ui.js` registers after `setupAppWorkflow`, before guest and mobile
input setup. It wraps existing add/confirm/calculate/submit handlers only for the
owner form. It does not change forecasts, constants, stored event schemas,
measurements, product snapshots, correction history, sync or guest permissions.
Suggested calculation snapshots remain frozen; the entered actual amount and
unit are not converted when the unit selector changes. Calculator amount/date
validation failures retain the pending input; later save failures retain the
staged row for correction/retry.

Regression: `tests/ui/test-dose-flow.cjs`; actual Chromium/WebKit phone/touch
checks: `scripts/check-test-dose-browser.cjs`. Existing unit, pending-dose,
save-pipeline, refill, forecast replay and guest suites remain mandatory.
