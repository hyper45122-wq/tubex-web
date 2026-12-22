// node make-dist.mjs  -> ./dist with only the files a host needs (no tests, no dev server). Works on any static host.
import fs from 'node:fs'; import path from 'node:path';
const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const e of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons', 'splash']) fs.cpSync(path.join(root, e), path.join(out, e), { recursive: true });
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, '_headers'), `/sw.js\n  Cache-Control: no-cache\n/manifest.webmanifest\n  Content-Type: application/manifest+json\n/*\n  Strict-Transport-Security: max-age=63072000; includeSubDomains\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`);
console.log('dist ready:', fs.readdirSync(out).join(' '));
