# Visible sign-in and bounded startup · 6.80.1

The status badge previously doubled as an inconspicuous sign-in link and was
selected using its displayed text. The owner now sees explicit Sign in with
GitHub text whenever no session is loaded on the secure Worker, including while
the initial session request is pending. Authenticated users keep the existing
App & connection link. Guest routes never offer owner OAuth.

On the public GitHub Pages address, the action reads Open secure app and opens
the fixed Worker URL in a new tab with noopener/noreferrer. Its title explains
that records saved only on the old address remain there. No data migration,
deletion or cross-origin credential forwarding is performed. Existing unsaved
entry guards apply to the action; the badge and legacy owner sign-in link retain
their safeguards.

The initial `/api/me` lookup reuses the existing 20-second abortable request
helper. Timeout/unauthorized replies recover to local-only/sign-in. Owner session
replies require nonempty user and CSRF strings; malformed/empty replies cannot
hide the sign-in action or claim a connected owner. Guest-role routing and OAuth
handling are otherwise unchanged. No Worker deployment or secrets change.

Regression: `tests/connection-startup.test.cjs`, `tests/sign-in-link.test.cjs`,
and Chromium/WebKit signed-out/pending/Pages/guest cases in
`scripts/check-connection-browser.cjs`. Saved persistent owner data, pending
form values, no external OAuth navigation/writes, and touch targets are checked.
Forecasting and stored event quantities/IDs are unchanged.
