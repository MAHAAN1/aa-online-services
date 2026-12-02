import { bearer, readAdmin } from "../security/tokens.js";
import { supabase } from "../services/supabase.js";

export default async function adminAuth(req, res, next) {
  res.set("Cache-Control", "no-store");
  const token = bearer(req);
  if (!token)
    return res
      .status(401)
      .json({ status: "error", message: "Authentication required." });
  let claims;
  try {
    claims = readAdmin(token);
  } catch {
    return res
      .status(401)
      .json({ status: "error", message: "Invalid or expired admin session." });
  }
  if (claims.role !== "admin")
    return res
      .status(403)
      .json({ status: "error", message: "Admin access required." });
  try {
    const { data, error } = await supabase
      .from("admin_users")
      .select("id, email")
      .eq("id", claims.sub)
      .eq("active", true)
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return res
        .status(403)
        .json({ status: "error", message: "Admin access is unavailable." });
    req.admin = { id: data.id, email: data.email, role: "admin" };
  } catch {
    return res
      .status(503)
      .json({ status: "error", message: "Unable to verify admin access." });
  }
  next();
}
