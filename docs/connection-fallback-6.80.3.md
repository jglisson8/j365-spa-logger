# Connection fallback — 6.80.3

The reported screen retained the original “Checking secure connection…” identity
beside “Local only”, rather than the enhanced connection link. This is consistent
with interrupted startup (or an older cached shell), not proof of a slow API call.
The precise device-specific exception has not yet been recovered.

Two automated failures reproduced gaps in 6.80.2:

- Interrupting startup left no independent sign-in action.
- Throwing during initial forecast rendering prevented `/api/me` from running.

The initial HTML now includes a separate, small connection fallback script. It
does not depend on parsing or completing the main app script, read storage, call
APIs, redirect automatically, or modify records. It exposes owner OAuth only on
the exact secure root; the old Pages address opens the secure app in another tab.
Guest and unrelated paths do not expose owner sign-in. Input/change tracking and
the normal draft guard prevent navigation after editing.

A startup error or 22-second stall replaces the endless checking message with
an explicit setup warning. Successful enhanced status setup retires the duplicate
fallback button. An error warning remains visible rather than hiding a partial
initialization. Initial migration/view/calculator errors are reported and the
session check still runs; this is recovery, not a claim that the failing feature
was fixed. No chemistry constants, calculations, records, or Worker code changed.

Regression checks cover a real thrown startup error, a main-script syntax error,
an initial render error, Worker/Pages/guest paths, pending API requests, visible
44px actions, drafts, and byte-for-byte saved-record preservation. Mobile Chromium
and WebKit exercise both interrupted-script cases. The full forecast/release QA
remains required, with 6.80.2 as the comparison baseline.

An already cached shell still needs its normal PWA update or all existing app
windows closed before reopening. Do not clear site storage to force an update;
that could remove unsynced records.
