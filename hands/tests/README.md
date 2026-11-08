# Hands captured to test generalisation (2026-11-07)

Seven handwritten references the system was not built or tuned on, captured with `tools/hand.py capture` as a bot would
(boxes and words read off crops, no per-piece tuning, roughly 20–30 minutes each). Each `<name>.lines.json` is what was
given. These are test results, not library hands: use them only knowing their score.

After the capture fixes (smoothing over grain, colour-aware ink, no part of a letter dropped, rules and arrow lines cut,
size from the line's box with few letters, heavy pens from their edge width), every hand captured again from the same
`.lines.json`, nothing else changed. By eye: the picture's own lines written back, plus one new line, judged 0–100. Check
F: `node tools/hand.mjs check`, before and after both on today's scorer. In brackets: each letter's most typical instance /
the base style at the same measures.

| hand | reference | medium, size | letters | by eye | check F | what still breaks |
|---|---|---|---|---|---|---|
| `disney-chart` | arena-6854185, 1957 chart | pen capitals, cap ~9.6 px | 25 / 133 | 70 → 70 | 0.853 → 0.850 (0.86 / 0.79) | F comes back as an L (FEEDS → LEEDS, FOR → LOR, OF → OL); RE·ISSUES' middle dot a raised dash; V, I, J, K, L, N, the dot and the dash break too (the Disney chart piece removes those nine from a copy of the hand so its base style writes them) |
| `hope-votesheet` | arena-4083595, vote sheet | heavy marker lettering, cap ~57 px | 33 / 94 | 65 → 70 | 0.730 → 0.732 (0.75 / 0.63) | pen now the marker's weight (7.7 → 9.5 px); S still comes back as C in two words (SWAPPERS → CWAPPRRS, MAGS → MAGC), e as R (FiLLRd) |
| `less-is-more-crayon` | arena-2169165, poster | grey wax crayon, Latin + 少 多 | 9 / 22 | 60 → 72 | 0.780 → 0.855 (0.91 / 0.79) | every word reads (the broken o is whole); the copy is a clean line where the crayon is grainy |
| `cage-table` | arena-195582, Cage's table | draftsman capitals, cap ~7.5 px | 20 / 111 | 50 → 50 | 0.920 → 0.893 (0.93 / 0.89) | readable but smudgy at 7 px; "2-3" blots |
| `karpow-pencil` | arena-4083588, letter | soft pencil, joined print | 41 / 229 | 30 → 60 | 0.605 → 0.568 (0.57 / 0.52) | strokes whole and most words read; letter slips ("tost"); solid where the pencil is grainy (`pen.grain` 0.33 is recorded, nothing renders it yet) |
| `xenakis-diatope` | arena-195584, sketch caption | fine pen script, cap ~10 px | 17 / 27 | 10 → 15 | 0.706 → 0.666 (0.62 / 0.68) | one or two instances per letter, traced as fragments: the cap still measures 3.7 px and the copy is blobs |
| `warhol-ballpoint` | arena-1371884, photostat | blue ballpoint on dark grain | 18 / 22 | 0 → 20 | failed → 0.458 (0.43 / 0.39) | captures now (navy ink read by its colour); "To" is right, the signature and date come back as fragments |

Check F fell on three hands that held or improved by eye. F counts centre lines in the right place, whether they are broken or
not, so it cannot tell whether a letter reads; by eye decides. (Reported before the fixes, on the old scorer: 0.85, 0.72, 0.76,
0.92, 0.59, 0.69.)

Region recreations (`sketches/hands-test/`, GPU render, `compare.py --ref` the region's crop), before → after: `disney-top`
0.776 → 0.780 (region 0.525 → 0.542), `cage-column` 0.767 → 0.754 (0.330 → 0.324), `hope-labels` 0.740 → 0.743 (0.317 →
0.310). The taste-rings recipe the system was built on, captured again with the same code: 0.928 → 0.949 (region 0.920 →
0.923; most of the rise is the comparer's colour term).

Tried and left out: taking a line's size from its ink box whenever its letters disagree with it by 2× fixed Xenakis's line
(3.7 → 8.8 px) but doubled lines in four other hands (taste-rings-lower, Disney, Cage, Karpow). The box runs from the
highest letter top to the lowest letter bottom, so one letter that took in a stray throws it. It needs a measure that
ignores strays before it can overrule the letters.

Capture again: `python tools/hand.py capture arena-<id> --lines hands/tests/<name>.lines.json --name <name> --out
hands/tests/<name>.json`; check: `node tools/hand.mjs check hands/tests/<name>.json`.
