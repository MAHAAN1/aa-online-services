// Run as a private scheduled job, never as a public HTTP endpoint.
// Dry run is the default. The job does not remove orders or payment records.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";

const DEFAULT_BATCH = 100;

export async function purgeExpiredDocuments(client, {
  apply = false,
  now = new Date().toISOString(),
  batch = DEFAULT_BATCH,
} = {}) {
  if (!Number.isInteger(batch) || batch < 1 || batch > 200) {
    throw new Error("The retention batch must be between 1 and 200.");
  }
  // Process both modern uploads and legacy single-document orders.
  const lists = [
    { table: "order_documents", field: "storage_path", removeRow: true },
    { table: "orders", field: "document_path", removeRow: false },
  ];
  const result = { mode: apply ? "apply" : "dry run", candidates: 0, removed: 0, failures: 0 };
  const storage = client.storage.from("aa-order-documents");
  for (const { table, field, removeRow } of lists) {
    const { data, error } = await client.from(table).select(`id,${field}`)
      .lte("delete_at", now).not(field, "is", null)
      .order("delete_at", { ascending: true }).limit(batch);
    if (error) {
      result.failures++;
      continue;
    }
    result.candidates += data.length;
    if (!apply) continue;
    for (const row of data) {
      try {
        const path = row[field];
        if (typeof path !== "string" || !path.length) {
          result.failures++;
          continue;
        }
        // If database cleanup fails, a subsequent run can retry the same path.
        const { error: storageError } = await storage.remove([path]);
        if (storageError) {
          result.failures++;
          continue;
        }
        const action = removeRow
          ? client.from(table).delete()
          : client.from(table).update({ [field]: null });
        const { error: dbError } = await action.eq("id", row.id).eq(field, path).lte("delete_at", now);
        if (dbError) result.failures++;
        else result.removed++;
      } catch {
        result.failures++;
      }
    }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.slice(2).some((arg) => arg !== "--apply")) {
      throw new Error("Unsupported retention option.");
    }
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Retention job is not configured.");
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await purgeExpiredDocuments(client, { apply: process.argv.includes("--apply") });
    console.log(JSON.stringify(result));
    if (result.failures) process.exitCode = 1;
  } catch {
    console.error("Document retention did not complete. Check configuration and retry.");
    process.exitCode = 1;
  }
}
