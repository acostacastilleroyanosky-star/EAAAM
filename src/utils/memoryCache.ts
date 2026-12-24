interface CacheItem<T> {
  value: T;
  expiresAt: number;
}

/**
 * Caché en memoria de corta duración para datos no sensibles (roles, configuración pública).
 * Nunca almacenar contraseñas, hashes ni tokens de autenticación en caché o localStorage.
 */
class ClientMemoryCache {
  private readonly store = new Map<string, CacheItem<unknown>>();
  private readonly maxItems = 60;

  get<T>(key: string): T | null {
    const item = this.store.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return item.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (this.store.size >= this.maxItems && !this.store.has(key)) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) {
        this.store.delete(oldest);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + Math.max(1_000, ttlMs),
    });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  clearAll(): void {
    this.store.clear();
  }
}

export const clientMemoryCache = new ClientMemoryCache();
