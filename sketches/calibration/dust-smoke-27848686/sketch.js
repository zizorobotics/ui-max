// A ball of grey dust torn into smoke (calibration E, arena-27848686): everything lives in piece.json.
import { runDocument } from '../../../lib/engine/document.js';

runDocument(await (await fetch(new URL('piece.json', import.meta.url))).json());
