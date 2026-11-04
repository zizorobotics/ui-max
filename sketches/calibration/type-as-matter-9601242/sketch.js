import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('piece.json', import.meta.url))).json());
