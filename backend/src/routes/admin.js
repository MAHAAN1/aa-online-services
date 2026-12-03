import express from "express";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { supabase } from "../services/supabase.js";
import adminAuth from "../middleware/adminAuth.js";
import { issueAdmin } from "../security/tokens.js";

const router = express.Router();
// Non-account hash used when no active account matches; no privileged fallback.
const dummyHash =
  "$2b$12$0M2PltI0lyYn7u9yaYWMPeT5FIjUpM6UTsGd0KKFggPT3bgDB1oli";
router.post("/login", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { email, password } = req.body ?? {};
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length === 0 ||
    Buffer.byteLength(password) > 72
  ) {
    return res
      .status(400)
      .json({
        status: "error",
        message: "Enter a valid email address and password.",
      });
  }
  try {
    const emailKey = email.trim().toLowerCase();
    const { data: admin, error } = await supabase
      .from("admin_users")
      .select("id, name, email, password_hash")
      .eq("email_key", emailKey)
      .eq("active", true)
      .maybeSingle();
    if (error) throw error;
    const matches = await bcrypt.compare(
      password,
      admin?.password_hash ?? dummyHash,
    );
    if (!matches || !admin)
      return res
        .status(401)
        .json({ status: "error", message: "Invalid email or password." });
    const sessionId = randomUUID();
    const token = issueAdmin(admin.id, sessionId);
    const started = await supabase.rpc("start_admin_session", {
      p_admin_id: admin.id,
      p_email_key: emailKey,
      p_password_hash: admin.password_hash,
      p_session_id: sessionId,
    });
    if (started.error) throw started.error;
    if (started.data !== true)
      return res.status(401).json({ status: "error", message: "Sign in again." });
    return res.json({
      status: "ok",
      message: "Login successful.",
      token,
      admin: { id: admin.id, name: admin.name, email: admin.email },
    });
  } catch {
    return res
      .status(503)
      .json({ status: "error", message: "Unable to process login." });
  }
});
router.get("/verify", adminAuth, (req, res) =>
  res.json({ status: "ok", admin: req.admin }),
);
router.post("/logout", adminAuth, async (req, res) => {
  try {
    const { error } = await supabase.from("admin_users")
      .update({ current_session_id: null })
      .eq("id", req.admin.id)
      .eq("current_session_id", req.adminSessionId);
    if (error) throw error;
    return res.sendStatus(204);
  } catch {
    return res.status(503).json({ status: "error", message: "Unable to confirm sign-out." });
  }
});
export default router;
