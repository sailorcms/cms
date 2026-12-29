/** Counts tries per key in memory, and refuses more than `max` within `windowMs`. */
export function createAttemptLimit(max: number, windowMs: number, maxKeys = 10_000) {
  const tries = new Map<string, { count: number; until: number }>();
  return {
    /** Count a try; false when there have been too many. */
    take(key: string, now = Date.now()): boolean {
      const seen = tries.get(key);
      if (seen && seen.until > now) return ++seen.count <= max;
      if (tries.size >= maxKeys) {
        for (const [old, { until }] of tries) if (until <= now) tries.delete(old);
        if (tries.size >= maxKeys) tries.clear();
      }
      tries.set(key, { count: 1, until: now + windowMs });
      return true;
    },
    clear(key: string): void {
      tries.delete(key);
    }
  };
}
