import { Link } from "react-router-dom";
import { MessageSquare, ReceiptText } from "lucide-react";
import PrintEstimate from "../components/PrintEstimate";
import ServiceGallery from "../openui/ServiceGallery";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./GlassHome.css";

export default function Home() {
  return (
    <main className="desk-page glass-home">
      <ServiceGallery />
      <PrintEstimate />
      <div className="counter-utilities">
        <aside className="counter-rates" aria-label="Counter rates">
          <h2><ReceiptText size={21} aria-hidden="true" /> Print &amp; copy rates</h2>
          <dl><div><dt>B&amp;W print</dt><dd>₹2 <small>/ page</small></dd></div>
            <div><dt>B&amp;W Xerox</dt><dd>₹5 <small>/ first page</small></dd></div></dl>
          <div className="counter-links"><Link to="/services?section=rates">All printing rates</Link><Link to="/print?service=xerox">Start a Xerox order</Link></div>
        </aside>
        <section className="counter-help">
          <h2><MessageSquare size={21} aria-hidden="true" /> Ask the counter</h2>
          <p>Need help with a file, fee or application?</p>
          <Link to="/enquiry">Send an enquiry</Link>
        </section>
      </div>
    </main>
  );
}
