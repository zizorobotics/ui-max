// 195585-pithoprakta: derived from the recipe "fan-notes" (recipes/score-diagram/fan-notes.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
