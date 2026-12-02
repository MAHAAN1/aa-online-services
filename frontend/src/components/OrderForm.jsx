import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  FileText,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { money, request } from "../lib/desk";
import { validateUploads } from "../lib/uploads";
import {
  BusyLabel,
  CounterField,
  FormFeedback,
  PhoneField,
  ReferenceCopy,
} from "./CounterFeedback";

export function PageTitle({ section, title, children }) {
  return (
    <header className="page-title">
      <p className="eyebrow">A&amp;A / {section}</p>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}

export function CustomerFields({ requireEmail = false, phoneHint }) {
  return (
    <div className="field-grid">
      <CounterField
        label="Full name"
        name="customer_name"
        autoComplete="name"
        maxLength={120}
        required
        placeholder="Your full name"
      />
      <PhoneField hint={phoneHint} />
      <CounterField
        label={requireEmail ? "Email address" : "Email address (optional)"}
        name="customer_email"
        type="email"
        autoComplete="email"
        maxLength={150}
        required={requireEmail}
        placeholder="you@example.com"
      />
    </div>
  );
}

function formatBytes(size) {
  if (size >= 1024 * 1024)
    return (
      (size / (1024 * 1024)).toLocaleString("en-IN", {
        maximumFractionDigits: 1,
      }) + " MB"
    );
  return size === 0
    ? "0 KB"
    : Math.max(1, Math.ceil(size / 1024)).toLocaleString("en-IN") + " KB";
}
function fileFormat(name) {
  if (/\.pdf$/i.test(name))
    return { mime: "application/pdf", bytes: [37, 80, 68, 70, 45] };
  if (/\.png$/i.test(name))
    return { mime: "image/png", bytes: [137, 80, 78, 71, 13, 10, 26, 10] };
  return { mime: "image/jpeg", bytes: [255, 216, 255] };
}
async function checkFile(file) {
  const format = fileFormat(file.name);
  const head = new Uint8Array(
    await file.slice(0, format.bytes.length + 1).arrayBuffer(),
  );
  if (
    head.length <= format.bytes.length ||
    !format.bytes.every((byte, index) => head[index] === byte)
  )
    throw Error(
      "A file doesn’t match its extension. Choose an unmodified PDF, PNG or JPEG.",
    );
  if (
    file.type !== format.mime &&
    file.type !== "" &&
    file.type !== "application/octet-stream"
  )
    throw Error(
      "A file’s format doesn’t match its declared type. Save it again as PDF, PNG or JPEG.",
    );
  return file.type === format.mime
    ? file
    : new File([file], file.name, {
        type: format.mime,
        lastModified: file.lastModified,
      });
}

export function UploadBox({
  onFiles,
  onChecking,
  files,
  remove,
  children,
  busy = false,
}) {
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const input = useRef(null);
  const checkLock = useRef(false);
  const status = useId();
  const count = files.length;

  async function add(incoming) {
    if (!incoming.length || busy || checkLock.current) return;
    setFileError("");
    const err = validateUploads(
      incoming,
      files.map((doc) => doc.file),
    );
    if (err || incoming.some((file) => file.name.length > 160)) {
      setFileError(
        err ||
          "Shorten the file name to 160 characters or fewer and choose it again.",
      );
      return;
    }
    checkLock.current = true;
    setChecking(true);
    onChecking?.(true);
    try {
      const checked = await Promise.all(incoming.map(checkFile));
      onFiles(checked);
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : "The file could not be read. Choose it again.",
      );
    } finally {
      setChecking(false);
      checkLock.current = false;
      onChecking?.(false);
    }
  }

  function hasFiles(event) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }
  return (
    <>
      <label
        className="upload-box"
        data-dragging={dragging ? "true" : undefined}
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy || checking ? "none" : "copy";
          if (!busy && !checking) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDragging(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(false);
          add(Array.from(event.dataTransfer.files));
        }}
      >
        <Upload size={22} aria-hidden="true" />
        <span>
          <b>{dragging ? "Drop documents here" : "Choose documents"}</b>
          <small>PDF, PNG or JPEG. Up to 10 MB each, 20 MB total.</small>
        </span>
        <input
          ref={input}
          aria-label="Choose documents"
          aria-describedby={status}
          type="file"
          disabled={busy || checking}
          accept=".pdf,.jpg,.jpeg,.png"
          multiple
          onChange={(event) => {
            const items = Array.from(event.target.files || []);
            event.target.value = "";
            add(items);
          }}
        />
      </label>
      <p className="upload-status" id={status} role="status" aria-atomic="true">
        {checking
          ? "Checking file formats…"
          : count
            ? `${count} of 20 documents selected · ${formatBytes(files.reduce((sum, doc) => sum + doc.file.size, 0))} of 20 MB`
            : "No documents selected."}
      </p>
      <FormFeedback>{fileError}</FormFeedback>
      {files.map((doc, i) => (
        <div key={doc.id} className="upload-row">
          <div className="file-meta">
            <FileText size={18} aria-hidden="true" />
            <b>{doc.file.name}</b>
            <small>{formatBytes(doc.file.size)}</small>
            <button
              className="icon-btn"
              type="button"
              disabled={busy || checking}
              aria-label={"Remove " + doc.file.name}
              onClick={() => {
                remove(i);
                setFileError("");
                input.current?.focus({ preventScroll: true });
              }}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          {children?.(doc, i)}
        </div>
      ))}
    </>
  );
}

export function OrderOutcome({
  order,
  state,
  message,
  onRetry,
  phone,
  busy = false,
}) {
  const [checked, setChecked] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");
  const referenceId = useId();
  const heading = useRef(null);
  const lock = useRef(false);
  const ref = order?.order_number;
  const paid = state === "paid" || checked?.payment_status === "paid";
  const display = state === "paid" ? order : checked || order;
  const mayRetry =
    !paid &&
    display?.status !== "cancelled" &&
    (state === "dismissed" ||
      state === "failed" ||
      (state === "error" &&
        ["failed", "pending"].includes(checked?.payment_status)));

  useEffect(() => {
    // Wait until gateway interaction ends; don't move focus out of its modal.
    if (
      !busy &&
      heading.current &&
      (document.activeElement === document.body || paid)
    )
      heading.current.focus();
  }, [busy, paid]);

  async function refresh() {
    if (busy || lock.current || !ref || !phone) return;
    lock.current = true;
    setChecking(true);
    setCheckMessage("");
    try {
      const query = new URLSearchParams({ order_number: ref, phone });
      const { order: current } = await request("/orders/track?" + query);
      if (current?.order_number !== ref)
        throw Error("The counter did not return this order.");
      setChecked(current);
      if (current.payment_status !== "paid")
        setCheckMessage(
          current.status === "cancelled"
            ? "The counter cancelled this order."
            : current.payment_status === "failed"
              ? "The counter reports the last payment attempt failed."
              : "The counter hasn’t confirmed a payment for this order yet.",
        );
    } catch {
      setCheckMessage(
        "The status could not be refreshed. Your order reference is still available below.",
      );
    } finally {
      lock.current = false;
      setChecking(false);
    }
  }

  return (
    <section
      className={"surface outcome " + (paid ? "outcome-paid" : "")}
      aria-busy={checking || busy}
    >
      <div role="status" aria-live="polite">
        <p className="eyebrow">
          {paid ? (
            <>
              <Check size={15} aria-hidden="true" /> Receipt
            </>
          ) : (
            "Order reference"
          )}
        </p>
        <h2 tabIndex={-1} ref={heading}>
          {paid ? "Payment completed successfully" : "Order saved"}
        </h2>
        <p>
          {paid
            ? "Keep your order number to track progress or ask about collection."
            : message ||
              "Your order was created. Payment has not been confirmed."}
        </p>
        <dl className="receipt-info">
          <div>
            <dt>Order number</dt>
            <dd id={referenceId}>{ref || "Not returned"}</dd>
          </div>
          <div>
            <dt>{paid ? "Amount paid" : "Order amount"}</dt>
            <dd>
              {money(
                paid
                  ? (display?.paid_amount ?? display?.amount)
                  : display?.amount,
              )}
            </dd>
          </div>
          <div>
            <dt>Payment status</dt>
            <dd>{paid ? "Paid" : "Not confirmed"}</dd>
          </div>
        </dl>
      </div>
      <div className="actions">
        {ref && (
          <Link
            className="btn-primary"
            to={"/track?" + new URLSearchParams({ order: ref })}
          >
            Track this order <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
        {onRetry && mayRetry && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || checking}
            onClick={() => {
              if (busy || lock.current) return;
              setChecked(null);
              setCheckMessage("");
              onRetry();
            }}
          >
            Reopen payment
          </button>
        )}
        {!paid && ref && phone && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || checking}
            onClick={refresh}
          >
            {checking ? (
              <BusyLabel>Checking payment…</BusyLabel>
            ) : (
              <>
                <RefreshCw size={15} aria-hidden="true" /> Refresh payment
                status
              </>
            )}
          </button>
        )}
        {ref && <ReferenceCopy reference={ref} targetId={referenceId} />}
        <Link className="plain-link" to="/enquiry">
          Contact the counter
        </Link>
      </div>
      <p className="counter-status-copy" role="status">
        {checkMessage}
      </p>
    </section>
  );
}
