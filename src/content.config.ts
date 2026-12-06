import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

import { helpCategories } from './data/site';

const section = z.object({
  id: z.string(),
  kicker: z.string().optional(),
  title: z.string(),
  body: z.string().optional(),
  bullets: z.array(z.string()).optional(),
  link: z.object({ text: z.string(), href: z.string() }).optional(),
  /** A screen from the app: src without the ending; -360.webp and -720.webp are served. */
  image: z.object({ src: z.string(), alt: z.string() }).optional(),
  tone: z.enum(['light', 'dark', 'volt']).default('light'),
});

/** Site pages (home, move, eat ...): every word in src/content/pages/<page>.yaml. */
const pages = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    hero: z.object({ kicker: z.string(), title: z.string(), lede: z.string() }),
    sections: z.array(section).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    cta: z.object({ title: z.string(), body: z.string() }).optional(),
  }),
});

/** Help articles: one Markdown file each in src/content/help. */
const help = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/help' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    category: z.enum(helpCategories.map((c) => c.id) as [string, ...string[]]),
    order: z.number().default(100),
    /** For a feature that is switched off in the current app: kept here, not published. */
    hidden: z.boolean().default(false),
  }),
});

/** Terms and other legal pages, in Markdown. */
const legal = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/legal' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    updated: z.string(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { pages, help, legal };
