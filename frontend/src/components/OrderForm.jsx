import { ArrowRight, Check, FileText, Upload, X } from "lucide-react";
import { Link } from "react-router-dom";
import { money } from "../lib/desk";

export function PageTitle({ section, title, children }) {
  return (
    <header className="page-title">
      <p className="eyebrow">A&amp;A / {section}</p>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}
export function CustomerFields({ requireEmail = false }) {
  return (
    <div className="field-grid">
      <label>
        Full name
        <input
          name="customer_name"
          autoComplete="name"
          maxLength={120}
          required
          placeholder="Your full name"
        />
      </label>
      <label>
        Phone number
        <input
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          pattern="[0-9]{10}"
          title="Enter a 10-digit phone number."
          maxLength={10}
          required
          placeholder="10-digit mobile number"
        />
      </label>
      <label>
        Email address{requireEmail ? "" : " (optional)"}
        <input
          name="customer_email"
          type="email"
          autoComplete="email"
          maxLength={150}
          required={requireEmail}
          placeholder="you@example.com"
        />
      </label>
    </div>
  );
}
export function UploadBox({ onFiles, files, remove, children }) {
  return (
    <>
      <label className="upload-box">
        <Upload size={22} />
        <span>
          <b>Choose documents</b>
          <small>PDF, PNG or JPEG. Up to 10 MB each, 20 MB total.</small>
        </span>
        <input
          aria-label="Choose documents"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          multiple
          onChange={(e) => {
            onFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </label>
      {files.map((doc, i) => (
        <div key={doc.id} className="upload-row">
          <div className="file-meta">
            <FileText size={18} />
            <b>{doc.file.name}</b>
            <small>
              {Math.max(1, Math.ceil(doc.file.size / 1024)).toLocaleString()} KB
            </small>
            <button
              className="icon-btn"
              type="button"
              aria-label={"Remove " + doc.file.name}
              onClick={() => remove(i)}
            >
              <X size={17} />
            </button>
          </div>
          {children?.(doc, i)}
        </div>
      ))}
    </>
  );
}
export function OrderOutcome({ order, state, message, onRetry }) {
  const paid = state === "paid",
    ref = order?.order_number;
  return (
    <section
      className={"surface outcome " + (paid ? "outcome-paid" : "")}
      role="status"
      aria-live="polite"
    >
      <p className="eyebrow">
        {paid ? (
          <>
            <Check size={15} /> Receipt
          </>
        ) : (
          "Order reference"
        )}
      </p>
      <h2>{paid ? "Payment completed successfully" : "Order saved"}</h2>
      <p>
        {paid
          ? "Keep your order number to track progress or ask about collection."
          : message ||
            "Your order was created. Payment has not been confirmed."}
      </p>
      <dl className="receipt-info">
        <div>
          <dt>Order number</dt>
          <dd>{ref || "Not returned"}</dd>
        </div>
        <div>
          <dt>{paid ? "Amount paid" : "Order amount"}</dt>
          <dd>
            {money(paid ? (order.paid_amount ?? order.amount) : order.amount)}
          </dd>
        </div>
        <div>
          <dt>Payment status</dt>
          <dd>{paid ? "Paid" : "Not confirmed"}</dd>
        </div>
      </dl>
      <div className="actions">
        {ref && (
          <Link
            className="btn-primary"
            to={"/track?" + new URLSearchParams({ order: ref })}
          >
            Track this order <ArrowRight size={15} />
          </Link>
        )}
        {onRetry && (
          <button type="button" className="btn-secondary" onClick={onRetry}>
            Reopen payment
          </button>
        )}
        <Link className="plain-link" to="/enquiry">
          Contact the counter
        </Link>
      </div>
    </section>
  );
}
