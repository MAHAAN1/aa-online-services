import { test as base, expect } from "@playwright/test";
import { Buffer } from "node:buffer";

// Entirely synthetic. Browser API mocks test the released frontend contract;
// they intentionally do not claim database persistence or real gateway capture.
export const reference = "AA-20261202-FA12BE";
export const phone = "0000000000";
export const name = "Synthetic print test";
const appOrigin = "http://127.0.0.1:4397";
const apiOrigin = "https://aa-fixture.invalid";
const fakeOrder = {
  id: "00000000-0000-4000-8000-000000000123",
  order_number: reference,
  customer_name: name,
  phone,
  service: "B&W Xerox",
  amount: 5,
  status: "received",
  payment_status: "pending",
  copies: 1,
  created_at: "2026-12-02T10:00:00Z",
};
const token = "local-ephemeral-order-token";
const gatewayId = "order_fixture";
const paymentId = "pay_fixture";

export function onePagePdf() {
  const objects = [
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources <<>> /Contents 4 0 R>>",
    "<</Length 0>>\nstream\n\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 5\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
    .join("")}trailer\n<</Size 5 /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return {
    name: "fixture-one-page.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdf),
  };
}

const gatewayScript = `
window.Razorpay = class LocalCheckout {
  constructor(opts) { this.opts = opts; }
  on() {}
  open() {
    const pay = document.createElement('button');
    pay.textContent = 'Complete simulated checkout';
    pay.id = 'qa-gateway-button';
    pay.style.cssText = 'position:fixed;top:50%;left:10%;z-index:2147483647;background:white;color:black;padding:1em';
    const dismiss = document.createElement('button');
    dismiss.textContent = 'Dismiss simulated checkout';
    dismiss.style.cssText = 'position:fixed;top:65%;left:10%;z-index:2147483647;background:white;color:black;padding:1em';
    dismiss.onclick = () => { pay.remove(); dismiss.remove(); this.opts.modal.ondismiss(); };
    document.body.appendChild(dismiss);
    pay.onclick = () => { pay.remove(); dismiss.remove(); this.opts.handler({
      razorpay_order_id: this.opts.order_id, razorpay_payment_id: 'pay_fixture',
      razorpay_signature: 'non-secret-local-fixture'
    }); };
    document.body.appendChild(pay);
  }
}`;

export const test = base.extend({
  fixtures: [
    async ({ context, page }, use) => {
      const state = {
        tariffAvailable: true,
        tariffServiceAvailable: true,
        applicationServiceFee: 110,
        catalogueUnavailable: false,
        noticeUnavailable: false,
        trackingAvailable: true,
        orderStatus: "received",
        checkout: "captured",
        paid: false,
        orderCreated: false,
        requests: [],
        external: [],
        errors: [],
        unexpected: [],
      };

      page.on("pageerror", (error) => state.errors.push(error.message));
      await context.route("**/*", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (u.origin === appOrigin && !u.pathname.startsWith("/api/"))
          return route.continue();
        if (
          u.origin === "https://checkout.razorpay.com" &&
          u.pathname === "/v1/checkout.js"
        ) {
          return route.fulfill({
            contentType: "application/javascript",
            body: gatewayScript,
          });
        }
        if (u.origin !== apiOrigin || !u.pathname.startsWith("/api/")) {
          state.external.push(u.origin + u.pathname);
          return route.abort("blockedbyclient");
        }
        const headers = {
          "access-control-allow-origin": appOrigin,
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          vary: "Origin",
        };
        if (req.method() === "OPTIONS")
          return route.fulfill({ status: 204, headers });
        const respond = (status, json) =>
          route.fulfill({ status, json, headers });
        const path = u.pathname.slice(4);
        if (
          path.startsWith("/payments/") &&
          req.headers().authorization !== "Bearer " + token
        ) {
          state.unexpected.push(
            "missing scoped checkout credential on " + path,
          );
          return respond(401, {
            status: "error",
            message: "Checkout authorization required",
          });
        }
        if (req.url().includes(token))
          state.unexpected.push("checkout credential in URL");
        const key = req.method() + " " + path;
        const call = {
          key,
          url: u,
          body: req.postData(),
          contentType: req.headers()["content-type"],
        };
        state.requests.push(call);
        const applicationPricing = {
          government_fee: 15,
          service_fee: state.applicationServiceFee,
          total_amount: 15 + state.applicationServiceFee,
        };

        switch (key) {
          case "GET /orders/services":
            if (state.catalogueUnavailable)
              return respond(503, {
                status: "error",
                message: "Temporary unavailability",
              });
            return respond(200, {
              status: "ok",
              services: [
                {
                  id: "fixture-service",
                  name: "Counter appointment",
                  category: "booking",
                  description: "Arrange a time to visit the service counter.",
                },
                {
                  id: "fixture-duplicate",
                  name: "Xerox copies",
                  category: "xerox",
                },
              ],
            });
          case "GET /opportunities":
            if (state.noticeUnavailable)
              return respond(503, {
                status: "error",
                message: "Feed is temporarily unavailable",
              });
            return respond(200, {
              status: "ok",
              jobs: [
                {
                  id: "job-fixture",
                  title: "Synthetic application notice",
                  status: "open",
                  organization: "Fixture desk",
                  notification_number: "QA-1",
                  required_documents: ["One-page PDF"],
                },
              ],
              scholarships: [],
              warnings: [],
              updated_at: "2026-12-02T10:00:00Z",
            });
          case "GET /applications/quote":
            if (!state.tariffServiceAvailable)
              return respond(503, {
                status: "error",
                message:
                  "The application fee service is temporarily unavailable.",
              });
            if (
              u.searchParams.get("application_name") !==
                "Synthetic application notice" ||
              !state.tariffAvailable
            )
              return respond(409, {
                status: "error",
                message:
                  "This application does not have a verified fee. Please send an enquiry.",
              });
            return respond(200, {
              status: "ok",
              pricing: applicationPricing,
            });
          case "POST /applications/create": {
            const form = await new Response(req.postDataBuffer(), {
              headers: { "content-type": call.contentType },
            }).formData();
            const file = form.get("documents");
            if (
              !state.tariffAvailable ||
              form.get("application_name") !== "Synthetic application notice" ||
              !file
            )
              return respond(400, {
                status: "error",
                message: "Application fixture mismatch",
              });
            if (
              form.get("service_fee") !==
                String(applicationPricing.service_fee) ||
              form.get("government_fee") !==
                String(applicationPricing.government_fee)
            )
              return respond(409, {
                status: "error",
                message:
                  "The approved fee changed. Refresh the application quote.",
              });
            state.orderCreated = true;
            state.orderAmount = applicationPricing.total_amount;
            return respond(201, {
              status: "ok",
              checkout_token: token,
              order: { ...fakeOrder, amount: state.orderAmount },
              application: {
                application_name: "Synthetic application notice",
                application_status: "received",
              },
              documents: [],
              pricing: applicationPricing,
            });
          }
          case "GET /enquiries/track":
            return state.enquiryCreated &&
              u.searchParams.get("phone") === phone &&
              u.searchParams.get("enquiry_number") === "ENQ-FIXTURE"
              ? respond(200, {
                  status: "ok",
                  enquiry: {
                    enquiry_number: "ENQ-FIXTURE",
                    status: "new",
                    admin_reply: null,
                  },
                })
              : respond(404, { status: "error", message: "Enquiry not found" });
          case "POST /enquiries":
            state.enquiryCreated = true;
            return respond(201, {
              status: "ok",
              enquiry: { enquiry_number: "ENQ-FIXTURE" },
            });
          case "POST /orders/create": {
            const form = await new Response(req.postDataBuffer(), {
              headers: { "content-type": call.contentType },
            }).formData();
            const file = form.get("documents");
            call.form = {
              name: form.get("customer_name"),
              phone: form.get("phone"),
              options: JSON.parse(form.get("document_options")),
              filename: file?.name,
              bytes: file?.size,
            };
            if (call.form.name !== name || !file || call.form.phone !== phone)
              return respond(400, {
                status: "error",
                message: "Invalid fixture order",
              });
            state.orderCreated = true;
            state.orderAmount = fakeOrder.amount;
            return respond(201, {
              status: "ok",
              order: fakeOrder,
              checkout_token: token,
              pricing: { final_amount: 5 },
              documents: [
                { original_name: file.name, pages: 1, service_type: "xerox" },
              ],
            });
          }
          case "POST /payments/create":
            if (
              !state.orderCreated ||
              req.postDataJSON().order_id !== fakeOrder.id
            )
              return respond(400, {
                status: "error",
                message: "No matching order",
              });
            return respond(201, {
              status: "ok",
              payment: {
                key_id: "rzp_test_local",
                order_id: fakeOrder.id,
                order_number: reference,
                razorpay_order_id: gatewayId,
                amount: state.orderAmount * 100,
                currency: "INR",
              },
            });
          case "POST /payments/verify": {
            const reply = req.postDataJSON();
            if (
              !state.orderCreated ||
              reply.order_id !== fakeOrder.id ||
              reply.razorpay_order_id !== gatewayId ||
              reply.razorpay_payment_id !== paymentId
            )
              return respond(400, {
                status: "error",
                message: "No matching checkout",
              });
            if (state.checkout === "pending")
              return respond(202, {
                status: "pending",
                payment_status: "authorized",
                message: "Payment is authorized but not yet captured.",
                order: { ...fakeOrder, amount: state.orderAmount },
              });
            state.paid = true;
            return respond(200, {
              status: "ok",
              payment_status: "paid",
              payment_id: paymentId,
              amount: state.orderAmount * 100,
              order: {
                ...fakeOrder,
                payment_status: "paid",
                amount: state.orderAmount,
                paid_amount: state.orderAmount,
              },
            });
          }
          case "GET /orders/track":
          case "POST /orders/track": {
            if (!state.trackingAvailable)
              return respond(503, {
                status: "error",
                message: "The tracking service is temporarily unavailable.",
              });
            const query =
              req.method() === "POST"
                ? req.postDataJSON()
                : Object.fromEntries(u.searchParams);
            if (
              !state.orderCreated ||
              query.order_number !== reference ||
              query.phone !== phone
            )
              return respond(404, {
                status: "error",
                message: "Order not found.",
              });
            return respond(200, {
              status: "ok",
              order: {
                ...fakeOrder,
                status: state.orderStatus,
                amount: state.orderAmount ?? fakeOrder.amount,
                payment_status: state.paid ? "paid" : "pending",
                paid_amount: state.paid
                  ? (state.orderAmount ?? fakeOrder.amount)
                  : 0,
              },
            });
          }
          case "POST /admin/login":
            if (
              state.approveStaffLogin &&
              req.postDataJSON().email === "qa@example.invalid"
            )
              return respond(200, {
                status: "ok",
                token: "fixture-staff-session",
                admin: {
                  id: "qa-staff",
                  name: "Fixture staff",
                  email: "qa@example.invalid",
                },
              });
            return respond(401, {
              status: "error",
              message: "Invalid credentials.",
            });
          case "POST /admin/logout":
            if (req.headers().authorization !== "Bearer fixture-staff-session")
              return respond(401, { status: "error" });
            state.approveStaffLogin = false;
            return route.fulfill({ status: 204, headers });
          case "GET /admin/verify":
            if (
              !state.approveStaffLogin ||
              req.headers().authorization !== "Bearer fixture-staff-session"
            )
              return respond(401, {
                status: "error",
                message: "Sign in again",
              });
            state.staffVerified = true;
            return respond(200, {
              status: "ok",
              admin: {
                id: "qa-staff",
                name: "Fixture staff",
                email: "qa@example.invalid",
              },
            });
          case "GET /orders/admin/all":
          case "GET /enquiries/admin/all":
            if (
              !state.approveStaffLogin ||
              !state.staffVerified ||
              req.headers().authorization !== "Bearer fixture-staff-session"
            ) {
              state.unexpected.push(
                "staff data requested without valid session: " + key,
              );
              return respond(401, {
                status: "error",
                message: "Sign in again",
              });
            }
            return respond(200, { status: "ok", orders: [], enquiries: [] });
          default:
            state.unexpected.push(key);
            return respond(404, {
              status: "error",
              message: "No API fixture for " + key,
            });
        }
      });
      await use(state);
      expect(
        state.external,
        "outbound traffic is not permitted in fixture runs",
      ).toEqual([]);
      expect(state.unexpected, "unrecognised API route / method").toEqual([]);
      expect(state.errors, "uncaught browser exceptions").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
