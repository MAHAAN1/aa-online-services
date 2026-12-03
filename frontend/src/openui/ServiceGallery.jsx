import { useId } from "react";
import { Link } from "react-router-dom";
import { action, createLibrary, defineComponent, Renderer, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, FileText, Layers3, PackageCheck, Printer } from "lucide-react";

const services = [
  { id: "print", label: "Document printing", action: "Start a print order", to: "/print", Icon: Printer,
    description: "Choose black and white or colour, single or double sided, and how many copies you need.",
    detail: "Black & white from ₹2 per page", alt: "Copper ink rollers inside a printing press" },
  { id: "xerox", label: "Xerox copies", action: "Start a Xerox order", to: "/print?service=xerox", Icon: Copy,
    description: "Upload your original and choose black-and-white or colour copies for collection.",
    detail: "Black & white from ₹5 for the first page", alt: "A sheet being positioned on the copier glass" },
  { id: "finishing", label: "Lamination & binding", action: "See finishing options", to: "/print#finishing-options", Icon: Layers3,
    description: "Protect printed sheets with lamination or add spiral binding to a report.",
    detail: "Lamination or spiral binding", alt: "Wire spiral binding beside closely ruled paper" },
  { id: "applications", label: "Application assistance", action: "Browse application notices", to: "/services?section=jobs", Icon: FileText,
    description: "Browse job and scholarship notices and check the documents an application needs.",
    detail: "Job and scholarship notices", alt: "A pen at the signature line of a paper form" },
  { id: "track", label: "Track an order", action: "Check order status", to: "/track", Icon: PackageCheck,
    description: "Find your order or enquiry with the reference number and phone number you used.",
    detail: "Use your reference and phone number", alt: "Hands wrapping paper around an order in a box" },
];
const photo = (service, width) => `/visuals/${service.id}${width ? `-${width}` : ""}.webp`;
const serviceIndex = z.number().int().min(0).max(services.length - 1);

function SpotlightView({ props: { index, previous, next } }) {
  const item = services[index];
  const trigger = useTriggerAction();
  return (
    <figure className={`counter-hero hero-${item.id}`} aria-label="Service gallery">
      <Link to={item.to} className="hero-picture" aria-label={`Open ${item.label}`}>
        <img key={item.id} src={photo(item)} srcSet={`${photo(item, 720)} 720w, ${photo(item)} 1500w`}
          sizes="(max-width: 620px) 100vw, (max-width: 1380px) 72vw, 960px" alt={item.alt}
          decoding="async" fetchPriority={index === 0 ? "high" : "auto"} />
      </Link>
      <header className="hero-words">
        <p className="counter-kicker">Print &amp; document services</p>
        <h1>Service <em>counter<span aria-hidden="true">.</span></em></h1>
        <p className="hero-lead">Print a document, finish a report or get help with an application.</p>
        <Link className="counter-primary" to={item.to}><item.Icon size={18} aria-hidden="true" />{item.action}</Link>
        {item.id === "print" && <a className="hero-estimate-link" href="#print-estimate">Estimate a print</a>}
      </header>
      <figcaption className="hero-caption">
        <div aria-live="polite" aria-atomic="true">
          <strong>{item.label}</strong>
          <span>{item.detail}</span>
        </div>
        <div className="hero-controls">
          <button type="button" aria-label="Previous service" onClick={() => trigger("Previous service", undefined, previous)}><ChevronLeft size={20} /></button>
          <button type="button" aria-label="Next service" onClick={() => trigger("Next service", undefined, next)}><ChevronRight size={20} /></button>
        </div>
      </figcaption>
    </figure>
  );
}
const Spotlight = defineComponent({ name: "Spotlight", description: "The current service and its local photo.",
  props: z.object({ index: serviceIndex, previous: action(), next: action() }), component: SpotlightView });

function focusNeighbour(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const buttons = [...event.currentTarget.closest(".service-grid").querySelectorAll("[data-service]")];
  const index = buttons.indexOf(event.currentTarget);
  const next = (index + 1) % buttons.length;
  const previous = (index - 1 + buttons.length) % buttons.length;
  const position = { ArrowLeft: previous, ArrowUp: previous, ArrowRight: next, ArrowDown: next, Home: 0, End: buttons.length - 1 }[event.key];
  if (position === undefined) return;
  event.preventDefault();
  buttons[position].focus();
}
function ServiceChoice({ props: { index, select, expanded } }) {
  const item = services[index];
  const trigger = useTriggerAction();
  const id = useId();
  return (
    <div className="service-choice" data-expanded={expanded}>
      <h3><button type="button" className="service-tile" data-service={item.id} aria-label={item.label}
        id={id} aria-expanded={expanded} aria-controls={id + "-panel"} onKeyDown={focusNeighbour}
        onClick={() => trigger(item.label, undefined, select)}>
        <span className="tile-picture"><img src={photo(item, 240)} alt="" decoding="async" /></span>
        <span className="tile-label">{item.label}</span>
        <span className="tile-mark" aria-hidden="true">{expanded ? <Check size={15} /> : <ChevronDown size={16} />}</span>
      </button></h3>
      <div role="region" id={id + "-panel"} aria-labelledby={id} className="service-detail" hidden={!expanded}>
        {expanded && <>
          <p id={id + "-description"}>{item.description}</p>
          <Link to={item.to} className="detail-action" aria-describedby={id + "-description"}>
            <img src={photo(item, 240)} alt="" decoding="async" />
            <span>{item.action}</span>
          </Link>
        </>}
      </div>
    </div>
  );
}
const Pressable = defineComponent({ name: "Pressable", description: "An accessible service tile with a disclosure panel.",
  props: z.object({ index: serviceIndex, select: action(), expanded: z.boolean() }), component: ServiceChoice });
const Desk = defineComponent({ name: "Desk", description: "A photographic service gallery and its selection grid.",
  props: z.object({ hero: Spotlight.ref, tiles: z.array(Pressable.ref) }),
  component: ({ props, renderNode }) => <>
    {renderNode(props.hero)}
    <section className="service-menu" aria-labelledby="service-menu-heading">
      <div className="service-menu-heading"><h2 id="service-menu-heading">Choose a service</h2><Link to="/services">Full directory</Link></div>
      <div className="service-grid">{renderNode(props.tiles)}</div>
    </section>
  </> });
const library = createLibrary({ root: "Desk", components: [Desk, Spotlight, Pressable] });

// Adapted from the uploaded Open Intelligent UI gallery's “Pressable grid”. Only
// this bundled program is rendered. Route destinations and photos come from the catalog above.
const indices = services.map((_, index) => index);
const program = `root = Desk(hero, tiles)
$service = 0
$open = true
hero = Spotlight($service, Action([@Set($open, true), @Set($service, ($service + ${indices.length} - 1) % ${indices.length})]), Action([@Set($open, true), @Set($service, ($service + 1) % ${indices.length})]))
tiles = @Each(${JSON.stringify(indices)}, "i", Pressable(i, Action([@Set($open, $service == i ? !$open : true), @Set($service, i)]), $open && $service == i))`;

export default function ServiceGallery() {
  return <Renderer response={program} library={library} isStreaming={false} />;
}
