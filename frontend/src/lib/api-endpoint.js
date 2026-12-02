export function resolveApiBase({ mode, previewUrl, productionUrl, dev }) {
  if (mode === "preview") {
    if (!previewUrl) return "";
    try {
      const url = new URL(previewUrl),
        host = url.hostname.toLowerCase().replace(/\.$/, "");
      const prod =
        productionUrl && productionUrl.startsWith("https://")
          ? new URL(productionUrl).hostname.toLowerCase().replace(/\.$/, "")
          : "";
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        host === "aanda-online-services.onrender.com" ||
        host === prod
      )
        return "";
      const base = url.href.replace(/\/+$/, "");
      return base.endsWith("/api") ? base : base + "/api";
    } catch {
      return "";
    }
  }
  const value = (
    productionUrl || (dev ? "http://127.0.0.1:5000/api" : "/api")
  ).replace(/\/+$/, "");
  return value.endsWith("/api") ? value : value + "/api";
}
