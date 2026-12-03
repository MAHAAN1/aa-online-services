import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHmac, randomBytes } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import {
  db,
  failNext,
  objects,
  remoteOrders,
  remotePayments,
} from "./support/adapters.js";
import { signedLifetime } from "../src/security/uploads.js";
import { trustedSource } from "../src/security/official-sources.js";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.RAZORPAY_KEY_ID = "isolated-test";
process.env.RAZORPAY_KEY_SECRET = randomBytes(32).toString("hex");
process.env.RAZORPAY_WEBHOOK_SECRET = randomBytes(32).toString("hex");
process.env.APPLICATION_TARIFFS_JSON = JSON.stringify([
  {
    type: "job",
    name: "Approved Test",
    number: "TEST",
    government_paise: 2500,
    service_paise: 10000,
    expires_at: "2099-01-01T00:00:00Z",
  },
]);
const adapter = new URL("./support/adapters.js", import.meta.url).href;
registerHooks({
  resolve(name, ctx, resolveNext) {
    if (name === "razorpay" || name.endsWith("/services/supabase.js"))
      return { url: adapter, shortCircuit: true };
    return resolveNext(name, ctx);
  },
});
const { createApp } = await import("../src/server.js");
const { issueCheckout } = await import("../src/security/tokens.js");
let server, url, pdf, checkout, order, payment, appOrder, appToken, captured;
const origin = "https://qa.example.invalid";
before(async () => {
  const app = createApp({ NODE_ENV: "test", FRONTEND_URL: origin });
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  url = "http://127.0.0.1:" + server.address().port + "/api";
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  pdf = await doc.save();
});
after(() => new Promise((r) => server.close(r)));
async function api(path, options = {}, status = 200) {
  const r = await fetch(url + path, options);
  const body = await r.json();
  assert.equal(r.status, status, JSON.stringify(body));
  return body;
}
const json = (body, token) => ({
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(token ? { Authorization: "Bearer " + token } : {}),
  },
  body: JSON.stringify(body),
});
function form(files = true) {
  const f = new FormData();
  f.set("customer_name", "Test Customer");
  f.set("phone", "0000000000");
  if (files)
    f.set(
      "documents",
      new Blob([pdf], { type: "application/pdf" }),
      "test.pdf",
    );
  return f;
}
const sign = (secret, input) =>
  createHmac("sha256", secret).update(input).digest("hex");
function webhook(p, event) {
  const body = JSON.stringify(
    { event, payload: { payment: { entity: p } } },
    null,
    2,
  );
  return {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "x-razorpay-signature": sign(process.env.RAZORPAY_WEBHOOK_SECRET, body),
    },
  };
}
test("health, origin checks and private caching", async () => {
  const h = await fetch(url + "/health", { headers: { origin } });
  assert.equal(h.status, 200);
  assert.equal(h.headers.get("access-control-allow-origin"), origin);
  assert.equal(h.headers.get("cache-control"), "no-store");
  await api(
    "/health",
    { headers: { origin: "https://unlisted.example.invalid" } },
    403,
  );
  assert.throws(() => createApp({ NODE_ENV: "production", FRONTEND_URL: "" }));
});
test("all staff collections deny unauthenticated requests", async () => {
  for (const path of [
    "/orders/admin/all",
    "/enquiries/admin/all",
    "/applications/admin/all",
    "/admin/verify",
  ])
    await api(path, {}, 401);
});
test("active staff can log in; disabling that staff immediately revokes their session", async () => {
  await api(
    "/admin/login",
    json({ email: "test@example.invalid", password: "incorrect" }),
    401,
  );
  const { token } = await api(
    "/admin/login",
    json({ email: "test@example.invalid", password: "fixture-password" }),
  );
  const auth = { headers: { Authorization: "Bearer " + token } };
  assert.equal((await api("/admin/verify", auth)).admin.id, "admin-test");
  assert.ok(Array.isArray((await api("/orders/admin/all", auth)).orders));
  db.admin_users[0].active = false;
  try {
    await api("/orders/admin/all", auth, 403);
  } finally {
    db.admin_users[0].active = true;
  }
});
test("documents and customer details required; files must be supported images or PDF", async () => {
  await api("/orders/create", { method: "POST", body: form(false) }, 400);
  const f = form(false);
  f.set("documents", new Blob(["notes"], { type: "text/plain" }), "notes.txt");
  await api("/orders/create", { method: "POST", body: f }, 400);
});
test("Xerox PDF page count, copies, pending amount and scoped receipt", async () => {
  const f = form();
  f.set(
    "document_options",
    JSON.stringify([
      { copies: 2, service_type: "xerox", color_mode: "bw", sides: "single" },
    ]),
  );
  const b = await api("/orders/create", { method: "POST", body: f }, 201);
  order = b.order;
  checkout = b.checkout_token;
  assert.ok(checkout);
  assert.equal(order.payment_status, "pending");
  assert.equal(order.amount, 16);
  assert.equal(b.documents[0].pages, 2);
  assert.equal(b.documents[0].service_type, "xerox");
  assert.ok(objects.size);
  assert.equal(order.document_path, undefined);
  assert.equal(b.documents[0].storage_path, undefined);
});
test("checkout requires its own order-scoped session; retry reuses existing provider order", async () => {
  await api("/payments/create", json({ order_id: order.id }), 401);
  await api(
    "/payments/create",
    json({ order_id: order.id }, issueCheckout("another-order")),
    403,
  );
  payment = (
    await api("/payments/create", json({ order_id: order.id }, checkout), 201)
  ).payment;
  assert.equal(payment.amount, 1600);
  assert.equal(remoteOrders.size, 1);
  const retry = await api(
    "/payments/create",
    json({ order_id: order.id }, checkout),
    201,
  );
  assert.equal(retry.payment.razorpay_order_id, payment.razorpay_order_id);
  assert.equal(remoteOrders.size, 1);
});
test("cash capture is required for a paid receipt, and re-delivery is idempotent", async () => {
  captured = {
    id: "pay_test_xerox",
    order_id: payment.razorpay_order_id,
    amount: 1600,
    currency: "INR",
    status: "authorized",
  };
  remotePayments.set(captured.id, captured);
  const v = {
    order_id: order.id,
    razorpay_payment_id: captured.id,
    razorpay_order_id: captured.order_id,
    razorpay_signature: sign(
      process.env.RAZORPAY_KEY_SECRET,
      captured.order_id + "|" + captured.id,
    ),
  };
  const pending = await api("/payments/verify", json(v, checkout), 202);
  assert.equal(pending.status, "pending");
  captured.status = "captured";
  const r = await api("/payments/verify", json(v, checkout));
  assert.equal(r.order.payment_status, "paid");
  const again = await api("/payments/verify", json(v, checkout));
  assert.equal(again.payment_id, captured.id);
  const track = await api(
    "/orders/track?" +
      new URLSearchParams({
        order_number: order.order_number,
        phone: "0000000000",
      }),
  );
  assert.equal(track.order.payment_status, "paid");
  assert.equal(track.order.paid_amount, 16);
  for (const k of [
    "id",
    "phone",
    "document_path",
    "customer_name",
    "razorpay_payment_id",
  ])
    assert.equal(track.order[k], undefined);
  await api(
    "/orders/track?" +
      new URLSearchParams({
        order_number: order.order_number,
        phone: "0000000001",
      }),
    {},
    404,
  );
});
test("registered/active tariff gates application uploads and service pricing", async () => {
  await api(
    "/applications/quote?application_type=job&application_name=Unavailable",
    {},
    409,
  );
  const getQuote = await api(
    "/applications/quote?application_type=job&application_name=Approved%20Test&notification_number=TEST",
  );
  assert.equal(getQuote.pricing.total_amount, 125);
  const f = form();
  f.set("application_name", "Approved Test");
  f.set("application_type", "job");
  f.set("notification_number", "TEST");
  f.set("government_fee", "25");
  f.set("service_fee", "100");
  const b = await api("/applications/create", { method: "POST", body: f }, 201);
  assert.equal(b.pricing.total_amount, 125);
  appOrder = b.order;
  appToken = b.checkout_token;
  assert.ok(appToken);
  assert.equal(b.order.document_path, undefined);
  const tracked = await api(
    "/applications/track?" +
      new URLSearchParams({
        order_number: appOrder.order_number,
        phone: "0000000000",
      }),
  );
  assert.equal(tracked.application.customer_details, undefined);
  assert.equal(tracked.order.id, undefined);
});
test("shared payment route and exact-body signed webhooks: captures settle once, late failures do not regress", async () => {
  const pay = (
    await api(
      "/payments/create",
      json({ order_id: appOrder.id }, appToken),
      201,
    )
  ).payment;
  const p = {
    id: "pay_test_application",
    order_id: pay.razorpay_order_id,
    currency: "INR",
    amount: 12500,
    status: "captured",
  };
  await api(
    "/payments/webhook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    },
    400,
  );
  await api("/payments/webhook", webhook(p, "payment.captured"));
  await api("/payments/webhook", webhook(p, "payment.captured"));
  await api(
    "/payments/webhook",
    webhook(
      { ...p, id: "another-attempt", status: "failed" },
      "payment.failed",
    ),
  );
  const row = db.orders.find((r) => r.id === appOrder.id);
  assert.equal(row.payment_status, "paid");
  assert.equal(row.paid_amount, 125);
  assert.equal(row.razorpay_payment_id, p.id);
});
test("normal enquiry submission and scoped tracking", async () => {
  const e = await api(
    "/enquiries",
    json({
      customer_name: "Test",
      phone: "0000000000",
      category: "Print",
      subject: "Sample question",
      message: "Is colour available?",
    }),
    201,
  );
  const found = await api(
    "/enquiries/track?" +
      new URLSearchParams({
        enquiry_number: e.enquiry.enquiry_number,
        phone: "0000000000",
      }),
  );
  assert.equal(found.enquiry.subject, "Sample question");
  assert.equal(found.enquiry.phone, undefined);
  assert.equal(found.enquiry.email, undefined);
});
test("staff document access expires at its storage deadline", async () => {
  const d = db.order_documents[0];
  d.delete_at = new Date(Date.now() - 1).toISOString();
  const { token } = await api(
    "/admin/login",
    json({ email: "test@example.invalid", password: "fixture-password" }),
  );
  const auth = { headers: { Authorization: "Bearer " + token } };
  await api("/orders/admin/document/" + d.id, auth, 410);
  await api("/orders/admin/" + d.order_id + "/document", auth, 410);
  assert.equal(
    signedLifetime({ delete_at: new Date(45000).toISOString() }, 0),
    45,
  );
  assert.equal(signedLifetime({ created_at: "unavailable" }), 0);
});
test("a failed document insert rolls back this request's pending order and upload", async () => {
  const countOrders = db.orders.length,
    countObjects = objects.size;
  failNext.add("order_documents:insert");
  const f = form();
  f.set(
    "document_options",
    JSON.stringify([
      { copies: 1, service_type: "xerox", color_mode: "bw", sides: "single" },
    ]),
  );
  const r = await api("/orders/create", { method: "POST", body: f }, 500);
  assert.equal(r.message, "Unable to create order.");
  assert.equal(db.orders.length, countOrders);
  assert.equal(objects.size, countObjects);
});
test("unapproved or changed application quotes cannot create payment records", async () => {
  const countOrders = db.orders.length,
    countObjects = objects.size;
  const f = form();
  f.set("application_name", "Approved Test");
  f.set("application_type", "job");
  f.set("notification_number", "TEST");
  f.set("government_fee", "25");
  f.set("service_fee", "95");
  await api("/applications/create", { method: "POST", body: f }, 409);
  assert.equal(db.orders.length, countOrders);
  assert.equal(objects.size, countObjects);
});
test("opportunities use only HTTPS official origins", () => {
  assert.ok(trustedSource("https://ssc.gov.in/"));
  assert.equal(trustedSource("https://example.invalid/"), null);
  assert.equal(trustedSource("http://ssc.gov.in/"), null);
});
