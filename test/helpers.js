import { DatabaseSync } from "node:sqlite";

// Minimal stand-in for a Durable Object's ctx.storage.sql
export function fakeCtx() {
  const db = new DatabaseSync(":memory:");
  return { storage: { sql: { exec(q, ...b) {
    const norm = b.map(v => (v instanceof ArrayBuffer ? new Uint8Array(v) : v));
    if (!norm.length && q.includes(";") && /CREATE/i.test(q)) { db.exec(q); return { toArray: () => [] }; }
    const st = db.prepare(q);
    const rows = /^\s*SELECT/i.test(q) ? st.all(...norm) : (st.run(...norm), []);
    return { toArray: () => rows };
  } } } };
}
