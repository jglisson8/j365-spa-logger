# Previous-owner automatic startup reconnect · 6.80.2

Startup still probes the existing HttpOnly-cookie session first. A valid owner
reply records a non-secret previously-signed-in flag. When upgrading an existing
browser, a valid prior backup timestamp plus nonempty acknowledged event IDs can
provide the same evidence. No credentials, OAuth codes or tokens are stored.

Only the first connection probe in a document may start automatic OAuth, and
only if that probe itself returns 401, the browser has prior sign-in evidence,
the app is online at the exact secure Worker root, and no draft, active entry or
open dialog would be interrupted. Config/sync failures after a valid session,
403s, malformed replies, offline/network errors and timeouts never redirect.
Background sync, focus and reconnect probes cannot start a later automatic try.

Before replacing the page with `/auth/start`, a persistent pending-attempt guard
must be saved. A failed/cancelled OAuth return consumes that guard and leaves
manual sign-in available. Immediate reloads are suppressed for 60 seconds; a
later fresh load may make one new attempt. Successful authenticated replies
clear the guard. Manual sign-in records a guard too, preventing an automatic
second attempt after cancellation. Corrupt/unwritable guard storage fails safe.
This is normal GitHub OAuth, not a silent credential/token refresh: GitHub may
still request login/approval if its own session/grant is unavailable.

App & connection gains an authenticated-owner Sign out action. It preserves
unsaved-entry guards, clears the reconnect preference (not spa data), and uses
the existing Worker logout endpoint. Its signed-out return cannot automatically
sign the owner back in. A later validated sign-in enables reconnect again,
including sign-in through a direct URL. Guest and public Pages routes never
attempt owner OAuth, even if an owner marker is present at that origin.

Implementation: `src/owner-reconnect.js`; explicit hooks around the existing
owner session probe; UI setup after the existing form/navigation setup. No
Worker deployment, OAuth/CSRF change, data schema migration, forecasting change
or production-record edit is required.

Tests: pure policy and owner UI regressions, plus Chromium/WebKit simulated OAuth
landing/successful return/failed return/reload, legacy migration, network/403, delayed probe during
draft/empty entry, current valid session and explicit logout. Existing connection
browser tests also seed prior-owner markers on Pages/guest routes to check that
they remain manual/guest-only. Requests are intercepted; no real login or private
repository write is performed. Original synthetic saved records remain exact.
The existing mobile dose checkbox test now uses a real touch tap and asserts
checked state, rather than a mouse-based check that WebKit rejected in mobile
mode. Failure screenshots/hit-test diagnostics are retained; no forced click or
direct checkbox-state mutation bypasses the user interaction.
