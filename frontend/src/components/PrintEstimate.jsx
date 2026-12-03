import { useState } from "react";
import { Link } from "react-router-dom";
import "./PrintEstimate.css";

export default function PrintEstimate() {
  const [mode, setMode] = useState("bw");
  const [sides, setSides] = useState("single");
  const [pages, setPages] = useState("1");
  const count = Number(pages);
  const valid = Number.isSafeInteger(count) && count > 0 && count <= 9999;
  const single = mode === "color" ? 5 : 2;
  const double = mode === "color" ? 8 : 3;
  const duplex = sides === "double";
  const sheets = duplex ? Math.ceil(count / 2) : count;
  const price = duplex ? Math.floor(count / 2) * double + (count % 2) * single : count * single;
  return (
    <section id="print-estimate" className="print-workbench" aria-labelledby="workbench-title">
      <div className="workbench-options">
        <h2 id="workbench-title">Estimate your print</h2>
        <p>Price one copy before uploading your document.</p>
        <div className="workbench-fields">
          <fieldset><legend>Ink</legend><div className="ink-switch">
            {[["bw", "Black & white"], ["color", "Colour"]].map(([value, label]) => (
              <label key={value}><input type="radio" name="estimate-ink" value={value}
                checked={mode === value} onChange={() => setMode(value)} /><span>{label}</span></label>
            ))}
          </div></fieldset>
          <label>Pages<input type="number" min="1" max="9999" step="1" value={pages}
            aria-invalid={!valid} onChange={event => setPages(event.target.value)} /></label>
          <label>Print sides<select value={sides} onChange={event => setSides(event.target.value)}>
            <option value="single">Single-sided</option><option value="double">Double-sided</option>
          </select></label>
        </div>
      </div>
      <div className="workbench-ticket">
        <div className="ticket-heading"><span>A&amp;A</span><span>Print estimate</span></div>
        <div aria-live="polite" aria-atomic="true" className="ticket-total">
          <strong>{valid ? "₹" + price.toLocaleString("en-IN") : "—"}</strong>
          <span>{valid ? sheets.toLocaleString("en-IN") + (sheets === 1 ? " sheet" : " sheets") + " · one copy" : "Enter 1–9,999 pages."}</span>
        </div>
        <p>Finishing is extra. Final price follows file review.</p>
        <Link to={"/print?ink=" + mode + "&sides=" + sides}>Print with these options</Link>
      </div>
    </section>
  );
}
