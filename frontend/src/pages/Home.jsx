import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  Copy,
  FileText,
  Layers3,
  PackageCheck,
  Printer,
} from "lucide-react";
import "./GlassHome.css";

const SERVICES = [
  {
    id: "print",
    label: "Document printing",
    action: "Start a print order",
    description: "Choose black and white or colour, sides and quantity.",
    to: "/print",
    Icon: Printer,
    alt: "Rows of copper-coloured rollers inside a commercial printing press",
  },
  {
    id: "xerox",
    label: "Xerox copies",
    action: "Start a Xerox order",
    description: "Send a document for black-and-white or colour copies.",
    to: "/print?service=xerox",
    Icon: Copy,
    alt: "A hand aligning a sheet on the copier glass",
  },
  {
    id: "finishing",
    label: "Lamination & binding",
    action: "See finishing options",
    description: "Add lamination or spiral binding to a print order.",
    to: "/print#finishing-options",
    Icon: Layers3,
    alt: "Black spiral binding on an open notebook",
  },
  {
    id: "applications",
    label: "Application assistance",
    action: "Browse application notices",
    description: "Check notices and the documents you’ll need.",
    to: "/services?section=jobs",
    Icon: FileText,
    alt: "A blue pen poised over a paper form",
  },
  {
    id: "track",
    label: "Track an order",
    action: "Check order status",
    description: "Find your request using its reference and phone number.",
    to: "/track",
    Icon: PackageCheck,
    alt: "Hands arranging protective paper inside a cardboard parcel.",
  },
];
const number = (value) => String(value).padStart(2, "0");
const photo = (item, size = "") =>
  `/visuals/${item.id}${size ? "-" + size : ""}.webp`;

export default function Home() {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  const id = useId();
  const headers = useRef([]);
  const item = SERVICES[index];
  function select(i) {
    if (i === index) setOpen((value) => !value);
    else {
      setIndex(i);
      setOpen(true);
    }
  }
  function cycle(direction) {
    setIndex((i) => (i + direction + SERVICES.length) % SERVICES.length);
    setOpen(true);
  }
  function moveFocus(event, i) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const target = {
      ArrowDown: (i + 1) % SERVICES.length,
      ArrowUp: (i + SERVICES.length - 1) % SERVICES.length,
      Home: 0,
      End: SERVICES.length - 1,
    }[event.key];
    if (typeof target === "number") {
      event.preventDefault();
      headers.current[target]?.focus();
    }
  }
  return (
    <main className="desk-page glass-home">
      <div className="glass-stage">
        <header className="glass-intro">
          <p className="glass-eyebrow">
            <span aria-hidden="true" /> PRINTING, XEROX &amp; DOCUMENT SERVICES
          </p>
          <h1 className="glass-title">
            Service counter<span aria-hidden="true">.</span>
          </h1>
          <p className="glass-lead">
            Order prints and copies, add finishing, or check when your order is
            ready to collect.
          </p>
        </header>
        <figure
          className={`glass-visual glass-visual-${item.id}`}
          aria-label="Service gallery"
        >
          <img
            key={item.id}
            className="glass-photo"
            src={photo(item)}
            srcSet={`${photo(item, 720)} 720w, ${photo(item)} 1500w`}
            sizes="(max-width: 680px) calc(100vw - 3rem), (max-width: 880px) calc(100vw - 7rem), (max-width: 1344px) 55vw, 740px"
            alt={item.alt}
            fetchPriority={index === 0 ? "high" : "auto"}
            decoding="async"
          />
          <span className="glass-visual-tag" aria-hidden="true">
            <span /> A&amp;A / SERVICE GALLERY
          </span>
          <figcaption className="glass-caption">
            <div
              className="glass-caption-copy"
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="glass-coordinate">
                {number(index + 1)} / {number(SERVICES.length)}
              </span>
              <strong>{item.label}</strong>
            </div>
            <div className="glass-visual-controls">
              <button
                type="button"
                aria-label="Previous service"
                onClick={() => cycle(-1)}
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next service"
                onClick={() => cycle(1)}
              >
                <ArrowRight size={20} aria-hidden="true" />
              </button>
            </div>
          </figcaption>
        </figure>
        <section
          className="glass-switchboard"
          aria-labelledby={id + "-services"}
        >
          <h2 id={id + "-services"} className="sr-only">
            Choose a service
          </h2>
          <div className="glass-service-list">
            {SERVICES.map(
              ({ id: service, label, action, description, to, Icon }, i) => {
                const active = i === index && open;
                const rowId = id + "-" + service;
                return (
                  <div
                    key={service}
                    className="glass-service-row"
                    data-expanded={active}
                  >
                    <h3>
                      <button
                        type="button"
                        id={rowId}
                        ref={(node) => {
                          headers.current[i] = node;
                        }}
                        aria-controls={rowId + "-panel"}
                        aria-expanded={active}
                        onClick={() => select(i)}
                        onKeyDown={(event) => moveFocus(event, i)}
                      >
                        <span className="glass-row-num" aria-hidden="true">
                          {number(i + 1)}
                        </span>
                        <Icon size={20} strokeWidth={1.65} aria-hidden="true" />
                        <span>{label}</span>
                        <ChevronDown
                          className="glass-chevron"
                          size={18}
                          aria-hidden="true"
                        />
                      </button>
                    </h3>
                    <div
                      id={rowId + "-panel"}
                      role="region"
                      aria-labelledby={rowId}
                      className="glass-service-detail"
                      hidden={!active}
                    >
                      {active && (
                        <>
                          <img
                            src={photo(SERVICES[i], 240)}
                            alt=""
                            decoding="async"
                            className="glass-service-thumb"
                          />
                          <p id={rowId + "-description"}>{description}</p>
                          <Link
                            to={to}
                            className="glass-service-action"
                            aria-describedby={rowId + "-description"}
                          >
                            <span>{action}</span>
                            <span className="glass-launch" aria-hidden="true">
                              <ArrowUpRight size={21} />
                            </span>
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                );
              },
            )}
          </div>
        </section>
      </div>
      <div className="glass-utilities">
        <aside className="glass-utility glass-rates" aria-label="Counter rates">
          <div className="glass-utility-title">
            <p className="glass-kicker">COUNTER RATES</p>
            <h2>Print &amp; copy</h2>
          </div>
          <dl className="glass-prices">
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
          <div className="glass-utility-links">
            <Link to="/print?service=xerox">
              Start a Xerox order <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/services?section=rates">
              All printing rates <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </aside>
        <section
          className="glass-utility glass-help"
          aria-labelledby={id + "-help"}
        >
          <CircleHelp size={22} strokeWidth={1.6} aria-hidden="true" />
          <div className="glass-utility-title">
            <h2 id={id + "-help"}>Need a hand?</h2>
            <p>Ask the counter about a file, fee or service.</p>
          </div>
          <div className="glass-utility-links">
            <Link to="/enquiry">
              Send an enquiry <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/services">
              View all services <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
