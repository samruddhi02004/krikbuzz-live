/* Builds the web app for a host of its own, such as Vercel, where the server lives at another address. */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const url = process.env.EXPO_PUBLIC_API_URL?.trim() ?? '';
if (!/^https:\/\/[^/\s]+\/?$/.test(url)) {
  console.error(`\nSet EXPO_PUBLIC_API_URL to the server's address, such as https://krikbuzz-live.onrender.com, then deploy again. Got "${url}".\n`);
  process.exit(1);
}
const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist');
rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist', '--clear'], { cwd: root, stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_API_URL: url } });

// Fonts and icons are exported under assets/node_modules, a folder name that hosts and upload tools often leave out.
renameSync(join(out, 'assets/node_modules'), join(out, 'assets/vendor'));
const js = join(out, '_expo/static/js/web');
for (const file of readdirSync(js).filter((f) => f.endsWith('.js'))) {
  writeFileSync(join(js, file), readFileSync(join(js, file), 'utf8').replaceAll('/assets/node_modules/', '/assets/vendor/'));
}
