# A&A Online Services

Customer service desk for printing and Xerox requests, finishing, enquiries and order tracking. The React frontend is hosted on Vercel. The Express API stores orders and documents in Supabase and accepts Razorpay payments.

## Run against an isolated shop

Use Node 24.22.3. Create a separate Supabase project and run `backend/db/new-supabase.sql` only in that new, empty database. Apply `backend/db/migrations/001_admin_sessions.sql` after the bootstrap. Add a staff user through a trusted administrator connection with a unique email and a bcrypt password hash. There is no built-in staff login.

Configure these secrets on the API host (never on Vercel or in browser variables):

| Setting | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Isolated Supabase project and server service role |
| `JWT_SECRET` | A securely generated secret of at least 32 bytes |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay credentials; use test-mode keys in staging |
| `RAZORPAY_WEBHOOK_SECRET` | Signing secret for the matching `/api/payments/webhook` endpoint |
| `FRONTEND_URLS` | Comma-separated exact HTTPS storefront origins for production-mode deployments |
| `NODE_ENV` | Set to `production` on public deployments to enable production configuration enforcement |
| `TRUST_PROXY` | Set `true` only if there is exactly one trusted reverse proxy hop |
| `CLAMAV_SOCKET_PATH` | Private Unix socket for a local ClamAV daemon with current signatures and `StreamMaxLength` of at least 10 MB; public imports fail closed without it. |
| `APPLICATION_TARIFFS_JSON` | Optional list of business-approved application fees. Leave unset to keep paid applications unavailable. |

A tariff specifies `type` (`job` or `scholarship`), `name`, optional `number`, `government_paise`, `service_paise`, and an ISO `expires_at`. Prices are configured on the API, not taken from browser form fields. Verify authoritative fees before publishing a tariff.

Run `npm ci && npm start` in `backend` and `npm ci && npm run dev` in `frontend`. For Vercel set its project root to `frontend`, use the Vite preset, and set `VITE_API_URL` in production and `VITE_PREVIEW_API_URL` for an isolated preview. Do not copy the production API URL into preview.

## Checks and release

See the [release checklist](docs/release-checklist.md) for test commands, provider checks, cutover and rollback steps. The automated checks use synthetic data only. Do not use customer files, real payment details, or live orders in tests.
