// 35125526-stamp-tube: a document piece (piece.json, written by build.py); the tube is the system/stamp plugin.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
