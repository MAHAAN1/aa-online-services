import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import orders from "./routes/orders.js";
import enquiries from "./routes/enquiries.js";
import admin from "./routes/admin.js";
import payments, { webhook } from "./routes/payments.js";
import opportunities from "./routes/opportunities.js";
import applications from "./routes/applications.js";

const local = ["http://localhost:5173", "http://127.0.0.1:5173"];
function allowedOrigins(env) {
  const list = (env.FRONTEND_URLS || env.FRONTEND_URL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (env.NODE_ENV === "production" && !list.length)
    throw new Error(
      "Set FRONTEND_URLS to the HTTPS origins that serve the app.",
    );
  return new Set(
    (list.length ? list : local).map((value) => {
      const url = new URL(value);
      if (
        url.username ||
        url.password ||
        !/^https?:$/.test(url.protocol) ||
        url.pathname !== "/" ||
        url.hash ||
        url.search ||
        (env.NODE_ENV === "production" && url.protocol !== "https:")
      )
        throw new Error("FRONTEND_URLS contains an invalid origin.");
      return url.origin;
    }),
  );
}
function limit(max, windowMs = 15 * 60 * 1000) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      status: "error",
      message: "Too many requests. Please try again later.",
    },
  });
}
export function createApp(env = process.env) {
  const app = express(),
    origins = allowedOrigins(env);
  app.disable("x-powered-by");
  if (env.TRUST_PROXY === "true") app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(
    cors({
      origin(value, cb) {
        if (!value || origins.has(value)) return cb(null, true);
        return cb(
          Object.assign(new Error("Request origin is not allowed."), {
            status: 403,
          }),
        );
      },
      methods: ["GET", "POST", "PATCH", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      exposedHeaders: ["Content-Disposition"],
    }),
  );
  app.get("/", (_req, res) =>
    res.json({
      status: "ok",
      message: "A&A Online Services backend is running",
    }),
  );
  app.get("/api/health", (_req, res) =>
    res.json({
      status: "ok",
      message: "A&A Online Services backend is running",
      timestamp: new Date().toISOString(),
    }),
  );

  // The signature covers the exact, uncompressed provider bytes. This route
  // must run before express.json and has its own quota, not the checkout quota.
  app.post(
    "/api/payments/webhook",
    limit(240, 60 * 1000),
    express.raw({ type: "application/json", limit: "128kb", inflate: false }),
    (req, res, next) => {
      if (!req.is("application/json"))
        return res
          .status(415)
          .json({ status: "error", message: "Expected a JSON webhook." });
      next();
    },
    webhook,
  );
  app.use("/api", limit(env.NODE_ENV === "production" ? 300 : 1000));
  app.use("/api/admin/login", limit(5));
  app.use(["/api/orders/create", "/api/applications/create"], limit(12));
  app.use(
    ["/api/orders/track", "/api/enquiries/track", "/api/applications/track"],
    limit(30),
  );
  app.use("/api/payments", limit(30));
  app.use(
    express.json({ limit: "64kb", strict: true }),
    express.urlencoded({ extended: false, limit: "16kb", parameterLimit: 32 }),
  );
  app.use("/api/applications", applications);
  app.use("/api/payments", payments);
  app.use("/api/orders", orders);
  app.use("/api/enquiries", enquiries);
  app.use("/api/admin", admin);
  app.use("/api/opportunities", opportunities);
  app.use((_req, res) =>
    res.status(404).json({ status: "error", message: "Route not found." }),
  );
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status ?? error.statusCode;
    if (status === 403)
      return res
        .status(403)
        .json({ status: "error", message: "Request origin is not allowed." });
    if (status === 413 || status === 415 || status === 400)
      return res
        .status(status)
        .json({
          status: "error",
          message: "Invalid or unsupported request body.",
        });
    console.error("API request failed");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error." });
  });
  return app;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT) || 5000;
  const server = createApp().listen(port, () =>
    console.log("A&A API listening on port " + port),
  );
  server.requestTimeout = 60000;
  server.headersTimeout = 15000;
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
