// A dark orb bleeding on photographic paper (calibration E, arena-2122734): everything lives in piece.json.
import { runDocument } from '../../../lib/engine/document.js';

runDocument(await (await fetch(new URL('piece.json', import.meta.url))).json());
