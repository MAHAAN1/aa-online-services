// In-memory transport doubles for contract tests. Never imported from src.
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
export const db = {
  orders: [],
  order_documents: [],
  admin_users: [
    {
      id: "admin-test",
      name: "Fixture",
      email: "test@example.invalid",
      email_key: "test@example.invalid",
      current_session_id: null,
      active: true,
      password_hash: bcrypt.hashSync("fixture-password", 4),
    },
  ],
  service_applications: [],
  enquiries: [],
  services: [],
};
export const failNext = new Set();
export const objects = new Map(),
  remoteOrders = new Map(),
  remotePayments = new Map();
export const supabase = {
  storage: {
    from: () => ({
      upload: async (path, buffer) => {
        objects.set(path, buffer);
        return { error: null };
      },
      remove: async (paths) => {
        paths.forEach((p) => objects.delete(p));
        return { error: null };
      },
      createSignedUrl: async (path, seconds) => ({
        data: { signedUrl: "https://storage.example.invalid/test" },
        error: null,
      }),
    }),
  },
  async rpc(name, args) {
    if (name !== "start_admin_session") throw Error("Unexpected test RPC: " + name);
    if (failNext.delete("admin_users:start_session"))
      return { data: null, error: { code: "TEST_UNAVAILABLE" } };
    const row = db.admin_users.find((user) => user.id === args.p_admin_id && user.active &&
      user.email_key === args.p_email_key && user.password_hash === args.p_password_hash);
    if (row) row.current_session_id = args.p_session_id;
    return { data: Boolean(row), error: null };
  },
  from(table) {
    if (!Object.hasOwn(db, table))
      throw Error("Unexpected test table: " + table);
    let filters = [],
      op = "select",
      values,
      cols = "*",
      max = 1000,
      ascending;
    const apply = () => {
      if (failNext.delete(table + ":" + op))
        return { data: null, error: { code: "TEST_UNAVAILABLE" } };
      let rows = db[table].filter((r) => filters.every((f) => f(r)));
      if (op === "insert") {
        rows = [values].flat().map((v) => ({
          id: randomUUID(),
          created_at: new Date().toISOString(),
          ...(table === "orders"
            ? { razorpay_order_id: null, razorpay_payment_id: null }
            : {}),
          ...v,
        }));
        db[table].push(...rows);
      } else if (op === "update") rows.forEach((r) => Object.assign(r, values));
      else if (op === "delete")
        db[table] = db[table].filter((r) => !rows.includes(r));
      if (ascending !== undefined)
        rows = rows.toSorted(
          (a, b) =>
            (ascending ? 1 : -1) *
            String(a.created_at).localeCompare(String(b.created_at)),
        );
      const keys =
        cols === "*"
          ? null
          : cols
              .split(",")
              .map((f) => f.trim())
              .filter(Boolean);
      return {
        data: rows
          .slice(0, max)
          .map((r) =>
            keys
              ? Object.fromEntries(
                  keys.filter((k) => Object.hasOwn(r, k)).map((k) => [k, r[k]]),
                )
              : { ...r },
          ),
        error: null,
      };
    };
    const q = {
      insert(x) {
        op = "insert";
        values = x;
        return q;
      },
      update(x) {
        op = "update";
        values = x;
        return q;
      },
      delete() {
        op = "delete";
        return q;
      },
      select(x = "*") {
        cols = x;
        return q;
      },
      eq(k, v) {
        filters.push((r) => r[k] === v);
        return q;
      },
      is(k, v) {
        return q.eq(k, v);
      },
      neq(k, v) {
        filters.push((r) => r[k] !== v);
        return q;
      },
      limit(n) {
        max = n;
        return q;
      },
      order(_k, opts) {
        ascending = opts.ascending;
        return q;
      },
      async single() {
        const r = apply();
        if (r.data.length !== 1) throw Error("Expected one row");
        return { data: r.data[0], error: null };
      },
      async maybeSingle() {
        const r = apply();
        if (r.data.length > 1) throw Error("Ambiguous rows");
        return { data: r.data[0] ?? null, error: null };
      },
      then(ok, fail) {
        return Promise.resolve().then(apply).then(ok, fail);
      },
    };
    return q;
  },
};
export default class FakeGateway {
  orders = {
    create: async (data) => {
      const r = { id: "order_" + randomUUID(), ...data };
      remoteOrders.set(r.id, r);
      return r;
    },
    fetch: async (id) => remoteOrders.get(id),
  };
  payments = { fetch: async (id) => remotePayments.get(id) };
}
