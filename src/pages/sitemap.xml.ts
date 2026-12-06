// sitemap.xml for search engines (robots.txt points here), made from the site's own content at build time, so a new
// page or help article is listed without touching this file. Drafts (such as the terms before review) are left out.
import type { APIRoute } from 'astro';
import { getCollection, getEntry } from 'astro:content';

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? 'https://truth.freefinance.site/').replace(/\/$/, '');
  const pages = await getCollection('pages', (p) => p.id !== 'home');
  const help = await getCollection('help', (e) => !e.data.hidden);
  const terms = await getEntry('legal', 'terms');

  const paths = [
    '/',
    ...pages.map((p) => `/${p.id}`),
    '/help',
    ...help.map((h) => `/help/${h.id}`),
    ...(terms && !terms.data.draft ? ['/terms'] : []),
    // Kept pages from the old site, served as they are.
    '/privacy',
    '/delete-account',
  ];

  const urls = paths.map((p) => `  <url><loc>${base}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
