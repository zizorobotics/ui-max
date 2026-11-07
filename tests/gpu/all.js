// Every GPU test module, merged. Each system keeps its tests next to its name:
//   tests.js (kernel), particles.tests.js, fields.tests.js, sdf.tests.js, shading.tests.js, drivers.tests.js, runtime.tests.js, document.tests.js, type.tests.js, looks.tests.js, strokes.tests.js, print.tests.js, paper.tests.js, finish.tests.js, smoke.tests.js, systems.tests.js, fibres.tests.js, plugins.tests.js
// Modules load independently: a module that fails to parse shows up as one failing test instead of
// taking the whole page down (several people edit these files at once).
const modules = ['./tests.js', './particles.tests.js', './fields.tests.js', './sdf.tests.js', './shading.tests.js', './drivers.tests.js', './runtime.tests.js', './document.tests.js', './type.tests.js', './looks.tests.js', './strokes.tests.js', './print.tests.js', './paper.tests.js', './finish.tests.js', './smoke.tests.js', './systems.tests.js', './fibres.tests.js', './plugins.tests.js'];
export const tests = {};
for (const m of modules) {
  try { Object.assign(tests, (await import(m)).tests); }
  catch (err) { tests[`${m.replace('./', '')}: module failed to load`] = async () => { throw err; }; }
}
