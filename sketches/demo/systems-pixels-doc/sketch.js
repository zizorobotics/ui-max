// The house-props recipe (recipes/pixel-1bit/house-props-doc.json) run as pure data: one "pixels" system holds the
// Kronbits sheet (arena-4351144), the house on its 3 px grid with the roofs as running-bond rules and the porch as a
// half and its mirror, the props on their own 4 px grids. It must render the reference pixel for pixel.
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/pixel-1bit/house-props-doc.json', import.meta.url))).json());
