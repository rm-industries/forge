import { expect, test } from 'vitest';

import { articleContentModel } from '../../config/content-models/articles.ts';
import { sveltiaConfig } from './config.ts';

const articles = sveltiaConfig.collections.find(
  (collection) => collection.name === articleContentModel.name && 'folder' in collection,
);
const fields = articles && 'fields' in articles ? articles.fields : [];

test('derives the article collection from the shared model', () => {
  const expectedNames = [...Object.keys(articleContentModel.fields), 'body'];
  expect(fields).toEqual(expectedNames.map((name) => expect.objectContaining({ name })));
});

test('exposes tags as a default-empty list derived from the article model', () => {
  expect(fields).toContainEqual({
    name: 'tags',
    label: 'Tags',
    after_input: 'Use a few concise topics that help readers understand the article.',
    required: false,
    widget: 'list',
    default: [],
  });
});
