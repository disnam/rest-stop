// A small localStorage cache so repeating a search is instant. Fails quietly if storage is full or blocked.
const TTL_MS = 7 * 24 * 3600 * 1000;
const PREFIX = 'rs:';

export function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const { t, v } = JSON.parse(raw) as { t: number; v: T };
    if (Date.now() - t > TTL_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

export function cacheSet(key: string, v: unknown): void {
  const write = () => localStorage.setItem(PREFIX + key, JSON.stringify({ t: Date.now(), v }));
  try {
    write();
  } catch {
    // Storage full: drop our older entries and try once more.
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
      write();
    } catch { /* give up quietly */ }
  }
}
