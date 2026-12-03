import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { ArrowRight, Layers3, Search } from "lucide-react";
import { FEATURES, fromCatalogue, matchesFeature, request } from "../lib/desk";
const nav = [
  ["Home", "/"],
  ["Services", "/services"],
  ["Track order", "/track"],
  ["Enquire", "/enquiry"],
];

function FeatureSearch({ features, onOpen, catalogState }) {
  const [open, setOpen] = useState(false),
    [value, setValue] = useState(""),
    [active, setActive] = useState(-1);
  const input = useRef(null),
    panel = useRef(null);
  const id = useId(),
    navigate = useNavigate();
  const results = useMemo(
    () => features.filter((i) => matchesFeature(i, value)),
    [features, value],
  );
  const selected = active >= 0 && active < results.length ? active : -1;
  function show() {
    setOpen(true);
    onOpen();
  }
  function close() {
    setOpen(false);
    setValue("");
    setActive(-1);
  }
  function choose(item) {
    if (!item) return;
    close();
    input.current?.blur();
    navigate(item.to);
  }
  useEffect(() => {
    const key = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
        onOpen();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onOpen]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!panel.current?.contains(e.target)) {
        setOpen(false);
        setActive(-1);
        setValue("");
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (open && selected >= 0)
      document
        .getElementById(id + "-" + selected)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, selected, id]);
  function keys(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      input.current?.focus();
      close();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      show();
      if (!results.length) return;
      const next =
        e.key === "ArrowDown"
          ? (selected + 1) % results.length
          : selected <= 0
            ? results.length - 1
            : selected - 1;
      setActive(next);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      choose(results[selected >= 0 ? selected : 0]);
    }
  }
  return (
    <div
      className="feature-search"
      ref={panel}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <Search size={18} aria-hidden="true" className="search-glyph" />
      <input
        id="feature-search"
        autoComplete="off"
        spellCheck={false}
        ref={input}
        type="text"
        role="combobox"
        aria-label="Search features"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={
          open && selected >= 0 ? id + "-" + selected : undefined
        }
        placeholder="Search features"
        value={value}
        onFocus={show}
        onClick={show}
        onChange={(e) => {
          setValue(e.target.value);
          setActive(-1);
          show();
        }}
        onKeyDown={keys}
      />
      <kbd className="search-shortcut" aria-hidden="true">
        Ctrl K
      </kbd>
      {open && (
        <div
          className="feature-tray"
          role="region"
          aria-label="Feature results"
          tabIndex={0}
          onKeyDown={keys}
        >
          <div className="tray-heading">
            <span>{value ? "Matching features" : "Available features"}</span>
            <span aria-hidden="true">
              {String(results.length).padStart(2, "0")}
            </span>
            <span role="status" className="sr-only">
              {results.length} {results.length === 1 ? "feature" : "features"}
            </span>
          </div>
          <ul id={id} role="listbox" aria-label="Available features">
            {results.map((item, i) => (
              <li
                id={id + "-" + i}
                key={item.id}
                role="option"
                aria-label={item.name + " " + item.type}
                aria-selected={selected === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
                className={selected === i ? "current" : ""}
              >
                <span>{item.name}</span> <small>{item.type}</small>
              </li>
            ))}
          </ul>
          {catalogState === "error" && (
            <p className="search-notice" role="status">
              Core features shown. Additional counter listings are unavailable.
            </p>
          )}
          {!results.length && (
            <p className="empty-text" role="status">
              No matching features. Try “Xerox” or “track”.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
export default function PublicShell() {
  const location = useLocation();
  const [rows, setRows] = useState([]),
    [catalogState, setCatalogState] = useState("idle");
  const need = location.pathname === "/services";
  const [requested, setRequested] = useState(false),
    [attempt, retry] = useState(0);
  const fetchNow = need || requested;
  useEffect(() => {
    if (!fetchNow) return;
    const ctrl = new AbortController();
    request("/orders/services", { signal: ctrl.signal })
      .then((data) => {
        if (!ctrl.signal.aborted) {
          setRows(Array.isArray(data.services) ? data.services : []);
          setCatalogState("ready");
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCatalogState("error");
      });
    return () => ctrl.abort();
  }, [fetchNow, attempt]);
  useEffect(() => {
    const routeNames = {
      "/": "Service counter",
      "/print": "Print & Xerox",
      "/services": "Services",
      "/enquiry": "Send an enquiry",
      "/track": "Track an order",
      "/application": "Application assistance",
    };
    document.title =
      (routeNames[location.pathname] || "Page not found") +
      " | A&A Online Services";
    if (!location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname, location.search, location.hash]);
  const features = useMemo(() => [...FEATURES, ...fromCatalogue(rows)], [rows]);
  const openCatalogue = useCallback(() => {
    setRequested(true);
  }, []);
  const serviceRoute =
    location.pathname === "/print" &&
    new URLSearchParams(location.search).get("service") === "xerox"
      ? "xerox"
      : location.pathname.slice(1) || "home";
  return (
    <div className="desk" data-desk-page={serviceRoute}>
      <a href="#desk-content" className="skip-link">
        Skip to content
      </a>
      <header className="desk-nav">
        <div className="desk-nav-inner">
          <FeatureSearch
            key={location.key}
            catalogState={catalogState}
            features={features}
            onOpen={openCatalogue}
          />
          <nav aria-label="Main navigation">
            {nav.map(([name, to]) => (
              <NavLink end key={to} to={to}>
                {name}
              </NavLink>
            ))}
          </nav>
          <Link to="/" className="brand">
            <span className="brand-emblem" aria-hidden="true">
              <Layers3 size={17} strokeWidth={1.7} />
            </span>
            <span className="brand-mark">A&amp;A</span>{" "}
            <span className="brand-name">Online Services</span>
            <span className="sr-only"> home</span>
          </Link>
          <Link to="/print" className="nav-action">
            Start order <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <div id="desk-content" tabIndex={-1}>
        <Outlet
          key={location.pathname + location.search}
          context={{
            features,
            catalogState,
            reloadCatalogue: () => {
              setCatalogState("idle");
              retry((i) => i + 1);
            },
          }}
        />
      </div>
      <footer className="desk-footer">
        <span>
          <b>A&amp;A</b> Online Services
        </span>
        <Link to="/enquiry">
          Contact the counter <ArrowRight size={15} />
        </Link>
      </footer>
    </div>
  );
}
