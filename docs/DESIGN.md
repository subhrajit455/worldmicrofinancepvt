# Design System

Goal: a calm, trustworthy fintech interface. Restrained, dense where data needs it, nothing decorative. It should look like it was designed by a product team, not generated.

All values below live in `frontend/src/shared/styles/tokens.css` as CSS variables. Tailwind reads those variables. Components never contain raw hex values.

## 1. Principles

1. Clarity over decoration. Every element earns its place.
2. One primary colour. Status colours are used only for status.
3. Borders instead of shadows.
4. The amount due is always the most prominent thing on a customer screen.
5. Mobile is the primary device for customers; desktop is primary for admin, but admin must stay fully usable on a phone.
6. Plain, specific wording. "Pay Rs 5,340" instead of "Continue".

## 2. Colour tokens

| Variable | Hex | Use |
|---|---|---|
| `--color-ink` | `#14213D` | Headings, primary text |
| `--color-text-muted` | `#5B6678` | Secondary text, labels |
| `--color-primary` | `#1B4F8F` | Buttons, links, active nav, focus ring |
| `--color-primary-hover` | `#153F73` | Hover and pressed |
| `--color-primary-soft` | `#E8EFF8` | Selected row, active nav background |
| `--color-bg` | `#F5F6F8` | Page background |
| `--color-surface` | `#FFFFFF` | Cards, tables, modals |
| `--color-border` | `#DDE1E7` | All 1px borders and dividers |
| `--color-border-strong` | `#B8C0CC` | Input borders |
| `--color-paid` / `--color-paid-bg` | `#177245` / `#E6F4EC` | Paid badge |
| `--color-failed` / `--color-failed-bg` | `#B3261E` / `#FBEAE8` | Failed badge, errors |
| `--color-pending` / `--color-pending-bg` | `#9A5B00` / `#FDF1DC` | Pending badge, warnings |
| `--color-accent` | `#E8A317` | Thin brand line only (matches the VAIS line in the proposal) |

Rules:
- Text on `--color-surface` and `--color-bg` must meet WCAG AA contrast (4.5:1).
- Never use status colours for buttons or decoration.
- The accent appears at most once per screen, as a thin line.

## 3. Typography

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

## 4. Shape, spacing, elevation

- Spacing scale on an 8px grid: 4, 8, 12, 16, 24, 32, 48.
- Radius: 6px for inputs, buttons, cards and badges. 10px only for modals.
- Borders: 1px solid `--color-border`.
- Shadows: none, except modals (a single soft shadow) and the customer sticky pay bar (1px top border instead).
- Minimum tap target: 44 x 44px.
- Icons: one outline icon set (Lucide), 20px, 1.5px stroke, inheriting text colour. No emoji.

## 5. Base components (`shared/components/ui`)

- **Button:** primary (filled), secondary (outlined), danger (outlined red, filled only in confirmation modals). Height 44px customer, 36px admin. Loading state shows a spinner and disables the button.
- **Input and Select:** label above, 1px `--color-border-strong`, focus ring 2px `--color-primary`. Error message below in `--color-failed` with an icon. Input text is 16px on customer.
- **Badge:** Paid, Failed, Pending. Tinted background, coloured text, 6px radius, 12px text, never colour alone (always the word).
- **Card:** white surface, 1px border, 16px padding (24px on desktop).
- **Modal:** centered, max 480px; full-width bottom sheet under 640px. Traps focus, closes on Escape.
- **Spinner, EmptyState:** EmptyState is one line of text and one action. No illustrations.
- **Toast:** top-right on desktop, top on mobile, auto-dismiss after 4 seconds, errors stay until closed.

## 6. Customer app

Designed first at 360px. Single column, centered, max width 480px on larger screens, 16px side padding.

**Shell:** thin top bar with the lender or app name on the left and "Secured by Razorpay" text on the right. A one-line footer with support contact. No navigation menu.

**Screens**
1. **Loan lookup:** one heading, one input for the loan number, one button. Generic error text. Numeric-friendly keyboard where the loan number allows.
2. **Verify OTP:** six separate boxes, numeric keypad (`inputmode="numeric"`, `autocomplete="one-time-code"`), auto-advance and paste support. Shows the masked phone, a countdown for resend, and a clear expired state.
3. **Payment summary:** a receipt-style table: masked name, loan number, EMI month(s), EMI amount, late days, late charges, GST (if any), then a divider and Total payable in large mono type. A sticky bottom bar holds the Pay button showing the amount. Content has bottom padding so the bar never hides it.
4. **Payment result:** success (paid amount, payment ID, receipt download) or failure (plain reason, Try again). While confirming, show a spinner and "Confirming your payment. Please do not close this page." and poll status.

Behaviour: disable the Pay button after one tap until the Razorpay popup returns; keep the session expiry visible only when under 2 minutes; never show raw API errors.

## 7. Admin app

Desktop-first, fully usable on mobile.

**Shell**
- **1024px and above:** fixed left sidebar (240px) with grouped links (Dashboard, Customers, Monthly Tracking, Payments, Reports; SuperAdmin group: Charge Settings, Staff, Activity Log). Top strip with page title and user menu.
- **Under 1024px:** top bar with a menu button opening a drawer. Drawer closes on route change.

**Dashboard:** four summary numbers in a row (Failed this month, Recovered, Pending, Charges collected), each a Card with a label and a mono value, followed by one table of recent failed customers. No decorative charts.

**Tables**
- Dense rows (44px on touch, 40px on desktop), sticky header, tabular figures right-aligned for amounts, status as Badge.
- Persistent filter bar above: month, status, search by loan number or phone.
- Under 768px each row becomes a stacked card: name and status on the first line, key fields as label/value pairs. Key data never needs horizontal scrolling.
- Pagination at the bottom, 25 rows per page.

**Forms:** single column on mobile, two columns on desktop. Validation on blur and on submit. Destructive or financial actions (waive, add charge, override paid) use a modal that requires a reason before the confirm button enables.

**Bulk upload:** file drop area, then a results table with row number, field, and error message per failed row. Valid rows are not imported until the admin confirms.

**Login:** centered card, max 400px, email and password, optional 2FA code step. Generic error ("Invalid email or password").

## 8. Responsive rules

| Breakpoint | Behaviour |
|---|---|
| under 640px | Single column, bottom-sheet modals, stacked cards for tables |
| 640 to 1023px | Admin drawer navigation, two-column forms allowed |
| 1024px and above | Admin sidebar visible, full tables |

Test widths: 360, 390, 768, 1024, 1440. No horizontal page scroll at any width. Respect `env(safe-area-inset-bottom)` for the sticky pay bar.

## 9. States

Every data view defines loading (skeleton rows or spinner), empty, error with retry, and success. Buttons that trigger requests show a loading state. Focus is always visible. Motion is limited to 150ms opacity and transform transitions, and is disabled under `prefers-reduced-motion`.

## 10. Content style

- English only, plain words, sentence case.
- Amounts formatted as `Rs 5,340.00` or with the rupee sign, Indian digit grouping (`12,34,567.00`), always two decimals.
- Dates as `12 Dec 2026`. Months as `Dec 2026`.
- Customer name is masked (for example `Bi****** B****s`), phone shown as `+91 ******4895`.
- Error messages say what happened and what to do next.

## 11. Do not

- Gradients, glassmorphism, blurred backgrounds, glowing effects.
- Heavy shadows or large rounded cards.
- Emoji, sparkle icons, stock illustrations, hero sections.
- Purple or multi-colour palettes, or colour used only for decoration.
- Placeholder-as-label inputs.
- Marketing copy on the customer pages.
