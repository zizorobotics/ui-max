// systems-instances-2886122: derived from the recipe "flow-lattice-cube" (recipes/fourth-wall/flow-lattice-cube.json) and
// re-measured as a pure document: F's code piece is now one "instances" system (a curl-combed lattice of short glossy
// capsules).
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
