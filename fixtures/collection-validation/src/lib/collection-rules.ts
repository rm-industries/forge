type OrderedEntry = { id: string; data: { order: number } };

// Whole-collection rule: a schema validates one entry at a time, so it cannot see two
// entries that share an order value.
export const sortByUniqueOrder = <Entry extends OrderedEntry>(collection: string, entries: readonly Entry[]) => {
  const sorted = [...entries].sort((left, right) => left.data.order - right.data.order);
  const duplicates = Map.groupBy(sorted, ({ data }) => data.order)
    .entries()
    .filter(([, group]) => group.length > 1)
    .map(([order, group]) => `duplicate order ${order}: ${group.map(({ id }) => id).join(', ')}`)
    .toArray();
  if (duplicates.length > 0) throw new Error(`Collection "${collection}" has ${duplicates.join('; ')}.`);
  return sorted;
};

// Whole-collection rule for content a page cannot do without. Some loader problems, such as
// a missing source file, are logged without failing the build and leave the collection empty.
export const requireEntries = <Entry>(collection: string, entries: readonly Entry[]) => {
  if (entries.length === 0) {
    throw new Error(
      `Required collection "${collection}" has no entries. Check its source and the loader messages above.`,
    );
  }
  return entries;
};
