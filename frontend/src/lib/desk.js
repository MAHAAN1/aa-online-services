import { resolveApiBase } from "./api-endpoint.js";

// A feature here must open a service we actually offer. Assisted services open
// an enquiry, not a third-party booking or a fabricated application checkout.
const enquire = (category, subject) =>
  "/enquiry?" + new URLSearchParams({ category, subject });
export const FEATURES = [
  [
    "print",
    "Document printing",
    "Upload files",
    "/print",
    "print black white colour copies PDF double sided",
  ],
  [
    "xerox",
    "Xerox copies",
    "Upload files",
    "/print?service=xerox",
    "photocopy black white colour",
  ],
  [
    "lamination",
    "Lamination",
    "Print finishing",
    "/print?finish=lamination",
    "laminate document finishing",
  ],
  [
    "spiral",
    "Spiral binding",
    "Print finishing",
    "/print?finish=spiral",
    "bind project report",
  ],
  [
    "track",
    "Track an order",
    "Order status",
    "/track",
    "track order payment print status collection",
  ],
  [
    "enquiry",
    "Send an enquiry",
    "Ask the counter",
    "/enquiry",
    "contact help support question",
  ],
  [
    "directory",
    "Service directory",
    "Browse",
    "/services",
    "all services prices rates",
  ],
  [
    "rates",
    "Print rates",
    "Pricing",
    "/services?section=rates",
    "price costs finishing tariff estimate calculator",
  ],
  [
    "portals",
    "Official portals",
    "External services",
    "/services?section=portals",
    "links government department official",
  ],
  [
    "notices",
    "Job notices",
    "Browse notices",
    "/services?section=jobs",
    "vacancies recruitment SSC applications",
  ],
  [
    "scholarships",
    "Scholarships",
    "Browse notices",
    "/services?section=scholarships",
    "student scholarship grant applications",
  ],
  [
    "applications",
    "Application assistance",
    "Enquiry",
    enquire("Applications", "Online application"),
    "online government forms applications",
  ],
  [
    "aadhaar",
    "Aadhaar printing",
    "Enquiry",
    enquire("Documents", "Aadhaar printing"),
    "aadhar uidai card document",
  ],
  [
    "pan",
    "PAN card assistance",
    "Enquiry",
    enquire("Documents", "PAN card assistance"),
    "pan identity tax document",
  ],
  [
    "passport",
    "Passport assistance",
    "Enquiry",
    enquire("Applications", "Passport application assistance"),
    "passport renewal seva",
  ],
  [
    "ration",
    "Ration card assistance",
    "Enquiry",
    enquire("Documents", "Telangana ration card"),
    "ration telangana document",
  ],
  [
    "travel",
    "Travel booking assistance",
    "Enquiry",
    enquire("Bookings", "Travel booking assistance"),
    "bus train flight ticket travel",
  ],
  [
    "ttd",
    "TTD Darshan assistance",
    "Enquiry",
    enquire("Bookings", "TTD Darshan ticket assistance"),
    "darshanam tirupati tickets booking",
  ],
].map(([id, name, type, to, keywords]) => ({ id, name, type, to, keywords }));

export function matchesFeature(item, search) {
  const text = [item.name, item.type, item.keywords].join(" ").toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
export function fromCatalogue(rows) {
  const seen = new Set(FEATURES.map((item) => item.name.toLowerCase()));
  return rows.flatMap((row, i) => {
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    if (!name || seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    const cat = row.category;
    const to =
      cat === "printing"
        ? "/print"
        : cat === "xerox"
          ? "/print?service=xerox"
          : enquire(
              cat === "booking" || cat === "travel"
                ? "Bookings"
                : cat === "scholarships"
                  ? "Scholarships"
                  : cat === "applications"
                    ? "Applications"
                    : "General Enquiry",
              name.slice(0, 150),
            );
    return [
      {
        id: "catalog-" + (row.id ?? i),
        name,
        type: to.startsWith("/print") ? "Upload files" : "Enquiry",
        to,
        keywords: [cat, row.description].filter(Boolean).join(" "),
      },
    ];
  });
}
export const apiBase = resolveApiBase({
  mode: import.meta.env.VITE_VERCEL_ENV,
  previewUrl: import.meta.env.VITE_PREVIEW_API_URL,
  productionUrl: import.meta.env.VITE_API_URL,
  dev: import.meta.env.DEV,
});
export async function request(path, options) {
  if (!apiBase)
    throw new Error(
      "The preview is not connected to a test API. No data was sent.",
    );
  const res = await fetch(apiBase + path, { cache: "no-store", ...options });
  const data = await res.json().catch(() => null);
  if (!data || !res.ok || data.status === "error")
    throw new Error(
      data?.message ||
        "The counter is not available right now. Please try again.",
    );
  return data;
}
export function money(value) {
  return value == null || !Number.isFinite(Number(value))
    ? "Not quoted"
    : Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
        minimumFractionDigits: 0,
      }).format(Number(value));
}
export function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
