import { readdir, readFile, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Include generated pages as well as static entry points, leaving fragments alone.
const site = fileURLToPath(new URL('../public-site/', import.meta.url));
const link = '<link rel="manifest" href="/app.webmanifest">\n' +
  '<script defer src="/register-app.js"></script>';

/** Returns the page with the app manifest link and registration script added, or null if it should not change. */
export function injectAppManifest(html) {
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i);
  if (!head || /<link\b[^>]*\brel=["']manifest["']/i.test(head[0])) return null;
  const end = head.index + head[0].length - '</head>'.length;
  return html.slice(0, end) + link + '\n' + html.slice(end);
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  let count = 0;
  for (const file of await readdir(site, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const path = join(site, file);
    const html = await readFile(path, 'utf8');
    const next = injectAppManifest(html);
    if (next === null) continue;
    await writeFile(path, next);
    count++;
  }
  console.log(`Added app manifest to ${count} pages.`);
}
