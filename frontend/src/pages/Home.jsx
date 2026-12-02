import { Link } from "react-router-dom";
import {
  ArrowRight,
  Files,
  Layers3,
  MessageSquareText,
  Printer,
  ScanLine,
} from "lucide-react";
const shortcuts = [
  {
    Icon: Printer,
    name: "Document printing",
    detail: "Black & white or colour, single- or double-sided.",
    to: "/print",
  },
  {
    Icon: ScanLine,
    name: "Xerox copies",
    detail: "Choose your copy count for each document.",
    to: "/print?service=xerox",
  },
  {
    Icon: Layers3,
    name: "Lamination & binding",
    detail: "Add finishing to a print or Xerox order.",
    to: "/print#finishing-options",
  },
  {
    Icon: Files,
    name: "Application assistance",
    detail: "Find notices, required documents and next steps.",
    to: "/services?section=jobs",
  },
];
export default function Home() {
  return (
    <main className="desk-page storefront-home">
      <div className="desk-hero">
        <div className="hero-intro">
          <p className="eyebrow">
            <i /> Printing, Xerox &amp; document services
          </p>
          <h1>
            Service counter
            <span className="ink-dot" aria-hidden="true">
              .
            </span>
          </h1>
          <p className="intro-copy">
            Send your files, choose your print and finishing options, and check
            when your order is ready to collect.
          </p>
          <div className="actions">
            <Link className="btn-primary" to="/print">
              Start a print order <ArrowRight size={17} />
            </Link>
            <Link className="plain-link" to="/track">
              Track an order
            </Link>
          </div>
        </div>
        <aside className="rate-folio" aria-label="Counter rates">
          <div className="folio-top">
            <span>A&amp;A rate card</span>
            <ScanLine size={21} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="folio-mid">
            <span className="folio-label">Standard black-and-white rates</span>
            <strong>Print &amp; copy</strong>
          </div>
          <dl>
            <div>
              <dt>B&amp;W print</dt>
              <dd>
                ₹2 <small>/ page</small>
              </dd>
            </div>
            <div>
              <dt>B&amp;W Xerox</dt>
              <dd>
                ₹5 <small>/ first page</small>
              </dd>
            </div>
          </dl>
          <div className="folio-actions">
            <Link to="/print?service=xerox" className="folio-link">
              Start a Xerox order <ArrowRight size={15} />
            </Link>
            <Link to="/services?section=rates" className="folio-link">
              All printing rates <ArrowRight size={15} />
            </Link>
          </div>
        </aside>
      </div>
      <section className="home-section" aria-labelledby="services-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">01 / Directory</p>
            <h2 id="services-heading">Start with a service</h2>
          </div>
          <Link className="plain-link" to="/services">
            View all services <ArrowRight size={16} />
          </Link>
        </div>
        <div className="shortcut-grid">
          {shortcuts.map(({ Icon, name, detail, to }, idx) => (
            <Link key={name} to={to} className="service-shortcut">
              <span className="shortcut-top">
                <Icon size={23} strokeWidth={1.55} />
                <small>0{idx + 1}</small>
              </span>
              <span className="shortcut-name">{name}</span>
              <span className="shortcut-detail">{detail}</span>
              <ArrowRight className="shortcut-arrow" size={17} />
            </Link>
          ))}
        </div>
      </section>
      <section className="support-strip">
        <div>
          <MessageSquareText size={20} />
          <span>
            <b>Not sure what to submit?</b> Ask about a fee, document or service
            before you order.
          </span>
        </div>
        <Link className="plain-link" to="/enquiry">
          Send an enquiry <ArrowRight size={14} />
        </Link>
      </section>
    </main>
  );
}
