import { getEntry } from 'astro:content';

export const getPublisherDetails = async () => {
  const details = (await getEntry('publisher', 'publisher'))?.data ?? {};
  return Object.fromEntries(
    Object.entries(details).filter(([, value]) =>
      Array.isArray(value) ? value.length : typeof value === 'string' && value.trim(),
    ),
  );
};
