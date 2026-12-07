// Truth website (Astro). Words live in src/content (pages as YAML, help and legal as Markdown); this folder's code
// only lays them out.
//
// Two builds:
// - default: Cloudflare (Worker + assets), with on-demand product pages (/p/<barcode>).
// - TRUTH_STATIC=1 (scripts/build-static.mjs): plain files for GitHub Pages, where truth.freefinance.site points
//   today. Product links are then shown by the 404 page, as the old site did.
import { defineConfig } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';

const isStatic = process.env.TRUTH_STATIC === '1';

export default defineConfig({
  site: 'https://truth.freefinance.site',

  // about.html, help/sign-in.html ...: the same kind of addresses the old site had, so every old link keeps working.
  build: { format: 'file' },

  trailingSlash: 'never',
  ...(isStatic ? { output: 'static', outDir: './dist-static' } : { adapter: cloudflare() }),
});
