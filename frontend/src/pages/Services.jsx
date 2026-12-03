import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { ArrowRight, ExternalLink, Search, X } from "lucide-react";
import { matchesFeature, request, safeUrl } from "../lib/desk";
import PrintEstimate from "../components/PrintEstimate";
const sources = [
  ["Aadhaar", "https://myaadhaar.uidai.gov.in/"],
  ["PAN / Income Tax", "https://www.incometax.gov.in/iec/foportal/"],
  ["Passport Seva", "https://www.passportindia.gov.in/"],
  ["Telangana ration card", "https://epds.telangana.gov.in/"],
  ["IRCTC rail bookings", "https://www.irctc.co.in/"],
  ["TTD Darshan", "https://ttdevasthanams.ap.gov.in/"],
];
const RATES = [
  ["B&W print", "₹2 / single side", "₹3 / double-sided sheet"],
  ["Colour print", "₹5 / single side", "₹8 / double-sided sheet"],
  ["B&W Xerox", "₹5 / first page", "₹3 / additional page"],
  ["Colour Xerox", "₹10 / first page", "₹6 / additional page"],
  ["Lamination", "₹20 / printed page", "Added to print charges"],
  ["Spiral binding", "₹40 / order", "Added to print charges"],
];
function date(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      });
}
function Notices({ kind }) {
  const [feed, setFeed] = useState(null),
    [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    request("/opportunities", { signal: ctrl.signal })
      .then((data) => {
        if (!ctrl.signal.aborted) setFeed(data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setError("The notice feed could not be loaded.");
      });
    return () => ctrl.abort();
  }, [attempt]);
  const items = Array.isArray(feed?.[kind]) ? feed[kind] : [];
  return (
    <section className="surface notices">
      <h2>{kind === "jobs" ? "Job notices" : "Scholarships"}</h2>
      <p>
        Read the official notice before sharing documents or starting an
        application.
      </p>
      {error ? (
        <div role="status">
          {error}{" "}
          <button
            className="plain-link"
            onClick={() => {
              setError("");
              retry((v) => v + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : !feed ? (
        <p role="status">Loading notices…</p>
      ) : (
        <>
          {!!(feed.stale || feed.warnings?.length) && (
            <p className="callout" role="status">
              Some sources could not be refreshed. Check dates on the official
              notice.
            </p>
          )}
          {!items.length && (
            <p className="callout">
              No notices are listed here right now.{" "}
              <Link className="plain-link" to="/enquiry">
                Ask the counter
              </Link>
            </p>
          )}
          {items.map((item, i) => {
            const title = item?.title || item?.name;
            if (!title) return null;
            const ending = date(item.application_end);
            const closed =
              item.status === "closed" ||
              (ending &&
                String(item.application_end).slice(0, 10) <
                  new Date().toLocaleDateString("en-CA", {
                    timeZone: "Asia/Kolkata",
                  }));
            const official =
              safeUrl(item.official_apply_url) ||
              safeUrl(item.official_notification_url) ||
              safeUrl(item.source_url);
            const pdf = safeUrl(item.notification_pdf_url);
            const docs =
              item.customer_requirements?.documents || item.required_documents;
            return (
              <article key={item.id || i} className="notice-item">
                <div>
                  <small>{item.organization || item.region || "Notice"}</small>
                  <h3>{title}</h3>
                  <p>
                    {closed
                      ? "Applications closed"
                      : ending
                        ? "Listed closing date: " + ending
                        : "Check the official notice for dates."}
                  </p>
                  {Array.isArray(docs) && docs.length > 0 && (
                    <details>
                      <summary>Document checklist</summary>
                      <ul>
                        {docs.map((d, idx) => (
                          <li key={idx}>
                            {typeof d === "string"
                              ? d
                              : d?.name || d?.title || "See official notice"}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="actions">
                    {official && (
                      <a
                        className="plain-link"
                        href={official}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Official notice <ExternalLink size={13} />
                      </a>
                    )}
                    {pdf && pdf !== official && (
                      <a
                        className="plain-link"
                        href={pdf}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Notice PDF <ExternalLink size={13} />
                      </a>
                    )}
                    {!closed && (
                      <Link
                        className="plain-link"
                        to="/application"
                        state={{
                          opportunity: item,
                          applicationType:
                            kind === "jobs" ? "job" : "scholarship",
                        }}
                      >
                        Check application options <ArrowRight size={14} />
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
export default function Services() {
  const { features, catalogState, reloadCatalogue } = useOutletContext();
  const [params] = useSearchParams(),
    active = params.get("section") || "directory",
    [filter, setFilter] = useState("");
  const directoryInput = useRef(null);
  const sections = [
    ["directory", "Directory"],
    ["rates", "Print rates"],
    ["jobs", "Job notices"],
    ["scholarships", "Scholarships"],
    ["portals", "Official portals"],
  ];
  const selected = sections.some(([v]) => v === active) ? active : "directory";
  const visible = features.filter(
    (f) => f.id !== "directory" && matchesFeature(f, filter),
  );
  return (
    <main className="desk-page">
      <div className="page-title">
        <p className="eyebrow">A&amp;A / Directory</p>
        <h1>Services</h1>
        <p>
          Choose a task, check the print rates, or get help from the counter.
        </p>
      </div>
      <nav className="section-nav" aria-label="Directory sections">
        {sections.map(([id, label]) => (
          <Link
            key={id}
            aria-current={selected === id ? "page" : undefined}
            to={id === "directory" ? "/services" : "/services?section=" + id}
          >
            {label}
          </Link>
        ))}
      </nav>
      {selected === "directory" && (
        <section className="surface">
          <div className="section-heading">
            <h2>Service directory</h2>
            <div className="directory-filter">
              <Search size={17} aria-hidden="true" />
              <input
                className="table-filter"
                aria-label="Filter directory"
                autoComplete="off"
                ref={directoryInput}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter directory"
              />
              {filter && (
                <button
                  className="directory-clear"
                  type="button"
                  aria-label="Clear directory filter"
                  onClick={() => {
                    setFilter("");
                    directoryInput.current?.focus();
                  }}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {catalogState === "error" && (
            <p className="callout" role="status">
              Additional counter listings could not be loaded.{" "}
              <button className="plain-link" onClick={reloadCatalogue}>
                Try again
              </button>
            </p>
          )}
          <p className="directory-count" role="status">
            {visible.length
              ? `${visible.length} ${visible.length === 1 ? "service" : "services"}`
              : "No services match that search."}
          </p>
          <div className="directory-list">
            {visible.map((item) => (
              <Link key={item.id} to={item.to}>
                <span>{item.name}</span>
                <small>{item.type}</small>
                <ArrowRight size={16} />
              </Link>
            ))}
          </div>
        </section>
      )}
      {selected === "rates" && <PrintEstimate />}
      {selected === "rates" && (
        <section className="surface">
          <h2>Print rates</h2>
          <p>
            For double-sided printing with an odd number of pages, the last page
            is charged at the single-side rate.
          </p>
          <div className="rates-list">
            {RATES.map(([type, first, next]) => (
              <div key={type}>
                <b>{type}</b>
                <span>{first}</span>
                <span>{next}</span>
              </div>
            ))}
          </div>
          <Link to="/print" className="btn-primary">
            Start a print order <ArrowRight size={17} />
          </Link>
        </section>
      )}
      {["jobs", "scholarships"].includes(selected) && (
        <Notices kind={selected} />
      )}
      {selected === "portals" && (
        <section className="surface">
          <h2>Official portals</h2>
          <p>
            These links open outside A&amp;A. For assistance with an application
            or booking, send an enquiry.
          </p>
          <div className="directory-list">
            {sources.map(([label, url]) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                <span>{label}</span>
                <small>External site</small>
                <ExternalLink size={15} />
              </a>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
