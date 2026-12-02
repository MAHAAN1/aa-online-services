import { useEffect, useId, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, RefreshCw } from "lucide-react";
import { PageTitle } from "../components/OrderForm";
import {
  BusyLabel,
  CounterField,
  FormFeedback,
  PhoneField,
  ReferenceCopy,
} from "../components/CounterFeedback";
import { money, request } from "../lib/desk";

const label = (v) =>
  v
    ? String(v)
        .replaceAll("_", " ")
        .replace(/^./, (s) => s.toUpperCase())
    : "Not available";

const steps = [
  "received",
  "reviewing",
  "awaiting_payment",
  "processing",
  "ready",
  "completed",
];
const captions = {
  received: "The counter has received your request.",
  reviewing: "The counter is checking your request.",
  awaiting_payment:
    "Check whether a payment has been confirmed before trying to pay.",
  processing: "The counter is preparing your order.",
  ready: "Your order is ready for collection.",
  completed: "The counter has marked this order complete.",
  cancelled: "The counter has marked this order cancelled.",
  needs_customer_action:
    "The counter needs more information. Contact us with your order number.",
};

function OrderDetails({ order, heading, referenceId }) {
  const idx = steps.indexOf(order.status);
  const caption = captions[order.status];
  return (
    <>
      <p className="eyebrow">Order status</p>
      <h2 ref={heading} tabIndex={-1}>
        {label(order.status)}
      </h2>
      {typeof caption === "string" && (
        <p
          className={
            order.status === "needs_customer_action"
              ? "callout"
              : "choice-readout"
          }
        >
          {caption}
        </p>
      )}
      <dl className="receipt-info">
        {[
          ["Order number", order.order_number, referenceId],
          ["Service", order.service],
          ["Amount", order.amount == null ? null : money(order.amount)],
          ["Payment", label(order.payment_status)],
        ]
          .filter(([, value]) => value != null)
          .map(([key, value, id]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd id={id}>{value}</dd>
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
    </>
  );
}

export default function TrackOrder() {
  const [params] = useSearchParams();
  const [result, setResult] = useState(null);
  const [phase, setPhase] = useState("");
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState(null);
  const lock = useRef(false);
  const previous = useRef(null);
  const heading = useRef(null);
  const referenceId = useId();

  // Move focus to the first result on a new lookup, not to routine refreshes.
  const [lookupNumber, setLookupNumber] = useState(0);
  useEffect(() => {
    if (lookupNumber) heading.current?.focus();
  }, [lookupNumber]);

  async function lookup(values, refresh = false) {
    if (lock.current || !values) return;
    const { ref, phone } = values;
    const enquiry = ref.startsWith("ENQ-");
    if (!/^[A-Z0-9-]{1,80}$/.test(ref) || !/^\d{10}$/.test(phone)) {
      setError("Enter the reference and a valid 10-digit phone number.");
      return;
    }

    lock.current = true;
    setPhase(refresh ? "refresh" : "lookup");
    setError("");
    if (!refresh) {
      setResult(null);
      setCheckedAt(null);
      previous.current = null;
    }
    try {
      const key = enquiry ? "enquiry_number" : "order_number";
      const query = new URLSearchParams({ [key]: ref, phone });
      const data = await request(
        (enquiry ? "/enquiries" : "/orders") + "/track?" + query,
      );
      if (
        (enquiry ? data.enquiry?.enquiry_number : data.order?.order_number) !==
        ref
      )
        throw Error("No matching request was returned.");
      previous.current = values;
      setResult(data);
      setCheckedAt(new Date());
      if (!refresh) setLookupNumber((n) => n + 1);
    } catch (err) {
      setError(
        refresh
          ? "The latest status could not be loaded. Showing the previous result."
          : err.message,
      );
    } finally {
      setPhase("");
      lock.current = false;
    }
  }

  function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    lookup({
      ref: String(fd.get("reference") || "")
        .trim()
        .toUpperCase(),
      phone: String(fd.get("phone") || "").trim(),
    });
  }
  function changed() {
    if (error) setError("");
    if (result) {
      previous.current = null;
      setResult(null);
      setCheckedAt(null);
    }
  }

  const reference =
    result?.order?.order_number || result?.enquiry?.enquiry_number;
  const enquiry = result?.enquiry;

  return (
    <main className="desk-page narrow">
      <PageTitle section="Order desk" title="Track an order">
        Use the reference on your receipt and the phone number you submitted.
      </PageTitle>
      <form
        className="surface form-surface"
        aria-busy={phase === "lookup"}
        onSubmit={submit}
        onInput={changed}
      >
        <fieldset disabled={!!phase}>
          <div className="field-grid track-fields">
            <CounterField
              label="Order number"
              name="reference"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={80}
              required
              hint="Order numbers start with AA-. Enquiries start with ENQ-."
              defaultValue={(params.get("order") || "").slice(0, 80)}
              placeholder="AA-… or ENQ-…"
              validate={(value) =>
                /^[A-Z0-9-]{1,80}$/i.test(value)
                  ? ""
                  : "Enter the reference from your receipt."
              }
            />
            <PhoneField onValueChange={changed} />
          </div>
        </fieldset>
        {!result && <FormFeedback>{error}</FormFeedback>}
        <button type="submit" className="btn-primary" disabled={!!phase}>
          {phase === "lookup" ? (
            <BusyLabel>Checking…</BusyLabel>
          ) : (
            <>
              Track order <ArrowRight size={16} aria-hidden="true" />
            </>
          )}
        </button>
      </form>
      {result && (
        <section className="surface outcome" aria-busy={phase === "refresh"}>
          <div role="status" aria-live="polite">
            {result.order ? (
              <OrderDetails
                order={result.order}
                heading={heading}
                referenceId={referenceId}
              />
            ) : (
              <>
                <p className="eyebrow">Enquiry status</p>
                <h2 ref={heading} tabIndex={-1}>
                  {label(enquiry.status)}
                </h2>
                <dl className="receipt-info">
                  <div>
                    <dt>Reference</dt>
                    <dd id={referenceId}>{reference}</dd>
                  </div>
                </dl>
                <p>{enquiry.admin_reply || "No reply yet."}</p>
              </>
            )}
            <p className="counter-status-copy">
              {checkedAt &&
                "Checked at " +
                  checkedAt.toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
            </p>
          </div>
          <FormFeedback>{error}</FormFeedback>
          <div className="actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={!!phase}
              onClick={() => lookup(previous.current, true)}
            >
              {phase === "refresh" ? (
                <BusyLabel>Refreshing status…</BusyLabel>
              ) : (
                <>
                  <RefreshCw size={15} aria-hidden="true" /> Refresh status
                </>
              )}
            </button>
            <ReferenceCopy reference={reference} targetId={referenceId} />
            <Link className="plain-link" to="/enquiry">
              Contact the counter
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}
