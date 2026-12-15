import type { AstroIntegration } from 'astro';

export const admin: AstroIntegration = {
  name: 'admin',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({ pattern: '/admin', entrypoint: new URL('../src/components/admin/index.astro', import.meta.url) });
    },
  },
};
