# Compact current values and recent-dose shortcuts · 6.79.0

The owner Test / dose screen keeps the existing guidance plan and alerts. FC,
pH and TA now occupy three compact, touchable tiles. The original rendered value
and measured/calculated/bounded/unsupported distinction are unchanged. Beneath
each is the age of the current fill's supporting sample, with a full Mountain
timestamp available in its title. Strip-derived samples are identified. No
current-fill sample means an explicit missing-test label, not an old-fill date.
Tapping a tile opens that parameter's existing expanded chart without saving or
clearing a draft. All-clear and prioritized next-step logic are unchanged; no
alert is hidden to simplify the display.
While visible, the panel refreshes each minute and on app focus/visibility
return, without rebuilding the entry form. Hidden/guest views, open charts and
a focused guidance control are left alone.

Manual and calculated actual-dose entries offer up to three recent amounts for
the selected product. The last 100 eligible additions are grouped by actual
amount/unit, sorted by frequency then recency. These are history shortcuts, not
recommendations. No default amount is invented if matching history is absent.

Eligibility excludes removed/superseded, historical/reconstructed, future and
invalid-quantity entries. Frozen profiles must match ID, revision, family,
concentration, form and density. Established built-in legacy names can use their
reference profile only when explicit recorded strength/purity does not conflict.
Unversioned custom-product history is not reused without a matching snapshot.
History from earlier fills can seed entry convenience, not chemical advice.

Selecting a shortcut sets both amount and unit, preserving the exact recorded
quantity. It does not convert the number, change the original suggestion or its
frozen calculation snapshot, tick the actual-addition checkbox, record a test or
save an addition. Normal confirmation, validation, final Save and Undo remain.
Switching products removes incompatible shortcuts. Inputs and product snapshots
remain authoritative; no schema migration or production-data edit is required.

Implementation: `src/quick-care-ui.js`, one presentation hook in
`renderActionGuidance`, and initialization after the owner test/dose UI.
Regressions: `tests/ui/right-now-shortcuts.cjs` and real phone/touch checks in
`scripts/check-quick-care-browser.cjs`, alongside all forecast release checks.

Release infrastructure: the previous browser job hit its 15-minute timeout
while installing Ubuntu 26.04 dependencies, so only that job is pinned to
Ubuntu 24.04, an explicit target of the installed Playwright release and an
[available GitHub runner](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
Both browser checks and the existing deployment dependency gate are retained.
