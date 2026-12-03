// Merchant-vetted, server-side tariffs only. No fallback to browser prices.
// Amounts are in integer paise, e.g. 1050 for ₹10.50.
const norm = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
const safePaise = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10000000;
let tariffs;
try {
  tariffs = JSON.parse(process.env.APPLICATION_TARIFFS_JSON || "[]");
  if (!Array.isArray(tariffs) || tariffs.length > 2000) throw new TypeError();
  for (const t of tariffs) {
    if (
      !["job", "scholarship"].includes(t.type) ||
      !norm(t.name) ||
      t.name.length > 300 ||
      !(t.number == null || typeof t.number === "string") ||
      !safePaise(t.government_paise) ||
      !safePaise(t.service_paise) ||
      t.government_paise + t.service_paise < 100 ||
      !Number.isFinite(Date.parse(t.expires_at))
    )
      throw new TypeError();
  }
} catch {
  throw new Error(
    "Invalid APPLICATION_TARIFFS_JSON. Configure a list of approved, expiring tariffs or leave it empty.",
  );
}
export function applicationQuote(type, name, number, now = Date.now()) {
  const matches = tariffs.filter(
    (t) =>
      t.type === type &&
      norm(t.name) === norm(name) &&
      norm(t.number) === norm(number) &&
      now < Date.parse(t.expires_at),
  );
  if (matches.length !== 1) return null;
  const t = matches[0];
  return {
    government_fee: t.government_paise / 100,
    service_fee: t.service_paise / 100,
    total_amount: (t.government_paise + t.service_paise) / 100,
  };
}
