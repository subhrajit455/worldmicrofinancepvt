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

**Error codes:** `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INVALID_OTP`, `SESSION_EXPIRED`, `NOT_ELIGIBLE`, `ORDER_FAILED`, `PAID_LOCKED`, `INTERNAL_ERROR`.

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

Rate-limited responses return 429 with code `RATE_LIMITED` and a `Retry-After` header. IP comes from `CF-Connecting-IP`.

---

## 4. Public API (customer)

### POST `/pay/lookup`
Starts the flow. Returns the same response for every loan, so valid loan numbers cannot be discovered.

Request
```json
{ "loanNumber": "LN123456" }
```
Response 200 (always, unless validation fails or rate limited)
```json
{ "success": true, "data": { "message": "If this loan is eligible, an OTP has been sent to the registered mobile number." } }
```
Server: only when the loan exists, is active and has at least one `failed` EMI, it creates an `OtpSession` and sends the OTP by SMS.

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
Request `{ "loanNumber": "LN123456" }`. Same generic 200 response as lookup. Enforces cooldown and hourly cap; exceeding returns 429.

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
    "currency": "INR"
  }
}
```
Returns 400 `NOT_ELIGIBLE` if the loan no longer has a failed EMI (for example an admin marked it Paid).

### POST `/pay/create-order`
Requires `pay_session`. No body: the server picks the amount.

Server steps: recalculate the total, reuse an open `created` order if its total is unchanged, otherwise expire it and create a new Razorpay order and `Payment` document with the frozen breakdown.

Response 200
```json
{
  "success": true,
  "data": {
    "orderId": "order_Nx123",
    "razorpayKeyId": "rzp_live_xxx",
    "amount": 787700,
    "currency": "INR",
    "customerName": "Bi****** B****s"
  }
}
```
The key ID is the public Razorpay key. The secret never leaves the server.

### GET `/pay/status/:orderId`
Requires `pay_session`, and the order must belong to the session's loan. The frontend polls this every 3 seconds for up to 2 minutes after the Razorpay popup closes.

Response 200
```json
{ "success": true, "data": { "orderId": "order_Nx123", "status": "paid", "amount": 787700, "paymentId": "pay_Ab456", "receiptNo": "RCP-2026-000123" } }
```
`status` is `created`, `paid` or `expired`. For `created` with a recorded failure, `lastFailureReason` is included.

### GET `/pay/receipt/:paymentId`
Requires `pay_session`. Streams the receipt PDF (`application/pdf`) for a paid payment belonging to the session's loan.

---

## 5. Webhook

### POST `/webhooks/razorpay`
Public path, no cookie. Excluded from Cloudflare bot and WAF challenges. The route receives the **raw body** (not parsed JSON) because the signature is calculated over the exact bytes.

Headers used: `X-Razorpay-Signature`, `X-Razorpay-Event-Id`.

Processing order:
1. Verify `HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)` against the signature using a constant-time comparison. Invalid returns 400 and nothing else happens.
2. Parse the event. Ignore unknown event types with 200.
3. Skip with 200 if `X-Razorpay-Event-Id` is already in `Payment.webhookEventIds`, or the `paymentId` is already recorded.
4. Find the `Payment` by `orderId`. If missing, log and return 200.
5. For `payment.captured` or `order.paid`: confirm the paid amount equals `breakdown.total`, then in one transaction set the `Payment` to `paid` (paymentId, method, paidAt, receiptNo, rawEvent, event ID) and set every covered `MonthlyEmi` to `paid` with `paidVia: razorpay`. Then send the PDF and email receipt (failure to email does not roll back the payment).
6. For `payment.failed`: store `lastFailureReason`; the order stays `created` so the customer can retry.
7. Return 200.

If the amount does not match, the payment is flagged in the activity log and the EMIs are not changed.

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
| `GET /admin/customers` | All | List. Query: `q` (name, loan number or phone), `isActive`, `page`, `limit` |
| `POST /admin/customers` | All | Create |
| `GET /admin/customers/:id` | All | Detail with `emis` array (newest first; payments added in Phase 5) |
| `PUT /admin/customers/:id` | All | Update, including `isActive` (`loanNumber` is read-only after creation) |
| `GET /admin/customers/:id/breakdown` | All | Current charge breakdown (EMI, due date, late days, charges, total) |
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

### 6.3 Monthly EMI tracking

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/emis` | All | Query: `month` (required, `YYYY-MM`), `status`, `q`, `page`, `limit`. Returns `asOf`, `counts: { paid, failed, pending }`, `items`, `page`, `limit`, `total` |
| `POST /admin/emis/generate` | All | Body `{ "month": "2026-12" }`. Creates `pending` rows for every active customer whose schedule covers that month. Safe to run twice |
| `PUT /admin/emis/:id/status` | All | Body `{ "status": "failed", "reason": "optional" }` |
| `PUT /admin/emis/bulk-status` | All | Body `{ "ids": ["…"], "status": "failed" }` for marking many rows at once |

Rules
- Setting `paid` manually requires `reason` (min 5 characters).
- Setting an EMI to its current status returns `400 VALIDATION_ERROR`.
- Changing an EMI that is `paid` via Razorpay returns `403 PAID_LOCKED` for Staff. SuperAdmin must send `reason`.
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
| `GET /admin/payments` | All | Query: `status`, `from`, `to`, `q` (order ID, payment ID, loan number), `page`, `limit` |
| `GET /admin/payments/:id` | All | Detail with breakdown and covered EMIs |

Each item contains order ID, payment ID, loan number, amount, status, method, paid date and receipt number.

### 6.6 Reports and dashboard

| Method and path | Role | Purpose |
|---|---|---|
| `GET /admin/reports/export` | All | Downloads a file |
| `GET /admin/dashboard/summary` | All | Four numbers and recent failed list |

Export query: `type` (`payments`, `paid_list`, `failed_list`), `format` (`xlsx` or `pdf`), `month` or `from` and `to`. The `paid_list` export is the one the team uses to update the main loan application. Response is the file with `Content-Disposition: attachment`.

Dashboard query: `month` (default current). Response
```json
{
  "success": true,
  "data": {
    "month": "2026-12",
    "failedCount": 42,
    "recoveredAmount": 18420000,
    "pendingCount": 130,
    "chargesCollected": 1250000,
    "recentFailed": [ { "emiId": "…", "customerName": "…", "loanNumber": "…", "total": 787700 } ]
  }
}
```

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
| `MONGO_URI` | MongoDB connection (replica set) |
| `JWT_ADMIN_SECRET`, `JWT_PAY_SECRET` | Separate signing secrets |
| `OTP_HMAC_SECRET` | Hashes OTPs |
| `TWO_FACTOR_ENC_KEY` | Encrypts TOTP secrets |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay |
| `SMS_PROVIDER` | `mock` or `msg91` |
| `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID` | MSG91 (when selected) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Receipt emails |
| `APP_BASE_URL` | Public URL, for example `https://xyz.in` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | First SuperAdmin, used by the seed script only |
| `RATE_LIMIT_*` | Optional overrides for section 3 |

All are validated with Zod at startup. The app refuses to start if a required one is missing.
