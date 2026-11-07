# Hands captured to test generalisation (2026-11-07)

Seven handwritten references the system was not built or tuned on, captured with `tools/hand.py capture` as a bot would
(boxes and words read off crops, no code changes, roughly 20–30 minutes each). Each `<name>.lines.json` is what was given.
These are test results, not library hands: use them only knowing their score.

| hand | reference | medium, size | letters | check F (typical / base style) | by eye | what broke |
|---|---|---|---|---|---|---|
| `disney-chart` | arena-6854185, 1957 chart | pen capitals, cap ~9 px | 25 / 132 | 0.85 (0.87 / 0.79) | 70 | every F lost its arms (they touch arrow lines): FEEDS → LEEDS; the middle dot of RE·ISSUES became a raised dash |
| `hope-votesheet` | arena-4083595, vote sheet | heavy marker lettering, cap ~90 px | 33 / 94 | 0.72 (0.76 / 0.61) | 65 | S came back as C (part of the letter dropped as a speck), SWAPPERS → SWEPPRRS; strokes thinner and letters ~20 % smaller than the marker |
| `less-is-more-crayon` | arena-2169165, poster | grey wax crayon, Latin + 少 多 | 9 / 22 | 0.76 (0.80 / –) | 60 | shapes right (the two Chinese characters too), one broken o (more → mire); a clean thin line where the crayon is wide, grey and grainy |
| `cage-table` | arena-195582, Cage's table | draftsman capitals, cap ~7 px | 20 / 111 | 0.92 (0.94 / 0.89) | 50 | readable but smudgy at 7 px; a box that held the table's rule glued it onto an F (the score's tolerance flatters tiny letters) |
| `karpow-pencil` | arena-4083588, letter | soft pencil, joined print | 41 / 229 | 0.59 (0.60 / 0.51) | 30 | pencil grain breaks every stroke: letters come back as fragments and specks; lines, size and slant are right |
| `xenakis-diatope` | arena-195584, sketch caption | fine pen script, cap ~10 px | 17 / 27 | 0.69 (0.66 / 0.62) | 10 | one or two instances per letter: the cap height was measured at 4 px and the copy is a row of dots |
| `warhol-ballpoint` | arena-1371884, photostat | blue ballpoint on dark grain | – | – | 0 | capture failed: the photostat's grain thresholds as ink (luminance only), so "To Don" is one blot |

Region recreations (`sketches/hands-test/`, GPU render, `compare.py --ref` the region's crop): `disney-top` 0.776 (region
0.525), `cage-column` 0.767 (0.330), `hope-labels` 0.740 (0.317); the taste-rings recipe the system was built on scores 0.928.

Capture again: `python tools/hand.py capture arena-<id> --lines hands/tests/<name>.lines.json --name <name> --out
hands/tests/<name>.json`; check: `node tools/hand.mjs check hands/tests/<name>.json`.
