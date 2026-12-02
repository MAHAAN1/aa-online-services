import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import {
  CustomerFields,
  OrderOutcome,
  PageTitle,
  UploadBox,
} from "../components/OrderForm";
import { money, request, safeUrl } from "../lib/desk";
import { validateUploads } from "../lib/uploads";
import { checkout } from "../lib/checkout";

export default function Application() {
  const { state } = useLocation(),
    item = state?.opportunity;
  const kind =
    state?.applicationType === "scholarship" || item?.type === "scholarship"
      ? "scholarship"
      : "job";
  const name = String(item?.name || item?.title || "").slice(0, 300),
    notice = String(item?.notification_number || "").slice(0, 250);
  const [quote, setQuote] = useState(null),
    [unavailable, setUnavailable] = useState(false),
    [files, setFiles] = useState([]),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [created, setCreated] = useState(null),
    [outcome, setOutcome] = useState(null),
    seq = useRef(0),
    lock = useRef(false);
  useEffect(() => {
    if (!name) return;
    const ctrl = new AbortController();
    request(
      "/applications/quote?" +
        new URLSearchParams({
          application_type: kind,
          application_name: name,
          notification_number: notice,
        }),
      { signal: ctrl.signal },
    )
      .then((data) => {
        const p = data?.pricing;
        if (
          !p ||
          ![p.total_amount, p.service_fee, p.government_fee].every(
            (x) => typeof x === "number" && Number.isFinite(x) && x >= 0,
          ) ||
          p.total_amount <= 0
        )
          throw Error("No verified quote");
        if (!ctrl.signal.aborted) setQuote(p);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setUnavailable(true);
      });
    return () => ctrl.abort();
  }, [kind, name, notice]);
  const enquiry =
    "/enquiry?" +
    new URLSearchParams({
      category: kind === "job" ? "Applications" : "Scholarships",
      subject: name.slice(0, 150),
    });
  const docs = [
    ...(Array.isArray(item?.required_documents) ? item.required_documents : []),
  ].slice(0, 20);
  async function pay(data) {
    try {
      setOutcome(await checkout(data));
    } catch (e) {
      setOutcome({ state: "error", message: e.message });
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    if (!name || !quote || !files.length) {
      setError("A verified quote and at least one document are required.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const customer = String(fd.get("customer_name") || "").trim();
    if (!customer) {
      setError("Enter your full name.");
      return;
    }
    fd.set("customer_name", customer);
    fd.set("government_fee", String(quote.government_fee));
    fd.set("service_fee", String(quote.service_fee));
    fd.set("application_type", kind);
    fd.set("application_name", name);
    fd.set("notification_number", notice);
    const url =
      safeUrl(item.notification_pdf_url) ||
      safeUrl(item.official_notification_url);
    if (url) fd.set("notification_pdf_url", url);
    for (const [key, val] of [
      ["application_start_date", item.application_start],
      ["application_end_date", item.application_end],
    ])
      if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val))
        fd.set(key, val);
    fd.set(
      "document_requirements",
      JSON.stringify(
        docs.map((d) => ({
          name: typeof d === "string" ? d : d?.name || "Document",
          category: "application",
        })),
      ),
    );
    for (const d of files) fd.append("documents", d.file, d.file.name);
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request("/applications/create", {
        method: "POST",
        body: fd,
      });
      if (!result.order?.id)
        throw Error(
          "The counter did not return an order reference. Please contact the counter before trying again.",
        );
      setCreated(result);
      setFiles([]);
      await pay(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function retry() {
    if (lock.current || !created) return;
    lock.current = true;
    setBusy(true);
    try {
      await pay(created);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="desk-page narrow">
      <PageTitle
        section="Applications"
        title={name || "Application assistance"}
      >
        A&amp;A helps prepare your submission. Only the issuing organisation can
        confirm acceptance.
      </PageTitle>
      {!name ? (
        <section className="surface">
          <h2>Choose a notice first</h2>
          <p>
            Open a job or scholarship notice to check whether an application can
            be submitted.
          </p>
          <Link className="btn-primary" to="/services?section=jobs">
            Browse notices <ArrowRight size={16} />
          </Link>
        </section>
      ) : created ? (
        <OrderOutcome
          state={outcome?.state}
          order={outcome?.order || created.order}
          message={
            busy ? "Waiting for payment confirmation…" : outcome?.message
          }
          onRetry={
            !busy && ["failed", "dismissed"].includes(outcome?.state)
              ? retry
              : null
          }
        />
      ) : unavailable ? (
        <section className="surface">
          <h2>Online payment unavailable</h2>
          <p>
            No verified fee is available for this application. The counter can
            confirm requirements before you share documents or make a payment.
          </p>
          <Link to={enquiry} className="btn-primary">
            Enquire about this application <ArrowRight size={16} />
          </Link>
        </section>
      ) : !quote ? (
        <p role="status" className="surface">
          Checking the application fee…
        </p>
      ) : (
        <form className="surface form-surface" onSubmit={submit}>
          <fieldset disabled={busy}>
            <legend>
              <span>01</span>Your details
            </legend>
            <CustomerFields />
          </fieldset>
          <fieldset disabled={busy}>
            <legend>
              <span>02</span>Required documents
            </legend>
            {!!docs.length && (
              <ul className="document-checklist">
                {docs.map((d, i) => (
                  <li key={i}>
                    {typeof d === "string" ? d : d?.name || "Document"}
                  </li>
                ))}
              </ul>
            )}
            <UploadBox
              files={files}
              remove={(i) => setFiles((a) => a.filter((_, j) => j !== i))}
              onFiles={(incoming) => {
                const msg = validateUploads(
                  incoming,
                  files.map((d) => d.file),
                );
                setError(msg);
                if (!msg)
                  setFiles((a) => [
                    ...a,
                    ...incoming.map((file) => ({
                      file,
                      id: String(++seq.current),
                    })),
                  ]);
              }}
            />
          </fieldset>
          <div className="summary-breakdown">
            <div>
              <span>Government fee</span>
              <b>{money(quote.government_fee)}</b>
            </div>
            <div>
              <span>A&amp;A service fee</span>
              <b>{money(quote.service_fee)}</b>
            </div>
            <div>
              <span>Total</span>
              <b>{money(quote.total_amount)}</b>
            </div>
          </div>
          {error && (
            <p className="error-note" role="alert">
              {error}
            </p>
          )}
          <button className="btn-primary" disabled={busy || !files.length}>
            {busy ? "Preparing application…" : "Continue to payment"}{" "}
            <ArrowRight size={16} />
          </button>
        </form>
      )}
    </main>
  );
}
