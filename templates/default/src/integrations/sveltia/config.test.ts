import { expect, test } from 'vitest';

import { contentModels } from '../../config/content-models/registry.ts';
import { sveltiaConfig } from './config.ts';

test('derives CMS collections and fields from every shared model', () => {
  expect(sveltiaConfig.collections.map(({ name }) => name)).toEqual(contentModels.map(({ name }) => name));
  for (const model of contentModels) {
    const collection = sveltiaConfig.collections.find(({ name }) => name === model.name);
    const fields = collection && 'files' in collection ? collection.files[0]?.fields : collection?.fields;
    const expectedNames = [
      ...Object.keys(model.fields),
      ...('body' in model && model.body ? [model.body.name ?? 'body'] : []),
    ];
    expect(fields).toEqual(expectedNames.map((name) => expect.objectContaining({ name })));
  }
});

test('keeps authentication credentials outside the configuration', () => {
  expect(sveltiaConfig.backend.name).toBe('github');
  expect('token' in sveltiaConfig.backend).toBe(false);
  expect(JSON.stringify(sveltiaConfig)).not.toContain('your-token');
});

test('serializes the generated configuration', () => {
  expect(() => JSON.stringify(sveltiaConfig)).not.toThrow();
});

test('lets editors update public publisher contact details', () => {
  expect(sveltiaConfig.collections).toContainEqual(
    expect.objectContaining({
      name: 'publisher',
      files: [
        expect.objectContaining({
          file: 'src/content/publisher.json',
          fields: expect.arrayContaining([expect.objectContaining({ name: 'telephone', required: false })]),
        }),
      ],
    }),
  );
});
