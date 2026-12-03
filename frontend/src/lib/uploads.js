export function validateUploads(incoming, existing) {
  if (existing.length + incoming.length > 20)
    return "Choose up to 20 files per request.";
  if (
    [...existing, ...incoming].reduce((sum, file) => sum + file.size, 0) >
    20 * 1024 * 1024
  )
    return "All files together must be 20 MB or smaller.";
  for (const f of incoming) {
    if (!/\.(pdf|png|jpe?g)$/i.test(f.name))
      return "Choose a PDF, PNG or JPEG file.";
    if (f.size <= 0 || f.size > 10 * 1024 * 1024)
      return "Each file must be non-empty and 10 MB or smaller.";
  }
  return "";
}
