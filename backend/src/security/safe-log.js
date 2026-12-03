// Do not put provider payloads, storage URLs, filenames, access tokens, contact
// details, or constraint diagnostics into an application log.
export function failure(operation, error) {
  const code =
    typeof error?.code === "string" && /^[A-Z0-9_]{2,24}$/.test(error.code)
      ? error.code
      : "UNAVAILABLE";
  console.error(operation, code);
}
