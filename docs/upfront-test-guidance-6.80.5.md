# Upfront testing and balancing guidance — 6.80.5

Previously, an unknown FC state occupied the single visible recommendation slot.
The separate balancing card was collapsed and its TA-only title concealed the
pH-test instruction. A pH model-limit marker also failed the finite-value filter
for independent alerts.

Keep the highest-priority card and all non-deferred sanitizer/balancing cards
upfront. Collapse only other lower-priority suggestions. An unknown-FC card is
explicitly titled “Test FC”; a pH model-limit card is “Test pH and review TA” when
TA also needs attention. First steps stay visible; detailed explanations remain
collapsed. Existing Not now behavior remains per action, while independent
parameter alerts remain visible.

A finite pH model ceiling above the configured upper target now creates an
explicit model-limit/test alert, not an invented exact pH observation or a dose.
Custom targets remain authoritative. High-chlorine interference still defers the
balancing sequence; active aeration still prompts finishing before retesting.
New good readings clear testing/target guidance and restore the quiet all-clear
state. No changes to model equations, measured events, dosing, or sync.

Regressions cover the reported unknown-FC/bounded-pH/TA-79 state, two uncollapsed
actions, adjacent alerts, independent deferral, retest reset, custom limits,
interference/aeration holds, unchanged records and both mobile browser engines.
The old alert-order assertion now checks alerts precede the first upfront card,
rather than requiring the removed Other suggestions wrapper.
