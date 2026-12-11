# Bounded-value startup error — 6.80.4

A read-only, in-memory replay of the synced log reproduced an actual startup
exception: `decorateRightNow` read `fact.id` for an undefined parameter. It
occurred both during the initial render and when the quick-care controls started,
preventing later setup, including PWA update controls. No private events were
copied into fixtures, public reports, screenshots, or the repository.

The summary assembled three strings and joined them with ` · `, then split that
display string on ` · ` to make three spans. The pH model-limit annotation also
contains that separator. It became a fourth span, and positional tile assignment
misidentified TA as pH context and tried reading a nonexistent fourth parameter.
An empty synthetic event log masked the exception because `.find()` never called
its callback; earlier tests also omitted a model-limit label containing separators.

The display now retains the three value strings as an array, tags each span with
its parameter, and decorates by that identity rather than by position. Unknown
annotations remain visible instead of crashing or being assigned another
parameter. Wording, model-limit meaning, numbers, and chemistry equations remain
unchanged. The in-memory replay of the same synced data then completed without
errors and reached sign-in/update controls. Production data was read, not changed.

Synthetic regressions use a note record and a bounded pH label containing the
separator; both are necessary to reproduce the original failure. Real mobile
Chromium/WebKit tests assert three correctly labelled tiles, initialized PWA
controls, sign-in, draft protection and unchanged saved records. The existing
release gate and FC/pH/TA comparison remain mandatory.

A broken older installed shell may still need all Spa Log windows closed before
reopening to let its waiting update activate. Do not clear site storage.
