# Failed Auto-Pay Recovery App: Project Plan

Source: VAIS proposal `VAIS/QT-12-12/2026-014` (kept in `docs/`). This file is the single reference for architecture, data, business rules, API and phases. Read `DESIGN.md` for UI and `RULES.md` for coding rules.

## 1. Purpose

Customers whose EMI auto-pay failed open a public page, verify with an OTP, see the exact amount due (EMI + late charges) and pay online through Razorpay. The lender's team uses an admin CRM to manage customers, mark each month's EMI as Paid / Failed / Pending, manage charge rules and export reports.

The app is standalone. It does not integrate with the main loan system. Admin exports the paid list and updates the main system manually.

## 2. Architecture

One repository, one Express server, one port.

| URL | Serves |
|---|---|
| `xyz.in/` | Customer payment pages |
| `xyz.in/admin/*` | Admin CRM pages |
| `xyz.in/api/pay/*` | Public customer API |
| `xyz.in/api/admin/*` | Admin API (authenticated) |
| `xyz.in/api/webhooks/razorpay` | Razorpay webhook |

- **Production:** `frontend` is built to `frontend/dist`. Express serves it statically on the same port as the API. Nginx and Cloudflare sit in front.
- **Development:** Vite runs on its own port and proxies `/api` to the backend. The browser sees one origin, so CORS is not needed.
- **Routing order in `app.js`:** security middleware, then `/api/*` routes (unknown `/api` path returns JSON 404), then static files, then any other GET returns `index.html`.

## 3. Stack

- **Frontend:** React, Vite, React Router, Zustand (store), Axios (services), Tailwind reading design tokens.
- **Backend:** Node.js, Express, MongoDB with Mongoose.
- **Validation:** Zod.
- **Libraries:** `razorpay`, `jsonwebtoken`, `bcrypt`, `exceljs` (bulk upload and reports), `pdfkit` (receipts), `nodemailer`, `helmet`, `express-rate-limit`.
- **WhatsApp OTP:** OTP messages are delivered via the Fast2SMS WhatsApp Business API (`backend/src/services/messaging/providers/fast2smsWhatsappProvider.js`). A `mock` provider is available in development and test only. The OTP is always generated and verified by this app; Fast2SMS only delivers the WhatsApp template message.

## 4. Folder structure

```
autopay-recovery/
├── backend/
│   └── src/
│       ├── config/          env, db, razorpay, sms, mail
│       ├── models/          AdminUser, Customer, MonthlyEmi, Payment,
│       │                    OtpSession, ChargeSettings, ActivityLog
│       ├── controllers/     admin/, public/, webhook
│       ├── routes/          admin/*.js, public/*.js, webhook.js, index.js
│       ├── services/        chargeCalculator, otp, smsProvider, razorpayOrder,
│       │                    receipt, bulkUpload, report, activityLogger
│       ├── middleware/      authAdmin, requireRole, rateLimit,
│       │                    customerSession, validate, errorHandler
│       ├── validators/      Zod schemas per module
│       ├── utils/           mask, money, dates, asyncHandler
│       ├── app.js           API + serves frontend/dist
│       └── server.js
│
├── frontend/
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx          "/" customer routes, "/admin/*" lazy-loaded admin routes
│       ├── customer/
│       │   ├── pages/       LoanLookup, VerifyOtp, PaymentSummary, PaymentResult
│       │   ├── components/  layout/, payment/
│       │   ├── services/    payService.js
│       │   ├── store/       paySessionStore.js
│       │   ├── hooks/
│       │   └── routes.jsx
│       ├── admin/
│       │   ├── pages/       Login, Dashboard, Customers, CustomerDetail,
│       │   │                MonthlyTracking, Payments, Reports,
│       │   │                ChargeSettings, Staff, ActivityLog
│       │   ├── components/  layout/, tables/, forms/
│       │   ├── services/    authService, customerService, emiService, ...
│       │   ├── store/       authStore.js, filterStore.js
│       │   ├── hooks/
│       │   └── routes.jsx   includes the route guard
│       └── shared/
│           ├── components/ui/   Button, Input, Select, Badge, Card, Modal,
│           │                    Spinner, EmptyState
│           ├── services/        httpClient.js
│           ├── utils/           money.js, dates.js
│           ├── hooks/
│           └── styles/          tokens.css, base.css, fonts/
│
├── tests/                   backend/, frontend/, e2e/
├── docs/                    PLAN.md, DESIGN.md, RULES.md, DB.md, API.md, proposal PDF
└── README.md
```

**Import rules**
- `customer/` and `admin/` may import from `shared/`.
- `customer/` and `admin/` never import from each other.
- `shared/` imports from neither.

## 5. Data model

All money fields are integer paise.

- **AdminUser:** name, email, passwordHash, role (`superadmin` | `staff`), twoFactor fields, isActive, lastLoginAt.
- **Customer:** name, phone, email, loanNumber (unique), loanStartDate, durationMonths, emiAmount, emiDueDay.
- **MonthlyEmi:** customerId, month (`YYYY-MM`), dueDate, status (`paid` | `failed` | `pending`), paidAt, paidVia (`razorpay` | `manual`), manualAdjustment (type `add` | `waive`, amount, reason, by, at). Unique on customerId + month.
- **ChargeSettings:** mode (`per_day` | `fixed`), amount, graceDays, maxCap, gstPercent, updatedBy. A single document, edited by SuperAdmin only.
- **Payment:** orderId, paymentId, customerId, emiIds, breakdown snapshot (emi, lateDays, charges, gst, total), status, receiptNo, rawEvent. Unique indexes on orderId and paymentId.
- **OtpSession:** loanNumber, otpHash, expiresAt, attempts, resendCount, lastSentAt, verifiedAt.
- **ActivityLog:** actor, action, entity, entityId, before, after, ip, createdAt.

Full field types and indexes go in `docs/DB.md`.

## 6. Business rules

1. **Late charge.** `lateDays = max(0, today - dueDate - graceDays)`. Per-day mode: `charge = min(maxCap, amount x lateDays)`. Fixed mode: `charge = amount` once `lateDays > 0`. GST is added only when `gstPercent > 0`. Total payable = EMI + charge + GST. All values come from `ChargeSettings`; none are hardcoded.
2. **Charge management.** SuperAdmin edits the global rule on the Charge Settings page. Staff and SuperAdmin can add or waive a per-customer charge with a mandatory reason. Every change is written to the activity log. A new rule applies from the next calculation; existing orders keep their frozen amount.
3. **Multiple failed months.** One order covers all of a customer's failed EMIs and stores their IDs. On confirmed payment all of them become Paid together. Part payment is not supported.
4. **Frozen amount.** The total is calculated on the server when the order is created. The client never sends an amount.
5. **Stale orders.** If the customer returns after the amount has changed (for example the next day), the old order is discarded and a new one is created.
6. **Source of truth.** Only a signature-verified Razorpay webhook marks an EMI as Paid. The browser success redirect only shows "confirming" and polls order status.
7. **Webhook idempotency.** Razorpay may send an event more than once. Check the unique paymentId before changing anything.
8. **Lookup verification.** Loan lookup verifies that the loan number exists, is active, and has at least one failed EMI before sending an OTP (returning an error if invalid/inactive or if no overdue EMI exists). No personal details are shown before OTP verification.
9. **OTP.** Stored hashed. Expires in 5 minutes. Maximum 5 attempts. Resend cooldown 60 seconds and a resend cap. After verification a short-lived JWT session is issued, bound to that loan only.
10. **Paid EMI lock.** An EMI paid through Razorpay cannot be edited by Staff. SuperAdmin may override with a reason, which is logged.
11. **Roles.** SuperAdmin: everything, including charge settings, staff management and activity log. Staff: customers, monthly tracking, payments and reports.
12. **Awaiting status update.** A pending EMI whose due date has passed (`dueDate < todayIst()`) is awaiting a status update. Marking it Paid or Failed is the update.
13. **Automatic EMI rows.** Pending EMI rows for due scheduled months (due date on or before today IST) are created automatically when a customer is created, imported, reactivated, and by a daily job (with startup catch-up). Existing rows are never overwritten.

## 7. API outline

All paths are under `/api`.

**Public**
- `POST /pay/lookup`
- `POST /pay/verify-otp`
- `POST /pay/resend-otp`
- `GET /pay/summary`
- `POST /pay/create-order`
- `GET /pay/status/:orderId`
- `GET /pay/receipt/:paymentId`

**Webhook**
- `POST /webhooks/razorpay` (raw body, signature verified)

**Admin** (cookie auth)
- `POST /admin/auth/login`, `/logout`, `/2fa/verify`; `GET /admin/auth/me`
- `/admin/customers` (list, create, read, update, `POST /bulk-upload`)
- `/admin/emis` (list by month and status, update status)
- `/admin/charges/settings` (GET, PUT), `/admin/charges/adjust`
- `/admin/payments`
- `/admin/reports/export` (xlsx, pdf)
- `/admin/staff` (SuperAdmin only)
- `/admin/activity-log` (SuperAdmin only)
- `GET /admin/dashboard/summary`

Request and response shapes go in `docs/API.md`.

## 8. Security and infrastructure

- Own server, Nginx in front, Cloudflare in front of Nginx, Node API run by PM2 on one port.
- Cloudflare SSL mode Full (strict) with an origin certificate.
- Real client IP comes from `CF-Connecting-IP`, trusted only from Cloudflare IP ranges. Rate limits use it.
- Server firewall allows 80 and 443 only from Cloudflare ranges. MongoDB listens on localhost only.
- Cloudflare Access or an IP rule protects both `/admin*` and `/api/admin*`.
- `/api/webhooks/razorpay` is excluded from bot challenges and WAF rules.
- Helmet CSP allows `checkout.razorpay.com` for scripts and `api.razorpay.com` for frames.
- Admin session is an httpOnly, Secure, SameSite=Strict cookie with path `/api/admin`.
- `X-Robots-Tag: noindex` on `/admin` paths.
- Admin passwords hashed with bcrypt. Optional 2FA for admins.
- Rate limits on loan lookup, OTP verify and OTP resend.
- Logs redact OTPs, phone numbers and payment secrets.
- Nightly `mongodump` copied off the server.

## 9. Phases

| Phase | Scope | Done when |
|---|---|---|
| 0. Foundation | Repo, env config, DB connection, design tokens, base UI, layout shells | Both shells render themed; `/api/health` responds |
| 1. Auth and security | Admin login, roles, activity logger, optional 2FA | Staff cannot reach SuperAdmin routes |
| 2. Customers | CRUD, search, Excel/CSV bulk upload with row-level errors | A 500-row upload reports errors per row |
| 3. Tracking and charges | Monthly status, charge settings, calculator, adjustments | Calculator matches manual examples |
| 4. Customer flow | Lookup, OTP, summary, rate limits, session | Full flow works up to Pay Now |
| 5. Razorpay | Order, checkout, webhook, status polling, idempotency | Test-mode payment flips EMIs to Paid |
| 6. Records and reports | Payments list, PDF and email receipts, exports | Reports match the payments list |
| 7. Hardening | Mobile pass, security review, error pages, `/_preview` removed | Checklist in section 8 passes |
| 8. Deploy | Server setup, HTTPS, live keys, SMS provider, training | Live Rs 1 test payment succeeds |

- `docs/RUNBOOK.md` covers production setup, backups, Nginx real-IP, Cloudflare, Razorpay webhooks, and launch checks.
- Tests are requested as a separate task after each phase (see `RULES.md`).

## 10. Open items

- **Charge rule values:** the SuperAdmin sets them in the admin panel after launch. Provide the intended defaults (per day or fixed, grace days, cap, GST yes or no) if you want them seeded.
- **SMS provider:** undecided. Start DLT registration early; it is the longest lead time. Needs company PAN, GST, entity details and an OTP template.
- **Domain:** replace `xyz.in` with the real domain in env and Cloudflare.
- **UI language:** English only. No i18n library.
