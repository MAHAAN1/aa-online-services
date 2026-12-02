// Only used for records created by this request before a receipt has been
// returned. The schema cascades the delete to its application/document rows.
// Storage runs first so an object-removal failure retains DB cleanup metadata.
export async function rollbackUnpublished(client, bucket, paths, id) {
  try {
    if (paths.length) {
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) throw error;
    }
    if (id) {
      const { error } = await client
        .from("orders")
        .delete()
        .eq("id", id)
        .eq("payment_status", "pending")
        .is("razorpay_order_id", null);
      if (error) throw error;
    }
  } catch {
    console.error("Pending order cleanup requires operator review.");
  }
}
