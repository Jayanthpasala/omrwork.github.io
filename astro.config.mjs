// Truth website (Astro). Words live in src/content (pages as YAML, help and legal as Markdown); this folder's code
// only lays them out. Static build for Cloudflare Pages; connected pages (shares, /me) come in later phases.
import { defineConfig } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  site: 'https://truth.freefinance.site',

  // about.html, help/sign-in.html ...: the same kind of addresses the old site had, so every old link keeps working.
  build: { format: 'file' },

  trailingSlash: 'never',
  adapter: cloudflare(),
});