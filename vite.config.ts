import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// shown in Settings and written to version.json for the update check
const git = (cmd: string) => { try { return execSync('git ' + cmd).toString().trim(); } catch { return ''; } };
const build = { version: JSON.parse(readFileSync('package.json', 'utf8')).version, date: git('log -1 --format=%cs'), commit: git('rev-parse --short HEAD') };

export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(build) }, plugins: [
  { name: 'plain-tags', enforce: 'post', transformIndexHtml: h => h.replace(/ crossorigin/g, '') },
  { name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) }); } },
] });
