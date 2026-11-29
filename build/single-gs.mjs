// Rebuilds apps-script-single/Code.gs from the files in apps-script/ (for pasting into ONE Apps Script file).
// Run after changing any file in apps-script/:  npm run gs:single
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = path.join(ROOT, 'apps-script');
const ver = (fs.readFileSync(path.join(dir, '00_Config.gs'), 'utf8').match(/VERSION: '([^']+)'/) || [])[1] || '';
const head = `/**
 * AES · ACRI Editorial System (Google Apps Script) — version ${ver}
 * ONE FILE: paste into Code.gs (replace everything). Manifest: appsscript.json. Run setup() once,
 * set the Script Properties, then run syncJournalsFromRepo() and selfTest().
 */
`;
const files = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();
const body = files.map(f => `// ===== ${f} =====\n` + fs.readFileSync(path.join(dir, f), 'utf8') + '\n').join('');
fs.writeFileSync(path.join(ROOT, 'apps-script-single/Code.gs'), head + '\n' + body);
console.log(`apps-script-single/Code.gs: ${files.length} files, AES ${ver}`);
