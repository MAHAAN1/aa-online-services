import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import PublicShell from "./components/PublicShell";
import Home from "./pages/Home";
const Services = lazy(() => import("./pages/Services"));
const TrackOrder = lazy(() => import("./pages/TrackOrder"));
const Enquiry = lazy(() => import("./pages/Enquiry"));
const PrintOrder = lazy(() => import("./pages/PrintOrder"));
const Application = lazy(() => import("./pages/Application"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
function NotFound() {
  return (
    <main className="desk-page">
      <p className="eyebrow">404 / Not found</p>
      <h1>Page not found</h1>
      <Link className="plain-link" to="/">
        Return to the service counter
      </Link>
    </main>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <p className="route-loading" role="status">
            Opening service…
          </p>
        }
      >
        <Routes>
          <Route element={<PublicShell />}>
            <Route index element={<Home />} />
            <Route path="services" element={<Services />} />
            <Route path="print" element={<PrintOrder />} />
            <Route path="application" element={<Application />} />
            <Route path="enquiry" element={<Enquiry />} />
            <Route path="track" element={<TrackOrder />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<Admin />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
