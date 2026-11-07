# Hands

Writers' hands captured from pictures in the collection, for the strokes `text` generator (`"hand": "file:<name>.json"`,
copied next to the piece). Each `<name>.lines.json` is what the hand was captured from: every line's box (page pixels, all of
its ink) and the words written there.

| hand | from | letters | what it is |
|---|---|---|---|
| `taste-rings-lower` | arena-1548651 | 20 (124 instances) | a backslanted felt-pen print hand, tiny x-height, very tall ascenders |
| `taste-rings-caps` | arena-1548651 | 17 (69 instances) | felt-pen capitals (write them with `pick: "typical"`) |
| `chromance-letter` | arena-4083612 | 46 (245 instances) | a fluent European ballpoint hand, partly joined, looped descenders |

Capture one again, or a new one (the reference's original must be in `collection/`):

```
python tools/hand.py find arena-<id> --sheet lines.png
python tools/hand.py capture arena-<id> --lines hands/<name>.lines.json --name <name> --out hands/<name>.json --sheet sheet.png
node tools/hand.mjs check hands/<name>.json --sheet side.png
node tools/hand.mjs specimen hands/<name>.json --out specimen.png --text "any words"
```

`docs/engine-for-bots.md` (Strokes: Handwriting) says how to write with one. `tests/` holds seven hands captured from
references the system was not built on, with how well each came back (clean ink capitals, lettering and crayon work from
~9 px cap and soft pencil reads; a ballpoint signature on a photostat and small script with one or two instances per letter
do not yet).
