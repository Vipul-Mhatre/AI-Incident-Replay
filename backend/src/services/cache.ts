import Redis from 'ioredis';
import { config } from '../config';

let client: Redis | null = null;
let disabled = false;

/**
 * Redis is an optimisation, never a dependency. If it is unreachable the API
 * degrades to direct PostgreSQL reads rather than failing.
 */
function getClient(): Redis | null {
  if (disabled) return null;
  if (client) return client;

    try {
    client = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      username: config.redis.username,
      password: config.redis.password,
      lazyConnect: false,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
      enableOfflineQueue: true,
    });

    client.on('error', (err) => {
      if (!disabled) {
        console.warn('Redis unavailable, continuing without cache:', err.message);
        disabled = true;
      }
    });

    return client;
  } catch (err) {
    console.warn('Redis init failed, continuing without cache');
    disabled = true;
    return null;
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const raw = await c.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 300): Promise<void> {
  const c = getClient();
  if (!c) return;
  try {
    await c.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    /* cache write failures are non-fatal */
  }
}

export async function cacheDel(pattern: string): Promise<void> {
  const c = getClient();
  if (!c) return;
  try {
    const keys = await c.keys(pattern);
    if (keys.length > 0) await c.del(...keys);
  } catch {
    /* non-fatal */
  }
}

export async function cacheHealthy(): Promise<boolean> {
  const c = getClient();
  if (!c) return false;
  try {
    await c.ping();
    return true;
  } catch {
    return false;
  }
}

export async function closeCache(): Promise<void> {
  if (client) {
    client.disconnect();
    client = null;
  }
}