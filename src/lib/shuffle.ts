/**
 * Returns a shallow copy of `items` in uniform random order using the
 * Fisher-Yates shuffle. Does not mutate the input array.
 */
export function shuffle<T>(items: readonly T[]): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Orders `items` according to `orderedKeys`, omitting keys no longer present
 * and appending any new items whose keys are not yet in `orderedKeys`.
 */
export function orderByKeys<T, K>(
  items: readonly T[],
  orderedKeys: readonly K[],
  getKey: (item: T) => K,
): T[] {
  const byKey = new Map<K, T>();
  for (const item of items) {
    byKey.set(getKey(item), item);
  }

  const seen = new Set<K>();
  const result: T[] = [];

  for (const key of orderedKeys) {
    const item = byKey.get(key);
    if (item !== undefined && !seen.has(key)) {
      result.push(item);
      seen.add(key);
    }
  }

  for (const item of items) {
    const key = getKey(item);
    if (!seen.has(key)) {
      result.push(item);
      seen.add(key);
    }
  }

  return result;
}
