# Project Rules

These rules apply to every task. Paste them into Antigravity's workspace rules as well as keeping this file in `docs/`.

## Architecture

- Monorepo: `backend/`, `frontend/`, `tests/`, `docs/`.
- One Express server on one port. It serves `/api/*` and the built `frontend/dist`.
- Backend is MVC with these folders: `config`, `models`, `controllers`, `routes`, `services`, `middleware`, `validators`, `utils`.
- Controllers are thin: parse the request, call a service, send the response. Business logic lives in `services/`.
- Models contain schema and indexes only.
- `frontend/src` has three folders: `customer/`, `admin/`, `shared/`.
- `customer/` and `admin/` never import from each other. Both may import from `shared/`. `shared/` imports from neither.
- Admin routes are lazy-loaded so the customer bundle contains no admin code.
- `customer/` and `admin/` each use: `pages`, `components`, `services`, `store`, `hooks`, `routes`.
- Customer is served at `/`, admin at `/admin/*`, API at `/api/*`.
- A page is one file unless it has sub-components; then it gets a folder.

## Code

- All money is stored and computed as integer paise. Convert only for display.
- No hardcoded charge values. They come from `ChargeSettings` in the database.
- Only a signature-verified Razorpay webhook may mark an EMI as Paid.
- The client never sends a payable amount. The server calculates it.
- All secrets come from environment variables, validated at startup with Zod. Nothing secret in frontend code.
- Validate every request body, query and param with a Zod schema in `validators/`.
- Never log OTPs, full phone numbers, passwords, tokens or payment secrets. Exception: the mock WhatsApp provider may print the OTP in development only; it refuses to start when `NODE_ENV` is `production`.
- Loan lookup verifies that the loan exists, is active, and has at least one failed EMI before sending an OTP; no personal customer details are revealed before OTP verification.
- Every admin change to customers, EMIs, charges, staff or settings writes to the activity log.
- No unused code, no placeholder or TODO comments, no `console.log` for debugging. `console.info` and `console.error` are allowed only for startup, shutdown and the error handler. Request logging uses `morgan`. No commented-out code, no dummy data outside seed scripts.
- Reports and receipts are generated on demand from the database. No generated file is stored on disk.
- Use `async/await` with the shared `asyncHandler`. Errors go through `errorHandler`.
- Prefer small, named functions. Files stay under about 250 lines; split when larger.
- Naming: files in `camelCase.js` on the backend, `PascalCase.jsx` for React components and pages, `camelCase.js` for hooks (`useX`), services and stores.
- Do not add dependencies without a stated reason.

## Tests

- All test code lives under `/tests` only, never beside source files, and never mixed into source folders.
- Structure: `tests/backend`, `tests/frontend`, `tests/e2e`.
- Tests are written only when requested as their own task.
- Priority areas: charge calculator, OTP rules, webhook idempotency and signature, role access, bulk upload validation.
- Tests use mocks for Razorpay and WhatsApp/messaging, never live keys.

## UI

- Use only tokens from `docs/DESIGN.md` via `tokens.css` and Tailwind. Never write raw hex values in components.
- No gradients, glassmorphism, heavy shadows, emoji icons or decorative illustrations.
- Fonts: IBM Plex Sans for UI, tabular figures or IBM Plex Mono for amounts. Self-hosted.
- Customer app is designed mobile-first at 360px. Admin tables become stacked cards under 768px.
- Minimum tap target 44px. Input font size 16px on the customer app.
- Every data view has loading, empty, error and success states.
- English only. No i18n library. UI text stays in the components.
- Accessible by default: labels on all inputs, visible focus, semantic elements, keyboard operable.

## Security

- Admin session is an httpOnly, Secure, SameSite=Strict cookie with path `/api/admin`.
- Passwords hashed with bcrypt. OTPs stored hashed.
- Rate limits keyed on `CF-Connecting-IP`, trusted only from Cloudflare ranges.
- Helmet CSP allows `checkout.razorpay.com` scripts and `api.razorpay.com` frames, nothing else external.
- The webhook route uses the raw body and verifies the signature before any processing.

## Workflow

- Implement one phase at a time, as listed in `docs/PLAN.md`.
- Show the implementation plan first and wait for approval before writing code.
- Do not touch files outside the current phase's scope.
- At the end of a phase, report what was built, how to run it, and how to check the phase's "done when" condition.
- If a requirement is unclear or conflicts with these docs, ask instead of guessing.
