# Design System

Brand: **World Micro Finance Private Limited**. The palette comes from the company logo: royal blue and gold.

Goal: a calm, trustworthy fintech interface. Restrained, dense where data needs it, nothing decorative. It should look like it was designed by a product team, not generated.

All values below live in `frontend/src/shared/styles/tokens.css` as CSS variables. Tailwind reads those variables. Components never contain raw hex values.

## 1. Principles

1. Clarity over decoration. Every element earns its place.
2. Blue is the working colour. Gold is a brand accent used in small amounts. Status colours are used only for status.
3. Borders instead of shadows.
4. The amount due is always the most prominent thing on a customer screen.
5. Mobile is the primary device for customers; desktop is primary for admin, but admin must stay fully usable on a phone.
6. Plain, specific wording. "Pay Rs 5,340" instead of "Continue".
7. The logo is glossy and three-dimensional, but the interface around it stays flat. Do not copy the logo's gradients, bevels or shine into the UI.

## 2. Brand

| Item | Value |
|---|---|
| Short name (headers, titles) | World Micro Finance |
| Legal name (footer, receipts, emails, SMS) | World Micro Finance Private Limited |
| Customer page title | Pay overdue EMI \| World Micro Finance |
| Admin page title | Admin \| World Micro Finance |

The name is defined once and imported everywhere: `frontend/src/shared/config/brand.js` for the frontend and the `APP_NAME` environment variable for the backend (receipts, emails, SMS text). It is never typed into components or services.

**Logo files** (in `frontend/src/shared/assets/brand/`):

| File | Size | Use |
|---|---|---|
| `logo-192.png` | 192 x 192 | Headers, sidebar, login (displayed at 36 to 72px) |
| `logo-512.png` | 512 x 512 | Receipts and emails, share image |
| `favicon-64.png` | 64 x 64 | Browser tab icon |

Logo rules:
- The files have a white background, so place the logo only on a white surface (`--color-surface`), never directly on `--color-bg` or on blue.
- Minimum displayed size 32px. Keep clear space of at least 8px around it.
- Never stretch, recolour, crop, add shadows or put text over it.
- At header size the printed name inside the logo is too small to read, so always show the short name as text next to it.
- Ask the company for a transparent PNG or SVG version. When it arrives, replace the files; no code changes are needed.

## 3. Colour tokens

Sampled from the logo: blue is about `#002890`, gold is about `#E0B028` to `#F8C840`.

| Variable | Hex | Use |
|---|---|---|
| `--color-ink` | `#0F1B3D` | Headings, primary text |
| `--color-text-muted` | `#55627A` | Secondary text, labels |
| `--color-primary` | `#0A2C8F` | Buttons, links, active nav, focus ring |
| `--color-primary-hover` | `#082273` | Hover and pressed |
| `--color-primary-soft` | `#E8EDF8` | Selected row, active nav background, info notes |
| `--color-bg` | `#F4F6FA` | Page background |
| `--color-surface` | `#FFFFFF` | Cards, tables, modals, header |
| `--color-border` | `#DCE1EA` | All 1px borders and dividers |
| `--color-border-strong` | `#B5BECC` | Input borders |
| `--color-accent` | `#D9A520` | Brand gold. Lines and small marks only, never text |
| `--color-accent-soft` | `#FBF3DC` | Rare highlight background (the total payable row) |
| `--color-paid` / `--color-paid-bg` | `#177245` / `#E6F4EC` | Paid badge |
| `--color-failed` / `--color-failed-bg` | `#B3261E` / `#FBEAE8` | Failed badge, errors |
| `--color-pending` / `--color-pending-bg` | `#8A5200` / `#FDF1DC` | Pending badge, warnings |

Rules:
- Text on `--color-surface` and `--color-bg` meets WCAG AA contrast (4.5:1). Gold does not pass on white, so gold is never used for text or for icons that carry meaning.
- Primary buttons are blue with white text. There are no gold buttons.
- Gold appears only as: a 3px line under the top bar (customer) or under the logo block (admin sidebar), the accent soft background behind the total payable on the summary screen, and the favicon and logo. At most two gold elements per screen.
- Status colours are never used for buttons or decoration. Pending amber and brand gold must not appear side by side; keep them on different parts of the screen.

## 4. Typography

| Role | Font | Weight |
|---|---|---|
| UI and headings | IBM Plex Sans | 400, 500, 600 |
| Amounts, loan numbers, IDs | IBM Plex Mono (or Plex Sans with `font-variant-numeric: tabular-nums`) | 500 |

Fonts are self-hosted from `shared/styles/fonts/`. No external font CDN. Fallback stack: `system-ui, -apple-system, "Segoe UI", sans-serif`.

| Token | Customer app | Admin app |
|---|---|---|
| Base body | 16px | 14px (tables 14px, forms 14px) |
| Small / labels | 14px | 12px |
| Section heading | 20px / 600 | 16px / 600 |
| Page heading | 24px / 600 | 20px / 600 |
| Total payable | 32px / 600 mono | not applicable |

Line height 1.5 for body, 1.25 for headings. Do not use italics or all-caps headings.

## 5. Shape, spacing, elevation

- Spacing scale on an 8px grid: 4, 8, 12, 16, 24, 32, 48.
- Radius: 6px for inputs, buttons, cards and badges. 10px only for modals.
- Borders: 1px solid `--color-border`.
- Shadows: none, except modals (a single soft shadow). The customer sticky pay bar uses a 1px top border instead.
- Minimum tap target: 44 x 44px.
- Icons: one outline icon set (Lucide), 20px, 1.5px stroke, inheriting text colour. No emoji.

## 6. Base components (`shared/components/ui`)

- **Button:** primary (blue, filled), secondary (outlined), danger (outlined red, filled only in confirmation modals). Height 44px customer, 36px admin. Loading state shows a spinner and disables the button.
- **Input and Select:** label above, 1px `--color-border-strong`, focus ring 2px `--color-primary`. Error message below in `--color-failed` with an icon. Input text is 16px on customer.
- **Badge:** Paid, Failed, Pending. Tinted background, coloured text, 6px radius, 12px text, always the word as well as the colour.
- **Card:** white surface, 1px border, 16px padding (24px on desktop).
- **Modal:** centered, max 480px; full-width bottom sheet under 640px. Traps focus, closes on Escape.
- **Spinner, EmptyState:** EmptyState is one line of text and one action. No illustrations.
- **Toast:** top-right on desktop, top on mobile, auto-dismiss after 4 seconds, errors stay until closed.
- **BrandMark:** shared component that renders the logo (36px) next to the short name. Used by the customer top bar, the admin sidebar and the admin drawer.

## 7. Customer app

Designed first at 360px. Single column, centered, max width 480px on larger screens, 16px side padding.

**Shell:** white top bar with `BrandMark` on the left and "Secured by Razorpay" text on the right, with the 3px gold line below it. A one-line footer with the legal name and the support contact. No navigation menu.

**Screens**
1. **Loan lookup:** one heading, one input for the loan number, one button. Generic error text.
2. **Verify OTP:** six separate boxes, numeric keypad (`inputmode="numeric"`, `autocomplete="one-time-code"`), auto-advance and paste support. Does NOT show the phone number (lookup cannot reveal whether the loan exists). Shows a countdown for resend, and a clear expired state.
3. **Payment summary:** a receipt-style table: masked name, loan number, EMI month(s), EMI amount, late days, late charges, GST (if any), then a divider and Total payable in large mono type on `--color-accent-soft`. A sticky bottom bar holds the Pay button showing the amount. Content has bottom padding so the bar never hides it. The masked phone appears only on this summary page, formatted `+91 ******4895`.
4. **Payment result:** success (paid amount, payment ID, receipt download) or failure (plain reason, Try again). While confirming, show a spinner and "Confirming your payment. Please do not close this page." and poll status.

Behaviour: disable the Pay button after one tap until the Razorpay popup returns; show the session expiry only when under 2 minutes remain; never show raw API errors.

## 8. Admin app

Desktop-first, fully usable on mobile.

**Shell**
- **1024px and above:** fixed white left sidebar (240px). The top block holds `BrandMark` with the 3px gold line under it, then grouped links (Customers, Monthly Tracking, and so on; SuperAdmin group: Charge Settings, Staff, Activity Log). Active link uses `--color-primary-soft` with blue text. Top strip with page title and user menu.
- **Under 1024px:** white top bar with a menu button and `BrandMark`, opening a drawer that mirrors the sidebar. Drawer closes on route change.

**Dashboard (Phase 6):** four summary numbers in a row (Failed this month, Recovered, Pending, Charges collected), each a Card with a label and a mono value, followed by one table of recent failed customers. No decorative charts.

**Tables**
- Dense rows (44px on touch, 40px on desktop), sticky header, tabular figures right-aligned for amounts, status as Badge.
- Persistent filter bar above: month, status, search by loan number or phone.
- Under 768px each row becomes a stacked card: name and status on the first line, key fields as label/value pairs. Key data never needs horizontal scrolling.
- Pagination at the bottom, 25 rows per page.

**Forms:** single column on mobile, two columns on desktop. Validation on blur and on submit. Destructive or financial actions (waive, add charge, override paid) use a modal that requires a reason before the confirm button enables.

**Bulk upload:** file drop area, then a results table with row number, field, and error message per failed row. Valid rows are not imported until the admin confirms.

**Login:** centered white card, max 400px, logo at 72px above the heading "Admin sign in", email and password, optional 2FA code step. Generic error ("Invalid email or password"). The gold line sits at the top edge of the card.

## 9. Responsive rules

| Breakpoint | Behaviour |
|---|---|
| under 640px | Single column, bottom-sheet modals, stacked cards for tables |
| 640 to 1023px | Admin drawer navigation, two-column forms allowed |
| 1024px and above | Admin sidebar visible, full tables |

Test widths: 360, 390, 768, 1024, 1440. No horizontal page scroll at any width. Respect `env(safe-area-inset-bottom)` for the sticky pay bar.

## 10. States

Every data view defines loading (skeleton rows or spinner), empty, error with retry, and success. Buttons that trigger requests show a loading state. Focus is always visible. Motion is limited to 150ms opacity and transform transitions, and is disabled under `prefers-reduced-motion`.

## 11. Content style

- English only, plain words, sentence case.
- Amounts formatted as `Rs 5,340.00` or with the rupee sign, Indian digit grouping (`12,34,567.00`), always two decimals.
- Dates as `12 Dec 2026`. Months as `Dec 2026`.
- Customer name is masked word by word (for example `Biswajit Biswas` becomes `B******t B****s`), phone shown as `+91 ******4895`.
- Error messages say what happened and what to do next.
- The company is "World Micro Finance" in running text and "World Micro Finance Private Limited" in legal places.

## 12. Do not

- Gradients, glassmorphism, blurred backgrounds, glowing effects, or any imitation of the logo's gloss.
- Gold text, gold buttons, or more than two gold elements on a screen.
- Heavy shadows or large rounded cards.
- Emoji, sparkle icons, stock illustrations, hero sections.
- Colour used only for decoration.
- Placeholder-as-label inputs.
- Marketing copy on the customer pages.
