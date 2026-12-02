# Browser release checks

Run from `frontend/` on Node 24:

```sh
npm ci
npx --no-install playwright install --with-deps chromium
npm run test:e2e
```

Playwright builds the actual application with a reserved fixture API origin, serves it on loopback, and exercises it in desktop Chromium and an Android-sized touch viewport. Neither customers nor external providers receive a request. The fixtures reject unknown API routes and attempted external traffic; the mock checkout never takes a payment. An existing compatible headless browser can be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

The matrix runs the same 25 checks in both profiles. Coverage includes:

- The home selector’s five real destinations, photo and text changes, keyboard focus, gallery navigation, and reduced motion. Photos must decode from local, size-bounded WebPs; the layout is also checked at narrow phone and tablet breakpoints.
- Feature discovery (keyboard, touch, advertised destinations, live-catalogue additions, deduplication), directory filtering and automated WCAG checks.
- Synthetic PDF and image uploads, unsupported-file feedback, finishing and live estimates, receipt copying, pending/dismissed payments, payment and order refresh, and enquiries.
- Application quote availability, fee-change review before payment, and staff sign-in, verification order, and expiry.

Set `AA_E2E_CAPTURE=1` when running the suite to save the default home and selected Xerox screenshots in `test-results/` for both viewports.

These are **frontend contract tests**. They verify real screens and requests against deterministic replies, not Razorpay capture, Supabase storage/privacy, actual provider webhooks, or real-device/screen-reader accessibility. Run the backend tests and the connected staging checks in `docs/release-checklist.md` before promotion. Failure traces and screenshots are local build artifacts and not committed.
