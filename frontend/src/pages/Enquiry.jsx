import { useEffect, useId, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { CustomerFields, PageTitle } from "../components/OrderForm";
import {
  BusyLabel,
  CounterField,
  FormFeedback,
  ReferenceCopy,
} from "../components/CounterFeedback";
import { request } from "../lib/desk";

const categories = [
  "Applications",
  "Scholarships",
  "Bookings",
  "Printing & Xerox",
  "Documents",
  "General Enquiry",
  "Other",
];
const prompts = {
  Applications: "Tell us the notice or form name and what help you need.",
  Scholarships:
    "Include the scholarship name and published deadline, if you know it.",
  Bookings: "Tell us what you want to arrange and your preferred date.",
  "Printing & Xerox":
    "Tell us the document type, quantity and when you need it.",
  Documents:
    "Tell us the document type and what you need help with. Don’t include identity numbers.",
};

function EnquiryReceipt({ reference }) {
  const heading = useRef(null);
  const id = useId();

  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="surface outcome outcome-paid">
      <div role="status">
        <p className="eyebrow">
          <Check size={15} aria-hidden="true" /> Enquiry reference
        </p>
        <h2 tabIndex={-1} ref={heading}>
          Enquiry received
        </h2>
        <p>Keep this number to check the counter’s reply.</p>
        <dl className="receipt-info">
          <div>
            <dt>Reference</dt>
            <dd id={id} className="receipt-id">
              {reference}
            </dd>
          </div>
        </dl>
      </div>
      <div className="actions">
        <Link
          className="btn-primary"
          to={"/track?" + new URLSearchParams({ order: reference })}
        >
          Track your enquiry <ArrowRight size={16} aria-hidden="true" />
        </Link>
        <ReferenceCopy reference={reference} targetId={id} />
      </div>
    </section>
  );
}

export default function Enquiry() {
  const [params] = useSearchParams();
  const initial = categories.includes(params.get("category"))
    ? params.get("category")
    : "";
  const [category, setCategory] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const lock = useRef(false);

  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    const values = Object.fromEntries(
      [...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()]),
    );
    if (
      !values.customer_name ||
      !values.subject ||
      !values.message ||
      !categories.includes(values.category)
    ) {
      setError(
        "Enter your name, then select a category and add a subject and message.",
      );
      return;
    }
    const { customer_email: email, ...rest } = values;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await request("/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...rest, email }),
      });
      if (!data.enquiry?.enquiry_number)
        throw Error(
          "No enquiry reference was returned. Contact the counter before resubmitting.",
        );
      setResult(data.enquiry);
    } catch (err) {
      setError(err.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="desk-page narrow">
      <PageTitle section="Help desk" title="Send an enquiry">
        Ask about documents, service fees or an existing request. Don’t include
        payment details or identity numbers.
      </PageTitle>
      {result ? (
        <EnquiryReceipt reference={result.enquiry_number} />
      ) : (
        <form
          className="surface form-surface"
          aria-busy={busy}
          onSubmit={submit}
          onInput={() => {
            if (error) setError("");
          }}
        >
          <fieldset disabled={busy}>
            <legend>
              <span>01</span>Your details
            </legend>
            <CustomerFields />
          </fieldset>
          <fieldset disabled={busy}>
            <legend>
              <span>02</span>Your question
            </legend>
            <label className="field">
              Category
              <select
                name="category"
                required
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="" disabled>
                  Select a category
                </option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <CounterField
              className="field"
              label="Subject"
              name="subject"
              required
              maxLength={150}
              defaultValue={(params.get("subject") || "").slice(0, 150)}
            />
            <CounterField
              as="textarea"
              className="field"
              label="Message"
              name="message"
              hint={
                prompts[category] ||
                "Include only what the counter needs to answer your question."
              }
              required
              rows={5}
              maxLength={3000}
              characterCount
              placeholder="What do you need help with?"
            />
          </fieldset>
          <FormFeedback>{error}</FormFeedback>
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? (
              <BusyLabel>Sending…</BusyLabel>
            ) : (
              <>
                Send enquiry <ArrowRight size={16} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}
    </main>
  );
}
