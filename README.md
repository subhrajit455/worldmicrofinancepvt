# Failed Auto-Pay Recovery App

Standalone customer EMI recovery payment portal and admin CRM.

## Project Structure

- `backend/` — Express API server, scheduled EMI job, and static `frontend/dist` host
- `frontend/` — React + Vite + Tailwind application (`customer/`, `admin/`, `shared/`)
- `tests/` — Verification tools (`tests/tools/`) and fixtures (`tests/fixtures/`)
- `docs/` — Architecture, design system, DB, API, rules, and [RUNBOOK.md](./docs/RUNBOOK.md)

## Local database

Phase 5 requires MongoDB transactions, so MongoDB must run locally as a single-node replica set (`rs0`) from the start.

1. Install MongoDB Community Server (v7+ or v8+) on your machine.
2. In your `mongod.cfg` (or `mongod` flags), bind to `127.0.0.1` and enable replication:
   ```yaml
   net:
     port: 27017
     bindIp: 127.0.0.1

   replication:
     replSetName: "rs0"
   ```
3. Start (or restart) the `mongod` service.
4. Initialize the single-node replica set once using `mongosh`:
   ```js
   rs.initiate({
     _id: "rs0",
     members: [{ _id: 0, host: "127.0.0.1:27017" }]
   })
   ```
5. Verify the replica set status returns `ok: 1`:
   ```js
   rs.status()
   ```
6. Copy `backend/.env.example` to `backend/.env` and ensure `MONGO_URI` is set to:
   ```env
   MONGO_URI=mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0&directConnection=true
   ```

## Running the App

1. Install dependencies from the repository root:
   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Start development servers (backend + Vite dev server with `/api` proxy) with one command:
   ```bash
   npm run dev
   ```
3. Build and run production mode (Express serves `frontend/dist` and `/api`):
   ```bash
   npm run build
   npm start
   ```

## Generating Secrets

Generate a 32-byte hex key for `JWT_ADMIN_SECRET` or `TWO_FACTOR_ENC_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Deployment

- See [docs/RUNBOOK.md](./docs/RUNBOOK.md) for the full production runbook, Nginx + Cloudflare `real_ip` config, `mongodump`/`mongorestore`, Razorpay webhook setup, and launch checklist.
- The login rate limiter uses an in-memory store, so the application must run as a single Node.js process (do not run multiple PM2 cluster workers).
- The daily EMI job runs inside the app process, so the app must run as one process.

## Razorpay test setup

Phase 5 uses Razorpay in test mode. Configure `backend/.env` with test keys and a webhook secret:

```env
RAZORPAY_KEY_ID=rzp_test_XXXXXXXXXXXXXX
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxx
RAZORPAY_WEBHOOK_SECRET=whsec_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

- Test keys must start with `rzp_test_`. Live keys (`rzp_live_`) are refused unless `NODE_ENV` is `production`.
- Payments are automatically captured in test mode.
- Razorpay sends three relevant events: `payment.captured`, `order.paid`, `payment.failed`.
- The webhook URL is `https://<your-domain>/api/webhooks/razorpay`. During development, expose the local server with `cloudflared` or `ngrok` and register that public URL as the webhook endpoint in the Razorpay dashboard, using `RAZORPAY_WEBHOOK_SECRET` as the secret.
- Use the simulator script to deliver webhooks without a tunnel:
  ```bash
  node tests/tools/simulateRazorpayWebhook.mjs --order <orderId> --event payment.captured
  ```
  Arguments: `--order` (required), `--event` (`payment.captured`|`payment.failed`|`order.paid`, default `payment.captured`), `--amount` (paise, default: read the Payment's total from MongoDB), `--event-id` (default random), `--payment-id` (default random `pay_` id), `--bad-signature`.

## Messaging

For now only the `otp` template exists. The SMS body is:

`{otp} is your OTP to pay your overdue EMI with {appName}. Valid for {minutes} minutes. Do not share it with anyone.`

The WhatsApp entry uses template name `otp_verification` with ordered variables `["otp"]`; its text is a placeholder.

Before going live, replace the placeholder wording with:
1. **DLT entity registration** — register the company entity on the DLT portal.
2. **Header / sender ID registration** — register the approved sender ID (header).
3. **Template registration** — register the OTP SMS template on DLT and get the approved template ID.
4. **WhatsApp template approval** — submit the WhatsApp message template to Meta for approval and use the approved template name.

Then build the APITXT adapter in `backend/src/services/messaging/providers/` and select it with `SMS_PROVIDER`. The mock provider refuses to start in production.

## Receipt Email (SMTP)

If `SMTP_HOST` is empty in `backend/.env`, receipt emails are skipped (`receiptEmail.status = "skipped"`).

For local testing:
- **Mailpit** (no authentication required when `NODE_ENV` is not `production`):
  ```env
  SMTP_HOST=127.0.0.1
  SMTP_PORT=1025
  SMTP_SECURE=false
  MAIL_FROM=receipts@example.local
  ```
- **Ethereal** (authenticated test inbox): set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`.

In `production`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` are all required when SMTP is configured.
