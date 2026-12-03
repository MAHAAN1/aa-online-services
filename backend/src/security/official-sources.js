const allowed = new Set([
  "websitenew.tgpsc.gov.in",
  "www.tgpsc.gov.in",
  "tgpsc.gov.in",
  "ssc.gov.in",
  "www.ssc.gov.in",
  "telanganaepass.cgg.gov.in",
  "scholarships.gov.in",
]);
export function trustedSource(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      allowed.has(u.hostname)
      ? u
      : null;
  } catch {
    return null;
  }
}
export async function fetchOfficial(value, accept, limit, timeout = 15000) {
  let url = trustedSource(value);
  const signal = AbortSignal.timeout(timeout);
  for (let i = 0; i <= 3 && url; i++) {
    const r = await fetch(url, {
      redirect: "manual",
      headers: { Accept: accept, "User-Agent": "A&A-Online-Services/1.0" },
      signal,
    });
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const next = r.headers.get("location");
      await r.body?.cancel();
      url = next ? trustedSource(new URL(next, url)) : null;
      continue;
    }
    if (!r.ok || Number(r.headers.get("content-length")) > limit) {
      await r.body?.cancel();
      throw Error("Official response unavailable.");
    }
    const chunks = [];
    let size = 0;
    for await (const part of r.body) {
      size += part.length;
      if (size > limit)
        throw Error("Official response exceeds the allowed size.");
      chunks.push(part);
    }
    return Buffer.concat(chunks, size);
  }
  throw Error("The government source URL is not approved.");
}
