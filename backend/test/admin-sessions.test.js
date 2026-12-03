import { beforeEach, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { registerHooks } from "node:module";
import { db, failNext } from "./support/adapters.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.RAZORPAY_KEY_ID = "isolated-test";
process.env.RAZORPAY_KEY_SECRET = randomBytes(32).toString("hex");
process.env.RAZORPAY_WEBHOOK_SECRET = randomBytes(32).toString("hex");
const adapter = new URL("./support/adapters.js", import.meta.url).href;
registerHooks({ resolve(name, context, next) {
  if (name === "razorpay" || name.endsWith("/services/supabase.js"))
    return { url: adapter, shortCircuit: true };
  return next(name, context);
} });
const { createApp } = await import("../src/server.js");
const { issueCheckout } = await import("../src/security/tokens.js");
let server, base;
beforeEach(async () => {
  db.admin_users[0].current_session_id = null;
  failNext.clear();
  server = createApp({ NODE_ENV: "test" }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
afterEach(() => new Promise((resolve) => server.close(resolve)));
const login = (password = "fixture-password") => fetch(base + "/admin/login", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: " Test@Example.Invalid ", password }),
});
async function signIn() {
  const response = await login();
  assert.equal(response.status, 200);
  return (await response.json()).token;
}
const staff = (token, path = "/admin/verify", method = "GET") => fetch(base + path, {
  method, headers: { Authorization: `Bearer ${token}` },
});

test("a second successful sign-in replaces the old admin session; stale logout cannot revoke the new one", async () => {
  const first = await signIn();
  const second = await signIn();
  assert.notEqual(first, second);
  assert.equal((await staff(first, "/orders/admin/all")).status, 401);
  assert.equal((await staff(first, "/admin/logout", "POST")).status, 401);
  assert.equal((await staff(second)).status, 200);
  assert.equal((await staff(second, "/admin/logout", "POST")).status, 204);
  assert.equal((await staff(second, "/enquiries/admin/all")).status, 401);
});

test("two concurrent logins leave exactly one usable session", async () => {
  const tokens = await Promise.all([signIn(), signIn()]);
  const results = await Promise.all(tokens.map((token) => staff(token)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
});

test("failed credentials and unavailable session storage do not evict an active session or issue a token", async () => {
  const current = await signIn();
  assert.equal((await login("incorrect")).status, 401);
  failNext.add("admin_users:start_session");
  const response = await login();
  assert.equal(response.status, 503);
  assert.equal((await response.json()).token, undefined);
  assert.equal((await staff(current)).status, 200);
  failNext.add("admin_users:select");
  assert.equal((await staff(current)).status, 503);
});

test("staff collections reject customer checkout credentials and the logout endpoint requires staff authentication", async () => {
  const token = issueCheckout("fixture-order");
  for (const path of ["/admin/verify", "/orders/admin/all", "/applications/admin/all", "/enquiries/admin/all"]) {
    assert.equal((await staff(token, path)).status, 401);
  }
  assert.equal((await fetch(base + "/admin/logout", { method: "POST" })).status, 401);
});

test("repeated failed sign-ins are rate limited without revealing account or session details", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login("wrong")).status, 401);
  const response = await login("wrong");
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
