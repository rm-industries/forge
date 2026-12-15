import { z } from 'astro/zod';

const flag = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

export const deployment = () => {
  const { FORGE_CMS, FORGE_INDEXABLE } = z.object({ FORGE_CMS: flag, FORGE_INDEXABLE: flag }).parse(process.env);
  return { cms: FORGE_CMS, indexable: FORGE_INDEXABLE };
};
