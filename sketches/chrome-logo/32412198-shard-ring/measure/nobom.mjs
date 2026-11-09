// strip a UTF-8 byte-order mark from the files named (a PowerShell Set-Content leaves one; JSON.parse refuses it)
import { readFileSync, writeFileSync } from 'node:fs';
const BOM = String.fromCharCode(0xfeff);
for (const f of process.argv.slice(2)) {
  const s = readFileSync(f, 'utf8');
  if (s.startsWith(BOM)) { writeFileSync(f, s.slice(1)); console.log('stripped', f); } else console.log('clean', f);
}
