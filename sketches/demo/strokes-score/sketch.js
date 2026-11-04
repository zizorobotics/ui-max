// strokes-score: derived from the recipe "fan-score" (recipes/score-diagram/fan-score.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
