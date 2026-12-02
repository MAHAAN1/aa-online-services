import express from "express";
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
    const { data: admin, error } = await supabase
      .from("admin_users")
      .select("id, name, email, password_hash")
      .eq("email", email.trim().toLowerCase())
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
    return res.json({
      status: "ok",
      message: "Login successful.",
      token: issueAdmin(admin.id),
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
export default router;
