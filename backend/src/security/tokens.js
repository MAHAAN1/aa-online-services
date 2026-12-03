import "dotenv/config";
import jwt from "jsonwebtoken";
import { createSecretKey, hkdfSync, randomUUID } from "node:crypto";

const secret = process.env.JWT_SECRET;
if (!secret || Buffer.byteLength(secret) < 32) {
  throw new Error(
    "Configure JWT_SECRET with at least 32 random bytes before starting the API.",
  );
}
const issuer = "aa-online-services";
function scopedKey(purpose) {
  return createSecretKey(
    Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(secret),
        Buffer.from(issuer),
        Buffer.from(purpose),
        32,
      ),
    ),
  );
}
const adminKey = scopedKey("admin-v1");
const checkoutKey = scopedKey("checkout-v1");
const subject = (value) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 128;

function issue(key, audience, sub, claims, expiresIn, sessionId = randomUUID()) {
  return jwt.sign(claims, key, {
    algorithm: "HS256",
    issuer,
    audience,
    subject: String(sub),
    expiresIn,
    jwtid: sessionId,
  });
}
function verify(key, audience, token, maxAge) {
  const payload = jwt.verify(token, key, {
    algorithms: ["HS256"],
    issuer,
    audience,
    maxAge,
  });
  if (!subject(payload.sub) || !Number.isInteger(payload.exp))
    throw new Error("Invalid session");
  return payload;
}
export const issueAdmin = (id, sessionId) =>
  issue(adminKey, "admin", id, { role: "admin" }, "1h", sessionId);
export const readAdmin = (token) => verify(adminKey, "admin", token, "1h");
export const issueCheckout = (id) =>
  issue(checkoutKey, "checkout", id, { scope: "order:pay" }, "30m");
export const readCheckout = (token) =>
  verify(checkoutKey, "checkout", token, "30m");

export function bearer(req) {
  const s = req.get("authorization");
  return typeof s === "string" &&
    s.length <= 4096 &&
    /^Bearer [A-Za-z0-9._-]+$/i.test(s)
    ? s.slice(7)
    : null;
}
export function requireCheckout(req, res, next) {
  const token = bearer(req);
  if (!token)
    return res
      .status(401)
      .json({ status: "error", message: "A checkout session is required." });
  let claims;
  try {
    claims = readCheckout(token);
  } catch {
    return res
      .status(401)
      .json({
        status: "error",
        message: "Checkout session expired or invalid.",
      });
  }
  if (
    claims.scope !== "order:pay" ||
    !subject(req.body?.order_id) ||
    claims.sub !== req.body.order_id
  ) {
    return res
      .status(403)
      .json({
        status: "error",
        message: "This checkout session is not valid for this order.",
      });
  }
  next();
}
