import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

export interface BusMessage { matchId: string; kind: string; payload: any }
export interface Bus {
  readonly instance: string;
  publish(m: BusMessage): void;
  subscribe(fn: (m: BusMessage, from: string) => void): void;
  /** Sliding-window limiter shared by every instance. Returns ms to wait, or 0 when allowed. */
  take(key: string, limit: number, windowMs: number): Promise<number>;
  close(): Promise<void>;
}

/** Counts hits in a sorted set and adds one only if there is room, in a single atomic step. */
const TAKE = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - ARGV[2])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
  return redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]
end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return ''`;

export function openBus(redisUrl: string | null): Bus {
  const instance = randomUUID();
  const handlers: ((m: BusMessage, from: string) => void)[] = [];
  const deliver = (m: BusMessage, from: string) => handlers.forEach((h) => h(m, from));
  const windows = new Map<string, number[]>();
  const sweep = setInterval(() => {
    for (const [k, hits] of windows) if (Date.now() - hits[hits.length - 1] > 15 * 60_000) windows.delete(k);
  }, 60_000);
  sweep.unref();

  const takeLocal = (key: string, limit: number, windowMs: number) => {
    const now = Date.now();
    const hits = (windows.get(key) ?? []).filter((t) => t > now - windowMs);
    if (hits.length >= limit) { windows.set(key, hits); return hits[0] + windowMs - now; }
    hits.push(now);
    windows.set(key, hits);
    return 0;
  };

  if (!redisUrl) {
    return {
      instance,
      publish: (m) => deliver(m, instance),
      subscribe: (fn) => void handlers.push(fn),
      take: async (...a) => takeLocal(...a),
      close: async () => clearInterval(sweep),
    };
  }

  const CHANNEL = 'krikbuzz:events';
  const pub = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  const sub = new Redis(redisUrl, { maxRetriesPerRequest: null });
  for (const r of [pub, sub]) r.on('error', (e: Error) => console.error('Redis:', e.message));
  sub.subscribe(CHANNEL).catch((e: Error) => console.error('Redis subscribe:', e.message));
  sub.on('message', (_: string, raw: string) => {
    const { from, m } = JSON.parse(raw);
    if (from !== instance) deliver(m, from);
  });
  return {
    instance,
    // Local fans are served straight away, so a Redis outage only affects the other instances.
    publish(m) {
      deliver(m, instance);
      pub.publish(CHANNEL, JSON.stringify({ from: instance, m })).catch(() => {});
    },
    subscribe: (fn) => void handlers.push(fn),
    async take(key, limit, windowMs) {
      const now = Date.now();
      try {
        const oldest = await pub.eval(TAKE, 1, `krikbuzz:limit:${key}`, now, windowMs, limit, randomUUID()) as string;
        return oldest ? Math.max(1, Number(oldest) + windowMs - now) : 0;
      } catch {
        return takeLocal(key, limit, windowMs);
      }
    },
    async close() {
      clearInterval(sweep);
      pub.disconnect();
      sub.disconnect();
    },
  };
}
