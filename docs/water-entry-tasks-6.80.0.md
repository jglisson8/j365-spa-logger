# Focused owner Test / dose tasks · 6.80.0

First increment of the phone usability review. The existing Test / dose tab is
now an overview with current-value/forecast access, guidance, Test water and Add
chemicals. The empty entry form and its fixed Save bar are not displayed there.

Both actions reveal the same existing chemistry form in a focused, app-style
view. Testing starts with the original Taylor/strip controls and all measurement
fields, without the repeated brand/header/guidance panel above them. A clean
dose-only task shows product, amount, unit and dose time directly. Existing
readings are never hidden simply because Add chemicals was selected.

Acid-demand drops appear with the pH test; relevant suggestions remain in the
same entry. FC/acid targets and baking-soda controls retain their original IDs,
calculators and stored preferences. Suggestions and baking soda no longer nest
inside the targets menu. Actual additions retain frozen product/calculation
snapshots and the original confirmation/validation path. One final Save still
records test-only, dose-only or combined entries. Successful persistence returns
to the overview; invalid/failed saves retain the entry. Save/Undo receipts are
visible on the overview, not over an unrelated new entry.

Back retains the in-memory draft and exposes Resume entry. Native browser Back
also exits the task. Navigation stores task state only, not readings in URLs.
An untouched empty manual row is discarded on leaving, so merely opening Add
chemicals does not create a phantom draft. Edited, calculated and product-editor
rows are retained.
Leaving for other tabs does not discard the draft. Guidance, refill, forecast
retest and product-editor return links open the same task before focusing its
controls. An untouched entry's clock refreshes when opened; explicitly edited
times and existing drafts are retained. This does not add reload-persistent
draft storage; saved events and aeration persistence remain unchanged.

`setupWaterEntryTasks` registers after existing owner/guest/recovery/source-water
setup and before the final performance/mobile/PWA wrappers. The form remains in
the original tab; no schema, forecast equation, event ordering, sync, guest UI,
product profile, quantity, historical measurement or production data is changed.
Advanced interval confirmation remains available under the existing optional
entry-details section; duplicate Review entry UI is not displayed.

Regression: `tests/ui/water-entry-tasks.cjs`. Phone tests explicitly open the
new task before entering values and retain the same data/quantity assertions.
`scripts/check-test-dose-browser.cjs` also checks first-screen field visibility,
Back/Resume, native Back, portrait/landscape, confirmation and atomic Undo.
The former DOM-nesting assertion now checks that baking soda and suggestions
are peers outside the targets menu; chemistry/reference expectations are intact.

Deferred review increments: Service/settings separation, Trends simplification,
history presentation and guest interaction alignment. No additional Home tab.
