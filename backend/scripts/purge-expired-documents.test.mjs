import { test } from "node:test";
import assert from "node:assert/strict";
import { purgeExpiredDocuments } from "./purge-expired-documents.mjs";

const now = "2026-12-02T00:00:00.000Z";
const expired = "2026-12-01T00:00:00.000Z";
const future = "2026-12-03T00:00:00.000Z";

function fixture(failedPath) {
  const rows = {
    order_documents: [
      { id: "old", storage_path: "old/file.pdf", delete_at: expired },
      { id: "new", storage_path: "new/file.pdf", delete_at: future },
    ],
    orders: [
      { id: "legacy", document_path: "legacy/file.pdf", delete_at: expired },
    ],
  };
  const removed = [];
  const storage = {
    from(bucket) {
      assert.equal(bucket, "aa-order-documents");
      return {
        async remove([path]) {
          if (path === failedPath) return { error: new Error("temporary") };
          removed.push(path);
          return { error: null };
        },
      };
    },
  };
  const client = {
    storage,
    from(table) {
      let mode = "read", changes, ceiling, field, take, equals = [];
      const query = {
        select: () => query,
        not(key, op, value) {
          assert.equal(op, "is");
          assert.equal(value, null);
          field = key;
          return query;
        },
        lte(key, value) {
          assert.equal(key, "delete_at");
          ceiling = value;
          return query;
        },
        eq(key, value) { equals.push([key, value]); return query; },
        order: () => query,
        limit(n) { take = n; return query; },
        delete() { mode = "delete"; return query; },
        update(value) { mode = "update"; changes = value; return query; },
        then(resolve) {
          const match = (r) => r.delete_at <= ceiling &&
            (!field || r[field] !== null) &&
            equals.every(([k, v]) => r[k] === v);
          const selected = rows[table].filter(match);
          if (mode === "delete") rows[table] = rows[table].filter((r) => !match(r));
          if (mode === "update") selected.forEach((r) => Object.assign(r, changes));
          return Promise.resolve({ data: selected.slice(0, take), error: null }).then(resolve);
        },
      };
      return query;
    },
  };
  return { client, rows, removed };
}

test("retention dry run never writes", async () => {
  const db = fixture();
  assert.deepEqual(await purgeExpiredDocuments(db.client, { now }),
    { mode: "dry run", candidates: 2, removed: 0, failures: 0 });
  assert.equal(db.rows.order_documents.length, 2);
  assert.deepEqual(db.removed, []);
});

test("retention removes expired files and retains the order and active uploads", async () => {
  const db = fixture();
  const result = await purgeExpiredDocuments(db.client, { now, apply: true });
  assert.equal(result.removed, 2);
  assert.deepEqual(db.removed, ["old/file.pdf", "legacy/file.pdf"]);
  assert.equal(db.rows.order_documents[0].id, "new");
  assert.equal(db.rows.orders[0].document_path, null);
});

test("retention reports storage failures without deleting the retry reference", async () => {
  const db = fixture("old/file.pdf");
  const result = await purgeExpiredDocuments(db.client, { now, apply: true });
  assert.equal(result.failures, 1);
  assert.equal(db.rows.order_documents[0].storage_path, "old/file.pdf");
  assert.deepEqual(db.removed, ["legacy/file.pdf"]);
});
