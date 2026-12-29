# Automove decisions v23

These are the same 18 positions as [v22](../v22/README.md), in order.
With the clock fixed, six Fast choices, five Normal choices and five Pro
choices changed. On SplitFlankManaRows and ForwardBridgeManaRows all three
modes now open by moving the Angel to `l9,5`. Game 450 illustrates a new
plan in Fast and Normal, starting with the Demon moving toward a pickup.

We used Node.js 26.14.0 and the production build with `performance.now()`
fixed at zero. Each public suggestion left the source FEN unchanged. Preview
and replay agreed, and the candidate and baseline produced the same events
and resulting position when given the suggested input.

The baseline is commit `1d55885d03b2406704723d6a315342776e69a8b3`.
The manifest uses the [comparison runner](../../../scripts/compare-automove.mjs)
bundle format. The [match results](../../../docs/automove-strength.md) measure
playing strength separately from these deterministic choices.
