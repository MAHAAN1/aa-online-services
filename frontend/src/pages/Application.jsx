import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  CustomerFields,
  OrderOutcome,
  PageTitle,
  UploadBox,
} from "../components/OrderForm";
import { BusyLabel, FormFeedback } from "../components/CounterFeedback";
import { money, request, safeUrl } from "../lib/desk";
import { checkout } from "../lib/checkout";

const NO_FEE = "does not have a verified fee";
const QUOTE_CHANGED = "approved fee changed";

function cleanRequirement(item) {
  if (typeof item === "string") return item.trim().slice(0, 200);
  if (typeof item?.name === "string") return item.name.trim().slice(0, 200);
  return "";
}

function ApplicationForm({ item, kind, name, notice }) {
  const [quote, setQuote] = useState({ status: "loading", pricing: null });
  const [attempt, setAttempt] = useState(0);
  const [files, setFiles] = useState([]);
  const [checkingFiles, setCheckingFiles] = useState(false);
  const [phase, setPhase] = useState("");
  const [error, setError] = useState("");
  const [needsQuoteRefresh, setNeedsQuoteRefresh] = useState(false);
  const [created, setCreated] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const seq = useRef(0);
  const lock = useRef(false);

  useEffect(() => {
    if (!name) return;
    const ctrl = new AbortController();
    const query = new URLSearchParams({
      application_type: kind,
      application_name: name,
      notification_number: notice,
    });
    request("/applications/quote?" + query, { signal: ctrl.signal })
      .then((data) => {
        if (ctrl.signal.aborted) return;
        const pricing = data?.pricing;
        const values = [
          pricing?.government_fee,
          pricing?.service_fee,
          pricing?.total_amount,
        ];
        if (
          !values.every(
            (x) => typeof x === "number" && Number.isFinite(x) && x >= 0,
          ) ||
          pricing.total_amount <= 0
        )
          throw Error("Invalid quote returned.");
        setQuote({ status: "ready", pricing });
        setNeedsQuoteRefresh(false);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        const unavailable = err.message?.toLowerCase().includes(NO_FEE);
        setQuote((current) => ({
          status: unavailable ? "unavailable" : "error",
          pricing: unavailable ? null : current.pricing,
        }));
      });
    return () => ctrl.abort();
  }, [kind, name, notice, attempt]);

  const enquiry =
    "/enquiry?" +
    new URLSearchParams({
      category: kind === "job" ? "Applications" : "Scholarships",
      subject: name.slice(0, 150),
    });
  const docs = [
    ...new Set(
      (Array.isArray(item?.required_documents) ? item.required_documents : [])
        .map(cleanRequirement)
        .filter(Boolean),
    ),
  ].slice(0, 20);
  const busy = !!phase;

  function lookupQuote() {
    if (quote.status === "loading" || busy) return;
    setError("");
    setQuote((current) => ({ ...current, status: "loading" }));
    setAttempt((n) => n + 1);
  }

  function add(incoming) {
    const newDocs = incoming.map((file) => ({
      file,
      id: String(++seq.current),
    }));
    setError("");
    setFiles((current) => [...current, ...newDocs]);
  }

  async function pay(data) {
    setPhase("checkout");
    try {
      setOutcome(await checkout(data));
    } catch (err) {
      const invalidSession = /checkout session.*(expired|invalid)/i.test(
        err.message || "",
      );
      setOutcome({
        state: invalidSession ? "expired" : "error",
        message: invalidSession
          ? "This payment session is no longer valid. Keep the reference and contact the counter before paying again."
          : err.message || "Checkout could not be opened. Your order is saved.",
      });
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || checkingFiles) return;
    if (!name || quote.status !== "ready" || needsQuoteRefresh || !files.length)
      return;
    const fd = new FormData(event.currentTarget);
    const customer = String(fd.get("customer_name") || "").trim();
    const phone = String(fd.get("phone") || "").trim();
    if (!customer || !/^\d{10}$/.test(phone)) {
      setError("Enter your full name and a 10-digit phone number.");
      return;
    }
    fd.set("customer_name", customer);
    fd.set("phone", phone);
    fd.set("government_fee", String(quote.pricing.government_fee));
    fd.set("service_fee", String(quote.pricing.service_fee));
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
    ]) {
      if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val))
        fd.set(key, val);
    }
    fd.set(
      "document_requirements",
      JSON.stringify(docs.map((name) => ({ name, category: "application" }))),
    );
    for (const d of files) fd.append("documents", d.file, d.file.name);
    lock.current = true;
    setPhase("submit");
    setError("");
    try {
      const result = await request("/applications/create", {
        method: "POST",
        body: fd,
      });
      if (!result.order?.id || !result.order?.order_number)
        throw Error(
          "The counter did not return an order reference. Please contact the counter before trying again.",
        );
      setCreated({ result, phone });
      setFiles([]);
      await pay(result);
    } catch (err) {
      if (err.message?.toLowerCase().includes(NO_FEE)) {
        setQuote({ status: "unavailable", pricing: null });
      } else {
        if (err.message?.toLowerCase().includes(QUOTE_CHANGED))
          setNeedsQuoteRefresh(true);
        setError(err.message);
      }
    } finally {
      lock.current = false;
      setPhase("");
    }
  }

  async function retry() {
    if (lock.current || !created) return;
    lock.current = true;
    try {
      await pay(created.result);
    } finally {
      lock.current = false;
      setPhase("");
    }
  }

  const quoteLoading = quote.status === "loading";
  const quoteError = quote.status === "error";
  return (
    <main className="desk-page narrow">
      <PageTitle
        section="Applications"
        title={name || "Application assistance"}
      >
        The counter helps prepare your submission. Only the issuing organisation
        can confirm acceptance.
      </PageTitle>
      {!name ? (
        <section className="surface">
          <h2>Choose a notice first</h2>
          <p>
            Open a job or scholarship notice to check whether an application can
            be submitted.
          </p>
          <Link className="btn-primary" to="/services?section=jobs">
            Browse notices <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      ) : created ? (
        <OrderOutcome
          state={outcome?.state}
          order={outcome?.order || created.result.order}
          phone={created.phone}
          busy={busy}
          message={
            busy ? "Waiting for payment confirmation…" : outcome?.message
          }
          onRetry={
            ["failed", "dismissed", "error"].includes(outcome?.state)
              ? retry
              : null
          }
        />
      ) : quote.status === "unavailable" ? (
        <section className="surface">
          <h2>Online payment unavailable</h2>
          <p>
            No verified fee is available for this application. The counter can
            confirm requirements before you share documents or make a payment.
          </p>
          <Link to={enquiry} className="btn-primary">
            Enquire about this application{" "}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      ) : !quote.pricing ? (
        <section className="surface">
          {quoteLoading ? (
            <p role="status" className="counter-status-copy">
              <BusyLabel>Checking the application fee…</BusyLabel>
            </p>
          ) : (
            <>
              <h2>Application fee could not be checked</h2>
              <p>
                Try again or ask the counter for the verified fee. No documents
                have been submitted.
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={lookupQuote}
                >
                  <RefreshCw size={15} aria-hidden="true" /> Try fee check again
                </button>
                <Link to={enquiry} className="plain-link">
                  Enquire about this application
                </Link>
              </div>
            </>
          )}
        </section>
      ) : (
        <form
          className="surface form-surface"
          onSubmit={submit}
          aria-busy={busy}
          onInput={() => {
            if (error && !needsQuoteRefresh) setError("");
          }}
        >
          <fieldset disabled={busy || quoteLoading}>
            <legend>
              <span>01</span>Your details
            </legend>
            <CustomerFields phoneHint="Use this number to check your request later." />
          </fieldset>
          <fieldset disabled={busy || quoteLoading}>
            <legend>
              <span>02</span>Required documents
            </legend>
            {!!docs.length && (
              <ul className="document-checklist">
                {docs.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            )}
            <UploadBox
              files={files}
              remove={(i) => setFiles((a) => a.filter((_, j) => j !== i))}
              onFiles={add}
              onChecking={setCheckingFiles}
              busy={busy || quoteLoading}
            />
          </fieldset>
          <div className="summary-breakdown">
            <div>
              <span>Government fee</span>
              <b>{money(quote.pricing.government_fee)}</b>
            </div>
            <div>
              <span>A&amp;A service fee</span>
              <b>{money(quote.pricing.service_fee)}</b>
            </div>
            <div>
              <span>
                {quote.status === "ready" && !needsQuoteRefresh
                  ? "Verified total"
                  : "Previous total"}
              </span>
              <b>{money(quote.pricing.total_amount)}</b>
            </div>
          </div>
          {attempt > 0 && quote.status === "ready" && !needsQuoteRefresh && (
            <p role="status" className="counter-status-copy">
              Fee rechecked. Review the current total before paying.
            </p>
          )}
          {quoteLoading && (
            <p role="status" className="counter-status-copy">
              <BusyLabel>Checking the application fee…</BusyLabel>
            </p>
          )}
          <FormFeedback>
            {error ||
              (quoteError
                ? "The current fee could not be checked. Your details are still here."
                : "")}
          </FormFeedback>
          {needsQuoteRefresh || quoteError ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={quoteLoading || busy}
              onClick={lookupQuote}
            >
              <RefreshCw size={15} aria-hidden="true" /> Try fee check again
            </button>
          ) : (
            <button
              type="submit"
              className="btn-primary"
              disabled={busy || checkingFiles || !files.length || quoteLoading}
            >
              {busy ? (
                <BusyLabel>Preparing application…</BusyLabel>
              ) : (
                <>
                  Continue to payment{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </form>
      )}
    </main>
  );
}

export default function Application() {
  const { state } = useLocation();
  const item = state?.opportunity;
  const kind =
    state?.applicationType === "scholarship" || item?.type === "scholarship"
      ? "scholarship"
      : "job";
  const name = String(item?.name || item?.title || "")
    .trim()
    .slice(0, 300);
  const notice = String(item?.notification_number || "")
    .trim()
    .slice(0, 250);
  return (
    <ApplicationForm
      key={JSON.stringify([kind, name, notice])}
      item={item}
      kind={kind}
      name={name}
      notice={notice}
    />
  );
}
