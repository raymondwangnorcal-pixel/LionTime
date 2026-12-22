/**
 * A small in-memory stand-in for the Upstash client, covering the commands
 * lib/rides-store.js uses. Like Upstash, it hands JSON text back already parsed.
 * Expiry follows the injected clock, so tests can move time forward.
 */
export function createMemoryRedis(now = () => Date.now()) {
  const values = new Map();
  const expiries = new Map();
  let commands = 0;

  const revive = (value) => {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return value; }
  };
  const alive = (key) => {
    const at = expiries.get(key);
    if (at !== undefined && at <= now()) { values.delete(key); expiries.delete(key); }
    return values.has(key);
  };
  const hash = (key) => {
    if (!alive(key)) values.set(key, new Map());
    return values.get(key);
  };

  const api = {
    async get(key) { commands++; return alive(key) ? revive(values.get(key)) : null; },
    async set(key, value, options = {}) {
      commands++;
      if (options.nx && alive(key)) return null;
      values.set(key, typeof value === 'string' ? value : JSON.stringify(value));
      if (options.ex) expiries.set(key, now() + options.ex * 1000); else expiries.delete(key);
      return 'OK';
    },
    async del(...keys) { commands++; let n = 0; for (const key of keys) { if (alive(key)) n++; values.delete(key); expiries.delete(key); } return n; },
    async incr(key) { commands++; const next = (alive(key) ? Number(values.get(key)) : 0) + 1; values.set(key, String(next)); return next; },
    async decr(key) { commands++; const next = (alive(key) ? Number(values.get(key)) : 0) - 1; values.set(key, String(next)); return next; },
    async expire(key, seconds, option) {
      commands++;
      if (!alive(key)) return 0;
      const current = expiries.get(key);
      const next = now() + seconds * 1000;
      if (option === 'NX' && current !== undefined) return 0;
      if (option === 'GT' && (current === undefined || next <= current)) return 0;
      expiries.set(key, next);
      return 1;
    },
    async hget(key, field) { commands++; return alive(key) && values.get(key).has(field) ? revive(values.get(key).get(field)) : null; },
    async hset(key, fields) {
      commands++;
      const target = hash(key);
      for (const [field, value] of Object.entries(fields)) target.set(field, typeof value === 'string' ? value : JSON.stringify(value));
      return Object.keys(fields).length;
    },
    async hdel(key, ...fields) { commands++; if (!alive(key)) return 0; let n = 0; for (const field of fields) if (values.get(key).delete(field)) n++; return n; },
    async hgetall(key) {
      commands++;
      if (!alive(key) || values.get(key).size === 0) return null;
      return Object.fromEntries([...values.get(key)].map(([field, value]) => [field, revive(value)]));
    },
    pipeline() {
      const queued = [];
      const chain = {};
      for (const name of ['set', 'hset', 'hdel', 'expire', 'del']) {
        chain[name] = (...args) => { queued.push(() => api[name](...args)); return chain; };
      }
      chain.exec = async () => { const out = []; for (const run of queued) out.push(await run()); return out; };
      return chain;
    },
    /* Test-only helpers */
    keys() { return [...values.keys()].filter(alive); },
    dump() { return JSON.stringify([...values].filter(([key]) => alive(key)).map(([key, value]) => [key, value instanceof Map ? [...value] : value])); },
    commandCount() { return commands; },
  };
  return api;
}
