# API Reference

Base path: `/api`. Same origin as the frontend, so no CORS. Request and response bodies are JSON unless stated. Amounts are integer paise.

## 1. Conventions

**Success**
```json
{ "success": true, "data": { } }
```

**Error**
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Readable message", "details": [ { "field": "phone", "message": "Must be 10 digits" } ] } }
```
`details` is present only for validation errors.

**List responses**
```json
{ "success": true, "data": { "items": [], "page": 1, "limit": 25, "total": 0 } }
```
Query params: `page` (default 1), `limit` (default 25, maximum 100).

**Status codes:** 200 OK, 201 created, 400 validation or business error, 401 not signed in, 403 not allowed, 404 not found, 409 conflict, 429 rate limited, 500 unexpected.

**Error codes:** `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INVALID_OTP`, `SESSION_EXPIRED`, `NOT_ELIGIBLE`, `AMOUNT_CHANGED`, `ORDER_FAILED`, `PAID_LOCKED`, `INTERNAL_ERROR`.

Every request body, query and param is validated by a Zod schema. Unknown fields are rejected.

## 2. Authentication

| Area | Cookie | Details |
|---|---|---|
| Admin | `admin_session` | JWT, httpOnly, Secure, SameSite=Strict, path `/api/admin`, 8 hour expiry |
| Customer | `pay_session` | JWT, httpOnly, Secure, SameSite=Strict, path `/api/pay`, 15 minute expiry, bound to one loan |

State-changing admin routes also require `Content-Type: application/json` (or multipart for uploads).

## 3. Rate limits (defaults, configurable in env)

| Route | Limit |
|---|---|
| `POST /pay/lookup` | 10 per 10 min per IP, and 5 per hour per loan number |
| `POST /pay/verify-otp` | 10 per 10 min per IP |
| `POST /pay/resend-otp` | 60 second cooldown, 3 per hour per loan number |
| `POST /pay/create-order` | 10 per 10 min per session |
| `POST /admin/auth/login` | 5 per 15 min per IP and email |
| All other `/api` routes | 300 per minute per IP |

Rate-limited responses return 429 with code `RATE_LIMITED` and a `Retry-After` header. IP comes from `CF-Connecting-IP`. Per-loan rate limits are keyed on the normalised loan number whether or not it exists, so a 429 never reveals eligibility.

Every `/api/pay` response sends `Cache-Control: no-store`.

---

## 4. Public API (customer)

### POST `/pay/lookup`
Starts the flow. Checks loan format, existence/active status, and whether any overdue (`failed`) EMI exists before sending the OTP. No personal customer details are revealed before OTP verification.

Request
```json
{ "loanNumber": "LN123456" }
```
Response 200
```json
{ "success": true, "data": { "message": "An OTP has been sent to your registered mobile number." } }
```
Failures
- `400 VALIDATION_ERROR` for invalid loan number format.
- `404 LOAN_NOT_FOUND` ("Invalid or incorrect loan number.") if the loan does not exist or is inactive.
- `400 NO_OVERDUE_EMI` ("No overdue EMI found for this loan number.") if the active loan has neither failed EMIs nor any paid receipt.
- `429 RATE_LIMITED` when lookup limits are exceeded.

### POST `/pay/verify-otp`
Request
```json
{ "loanNumber": "LN123456", "otp": "482916" }
```
Response 200: sets the `pay_session` cookie.
```json
{ "success": true, "data": { "expiresAt": "2026-12-18T10:45:00.000Z" } }
```
Failure 400 `INVALID_OTP` with message "The code is incorrect or has expired." The message is identical for wrong code, expired code, no session and ineligible loan. After 5 wrong attempts the session is invalidated and a new OTP must be requested.

### POST `/pay/resend-otp`
Request `{ "loanNumber": "LN123456" }`. Same validation and error behavior as lookup. Enforces cooldown and hourly cap; exceeding returns 429.

### GET `/pay/summary`
Requires `pay_session`. Recalculates charges at request time.

Response 200
```json
{
  "success": true,
  "data": {
    "maskedName": "Bi****** B****s",
    "loanNumber": "LN123456",
    "maskedPhone": "+91 ******4895",
    "items": [
      { "emiId": "…", "month": "2026-11", "dueDate": "2026-11-05", "emi": 534000, "lateDays": 43, "charges": 215000, "gst": 38700, "total": 787700 }
    ],
    "totals": { "emi": 534000, "charges": 215000, "gst": 38700, "total": 787700 },
    "paidPayments": [
      { "paymentId": "pay_Nx123", "receiptNo": "RCP-2026-000001", "paidAt": "2026-12-18T10:30:00.000Z", "amount": 534000, "months": ["2026-10"] }
    ],
    "currency": "INR",
    "asOf": "2026-12-18",
    "sessionExpiresAt": "2026-12-18T10:45:00.000Z"
  }
}
```
Returns 400 `NOT_ELIGIBLE` if the loan has neither a failed EMI nor any paid receipt.

### POST `/pay/logout`
Requires `pay_session`. Clears the `pay_session` cookie.

Response 200
```json
{ "success": true, "data": { "loggedOut": true } }
```

### POST `/pay/create-order`
Requires `pay_session`. Request body `{ "expectedTotal": <paise> }` (integer). The `expectedTotal` is used **only** to detect that the amount changed since the summary page was rendered; the server never charges it and recalculates the live total itself.

Server steps: recalculate the live total. No failed EMIs -> 400 `NOT_ELIGIBLE`. Total below 100 paise -> 400 `NOT_ELIGIBLE`. If `expectedTotal` is provided and differs from the live total -> 409 `AMOUNT_CHANGED` with the new summary in `data`. Otherwise reuse an open `created` `Payment` whose `emiIds` and `breakdown.total` equal the live values (return the same Razorpay order, create nothing); else mark any open `Payment` of this customer `expired` and create a new Razorpay order and `Payment` document with the frozen breakdown.

Response 200
```json
{
  "success": true,
  "data": {
    "orderId": "order_Nx123",
    "razorpayKeyId": "rzp_live_xxx",
    "amount": 787700,
    "currency": "INR"
  }
}
```

Response 409 `AMOUNT_CHANGED`
```json
{
  "success": false,
  "error": {
    "code": "AMOUNT_CHANGED",
    "message": "The amount has changed since you opened the summary."
  },
  "data": { ... new summary ... }
}
```
The key ID is the public Razorpay key. The secret never leaves the server. The customer's name is not sent in the response.

### GET `/pay/status/:orderId`
Requires `pay_session`, and the order must belong to the session's loan. The frontend polls this every 3 seconds for up to 2 minutes after the Razorpay popup closes.

Response 200
```json
{ "success": true, "data": { "orderId": "order_Nx123", "status": "paid", "amount": 787700, "paymentId": "pay_Ab456", "receiptNo": "RCP-2026-000123", "paidAt": "2026-12-18T10:45:00.000Z" } }
```
`status` is `created`, `paid` or `expired`. For `created` with a recorded failure, `lastFailureReason` is included. `paymentId`, `receiptNo` and `paidAt` are present only when `status` is `paid`.

### GET `/pay/receipt/:paymentId`
Requires `pay_session`. Rate limit: 10 per 10 minutes per session (`429 RATE_LIMITED`). Sends `Cache-Control: no-store` and streams the receipt PDF (`application/pdf`, filename `receipt-<receiptNo>.pdf` from stored `receiptNo`) for a paid payment belonging to the session's loan.

---

## 5. Webhook

### POST `/webhooks/razorpay`
Public path, no cookie, no `customerSession`. Excluded from Cloudflare bot and WAF challenges. The route receives the **raw body** (not parsed JSON) because the signature is calculated over the exact bytes. Mounted with `express.raw({ type: 'application/json', limit: '1mb' })` before `express.json` in `app.js`. No rate limit other than a generous 600 per minute per IP.

Headers used: `X-Razorpay-Signature`, `X-Razorpay-Event-Id`.

Processing order:
1. Verify `HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)` against `X-Razorpay-Signature` using `timingSafeEqual` (check byte lengths first). Invalid or missing signature -> 400, nothing else happens, no body details logged.
2. Parse JSON only after verification. Unknown event types -> 200.
3. Skip with 200 if `X-Razorpay-Event-Id` is already in `Payment.webhookEventIds`, or the `paymentId` is already recorded on the `Payment` (duplicate).
4. Find the `Payment` by `orderId` (from `event.payload.order.entity.id` or `event.payload.payment.entity.order_id`). If missing, log and return 200.
5. For `payment.captured` or `order.paid`: in one MongoDB transaction, conditionally update the `Payment` where `status != "paid"`: set `status` `paid`, `paymentId`, `method`, `paidAt`, `receiptNo` (next Counter value inside the same transaction), sanitised `rawEvent`, push `eventId` into `webhookEventIds`. A Payment whose order was already `expired` by a newer order is still accepted (the customer's money was taken). If the conditional update matches nothing (already paid/processed), return duplicate without error.
   - If the captured amount equals `breakdown.total`: set every covered `MonthlyEmi` that is not already `paid` to `paid` (`paidAt`, `paidVia: razorpay`, `paymentId`). EMIs already `paid` (for example marked manually by an admin) are left untouched and `reviewFlag` is set to `emi_already_paid`.
   - If the captured amount differs from `breakdown.total`: do **not** change any EMI, set `reviewFlag` to `amount_mismatch`.
   - Write an activity log entry without an actor (system): `payment.confirmed`, and `payment.review_required` when `reviewFlag` is set.
6. For `payment.failed`: if the `Payment` is still `created`, store `lastFailureReason` (`error_description`) and `lastFailureCode`. The order stays `created` for retry. Never downgrade a `paid` `Payment`.
7. Return 200 for success, ignored and duplicate. An unexpected internal error -> 500 so Razorpay retries. Never return internal details.

---

## 6. Admin API

All routes below require `admin_session` unless stated. Role column: **SA** SuperAdmin only, **All** SuperAdmin and Staff. Every write is recorded in the activity log.

### 6.1 Auth

| Method and path | Role | Purpose |
|---|---|---|
| `POST /admin/auth/login` | public | Email and password |
| `POST /admin/auth/2fa/verify` | pending login | Second step when 2FA is on |
| `POST /admin/auth/logout` | All | Clears the cookie |
| `GET /admin/auth/me` | All | Current user and role |
| `POST /admin/auth/change-password` | All | `{ currentPassword, newPassword }` |
| `POST /admin/auth/2fa/setup` | All | Returns the TOTP secret and QR data |
| `POST /admin/auth/2fa/enable` | All | `{ code }` confirms setup |
| `POST /admin/auth/2fa/disable` | All | `{ password, code }` |

Login request `{ "email": "…", "password": "…" }`.
Login response when 2FA is off: sets `admin_session`, returns `{ "user": { "id", "name", "email", "role" }, "mustChangePassword": false }`.
Login response when 2FA is on: sets a 5 minute `admin_pending` cookie (path `/api/admin/auth`) and returns `{ "twoFactorRequired": true }`. Then `POST /admin/auth/2fa/verify` with `{ "code": "123456" }` sets `admin_session`.
Failure is always 401 with "Invalid email or password". Five failures lock the account for 15 minutes.

### 6.2 Customers

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/customers` | All | List. Query: `q` (name, loan number or phone), `isActive`, `loanStatus` (`active` \| `closed` \| `inactive`), `page`, `limit`. Each item includes `failedCount`, `dueAmount` (total payable in paise across failed EMIs), and `loanStatus` |
| `POST /admin/customers` | All | Create |
| `GET /admin/customers/:id` | All | Detail with `loanStatus` (`active` \| `closed` \| `inactive`), `emis`, `progress`, and `schedule` arrays |
| `PUT /admin/customers/:id` | All | Update, including `isActive` (`loanNumber` is read-only; schedule fields are locked once EMI rows exist) |
| `DELETE /admin/customers/:id` | All | Delete a customer and unpaid EMI records (rejected with `409 CONFLICT` if payment records exist) |
| `GET /admin/customers/:id/breakdown` | All | Current charge breakdown (EMI, due date, late days, charges, total) |
| `POST /admin/customers/:id/emis/generate` | All | Backfill missing EMI rows (`{ throughMonth?, markEarlierPaid?: { beforeMonth, reason } }`) |
| `PUT /admin/customers/:id/emis/bulk-status` | All | Batch update status across selected scheduled months (`<= currentIstMonth()`; creates missing rows if needed) |
| `PUT /admin/customers/:id/emis/:month/status` | All | Change status on a scheduled month (creates the row if missing, `<= currentIstMonth()`) |
| `GET /admin/customers/bulk-upload/template` | All | Download the Excel template |
| `POST /admin/customers/bulk-upload` | All | Multipart `file` (xlsx or csv, up to 5 MB, up to 2000 rows). Query `dryRun=true` validates only |

Create / update body
```json
{
  "name": "Biswajit Biswas",
  "phone": "9876543210",
  "email": "b@example.com",
  "loanNumber": "LN123456",
  "loanStartDate": "2026-01-05",
  "durationMonths": 24,
  "emiAmount": 534000,
  "emiDueDay": 5
}
```
`emiAmount` is in paise in the API. The admin UI takes rupees and converts.

Bulk upload flow: the UI first calls with `dryRun=true`, shows the row-level result, and after the admin confirms calls again without `dryRun` with the same file. Valid rows import only when confirmed; rows with errors are skipped and listed.

Response
```json
{
  "success": true,
  "data": {
    "dryRun": true,
    "totalRows": 500,
    "validRows": 487,
    "errorCount": 13,
    "errors": [ { "row": 14, "field": "phone", "message": "Must be 10 digits" }, { "row": 22, "field": "loanNumber", "message": "Already exists" } ]
  }
}
```
Confirmed imports (without `dryRun`) also return `importedRows` and `skippedRows`, and `errors` is capped at the first 500 items while `errorCount` holds the total. Duplicate loan numbers inside the file are also reported.

`GET /admin/customers/:id` includes:
- `progress`: `{ totalMonths, paid, failed, pending, upcoming, missing }`
- `schedule`: ordered array of `{ month, dueDate, emi, emiId, status, paidAt, paidVia, receiptNo, state }` (`state` is `"created"`, `"missing"` when due date <= today IST with no row, or `"upcoming"` when no row and due later).

`POST /admin/customers/:id/emis/generate`:
- `throughMonth`: optional `YYYY-MM`, must be a scheduled month between the first scheduled month and the current IST month (defaults to current IST month, or the last scheduled month if the loan has ended).
- `markEarlierPaid`: optional `{ beforeMonth, reason? }` (`reason` optional; `beforeMonth` must be a scheduled month <= current IST month and <= `throughMonth`).
- Returns `{ created, existing, paidCreated, pendingCreated }`. Existing rows are never modified. Logs `emi.backfill` when `created > 0`.

### 6.3 Monthly EMI tracking

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/emis` | All | Query: `month` (optional, `YYYY-MM`), `year` (optional, `YYYY`), `monthNum` (optional, `01`-`12`), `status`, `q`, `page`, `limit`. Omit `month`/`year`/`monthNum` to view all months and years together. Returns `asOf`, `counts: { paid, failed, pending }`, `items`, `page`, `limit`, `total` |
| `GET /admin/emis/awaiting-update` | All | Query: `q`, `month` (optional `YYYY-MM`), `customerId` (optional), `page`, `limit`. Pending EMIs of active customers with `dueDate < todayIst()` plus customer-wise `customers` summary |
| `POST /admin/emis/generate` | All | Body `{ "month": "2026-12" }`. Creates `pending` rows for every active customer whose schedule covers that month. Safe to run twice |
| `PUT /admin/emis/:id/status` | All | Body `{ "status": "failed", "reason": "optional" }` |
| `PUT /admin/emis/bulk-status` | All | Body `{ "ids": ["…"], "status": "failed" \| "pending" \| "paid", "reason"?, "expectedStatus"? }` for marking up to 500 rows at once |

Rules
- `reason` is optional when changing an EMI status (`paid`, `failed`, or `pending`).
- Setting an EMI to its current status returns `400 VALIDATION_ERROR`.
- Changing an EMI that is `paid` via Razorpay returns `403 PAID_LOCKED` for Staff. SuperAdmin may override with an optional `reason`.
- `PAID_LOCKED` is `403` for Staff status changes on Razorpay-paid EMIs. Adjusting or removing an adjustment on a paid EMI uses `400 PAID_LOCKED`.
- Setting `failed` makes the customer eligible for the public payment flow.

### 6.4 Charges

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/charges/settings` | All | Current rule |
| `PUT /admin/charges/settings` | SA | Update rule |
| `POST /admin/charges/preview` | SA | Preview `computeBreakdown` with draft settings (writes nothing) |
| `POST /admin/charges/adjust` | All | Add or waive a charge on one EMI (`add`, `waive`, `waive_all`) |
| `POST /admin/charges/adjust/remove` | All | Remove an existing adjustment (requires `reason`) |

Settings body
```json
{ "mode": "per_day", "amount": 5000, "graceDays": 3, "maxCap": 500000, "gstPercent": 18 }
```
Rules: `mode` is `per_day` or `fixed`; `graceDays` 0 to 365; `maxCap` 0 means no cap; `gstPercent` 0 to 100. The change affects future calculations only; open orders keep their frozen amount. The activity log stores old and new values.

Adjust body
```json
{ "emiId": "…", "type": "waive", "amount": 100000, "reason": "Customer hardship, approved by manager" }
```
`reason` is required (minimum 5 characters). `amount` is required for `add` and `waive` and disallowed for `waive_all`. Adjusting a `paid` EMI returns `400 PAID_LOCKED` for every role. A second adjustment on the same EMI replaces the first; the previous one is kept in the activity log. The adjusted charge cannot go below zero.

### 6.5 Payments

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/payments` | All | Query: `status`, `from`, `to`, `q` (order ID, payment ID, receipt number or loan number prefix), `flagged`, `page`, `limit` |
| `GET /admin/payments/:id` | All | Detail with breakdown and covered EMIs |
| `GET /admin/payments/:id/receipt` | All | Download the receipt PDF (`Content-Disposition: attachment`) |
| `POST /admin/payments/:id/resend-receipt` | All | Resend the receipt email for a paid payment; logs `payment.email_resend` |
| `PUT /admin/payments/:id/review` | SuperAdmin | `{ "note": "…" }` (min 5 chars). Requires `reviewFlag` set and not yet resolved. Logs `payment.review_resolve` |

List response
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "…",
        "orderId": "order_Nx123",
        "paymentId": "pay_Ab456",
        "receiptNo": "RCP-2026-000123",
        "loanNumber": "LN123456",
        "customerName": "Biswajit Biswas",
        "amount": 787700,
        "status": "paid",
        "method": "upi",
        "paidAt": "2026-12-18T10:45:00.000Z",
        "createdAt": "2026-12-18T10:40:00.000Z",
        "reviewFlag": null,
        "reviewResolved": null,
        "receiptEmail": { "status": "sent" }
      }
    ],
    "page": 1,
    "limit": 25,
    "total": 1
  }
}
```

Detail response (adds breakdown, covered EMIs with their current status, sanitised rawEvent)
```json
{
  "success": true,
  "data": {
    "id": "…",
    "orderId": "order_Nx123",
    "paymentId": "pay_Ab456",
    "receiptNo": "RCP-2026-000123",
    "loanNumber": "LN123456",
    "customerName": "Biswajit Biswas",
    "amount": 787700,
    "status": "paid",
    "method": "upi",
    "paidAt": "2026-12-18T10:45:00.000Z",
    "createdAt": "2026-12-18T10:40:00.000Z",
    "reviewFlag": "amount_mismatch",
    "reviewResolved": { "by": "…", "at": "2026-12-18T11:00:00.000Z", "note": "Checked with Razorpay; corrected EMIs manually." },
    "receiptEmail": { "status": "sent", "at": "2026-12-18T10:46:00.000Z" },
    "breakdown": { "emi": 534000, "lateDays": 40, "charges": 50000, "gst": 9000, "total": 593000, "items": [ ] },
    "emis": [
      { "emiId": "…", "month": "2026-11", "status": "paid", "paidVia": "razorpay" },
      { "emiId": "…", "month": "2026-12", "status": "paid", "paidVia": "razorpay" }
    ],
    "rawEvent": { "id": "evt_…", "order_id": "order_Nx123", "amount": 593000, "currency": "INR", "status": "captured", "method": "upi", "captured": true, "error_code": null, "error_description": null, "created_at": "2026-12-18T10:45:00.000Z" }
  }
}
```

Review flag explained:
- `amount_mismatch`: The amount paid differs from the order amount. EMIs were not changed. Check with Razorpay and update the EMIs manually if needed.
- `emi_already_paid`: Some EMIs were already marked paid before this payment arrived.

Resend receipt body: none. Rate limit: 3 per hour per payment (`429 RATE_LIMITED`). Returns 400 if the payment is not `paid`.

Resolve review body: `{ "note": "…" }` (min 5 characters). Returns 409 `CONFLICT` ("This review is already resolved or not needed.") if no `reviewFlag` or already resolved; 403 `FORBIDDEN` for Staff.

### 6.6 Reports and dashboard

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/reports/export` | All | Downloads a file (xlsx or pdf). Rate limit: 10 per 10 minutes per admin id. Logs `report.export` |
| `GET /admin/dashboard/summary` | All | Four numbers and recent failed list |

Export query: `type` (`payments`, `paid_list`, `failed_list`), `format` (`xlsx` or `pdf`).
- `payments` and `paid_list`: either `month` (`YYYY-MM`) or `from` and `to` (IST dates, maximum 366 days).
- `failed_list`: a `month` (`YYYY-MM`).
Response is the file with `Content-Disposition: attachment`. Nothing is written to disk.

`paid_list` columns (the file the team uses to update the main loan application):
Loan Number, Customer Name, Phone, EMI Months Covered, EMI Amount, Late Charges, GST, Total Paid, Receipt No, Payment ID, Order ID, Paid Date, Review Flag. One row per Payment.

`payments` columns: Paid Date, Receipt No, Loan Number, Customer Name, Method, Total, Payment ID, Order ID, Review Flag.

`failed_list` columns: Loan Number, Customer Name, Phone, Month, Due Date, EMI, Late Days, Late Charges, GST, Total Due, As Of.

Money columns are numbers in rupees with two decimals (computed from paise by integer division, never floats). Dates are real dates. Any text cell starting with `= + -` or `@` is prefixed with a single quote to block formula injection.

Filename: `<type>-<period>.<ext>`, for example `paid_list-2026-12.xlsx`.

Hard cap: 50,000 rows for xlsx and 1,000 rows for pdf; above that returns 400 with "Too many rows. Narrow the date range or use Excel."

PDF is landscape A4 with a repeating header row and page numbers.

Dashboard query: `month` (default current IST month).
Response
```json
{
  "success": true,
  "data": {
    "month": "2026-12",
    "failedCount": 42,
    "pendingCount": 130,
    "recoveredAmount": 18420000,
    "chargesCollected": 1250000,
    "reviewCount": 5,
    "awaitingUpdateCount": 12,
    "recentFailed": [
      { "emiId": "…", "customerName": "…", "loanNumber": "…", "dueDate": "2026-12-05", "lateDays": 40, "total": 787700 }
    ]
  }
}
```
- `failedCount` and `pendingCount`: MonthlyEmi rows of the month by status.
- `recoveredAmount`: sum of `breakdown.emi` of Payments paid in that IST month.
- `chargesCollected`: sum of `breakdown.charges` (GST excluded).
- `reviewCount`: all unresolved flagged payments, any month.
- `awaitingUpdateCount`: pending EMIs of active customers whose due date has arrived, all months.
- `recentFailed`: up to 10 failed EMIs of the month (oldest due date first) with customerName, loanNumber, dueDate, lateDays and total due.
Month boundaries are IST. Integer paise arithmetic only.

### 6.7 Staff (SuperAdmin only)

| Method and path | Purpose |
|---|---|
| `GET /admin/staff` | List admins. Query: `q` (name or email), `isActive`, `page`, `limit` |
| `POST /admin/staff` | Create `{ name, email, role, temporaryPassword }`; user must change password at first login |
| `PUT /admin/staff/:id` | Update name, role, `isActive` |
| `POST /admin/staff/:id/reset-password` | Generates a random 12-character temporary password on the server and returns it once; sets `mustChangePassword` to `true` |

A SuperAdmin cannot deactivate or demote themselves, and the last active SuperAdmin cannot be removed.

### 6.8 Activity log (SuperAdmin only)

`GET /admin/activity-log`. Query: `actorId`, `entity`, `action`, `from`, `to`, `page`, `limit`. Read-only; there is no update or delete route.

---

## 7. Health

`GET /health` under `/api`: returns `{ "success": true, "data": { "status": "ok" } }` and checks the database connection. Public.

## 8. Environment variables (reference)

| Variable | Purpose |
|---|---|
| `NODE_ENV`, `PORT` | Runtime |
| `APP_NAME` | Legal company name used in receipts, emails and WhatsApp messages |
| `MONGO_URI` | MongoDB connection (replica set) |
| `JWT_ADMIN_SECRET`, `JWT_PAY_SECRET` | Separate signing secrets |
| `OTP_HMAC_SECRET` | Hashes OTPs |
| `TWO_FACTOR_ENC_KEY` | Encrypts TOTP secrets |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay |
| `WHATSAPP_PROVIDER` | `mock` in local dev, `fast2sms` in production |
| `FAST2SMS_API_KEY` | Fast2SMS API key for WhatsApp Business API (required when `WHATSAPP_PROVIDER=fast2sms`) |
| `FAST2SMS_WHATSAPP_OTP_MESSAGE_ID` | Approved Fast2SMS WhatsApp template `message_id` for OTP verification (required when `WHATSAPP_PROVIDER=fast2sms`) |
| `FAST2SMS_WHATSAPP_PHONE_NUMBER_ID` | Optional Fast2SMS WhatsApp Business Phone Number ID (sent if set) |
| `OTP_EXPIRY_MINUTES` | default `5` |
| `OTP_MAX_ATTEMPTS` | default `5` |
| `OTP_RESEND_COOLDOWN_SECONDS` | default `60` |
| `OTP_RESEND_MAX_PER_HOUR` | default `3` |
| `PAY_SESSION_MINUTES` | default `15` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Receipt emails. If `SMTP_HOST` is empty, emails are skipped. In `production`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` are all required together; in non-production, `SMTP_USER` and `SMTP_PASS` may be omitted for local test inboxes (e.g. Mailpit) |
| `COMPANY_ADDRESS` | Company address printed on receipts |
| `COMPANY_GSTIN` | Company GSTIN printed on receipts |
| `SUPPORT_EMAIL` | Support contact shown to customers |
| `APP_BASE_URL` | Public URL, for example `https://xyz.in` |
| `CORS_ORIGINS` | Optional comma-separated list of allowed frontend origins (for example `https://pay.xyz.in,https://admin.xyz.in`) |
| `TRUST_PROXY_PRIVATE` | Set `true` behind PaaS reverse proxies such as Render (`false` behind local Nginx) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | First SuperAdmin, used by the seed script only |
| `RATE_LIMIT_*` | Optional overrides for section 3 |

All are validated with Zod at startup. The app refuses to start if a required one is missing.
