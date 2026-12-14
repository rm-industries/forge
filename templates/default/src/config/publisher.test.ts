import { expect, test, vi } from 'vitest';

import { getPublisherDetails } from './publisher.ts';

const { getEntry } = vi.hoisted(() => ({
  getEntry: vi.fn<() => Promise<{ data: { telephone: string; areaServed?: string[] } } | undefined>>(),
}));

vi.mock('astro:content', () => ({ getEntry }));

test('uses the current publisher entry and leaves config defaults intact when absent', async () => {
  getEntry.mockResolvedValueOnce({ data: { telephone: '+1 212 555 0100' } });
  await expect(getPublisherDetails()).resolves.toEqual({ telephone: '+1 212 555 0100' });
  await expect(getPublisherDetails()).resolves.toEqual({});
});

test('blank CMS fields do not override configured details', async () => {
  getEntry.mockResolvedValueOnce({ data: { telephone: '  ', areaServed: [] } });
  await expect(getPublisherDetails()).resolves.toEqual({});
});
