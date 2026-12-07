// Builds the site as plain files for GitHub Pages (truth.freefinance.site points there): node scripts/build-static.mjs
// Output: dist-static/. The on-demand product page (src/pages/p) can't be a plain file, so it is set aside during the
// build and the 404 page shows product links instead.
import { cpSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const pDir = join(root, 'src', 'pages', 'p');
const aside = join(mkdtempSync(join(tmpdir(), 'truth-site-')), 'p');
const out = join(root, 'dist-static');

renameSync(pDir, aside);
try {
  rmSync(out, { recursive: true, force: true });
  execSync('npx astro build', { cwd: root, stdio: 'inherit', env: { ...process.env, TRUTH_STATIC: '1' } });
} finally {
  renameSync(aside, pDir);
}

// GitHub Pages: /help with both help.html and a help/ folder would look for help/index.html, so add one wherever a
// page and a folder share a name.
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      const page = full + '.html';
      if (existsSync(page) && !existsSync(join(full, 'index.html'))) cpSync(page, join(full, 'index.html'));
      walk(full);
    }
  }
}
walk(out);

// Cloudflare-only header rules mean nothing on GitHub Pages.
rmSync(join(out, '_headers'), { force: true });
rmSync(join(out, '.assetsignore'), { force: true });
// Keep .well-known (dot folders) and the custom domain.
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(join(out, 'CNAME'), 'truth.freefinance.site\n');
console.log('Static site ready in dist-static/');
