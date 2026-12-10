// In-memory stand-in for @netlify/blobs: just the calls the API makes. Counts every storage call.
export const calls = (globalThis.__blobCalls ||= { n: 0 });

const db = (globalThis.__blobDb ||= new Map());
let etag = 0;

const read = (v, type) => {
  if (v === undefined) return null;

  return type === "json" ? JSON.parse(v.d) : v.d;
};

const put = (k, d, o = {}) => {
  if (o.onlyIfNew && db.has(k)) return { modified: false };

  db.set(k, { d, e: String(++etag), m: o.metadata || {} });
  return { modified: true };
};

export function getStore() {
  return {
    async get(k, o = {}) {
      calls.n++;
      return read(db.get(k), o.type);
    },
    async getWithMetadata(k, o = {}) {
      calls.n++;

      const v = db.get(k);

      return v ? { data: read(v, o.type), etag: v.e, metadata: v.m } : null;
    },
    async getMetadata(k) {
      calls.n++;

      const v = db.get(k);

      return v ? { etag: v.e, metadata: v.m } : null;
    },
    async set(k, d, o) {
      calls.n++;
      return put(k, d, o);
    },
    async setJSON(k, d, o) {
      calls.n++;
      return put(k, JSON.stringify(d), o);
    },
    async delete(k) {
      calls.n++;
      db.delete(k);
    },
    async list({ prefix }) {
      calls.n++;
      return { blobs: [...db].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, etag: v.e })) };
    },
  };
}
