import { beforeEach, expect, test, vi } from 'vitest';

// Vitest cannot read Astro's build-time content store, so substitute the collection lookup.
const { getCollection } = vi.hoisted(() => ({
  getCollection: vi.fn<(name: 'articles') => Promise<Article[]>>(),
}));

vi.mock('astro:content', () => ({ getCollection }));

import { getArticleNeighbors, getArticles, selectArticles, type Article } from './articles.ts';

const article = (id: string, publishedAt: string, draft = false) =>
  ({ id, collection: 'articles', data: { title: id, publishedAt: new Date(publishedAt), draft } }) as Article;

// Known, nonempty entries: an unexpectedly empty result cannot equal these expectations.
const fixtures = [
  article('calm-start', '2026-03-14'),
  article('future-draft', '2027-01-01', true),
  article('accessible-by-default', '2026-01-30'),
  article('content-travels', '2026-02-21'),
];

const ids = (entries: readonly Article[]) => entries.map(({ id }) => id);

beforeEach(() => {
  getCollection.mockReset();
});

test('selects published articles newest first from known entries', () => {
  expect(ids(selectArticles(fixtures))).toEqual(['calm-start', 'content-travels', 'accessible-by-default']);
});

test('can include drafts in date order', () => {
  expect(ids(selectArticles(fixtures, { includeDrafts: true }))).toEqual([
    'future-draft',
    'calm-start',
    'content-travels',
    'accessible-by-default',
  ]);
});

test('orders articles published on the same date by id, whatever order the loader returns', () => {
  const sameDay = [
    article('b-second', '2026-04-01'),
    article('a-first', '2026-04-01'),
    article('c-third', '2026-04-01'),
  ];

  expect(ids(selectArticles(sameDay))).toEqual(['a-first', 'b-second', 'c-third']);
  expect(ids(selectArticles([...sameDay].reverse()))).toEqual(['a-first', 'b-second', 'c-third']);
});

test('leaves the loaded entries unchanged', () => {
  const loaded = [...fixtures];

  selectArticles(loaded, { includeDrafts: true });

  expect(loaded).toEqual(fixtures);
});

test('reads the articles collection and selects its entries', async () => {
  getCollection.mockResolvedValue(fixtures);

  await expect(getArticles()).resolves.toEqual([fixtures[0], fixtures[3], fixtures[2]]);
  expect(getCollection).toHaveBeenCalledWith('articles');
});

test('passes the draft option through to the selection', async () => {
  getCollection.mockResolvedValue(fixtures);

  expect(ids(await getArticles({ includeDrafts: true }))).toEqual([
    'future-draft',
    'calm-start',
    'content-travels',
    'accessible-by-default',
  ]);
});

test('returns previous and next neighbors without wrapping', () => {
  const entries = [article('newest', '2026-01-01'), article('middle', '2025-01-01'), article('oldest', '2024-01-01')];

  expect(getArticleNeighbors('middle', entries)).toEqual({ previous: entries[2], next: entries[0] });
  expect(getArticleNeighbors('newest', entries)).toEqual({ previous: entries[1], next: undefined });
  expect(getArticleNeighbors('missing', entries)).toEqual({});
});
