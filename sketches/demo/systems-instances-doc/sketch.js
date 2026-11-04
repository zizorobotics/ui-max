// The glossy-lattice-cube recipe (recipes/fourth-wall/glossy-lattice-cube.json) run as pure data: two "instances" systems,
// a curl-combed 16³ lattice of glossy capsules and a sparse layer of hairs, recreating arena-2886122 (op & warp).
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/fourth-wall/glossy-lattice-cube.json', import.meta.url))).json());
