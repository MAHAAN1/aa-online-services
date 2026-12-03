import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!url || !key)
  throw new Error("Configure the Supabase URL and server-only service key.");
if (process.env.NODE_ENV === "production" && !url.startsWith("https://"))
  throw new Error("Production Supabase requires HTTPS.");
export const supabase = createClient(url, key, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
