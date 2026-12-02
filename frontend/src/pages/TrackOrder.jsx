import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { PageTitle } from "../components/OrderForm";
import { money, request } from "../lib/desk";
const label = (v) =>
  v
    ? String(v)
        .replaceAll("_", " ")
        .replace(/^./, (s) => s.toUpperCase())
    : "Not available";
function OrderDetails({ order }) {
  const steps = [
      "received",
      "reviewing",
      "awaiting_payment",
      "processing",
      "ready",
      "completed",
    ],
    idx = steps.indexOf(order.status);
  return (
    <>
      <p className="eyebrow">Order status</p>
      <h2>{label(order.status)}</h2>
      <dl className="receipt-info">
        {[
          ["Order number", order.order_number],
          ["Service", order.service],
          ["Amount", order.amount == null ? null : money(order.amount)],
          ["Payment", label(order.payment_status)],
        ]
          .filter(([, v]) => v != null)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      {idx >= 0 && (
        <ol className="milestones" aria-label="Order progress">
          {steps.map((step, i) => (
            <li
              key={step}
              className={i === idx ? "here" : i < idx ? "done" : ""}
              aria-current={i === idx ? "step" : undefined}
            >
              {label(step)}
            </li>
          ))}
        </ol>
      )}
      {order.status === "needs_customer_action" && (
        <p className="callout">
          The counter needs information. Contact us with your order number.
        </p>
      )}
    </>
  );
}
export default function TrackOrder() {
  const [params] = useSearchParams(),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    const fd = new FormData(e.currentTarget),
      ref = String(fd.get("reference")).trim().toUpperCase(),
      phone = String(fd.get("phone")).trim();
    const enquiry = ref.startsWith("ENQ-");
    if (!ref) {
      setError("Enter the reference from your receipt.");
      return;
    }
    setError("");
    setResult(null);
    lock.current = true;
    setBusy(true);
    try {
      const key = enquiry ? "enquiry_number" : "order_number";
      const data = await request(
        (enquiry ? "/enquiries" : "/orders") +
          "/track?" +
          new URLSearchParams({ [key]: ref, phone }),
      );
      if (enquiry ? !data.enquiry : !data.order)
        throw new Error("No matching request was returned.");
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <main className="desk-page narrow">
      <PageTitle section="Order desk" title="Track an order">
        Enter your order or enquiry number and the phone number on your request.
      </PageTitle>
      <form className="surface form-surface" onSubmit={submit}>
        <div className="field-grid track-fields">
          <label>
            Order number
            <input
              name="reference"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={80}
              required
              defaultValue={(params.get("order") || "").slice(0, 80)}
              placeholder="AA-… or ENQ-…"
            />
          </label>
          <label>
            Phone number
            <input
              name="phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              pattern="[0-9]{10}"
              autoComplete="tel-national"
              title="Enter a 10-digit phone number."
              required
              placeholder="10-digit mobile number"
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="error-note">
            {error}
          </p>
        )}
        <button className="btn-primary" disabled={busy}>
          {busy ? "Checking…" : "Track order"} <ArrowRight size={16} />
        </button>
      </form>
      {result && (
        <section className="surface outcome" role="status">
          {result.order ? (
            <OrderDetails order={result.order} />
          ) : (
            <>
              <p className="eyebrow">Enquiry status</p>
              <h2>{label(result.enquiry.status)}</h2>
              <p>Reference: {result.enquiry.enquiry_number}</p>
              <p>{result.enquiry.admin_reply || "No reply yet."}</p>
            </>
          )}
          <Link className="plain-link" to="/enquiry">
            Contact the counter
          </Link>
        </section>
      )}
    </main>
  );
}
