import { expect, test } from 'vitest';

import { requireEntries, sortByUniqueOrder } from './collection-rules.ts';

const entry = (id: string, order: number) => ({ id, data: { order } });

test('sorts entries by their order field', () => {
  expect(
    sortByUniqueOrder('services', [entry('third', 3), entry('first', 1), entry('second', 2)]).map(({ id }) => id),
  ).toEqual(['first', 'second', 'third']);
});

test('names the collection, order value and entries that share an order', () => {
  expect(() =>
    sortByUniqueOrder('services', [entry('audit', 2), entry('workshop', 1), entry('launch', 2), entry('review', 1)]),
  ).toThrow('Collection "services" has duplicate order 1: workshop, review; duplicate order 2: audit, launch.');
});

test('returns the entries of a required collection that has content', () => {
  const entries = [entry('workshop', 1)];
  expect(requireEntries('services', entries)).toBe(entries);
});

test('names a required collection that has no entries', () => {
  expect(() => requireEntries('services', [])).toThrow('Required collection "services" has no entries.');
});
