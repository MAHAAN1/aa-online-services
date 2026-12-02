import { request } from "./desk";
const scriptUrl = "https://checkout.razorpay.com/v1/checkout.js";
let scriptPromise;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    const timer = setTimeout(fail, 20000);
    function fail() {
      clearTimeout(timer);
      script.remove();
      scriptPromise = undefined;
      reject(new Error("Razorpay could not be opened. Your order is saved."));
    }
    script.onload = () => {
      clearTimeout(timer);
      if (window.Razorpay) resolve();
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return scriptPromise;
}
// The token exists only in this page's memory. Do not put it in navigation,
// URLs, storage, analytics, console output or receipts.
export async function checkout(created) {
  const { order, checkout_token: token } = created;
  if (!order?.id || typeof token !== "string" || !token)
    throw new Error(
      "This order has no payment session. Contact the counter with your order number.",
    );
  await loadCheckout();
  const post = (path, body) =>
    request(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  const { payment } = await post("/payments/create", { order_id: order.id });
  if (
    !payment?.key_id ||
    payment.currency !== "INR" ||
    payment.order_id !== order.id ||
    !payment?.razorpay_order_id ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount < 1
  )
    throw new Error("The counter could not confirm the payment amount.");
  if (
    import.meta.env.VITE_VERCEL_ENV === "preview" &&
    !String(payment.key_id).startsWith("rzp_test_")
  )
    throw new Error(
      "Preview checkout requires Razorpay test mode. No payment was taken.",
    );
  return new Promise((resolve, reject) => {
    let verifying = false,
      failed = false;
    const options = {
      key: payment.key_id,
      order_id: payment.razorpay_order_id,
      amount: payment.amount,
      currency: payment.currency || "INR",
      name: "A&A Online Services",
      description: "Order " + (order.order_number || ""),
      prefill: {
        name: payment.customer_name || "",
        email: payment.customer_email || "",
        contact: payment.phone || "",
      },
      theme: { color: "#205842" },
      modal: {
        ondismiss: () => {
          if (!verifying)
            resolve({
              state: failed ? "failed" : "dismissed",
              message: failed
                ? "Payment failed. No payment has been confirmed."
                : "Payment window closed. Your order is saved and payment is still pending.",
            });
        },
      },
      handler: async (event) => {
        if (verifying) return;
        verifying = true;
        try {
          const result = await post("/payments/verify", {
            order_id: order.id,
            razorpay_order_id: event.razorpay_order_id,
            razorpay_payment_id: event.razorpay_payment_id,
            razorpay_signature: event.razorpay_signature,
          });
          if (result?.status === "ok" && result.payment_status === "paid") {
            resolve({
              state: "paid",
              order: {
                ...order,
                ...result.order,
                paid_amount:
                  result.amount_rupees ??
                  result.order?.paid_amount ??
                  order.amount,
              },
            });
          } else {
            resolve({
              state: "pending",
              message:
                "Payment confirmation is pending. Do not pay again; check your order status.",
            });
          }
        } catch {
          resolve({
            state: "unverified",
            message:
              "Payment could not be verified. Do not pay again; track your order or contact the counter.",
          });
        }
      },
    };
    try {
      const gateway = new window.Razorpay(options);
      gateway.on("payment.failed", () => {
        failed = true;
      });
      gateway.open();
    } catch (err) {
      reject(err);
    }
  });
}
