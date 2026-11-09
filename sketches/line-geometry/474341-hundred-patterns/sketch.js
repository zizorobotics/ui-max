// arena-474341 (flat-editorial-1): One Hundred Patterns, a book cover. Every tile's lines are the drawing's own centre
// lines (trace.py: thinned, graphed and pulled to sub-pixel centres, tiles.path) redrawn by one pen of one weight; the
// title and name are glyphs on measured boxes; the white ink is printed on a pebble-grain ultramarine stock (stock.wgsl).
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
