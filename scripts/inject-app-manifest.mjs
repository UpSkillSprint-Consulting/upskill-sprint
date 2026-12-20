import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Include generated pages as well as static entry points, leaving fragments alone.
const site = fileURLToPath(new URL('../public-site/', import.meta.url));
const link = '<link rel="manifest" href="/app.webmanifest">\n' +
  '<script defer src="/register-app.js"></script>';
let count = 0;
for (const file of await readdir(site, { recursive: true })) {
  if (!file.endsWith('.html')) continue;
  const path = join(site, file);
  const html = await readFile(path, 'utf8');
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i);
  if (!head || /<link\b[^>]*\brel=["']manifest["']/i.test(head[0])) continue;
  const end = head.index + head[0].length - '</head>'.length;
  await writeFile(path, html.slice(0, end) + link + '\n' + html.slice(end));
  count++;
}
console.log(`Added app manifest to ${count} pages.`);
