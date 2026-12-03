import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowRight, ReceiptText } from "lucide-react";
import {
  CustomerFields,
  OrderOutcome,
  PageTitle,
  UploadBox,
} from "../components/OrderForm";
import { BusyLabel, FormFeedback } from "../components/CounterFeedback";
import { checkout } from "../lib/checkout";
import { money, request } from "../lib/desk";

const MAX_COPIES = 100;
const validCopies = (value) =>
  Number.isInteger(Number(value)) &&
  Number(value) > 0 &&
  Number(value) <= MAX_COPIES;
const finish = (lamination, spiral) =>
  [lamination && "Lamination", spiral && "Spiral binding"]
    .filter(Boolean)
    .join(", ");

// The server counts pages and decides the payable amount. A checked local image
// is a single page under the published tariff; no PDF metadata is trusted here.
function imageAmount(doc, lamination) {
  if (doc.file.type === "application/pdf" || !validCopies(doc.copies))
    return null;
  const colour = doc.color_mode === "color";
  const base =
    doc.service_type === "xerox" ? (colour ? 10 : 5) : colour ? 5 : 2;
  return (base + (lamination ? 20 : 0)) * Number(doc.copies);
}

function Estimate({ docs, laminate, spiral }) {
  if (!docs.length)
    return (
      <div className="price-estimate" role="status" aria-label="Live estimate">
        <span>Add a document for an estimate.</span>
      </div>
    );
  const pdfs = docs.filter((doc) => doc.file.type === "application/pdf").length;
  const valid = docs.every((doc) => validCopies(doc.copies));
  const known = docs.reduce(
    (sum, doc) => sum + (imageAmount(doc, laminate) || 0),
    spiral ? 40 : 0,
  );
  const title = !valid
    ? "Check the copy count"
    : !pdfs
      ? "Estimated total"
      : known
        ? "Known charges (excludes PDFs)"
        : "Total after PDF page count";

  return (
    <div
      className="price-estimate"
      role="status"
      aria-atomic="true"
      aria-label="Live estimate"
    >
      <div>
        <span>{title}</span>
        {valid && (!pdfs || !!known) && <strong>{money(known)}</strong>}
      </div>
      <small>
        {!valid
          ? `Choose between 1 and ${MAX_COPIES} copies for each document.`
          : pdfs
            ? "PDF pages will be checked by the server."
            : "Based on one page per image. Confirm the final price before paying."}
      </small>
    </div>
  );
}

export default function PrintOrder() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#finishing-options")
      document
        .getElementById("finishing-options")
        ?.scrollIntoView({ block: "start" });
  }, [hash]);
  const [params] = useSearchParams(),
    startType = params.get("service") === "xerox" ? "xerox" : "printing";
  const [docs, setDocs] = useState([]),
    [error, setError] = useState(""),
    [phase, setPhase] = useState(""),
    [checkingFiles, setCheckingFiles] = useState(false),
    [created, setCreated] = useState(null),
    [outcome, setOutcome] = useState(null);
  const sequence = useRef(0),
    lock = useRef(false);
  const [laminate, setLaminate] = useState(
      params.get("finish") === "lamination",
    ),
    [spiral, setSpiral] = useState(params.get("finish") === "spiral");
  const busy = !!phase;
  function add(files) {
    setError("");
    const newDocs = files.map((file) => ({
      file,
      id: String(++sequence.current),
      service_type: startType,
      copies: 1,
      sides: params.get("sides") === "double" ? "double" : "single",
      color_mode: params.get("ink") === "color" ? "color" : "bw",
    }));
    setDocs((ds) => [...ds, ...newDocs]);
  }
  const change = (i, key, val) =>
    setDocs((ds) => ds.map((d, j) => (i === j ? { ...d, [key]: val } : d)));
  async function pay(data) {
    setPhase("checkout");
    try {
      setOutcome(await checkout(data));
    } catch (e) {
      const invalidSession = /checkout session.*(expired|invalid)/i.test(
        e.message || "",
      );
      setOutcome({
        state: invalidSession ? "expired" : "error",
        message: invalidSession
          ? "This payment session is no longer valid. Keep the reference and contact the counter before paying again."
          : e.message || "Checkout could not be opened. Your order is saved.",
      });
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (lock.current || checkingFiles) return;
    if (!docs.length || !docs.every((doc) => validCopies(doc.copies))) {
      setError("Choose at least one document and enter a copy count for each.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("customer_name") || "").trim();
    const phone = String(fd.get("phone") || "").trim();
    if (!name || !/^\d{10}$/.test(phone)) {
      setError("Enter your full name and a 10-digit phone number.");
      return;
    }
    fd.set("customer_name", name);
    fd.set("phone", phone);
    fd.set("lamination", String(laminate));
    fd.set("spiral_binding", String(spiral));
    fd.set(
      "document_options",
      JSON.stringify(
        docs.map((d) => ({
          client_id: d.id,
          original_name: d.file.name,
          copies: Number(d.copies),
          color_mode: d.color_mode,
          service_type: d.service_type,
          sides: d.sides,
        })),
      ),
    );
    for (const d of docs) fd.append("documents", d.file, d.file.name);
    lock.current = true;
    setPhase("submit");
    setError("");
    try {
      const result = await request("/orders/create", {
        method: "POST",
        body: fd,
      });
      if (!result.order?.id || !result.order?.order_number)
        throw Error(
          "The counter did not return an order reference. Contact the counter before trying again.",
        );
      setCreated({ result, phone });
      setDocs([]);
      await pay(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhase("");
      lock.current = false;
    }
  }
  async function retry() {
    if (lock.current || !created) return;
    lock.current = true;
    try {
      await pay(created.result);
    } finally {
      setPhase("");
      lock.current = false;
    }
  }

  return (
    <main className="desk-page">
      <PageTitle
        section="Print counter"
        title={startType === "xerox" ? "Xerox copies" : "Print & Xerox order"}
      >
        Set the options for each file. The counter confirms the final amount
        before you pay.
      </PageTitle>
      {created ? (
        <OrderOutcome
          order={outcome?.order || created.result.order}
          state={outcome?.state}
          phone={created.phone}
          busy={busy}
          message={
            busy ? "Waiting for payment confirmation…" : outcome?.message
          }
          onRetry={
            ["dismissed", "failed", "error"].includes(outcome?.state)
              ? retry
              : null
          }
        />
      ) : (
        <form
          onSubmit={submit}
          className="order-layout"
          aria-busy={busy}
          onInput={() => {
            if (error) setError("");
          }}
        >
          <div className="surface form-surface">
            <fieldset disabled={busy}>
              <legend>
                <span>01</span>Upload documents
              </legend>
              <UploadBox
                busy={busy}
                files={docs}
                remove={(i) => setDocs((ds) => ds.filter((_, j) => j !== i))}
                onFiles={add}
                onChecking={setCheckingFiles}
              >
                {(doc, i) => (
                  <>
                    <div className="file-options">
                      <label>
                        Service
                        <select
                          value={doc.service_type}
                          onChange={(e) =>
                            change(i, "service_type", e.target.value)
                          }
                        >
                          <option value="printing">Printing</option>
                          <option value="xerox">Xerox</option>
                        </select>
                      </label>
                      <label>
                        Colour
                        <select
                          value={doc.color_mode}
                          onChange={(e) =>
                            change(i, "color_mode", e.target.value)
                          }
                        >
                          <option value="bw">Black &amp; white</option>
                          <option value="color">Colour</option>
                        </select>
                      </label>
                      <label>
                        Sides
                        <select
                          value={doc.sides}
                          onChange={(e) => change(i, "sides", e.target.value)}
                        >
                          <option value="single">Single-sided</option>
                          <option value="double">Double-sided</option>
                        </select>
                      </label>
                      <label>
                        Copies
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max={MAX_COPIES}
                          step="1"
                          required
                          value={doc.copies}
                          onChange={(e) => change(i, "copies", e.target.value)}
                        />
                      </label>
                    </div>
                    <p className="choice-readout">
                      {doc.file.type === "application/pdf"
                        ? "PDF · Pages checked at the counter"
                        : "Image · 1 page per copy"}
                    </p>
                  </>
                )}
              </UploadBox>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>
                <span>02</span>Your details
              </legend>
              <CustomerFields phoneHint="Use this number to track your order later." />
            </fieldset>
            <fieldset disabled={busy} id="finishing-options">
              <legend>
                <span>03</span>Finishing options
              </legend>
              <div className="choices">
                <label>
                  <input
                    type="checkbox"
                    checked={laminate}
                    onChange={(e) => setLaminate(e.target.checked)}
                  />
                  <span>
                    Lamination <small>₹20 per printed page</small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={spiral}
                    onChange={(e) => setSpiral(e.target.checked)}
                  />
                  <span>
                    Spiral binding <small>₹40 per order</small>
                  </span>
                </label>
              </div>
              <label className="field">
                Additional notes (optional)
                <textarea
                  name="notes"
                  rows="3"
                  maxLength={1000}
                  placeholder="Instructions for the counter"
                />
              </label>
            </fieldset>
          </div>
          <aside className="surface order-summary">
            <ReceiptText size={23} aria-hidden="true" />
            <h2>Order summary</h2>
            <div className="summary-breakdown">
              <div>
                <span>Documents</span>
                <b>{docs.length}</b>
              </div>
              <div>
                <span>Copies requested</span>
                <b>
                  {docs.reduce(
                    (sum, doc) =>
                      sum + (validCopies(doc.copies) ? Number(doc.copies) : 0),
                    0,
                  )}
                </b>
              </div>
              <div>
                <span>Finishing</span>
                <b>{finish(laminate, spiral) || "None"}</b>
              </div>
            </div>
            <Estimate docs={docs} laminate={laminate} spiral={spiral} />
            <FormFeedback>{error}</FormFeedback>
            <button
              className="btn-primary"
              type="submit"
              disabled={busy || checkingFiles || !docs.length}
            >
              {busy ? (
                <BusyLabel>Preparing order…</BusyLabel>
              ) : (
                <>
                  Continue to payment{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </button>
            <Link to="/services?section=rates" className="plain-link">
              View print rates
            </Link>
          </aside>
        </form>
      )}
    </main>
  );
}
