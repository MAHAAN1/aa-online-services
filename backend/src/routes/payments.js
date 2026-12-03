import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { supabase } from "../services/supabase.js";
import { requireCheckout } from "../security/tokens.js";

const router = express.Router();
const keyId = process.env.RAZORPAY_KEY_ID,
  keySecret = process.env.RAZORPAY_KEY_SECRET,
  webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
if (
  !keyId ||
  !keySecret ||
  (process.env.NODE_ENV === "production" && !webhookSecret)
)
  throw new Error("Configure Razorpay credentials and the webhook secret.");
const gateway = new Razorpay({ key_id: keyId, key_secret: keySecret });
const columns =
  "id,order_number,customer_name,phone,customer_email,amount,status,payment_status,paid_amount,razorpay_order_id,razorpay_payment_id";
const err = (res, status, message) =>
  res.status(status).json({ status: "error", message });
const unavailable = (res) =>
  err(
    res,
    503,
    "Payment service is unavailable. Check order status before retrying.",
  );
const queryOrder = async (key, value) => {
  const { data, error } = await supabase
    .from("orders")
    .select(columns)
    .eq(key, value)
    .maybeSingle();
  if (error) throw error;
  return data;
};
const amountOf = (order) => Math.round(Number(order.amount) * 100);
const validAmount = (n) => Number.isSafeInteger(n) && n > 0;
const validId = (id) =>
  typeof id === "string" && id.length > 0 && id.length <= 128;
const validSignature = (value, bytes, key) => {
  if (!key || typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value))
    return false;
  return crypto.timingSafeEqual(
    Buffer.from(value, "hex"),
    crypto.createHmac("sha256", key).update(bytes).digest(),
  );
};
const ownedGatewayOrder = (remote, order) =>
  remote &&
  remote.id === order.razorpay_order_id &&
  remote.currency === "INR" &&
  validAmount(amountOf(order)) &&
  Number(remote.amount) === amountOf(order) &&
  remote.notes?.internal_order_id === String(order.id) &&
  remote.notes?.order_number === order.order_number;
const receipt = (order) => ({
  order_number: order.order_number,
  amount: order.amount,
  status: order.status,
  payment_status: order.payment_status,
  paid_amount: order.paid_amount,
});
const replyPaid = (res, order) =>
  res.json({
    status: "ok",
    message: "Payment verified successfully.",
    payment_status: "paid",
    payment_id: order.razorpay_payment_id,
    amount_rupees: order.paid_amount,
    currency: "INR",
    order: receipt(order),
  });

// Both callbacks and webhook deliveries use the same atomic state transition.
// The provider order ID is persisted before the client is allowed to pay.
async function markPaid(order, payment) {
  if (order.payment_status === "paid")
    return order.razorpay_payment_id === payment.id ? order : null;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("orders")
    .update({
      payment_status: "paid",
      paid_amount: amountOf(order) / 100,
      razorpay_payment_id: payment.id,
      paid_at: now,
      updated_at: now,
    })
    .eq("id", order.id)
    .eq("razorpay_order_id", order.razorpay_order_id)
    .neq("payment_status", "paid")
    .select(columns)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;
  const latest = await queryOrder("id", order.id);
  return latest?.payment_status === "paid" &&
    latest.razorpay_payment_id === payment.id
    ? latest
    : null;
}
router.get("/test", (_req, res) =>
  res.json({ status: "ok", message: "Payment route is working." }),
);
router.post("/create", requireCheckout, async (req, res) => {
  try {
    let order = await queryOrder("id", req.body.order_id);
    if (!order) return err(res, 404, "Order not found.");
    if (order.payment_status === "paid" || order.status === "cancelled")
      return err(res, 409, "This order cannot be paid.");
    const amount = amountOf(order);
    if (!validAmount(amount))
      return err(res, 409, "This order is not ready for payment.");
    let remote;
    if (!order.razorpay_order_id) {
      remote = await gateway.orders.create({
        amount,
        currency: "INR",
        receipt: order.order_number.slice(0, 40),
        notes: {
          internal_order_id: String(order.id),
          order_number: order.order_number,
        },
      });
      if (!validId(remote.id)) return unavailable(res);
      const { data, error } = await supabase
        .from("orders")
        .update({ razorpay_order_id: remote.id })
        .eq("id", order.id)
        .is("razorpay_order_id", null)
        .neq("payment_status", "paid")
        .select(columns)
        .maybeSingle();
      if (error) throw error;
      order = data ?? (await queryOrder("id", order.id));
      if (
        !order ||
        order.payment_status === "paid" ||
        order.status === "cancelled"
      )
        return err(res, 409, "This order cannot be paid.");
    }
    if (remote?.id !== order.razorpay_order_id)
      remote = await gateway.orders.fetch(order.razorpay_order_id);
    if (!ownedGatewayOrder(remote, order))
      return err(res, 409, "Payment details do not match this order.");
    return res
      .status(201)
      .json({
        status: "ok",
        payment: {
          key_id: keyId,
          razorpay_order_id: remote.id,
          amount,
          currency: "INR",
          receipt: remote.receipt,
          order_id: order.id,
          order_number: order.order_number,
          customer_name: order.customer_name,
          customer_email: order.customer_email,
          phone: order.phone,
        },
      });
  } catch {
    return unavailable(res);
  }
});
router.post("/verify", requireCheckout, async (req, res) => {
  const {
    order_id,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = req.body;
  if (!validId(razorpay_order_id) || !validId(razorpay_payment_id))
    return err(res, 400, "Incomplete payment verification data.");
  try {
    const order = await queryOrder("id", order_id);
    if (!order) return err(res, 404, "Order not found.");
    if (
      order.razorpay_order_id !== razorpay_order_id ||
      !validSignature(
        razorpay_signature,
        order.razorpay_order_id + "|" + razorpay_payment_id,
        keySecret,
      )
    )
      return err(res, 400, "Payment verification failed.");
    if (order.payment_status === "paid")
      return order.razorpay_payment_id === razorpay_payment_id
        ? replyPaid(res, order)
        : err(res, 409, "Payment reference does not match.");
    const remote = await gateway.orders.fetch(order.razorpay_order_id);
    if (!ownedGatewayOrder(remote, order))
      return err(res, 400, "Payment details do not match.");
    const payment = await gateway.payments.fetch(razorpay_payment_id);
    if (
      !payment ||
      payment.id !== razorpay_payment_id ||
      payment.order_id !== order.razorpay_order_id ||
      payment.currency !== "INR" ||
      Number(payment.amount) !== amountOf(order)
    )
      return err(res, 400, "Payment details do not match.");
    if (payment.status === "failed") return err(res, 402, "Payment failed.");
    if (payment.status !== "captured")
      return res
        .status(202)
        .json({
          status: "pending",
          payment_status: "pending",
          message: "Payment is awaiting capture.",
        });
    const updated = await markPaid(order, payment);
    return updated
      ? replyPaid(res, updated)
      : err(res, 409, "Check your order status before retrying.");
  } catch {
    return unavailable(res);
  }
});

export async function webhook(req, res) {
  if (!webhookSecret) return unavailable(res);
  if (
    !Buffer.isBuffer(req.body) ||
    !validSignature(req.get("x-razorpay-signature"), req.body, webhookSecret)
  )
    return err(res, 400, "Invalid webhook signature.");
  let body;
  try {
    body = JSON.parse(req.body.toString("utf8"));
  } catch {
    return err(res, 400, "Invalid webhook payload.");
  }
  if (!["payment.captured", "payment.failed"].includes(body?.event))
    return res.json({ status: "ok" });
  const p = body.payload?.payment?.entity;
  if (!p || !validId(p.order_id) || !validId(p.id))
    return err(res, 400, "Incomplete payment details.");
  try {
    const order = await queryOrder("razorpay_order_id", p.order_id);
    // The merchant account can also serve purchases outside this application.
    if (!order) return res.json({ status: "ok" });
    if (
      p.currency !== "INR" ||
      !validAmount(amountOf(order)) ||
      Number(p.amount) !== amountOf(order)
    )
      return err(res, 400, "Payment details do not match.");
    if (body.event === "payment.captured") {
      if (p.status !== "captured")
        return err(res, 400, "Unexpected payment state.");
      if (!(await markPaid(order, p)))
        return err(res, 409, "Payment reference does not match.");
    } else if (p.status === "failed" && order.payment_status !== "paid") {
      const { error } = await supabase
        .from("orders")
        .update({
          payment_status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("razorpay_order_id", p.order_id)
        .neq("payment_status", "paid");
      if (error) throw error;
    }
    return res.json({ status: "ok" });
  } catch {
    return unavailable(res);
  }
}
export default router;
