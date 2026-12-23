# Operations Runbook

Production operations, deployment, backup, and verification guide for **World Micro Finance Private Limited** (Auto-Pay Recovery Portal).

---

## 1. Runtime Architecture & Single-Process Rule

- One Express server serves `/api/*` and the built `frontend/dist` static bundle on `PORT` (default `5000`, bound behind Nginx on localhost).
- **Single-process requirement:** The in-memory rate limiters (login, OTP, receipts, exports) and the `00:05 Asia/Kolkata` daily EMI row job run inside the Node.js process. Always run **one process only** (for PM2: `instances: 1`, `exec_mode: 'fork'`, never `cluster` mode).

### Running locally (development)
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
cp backend/.env.example backend/.env
npm run dev
```

### Running in production
```bash
npm run build
NODE_ENV=production npm start
```
(`npm run build` builds `frontend/dist`; `npm start` starts `backend/src/server.js`.)

---

## 2. Production Environment Variables

Configure `backend/.env` before starting the server. In `NODE_ENV=production`, startup **refuses** if any required variable is missing or unsafe:
- `WHATSAPP_PROVIDER` cannot be `mock` (must be `fast2sms` with `FAST2SMS_API_KEY` and `FAST2SMS_WHATSAPP_OTP_MESSAGE_ID`; `FAST2SMS_WHATSAPP_PHONE_NUMBER_ID` optional)
- `RAZORPAY_KEY_ID` must be a live key (`rzp_live_...`, never `rzp_test_...`)
- `COMPANY_ADDRESS` and `COMPANY_GSTIN` must be set
- All SMTP variables (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) must be set
- `JWT_ADMIN_SECRET`, `JWT_PAY_SECRET`, `OTP_HMAC_SECRET` (>= 32 chars), `TWO_FACTOR_ENC_KEY` (64 hex chars), `RAZORPAY_KEY_SECRET` (>= 16 chars), `RAZORPAY_WEBHOOK_SECRET` (>= 20 chars)

Generate random 32-byte hex secrets:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Full variable reference is in [backend/.env.example](file:///../backend/.env.example) and [docs/API.md](./API.md).

---

## 3. MongoDB Single-Node Replica Set (`rs0`)

Payment confirmation updates `Payment`, `MonthlyEmi`, `Counter`, and `ActivityLog` inside multi-document MongoDB transactions, which require a replica set even on a single server. MongoDB must bind to `127.0.0.1` only.

1. In `/etc/mongod.conf`:
   ```yaml
   net:
     port: 27017
     bindIp: 127.0.0.1
   replication:
     replSetName: "rs0"
   ```
2. Restart `mongod` and initialize once in `mongosh`:
   ```js
   rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] })
   rs.status()
   ```
3. Set `MONGO_URI=mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0&directConnection=true`.

---

## 4. Initial Admin Seed & First Login

Run once after database setup:
```bash
NODE_ENV=production npm run seed
```
Production seed rules (`backend/src/scripts/seed.js`):
- Refuses `SEED_ADMIN_PASSWORD` shorter than 12 characters or equal to sample values (`ChangeMe1234`).
- Refuses `SEED_ADMIN_EMAIL` ending in `@xyz.in`.
- Creates one SuperAdmin with `mustChangePassword: true` and the default zeroed `ChargeSettings` document.
- Sign in at `/admin/login` immediately and complete the forced password change, then enable 2FA under **Account** and configure **Charge Settings**.

---

## 5. Backups (`mongodump` & `mongorestore`)

Schedule a nightly cron job (for example at `02:30` server time) and sync backups off the server immediately:

### Nightly backup
```bash
mongodump \
  --uri="mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0&directConnection=true" \
  --archive="/var/backups/autopay/autopay-$(date +%F).gz" \
  --gzip
```
Copy `/var/backups/autopay/autopay-*.gz` off-server (object storage or encrypted remote backup host) and prune old local archives according to retention policy.

### Restore
```bash
mongorestore \
  --uri="mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0&directConnection=true" \
  --drop \
  --gzip \
  --archive="/var/backups/autopay/autopay-YYYY-MM-DD.gz"
```

---

## 6. Nginx & Cloudflare Configuration

### Firewall
- Allow inbound TCP `80` and `443` **only** from Cloudflare's published IPv4 and IPv6 ranges (`ufw` / cloud security group).
- Block direct external access to port `5000` (Express) and port `27017` (MongoDB).

### Nginx reverse proxy & real client IP
Install `ngx_http_realip_module` (included in standard Nginx packages) so Nginx validates Cloudflare's published IP ranges before overwriting `$remote_addr` from `CF-Connecting-IP`, and passes `$remote_addr` via `X-Real-IP` to Express over `127.0.0.1`:

```nginx
# /etc/nginx/conf.d/cloudflare-realip.conf
set_real_ip_from 173.245.48.0/20;
set_real_ip_from 103.21.244.0/22;
set_real_ip_from 103.22.200.0/22;
set_real_ip_from 103.31.4.0/22;
set_real_ip_from 141.101.64.0/18;
set_real_ip_from 108.162.192.0/18;
set_real_ip_from 190.93.240.0/20;
set_real_ip_from 188.114.96.0/20;
set_real_ip_from 197.234.240.0/22;
set_real_ip_from 198.41.128.0/17;
set_real_ip_from 162.158.0.0/15;
set_real_ip_from 104.16.0.0/13;
set_real_ip_from 104.24.0.0/14;
set_real_ip_from 172.64.0.0/13;
set_real_ip_from 131.0.72.0/22;

set_real_ip_from 2400:cb00::/32;
set_real_ip_from 2606:4700::/32;
set_real_ip_from 2803:f800::/32;
set_real_ip_from 2405:b500::/32;
set_real_ip_from 2405:8100::/32;
set_real_ip_from 2a06:98c0::/29;
set_real_ip_from 2c0f:f248::/32;

real_ip_header CF-Connecting-IP;
real_ip_recursive on;
```

```nginx
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name <your-domain>;

    ssl_certificate     /etc/ssl/cloudflare/origin.pem;
    ssl_certificate_key /etc/ssl/cloudflare/origin.key;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
> Keep Cloudflare's published IP list updated periodically from `https://www.cloudflare.com/ips-v4` and `https://www.cloudflare.com/ips-v6`. Never allow clients outside Cloudflare to send `X-Real-IP` directly to port `5000`.

### Cloudflare settings
- **SSL/TLS mode:** `Full (strict)` using a Cloudflare Origin Certificate on Nginx.
- **Always Use HTTPS:** Enabled.
- **Admin protection:** Cloudflare Access (or strict IP allowlist WAF rule) on `/admin*` and `/api/admin*`.
- **Webhook exemption:** Create a Cloudflare WAF / Bot Fight Mode skip rule for URI Path equals `/api/webhooks/razorpay` so Razorpay webhook deliveries are never challenged.

---

## 7. Razorpay Webhook Setup

- **Webhook URL:** `https://<your-domain>/api/webhooks/razorpay`
- **Secret:** Matches `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.
- **Subscribed events:**
  - `payment.captured`
  - `order.paid`
  - `payment.failed`

---

## 8. Launch Checklist

- [ ] MongoDB running as `rs0` on `127.0.0.1:27017`; nightly `mongodump` + off-server sync active.
- [ ] `backend/.env` populated with live secrets, `APP_BASE_URL=https://<domain>`, live `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`/`RAZORPAY_WEBHOOK_SECRET`, `WHATSAPP_PROVIDER=fast2sms` with Fast2SMS WhatsApp credentials, `COMPANY_ADDRESS`, `COMPANY_GSTIN`, `SUPPORT_EMAIL`, and production SMTP credentials.
- [ ] `npm run build` completed cleanly; server running as a single process (`NODE_ENV=production`).
- [ ] Initial SuperAdmin seeded (`npm run seed`), default password changed, 2FA enabled, and `ChargeSettings` configured.
- [ ] Firewall restricted to Cloudflare IPv4/IPv6 ranges on `80`/`443`; port `5000` and `27017` closed externally.
- [ ] Cloudflare `Full (strict)` SSL, Access rule on `/admin*` and `/api/admin*`, and bot/WAF exemption on `/api/webhooks/razorpay` verified.

---

## 9. After Deployment Checks

1. Open `https://<your-domain>/` through Cloudflare on desktop and confirm valid HTTPS and clean load.
2. Confirm the customer payment lookup, OTP, and summary pages work smoothly on a mobile phone (`360px`+ width, no horizontal scroll, 16px inputs).
3. Complete a live **Rs 1** test payment on a test/staging loan.
4. Confirm the Razorpay webhook (`payment.captured` / `order.paid`) arrives with `200`, the EMI flips to `paid`, receipt email is sent, and **Download receipt** downloads a valid PDF.
5. Confirm `/admin` is blocked for unauthorized external users by Cloudflare Access / IP rule.
6. Confirm a direct request to `/api/admin/customers` without a session cookie returns `401`.

---

## 10. Known Advisories

The following `backend/` npm audit advisories intentionally remain open as of the pre-launch dependency hardening pass (`nodemailer` upgraded to `10.6.10`; `mongoose` upgraded to `9.13.6` with `mongodb@7.9.1`):

| Package (Version) | Severity | Advisory / Chain | Reason Kept Open | Condition to Revisit |
|---|---|---|---|---|
| `zod` (`3.25.76`) | High | `GHSA-mrhx-c7xc-m3w5` (memory exhaustion on oversized constrained collections, fixed in `4.6.7`) | Low exposure: `100kb` Express JSON body limit, bounded array/string validators (`max` limits), and migration to Zod v4 touches all 11 validator/config files. | Revisit after launch as a scheduled Zod v3 → v4 migration across `backend/src/config/env.js`, `validate.js`, and `backend/src/validators/`. |
| `exceljs` (`4.4.0`) + `unzipper` (`0.10.14`) + `rimraf` (`2.7.1`) | High (`exceljs`, `unzipper`), Moderate (`rimraf`) | `GHSA-2756-j7rr-9464` (Zip Slip in `unzipper`) via `exceljs` `WorkbookReader` | Not reachable: `bulkUploadService.js` parses `.xlsx` buffers in memory via `workbook.xlsx.load(buffer)` (`jszip`) and never calls `WorkbookReader` or extracts files to disk. Uploads require admin auth, `.xlsx` `PK` header check, `<= 5 MB`, and `<= 2,000` rows. `npm audit --force` downgrades to breaking `exceljs@1.7.0`. | Revisit if `exceljs` ships a patched `4.x`/`5.x` release without vulnerable `unzipper`, or before accepting untrusted non-admin spreadsheet uploads. |
| `exceljs` (`4.4.0`) + `archiver` (`5.3.2`) + `archiver-utils` (`2.1.0`/`3.0.4`) + `zip-stream` (`4.1.1`) + `glob` (`7.2.3`) | Moderate | `GHSA-c6wh-w8c3-cv3g` (absolute `ignore` bypass when path contains braces in `glob`) | Not reachable: `reportService.js` uses `ExcelJS.stream.xlsx.WorkbookWriter`, which passes fixed in-memory entry stream names to `archiver` and never performs filesystem globbing or user-controlled `ignore`/`cwd` paths. | Revisit with the `exceljs` upgrade/replacement review above. |
| `exceljs` (`4.4.0`) + `uuid` (`8.3.2`) | Moderate | `GHSA-w5hq-g745-h8pq` (buffer bounds issue in `v3`/`v5`/`v6` when `buf` provided) | Not reachable: `exceljs` imports only `uuidv4` with no `buf` argument. | Revisit with the `exceljs` upgrade/replacement review above. |
