# Automove decisions v24

These are the 18 positions from [v23](../v23/README.md) in the same order.
With a fixed clock, 7 Fast choices, 9 Normal choices and 10 Pro choices
changed. All three modes still open Classic with the Angel. On
CenterSpokeManaRows and SplitFlankManaRows all three now start with
the Drainer.

The observations use Node.js 26.14.0 and the production bundle with
`performance.now()` fixed at zero. Each suggestion left the source FEN
unchanged. Both builds agreed on the events and resulting FEN when
playing each suggested input. Preview also agreed with replay.

The [reference builder](../../../scripts/build-automove-references.mjs)
reconstructs the final v23 baseline, including its scoring fixes. The manifest
uses the [comparison runner](../../../scripts/compare-automove.mjs) bundle
format. See the [paired matches](../../../docs/automove-strength.md) for
measurements of playing strength.
