import { getCollection, type CollectionEntry } from 'astro:content';

export type Article = CollectionEntry<'articles'>;

interface ArticleOptions {
  includeDrafts?: boolean;
}

/** Keeps the articles a build should publish, newest first. Pure, so tests can pass known entries. */
export const selectArticles = (
  entries: readonly Article[],
  { includeDrafts = false }: ArticleOptions = {},
): Article[] =>
  entries
    .filter(({ data }) => includeDrafts || !data.draft)
    .sort((left, right) => right.data.publishedAt.getTime() - left.data.publishedAt.getTime());

export const getArticles = async (options: ArticleOptions = {}): Promise<Article[]> =>
  selectArticles(await getCollection('articles'), options);

export const getArticleNeighbors = (id: string, entries: readonly Article[]) => {
  const index = entries.findIndex((entry) => entry.id === id);

  if (index < 0) return {};

  return {
    previous: entries[index + 1],
    next: entries[index - 1],
  };
};
