import { createAstroCollections } from '@rm-industries/content-model/astro';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';

import { contentModels } from './config/content-models/registry.ts';

export const collections = {
  ...createAstroCollections(contentModels),
  // Required: the services page fails the build when this collection is empty.
  services: defineCollection({
    loader: file('src/data/services.json'),
    schema: z.object({
      title: z.string().min(1),
      summary: z.string().min(1),
      order: z.number().int().positive(),
    }),
  }),
  // Optional: an empty directory is a valid state.
  announcements: defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/announcements' }),
    schema: z.object({ title: z.string().min(1) }),
  }),
};
