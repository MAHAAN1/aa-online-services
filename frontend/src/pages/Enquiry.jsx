import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { CustomerFields, PageTitle } from "../components/OrderForm";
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
export default function Enquiry() {
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState(null),
    lock = useRef(false);
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    const values = Object.fromEntries(
      [...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()]),
    );
    if (!values.customer_name || !values.subject || !values.message) {
      setError("Enter your name, subject and message.");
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
        throw new Error(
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
        Ask about documents, service fees or an existing request. Don't include
        payment details or identity numbers.
      </PageTitle>
      {result ? (
        <section className="surface outcome" role="status">
          <p className="eyebrow">Enquiry reference</p>
          <h2>Enquiry received</h2>
          <p>Keep this number to check the counter’s reply.</p>
          <b className="receipt-id">{result.enquiry_number}</b>
          <div className="actions">
            <Link
              className="btn-primary"
              to={
                "/track?" +
                new URLSearchParams({ order: result.enquiry_number })
              }
            >
              Track your enquiry <ArrowRight size={16} />
            </Link>
          </div>
        </section>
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
              <span>02</span>Your question
            </legend>
            <label className="field">
              Category
              <select
                name="category"
                required
                defaultValue={
                  categories.includes(params.get("category"))
                    ? params.get("category")
                    : ""
                }
              >
                <option value="" disabled>
                  Select a category
                </option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Subject
              <input
                name="subject"
                required
                maxLength={150}
                defaultValue={(params.get("subject") || "").slice(0, 150)}
              />
            </label>
            <label className="field">
              Message
              <textarea
                name="message"
                required
                rows={5}
                maxLength={3000}
                placeholder="What do you need help with?"
              />
            </label>
          </fieldset>
          {error && (
            <p className="error-note" role="alert">
              {error}
            </p>
          )}
          <button className="btn-primary" disabled={busy}>
            {busy ? "Sending…" : "Send enquiry"} <ArrowRight size={16} />
          </button>
        </form>
      )}
    </main>
  );
}
