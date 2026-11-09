// 2185654-slat-currents: 1000 slats as one strokes system with per-path rotate and scale formulas; "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
