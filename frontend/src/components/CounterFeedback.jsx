import { useId, useRef, useState } from "react";
import { Check, Copy, LoaderCircle } from "lucide-react";

export function BusyLabel({ children }) {
  return (
    <>
      <LoaderCircle aria-hidden="true" className="form-spinner" size={16} />
      {children}
    </>
  );
}

export function FormFeedback({ children }) {
  return children ? (
    <p className="error-note form-feedback" role="alert">
      {children}
    </p>
  ) : null;
}

export function CounterField({
  as: Input = "input",
  label,
  hint,
  children,
  characterCount = false,
  validate,
  onValueChange,
  paste,
  className = "",
  ...props
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");
  const [count, setCount] = useState(String(props.defaultValue ?? "").length);

  function check(element, { reveal = false } = {}) {
    if (reveal) setTouched(true);
    if (characterCount) setCount(element.value.length);
    // Reset previous custom feedback before checking current browser constraints.
    element.setCustomValidity("");
    const value = element.value.trim();
    const message =
      validate?.(value) ||
      (props.required && !value && Input !== "select"
        ? "This field is required."
        : "");
    if (message) element.setCustomValidity(message);
    setError(element.validationMessage);
  }

  const showError = touched && !!error;
  return (
    <div className={("field-control " + className).trim()}>
      <label htmlFor={id}>{label}</label>
      <Input
        {...props}
        id={id}
        aria-describedby={
          [hint && id + "-hint", showError && id + "-error"]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={showError || undefined}
        onInput={(event) => {
          check(event.currentTarget);
          onValueChange?.();
        }}
        onInvalid={(event) => check(event.currentTarget, { reveal: true })}
        onBlur={(event) => check(event.currentTarget, { reveal: true })}
        onPaste={
          paste
            ? (event) => {
                const value = paste(event.clipboardData.getData("text"));
                if (!value) return;
                event.preventDefault();
                event.currentTarget.value = value;
                check(event.currentTarget);
                onValueChange?.();
              }
            : undefined
        }
      >
        {children}
      </Input>
      {hint && (
        <small id={id + "-hint"} className="field-hint">
          {hint}
        </small>
      )}
      {characterCount && props.maxLength && (
        <small aria-hidden="true" className="field-hint character-count">
          {count.toLocaleString("en-IN")} /{" "}
          {props.maxLength.toLocaleString("en-IN")}
        </small>
      )}
      {showError && (
        <small id={id + "-error"} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}

function nationalPhonePaste(text) {
  const raw = text.trim();
  // Recognise common formatting without guessing or rewriting other numbers.
  if (!/^(?:\+91[\s.-]*)?[\d\s().-]+$/.test(raw)) return null;
  const number = raw.replace(/^\+91/, "").replace(/\D/g, "");
  if (/^\d{10}$/.test(number)) return number;
  return null;
}

export function PhoneField({ defaultValue, className, hint, onValueChange }) {
  return (
    <CounterField
      label="Phone number"
      name="phone"
      className={className}
      type="tel"
      inputMode="numeric"
      autoComplete="tel-national"
      pattern="[0-9]{10}"
      title="Enter a 10-digit phone number."
      maxLength={24}
      required
      hint={hint}
      defaultValue={defaultValue}
      placeholder="10-digit mobile number"
      paste={nationalPhonePaste}
      onValueChange={onValueChange}
      validate={(value) =>
        /^\d{10}$/.test(value) ? "" : "Enter a 10-digit phone number."
      }
    />
  );
}

export function ReferenceCopy({ reference, targetId }) {
  const clipboardActive = useRef(false);
  const [message, setMessage] = useState("");
  const copied = message === "Reference copied.";

  async function copy() {
    if (!reference || clipboardActive.current) return;
    clipboardActive.current = true;
    try {
      if (!navigator.clipboard?.writeText) throw Error("Clipboard unavailable");
      await navigator.clipboard.writeText(reference);
      setMessage("Reference copied.");
    } catch {
      const target = targetId && document.getElementById(targetId);
      if (target && window.getSelection) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(target);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setMessage("Couldn’t copy automatically. Select and copy the reference.");
    } finally {
      clipboardActive.current = false;
    }
  }

  return (
    <div className="reference-copy">
      <button type="button" className="btn-secondary" onClick={copy}>
        {copied ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Copy size={15} aria-hidden="true" />
        )}
        Copy reference
      </button>
      <small role="status" className="counter-status-copy">
        {message}
      </small>
    </div>
  );
}
