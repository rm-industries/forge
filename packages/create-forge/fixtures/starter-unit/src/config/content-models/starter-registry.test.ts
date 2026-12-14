import { expect, test } from 'vitest';

import { articleContentModel } from './articles.ts';
import { publisherContentModel } from './publisher.ts';
import { contentModels } from './registry.ts';

test('registers the article and publisher models', () => {
  expect(contentModels).toEqual([articleContentModel, publisherContentModel]);
  expect(contentModels[0]?.fields.tags).toMatchObject({ kind: 'list', default: [] });
});
