# Database Design

MongoDB with Mongoose. One model file per collection in `backend/src/models/`. Models contain schema, indexes and nothing else; logic lives in `services/`.

## 1. Conventions

- **Money:** every amount is an integer in paise (Rs 5,340.00 is stored as `534000`). Never store floats for money.
- **Dates:** stored as UTC `Date`. `loanStartDate` is stored as UTC midnight of the calendar date (`2026-01-05` becomes `2026-01-05T00:00:00.000Z`), returned and accepted by the API as a plain `YYYY-MM-DD` string, and never converted through the server time zone. Due dates and late-day calculation use the `Asia/Kolkata` calendar day, so "today" means today in IST. Compare dates at day level, not time level.
- **Month key:** string `YYYY-MM` (for example `2026-12`).
- **Timestamps:** every schema uses `timestamps: true` (`createdAt`, `updatedAt`).
- **IDs:** MongoDB `ObjectId` for references. Business identifiers (`loanNumber`, `orderId`, `receiptNo`) are strings.
- **Phone:** 10-digit Indian mobile number stored as a string (no country code). `+91` is added only when sending SMS.
- **Deletes:** customers and staff are deactivated (`isActive: false`), never removed. Payments and activity logs are never deleted.
- **Transactions:** marking EMIs as Paid when a webhook arrives updates `Payment` and several `MonthlyEmi` documents together, so MongoDB must run as a **single-node replica set** (even on one server). Without it, transactions are unavailable.
- **Strings** are trimmed. `email` and `loanNumber` are normalised (lowercase email, uppercase loan number) before saving.

## 2. Collections

### 2.1 AdminUser (`adminusers`)

| Field | Type | Notes |
|---|---|---|
| name | String | required |
| email | String | required, unique, lowercase |
| passwordHash | String | bcrypt, never returned by the API |
| role | String | `superadmin` or `staff` |
| isActive | Boolean | default `true` |
| mustChangePassword | Boolean | default `false` |
| passwordChangedAt | Date | set on password change or reset |
| twoFactor.enabled | Boolean | default `false` |
| twoFactor.secretEnc | String | TOTP secret, encrypted with a key from env |
| twoFactor.lastTotpStep | Number | last verified 30s TOTP step, prevents code replay |
| failedLoginCount | Number | reset on success |
| lockedUntil | Date | set after repeated failures |
| lastLoginAt | Date | |

Indexes: `email` unique; `{ role, isActive }`.

### 2.2 Customer (`customers`)

| Field | Type | Notes |
|---|---|---|
| name | String | required |
| phone | String | required, 10 digits |
| email | String | optional |
| loanNumber | String | required, unique, uppercase |
| loanStartDate | Date | required |
| durationMonths | Number | integer, 1 or more |
| emiAmount | Number | paise, integer, greater than 0 |
| emiDueDay | Number | integer 1 to 28 |
| isActive | Boolean | default `true` |
| createdBy | ObjectId | ref AdminUser |

Indexes: `loanNumber` unique; `phone`; text index on `name`; `{ createdAt }`; `{ isActive, createdAt }`.

Due day is limited to 1 to 28 so every month has the date.

### 2.3 MonthlyEmi (`monthlyemis`)

One document per customer per month.

| Field | Type | Notes |
|---|---|---|
| customerId | ObjectId | ref Customer |
| loanNumber | String | copied from Customer for fast search |
| month | String | `YYYY-MM` |
| dueDate | Date | built from month and `emiDueDay` (snapshot at generation time) |
| amount | Number | EMI in paise, snapshot from Customer at creation so later edits do not change old months |
| status | String | `pending`, `failed`, `paid` |
| paidAt | Date | set when paid |
| paidVia | String | `razorpay` or `manual` |
| paymentId | ObjectId | ref Payment, set when paid via Razorpay |
| adjustment.type | String | `add`, `waive`, or `waive_all`, optional |
| adjustment.amount | Number | paise, required for `add` and `waive`, absent for `waive_all` |
| adjustment.reason | String | required when an adjustment exists |
| adjustment.by | ObjectId | ref AdminUser |
| adjustment.at | Date | |
| statusUpdatedBy | ObjectId | ref AdminUser |
| statusUpdatedAt | Date | |

Indexes: unique `{ customerId, month }`; `{ month, status }`; `{ status, dueDate, loanNumber }`; `{ month, status, dueDate, loanNumber }`; `loanNumber`; `{ customerId, status }`.

Rule: when `status` is `paid` and `paidVia` is `razorpay`, only a SuperAdmin override (with reason, logged) may change it.

### 2.4 ChargeSettings (`chargesettings`)

A single document, key `default`, created by the seed script with `mode: per_day` and every amount `0` until the SuperAdmin sets real values.

| Field | Type | Notes |
|---|---|---|
| key | String | always `default`, unique |
| mode | String | `per_day` or `fixed` |
| amount | Number | paise. Per-day rate or the fixed charge |
| graceDays | Number | integer, 0 or more |
| maxCap | Number | paise, 0 means no cap |
| gstPercent | Number | 0 to 100, up to 2 decimals; 0 means no GST |
| updatedBy | ObjectId | ref AdminUser |

### 2.5 Payment (`payments`)

| Field | Type | Notes |
|---|---|---|
| customerId | ObjectId | ref Customer |
| loanNumber | String | |
| orderId | String | Razorpay order ID, unique |
| paymentId | String | Razorpay payment ID, unique, sparse (set when paid) |
| emiIds | [ObjectId] | the EMIs this order covers |
| breakdown.emi | Number | paise |
| breakdown.lateDays | Number | highest late days among covered EMIs |
| breakdown.charges | Number | paise, late charge after adjustments |
| breakdown.gst | Number | paise |
| breakdown.total | Number | paise, equals the order amount |
| breakdown.items | Array | per-EMI lines: `emiId`, `month`, `dueDate`, `emi`, `lateDays`, `charges`, `gst`, `total` |
| currency | String | `INR` |
| status | String | `created`, `paid`, `expired` |
| method | String | from Razorpay, for example `upi`, `card` |
| lastFailureReason | String | from a `payment.failed` event; the order stays open for retry |
| lastFailureCode | String | Razorpay error code from a `payment.failed` event |
| reviewFlag | String | optional: `amount_mismatch` or `emi_already_paid` |
| reviewResolved.by | ObjectId | ref AdminUser, who resolved the review flag |
| reviewResolved.at | Date | when the review flag was resolved |
| reviewResolved.note | String | resolver's note, minimum 5 characters |
| receiptNo | String | unique, sparse, for example `RCP-2026-000123` (year from IST, 6 digit zero padded) |
| receiptEmail.status | String | `sent`, `failed` or `skipped` |
| receiptEmail.at | Date | when the receipt email was attempted |
| receiptEmail.errorCode | String | SMTP error code when status is `failed`; never the message body or SMTP details |
| paidAt | Date | |
| webhookEventIds | [String] | Razorpay event IDs already processed |
| rawEvent | Mixed | sanitised subset of the Razorpay webhook payload: `id`, `order_id`, `amount`, `currency`, `status`, `method`, `captured`, `error_code`, `error_description`, `created_at` only |

Indexes: `orderId` unique; `paymentId` unique sparse; `receiptNo` unique sparse; `{ customerId, status }`; partial unique `{ customerId: 1 }` where `status = "created"` (one open order per customer); `{ status, paidAt }`; `loanNumber`; sparse `{ reviewFlag, "reviewResolved.at" }`; `createdAt` descending.

A `created` order is set to `expired` when the customer's amount changes or a newer order replaces it.

### 2.6 OtpSession (`otpsessions`)

| Field | Type | Notes |
|---|---|---|
| loanNumber | String | |
| customerId | ObjectId | |
| otpHash | String | HMAC-SHA256 of the OTP with a server secret |
| expiresAt | Date | 5 minutes after sending |
| attempts | Number | wrong attempts so far, maximum 5 |
| resendCount | Number | maximum per hour from env |
| lastSentAt | Date | enforces the 60-second cooldown |
| verifiedAt | Date | set on success; the session cannot be reused |

Indexes: `loanNumber`; `{ loanNumber, createdAt }`; TTL index on `expiresAt` (expireAfterSeconds 3600) so old sessions clean themselves up.

Lookup only creates a session when the loan exists and has a failed EMI. The API response is identical either way.

### 2.7 ActivityLog (`activitylogs`)

Append-only.

| Field | Type | Notes |
|---|---|---|
| actor.id | ObjectId | ref AdminUser, optional (null for unknown-email failed login) |
| actor.name | String | copied so the log survives renames, optional |
| actor.role | String | optional |
| action | String | for example `customer.create`, `emi.status_change`, `charge.settings_update`, `charge.adjust`, `auth.login`, `staff.create` |
| entity | String | `customer`, `emi`, `charge_settings`, `staff`, `auth`, `payment`, `report` |
| entityId | ObjectId | optional |
| before | Mixed | values before the change, with secrets removed |
| after | Mixed | values after the change, with secrets removed |
| reason | String | required for waive, add, override and manual-paid actions |
| ip | String | from `CF-Connecting-IP` |
| userAgent | String | |
| createdAt | Date | |

Indexes: `createdAt` descending; `{ entity, entityId }`; `{ "actor.id", createdAt }`; `action`.

### 2.8 Counter (`counters`)

Generates receipt numbers safely under concurrent webhooks. Receipt number format `RCP-2026-000123` (year from IST, 6 digit zero padded).

| Field | Type | Notes |
|---|---|---|
| key | String | for example `receipt-2026`, unique |
| seq | Number | incremented atomically with `findOneAndUpdate` and `$inc` |

## 3. Relationships

```
Customer 1 ---- n MonthlyEmi
Customer 1 ---- n Payment
Payment  1 ---- n MonthlyEmi   (via Payment.emiIds and MonthlyEmi.paymentId)
AdminUser 1 --- n ActivityLog
OtpSession n --- 1 Customer    (temporary)
```

## 4. Charge calculation (reference)

Inputs: `MonthlyEmi.dueDate`, today (IST), `ChargeSettings`, `MonthlyEmi.adjustment`.

```
lateDays   = max(0, daysBetween(dueDate, today) - graceDays)
base       = per_day: min(maxCap or infinity, amount x lateDays)
             fixed:   lateDays > 0 ? amount : 0
adjusted   = base + (adjustment.add) - (adjustment.waive), never below 0
gst        = round(adjusted x gstPercent / 100)
total      = emi + adjusted + gst
```

When `maxCap` is 0 there is no cap. GST is computed with integer basis points (`gstPercent * 100`) and integer half-up rounding on the adjusted charge only, never on the EMI. The result is written into `Payment.breakdown` when the order is created and never recalculated afterwards.

### EMI schedule rule

- First due date is the first occurrence of `emiDueDay` strictly after `loanStartDate`.
- The schedule covers `durationMonths` consecutive months starting from that first due month (indices `0` to `durationMonths - 1`).
- `MonthlyEmi.dueDate` and `MonthlyEmi.amount` are snapshots recorded when the row is generated.
  - `dueDate` and `amount` are snapshots: generate fills `amount` from the customer's current `emiAmount` and `dueDate` from the schedule at that moment. Later customer edits do not change existing rows.

### Worked examples

Settings A: `per_day`, `amount = 5000`, `graceDays = 3`, `maxCap = 50000`, `gstPercent = 18`.
Settings B: `fixed`, `amount = 20000`, `graceDays = 0`, `maxCap = 0`, `gstPercent = 0`.
EMI is `534000` paise in every case.

1. A, due `2026-11-05`, today `2026-12-18`: `daysBetween = 43`, `lateDays = 40`, `baseCharge = min(50000, 200000) = 50000`, `gst = 9000`, `total = 593000`.
2. A, due `2026-12-10`, today `2026-12-18`: `daysBetween = 8`, `lateDays = 5`, `baseCharge = 25000`, `gst = 4500`, `total = 563500`.
3. A, due `2026-12-16`, today `2026-12-18`: `daysBetween = 2`, `lateDays = 0`, `charges = 0`, `gst = 0`, `total = 534000`.
4. B, due `2026-12-17`, today `2026-12-18`: `lateDays = 1`, `charges = 20000`, `total = 554000`.
5. Example 1 with `waive` `30000`: `charges = 20000`, `gst = 3600`, `total = 557600`.
6. Example 1 with `waive_all`: `charges = 0`, `gst = 0`, `total = 534000`.
7. Example 3 with `add` `10000`: `charges = 10000`, `gst = 1800`, `total = 545800`.

## 5. Seed data

`backend/src/scripts/seed.js` (run once, not part of the app):

1. Create the first SuperAdmin from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` env variables. The password must be changed at first login.
2. Create the `ChargeSettings` default document with zero values.

No dummy customers or payments are seeded.
