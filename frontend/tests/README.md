# Browser release checks

Run from `frontend/` on Node 24:

```sh
npm ci
npx --no-install playwright install --with-deps chromium
npm run test:e2e
```

Playwright builds the actual application with a reserved fixture API origin, serves it on loopback, and exercises it in desktop Chromium and an Android-sized touch viewport. Neither customers nor external providers receive a request. The fixtures reject unknown API routes and attempted external traffic; the mock checkout never takes a payment. An existing compatible headless browser can be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Coverage includes feature discovery (keyboard, touch, advertised destinations, live-catalogue additions, deduplication); desktop/mobile overflow and automated WCAG checks; synthetic PDF upload, fee/finishing choices, order receipt and tracking; pending and dismissed payments; enquiries; application quote availability and non-default rates; and staff sign-in, verification order, and expiry.

These are **frontend contract tests**. They verify real screens and requests against deterministic replies, not Razorpay capture, Supabase storage/privacy, actual provider webhooks, or real-device/screen-reader accessibility. Run the backend tests and the connected staging checks in `docs/release-checklist.md` before promotion. Failure traces and screenshots are local build artifacts and not committed.
