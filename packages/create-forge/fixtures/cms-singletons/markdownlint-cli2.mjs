import rule, { frontmatterOrderFromModel } from '@rm-industries/markdownlint-frontmatter';

import markdownRules from './.markdownlint-rules.json' with { type: 'json' };
import { articleContentModel } from './src/config/content-models/articles.ts';
import { pagesModel } from './src/config/content-models/pages.ts';

export default {
  customRules: [rule],
  config: { ...markdownRules, 'forge/frontmatter-order': false },
  overrides: [
    {
      filter: ['src/content/articles/**/*.md'],
      config: { 'forge/frontmatter-order': frontmatterOrderFromModel(articleContentModel) },
      combine: 'merge',
    },
    ...pagesModel.files.map((file) => ({
      filter: [file.path],
      config: { 'forge/frontmatter-order': frontmatterOrderFromModel(file) },
      combine: 'merge',
    })),
  ],
};
