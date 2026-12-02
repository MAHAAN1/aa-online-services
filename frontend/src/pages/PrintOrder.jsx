import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowRight, ReceiptText } from "lucide-react";
import {
  CustomerFields,
  OrderOutcome,
  PageTitle,
  UploadBox,
} from "../components/OrderForm";
import { validateUploads } from "../lib/uploads";
import { checkout } from "../lib/checkout";
import { request } from "../lib/desk";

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
    [busy, setBusy] = useState(false),
    [created, setCreated] = useState(null),
    [outcome, setOutcome] = useState(null);
  const sequence = useRef(0),
    lock = useRef(false);
  const [laminate, setLaminate] = useState(
      params.get("finish") === "lamination",
    ),
    [spiral, setSpiral] = useState(params.get("finish") === "spiral");
  const add = (files) => {
    const err = validateUploads(
      files,
      docs.map((d) => d.file),
    );
    setError(err);
    if (err) return;
    setDocs((ds) => [
      ...ds,
      ...files.map((file) => ({
        file,
        id: String(++sequence.current),
        service_type: startType,
        copies: 1,
        sides: "single",
        color_mode: "bw",
      })),
    ]);
  };
  const change = (i, key, val) =>
    setDocs((ds) => ds.map((d, j) => (i === j ? { ...d, [key]: val } : d)));
  async function pay(data) {
    try {
      setOutcome(await checkout(data));
    } catch (e) {
      setOutcome({
        state: "error",
        message:
          e.message || "Checkout could not be opened. Your order is saved.",
      });
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    if (!docs.length) {
      setError("Choose at least one document.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    fd.delete("file");
    const name = String(fd.get("customer_name") || "").trim();
    if (!name) {
      setError("Enter your full name.");
      return;
    }
    fd.set("customer_name", name);
    fd.set("lamination", String(laminate));
    fd.set("spiral_binding", String(spiral));
    fd.set(
      "document_options",
      JSON.stringify(
        docs.map((d) => ({
          client_id: d.id,
          original_name: d.file.name,
          copies: d.copies,
          color_mode: d.color_mode,
          service_type: d.service_type,
          sides: d.sides,
        })),
      ),
    );
    for (const d of docs) fd.append("documents", d.file, d.file.name);
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request("/orders/create", {
        method: "POST",
        body: fd,
      });
      if (!result.order?.id)
        throw new Error(
          "The counter did not return an order reference. Contact the counter before trying again.",
        );
      setCreated(result);
      setDocs([]);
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
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <main className="desk-page">
      <PageTitle
        section="Print counter"
        title={startType === "xerox" ? "Xerox copies" : "Print & Xerox order"}
      >
        Choose a service for each file. You’ll see the final price before you
        pay.
      </PageTitle>
      {created ? (
        <OrderOutcome
          order={outcome?.order || created.order}
          state={outcome?.state}
          message={
            busy ? "Waiting for payment confirmation…" : outcome?.message
          }
          onRetry={
            !busy && ["dismissed", "failed"].includes(outcome?.state)
              ? retry
              : null
          }
        />
      ) : (
        <form onSubmit={submit} className="order-layout">
          <div className="surface form-surface">
            <fieldset disabled={busy}>
              <legend>
                <span>01</span>Upload documents
              </legend>
              <UploadBox
                files={docs}
                remove={(i) => setDocs((ds) => ds.filter((_, j) => j !== i))}
                onFiles={add}
              >
                {(doc, i) => (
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
                        min="1"
                        max="1000"
                        step="1"
                        required
                        value={doc.copies}
                        onChange={(e) => change(i, "copies", e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </UploadBox>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>
                <span>02</span>Your details
              </legend>
              <CustomerFields />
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
            <ReceiptText size={23} />
            <h2>Order summary</h2>
            <div className="summary-breakdown">
              <div>
                <span>Documents</span>
                <b>{docs.length}</b>
              </div>
              <div>
                <span>Copies requested</span>
                <b>{docs.reduce((s, d) => s + (Number(d.copies) || 0), 0)}</b>
              </div>
              <div>
                <span>Finishing</span>
                <b>
                  {[laminate && "Lamination", spiral && "Spiral binding"]
                    .filter(Boolean)
                    .join(", ") || "None"}
                </b>
              </div>
            </div>
            <p>
              Page count and total are calculated from the files you submit.
              Check the amount in the payment window.
            </p>
            {error && (
              <p className="error-note" role="alert">
                {error}
              </p>
            )}
            <button
              className="btn-primary"
              type="submit"
              disabled={busy || !docs.length}
            >
              {busy ? "Preparing order…" : "Continue to payment"}{" "}
              <ArrowRight size={16} />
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
