# PrimeTrade implementation and verification notes

## Included in this updated package

- Repaired and standardized the API routes for user and admin operations; shared server helpers live under `lib/` and are not exposed as API endpoints.
- Dark navy, cyan-blue and purple neon responsive interface, PT brand mark, sidebar navigation icons, responsive cards/forms/tables, and centered mobile-friendly toast notifications.
- Admin user control center with full profile and financial activity, deposits, withdrawals, orders, referrals, support tickets, user messages, balance ledger, audit history, account block/suspend/restore, profile edits, individual referral/tax/bonus overrides, balance adjustment, password-reset email, and direct user messaging.
- User forgot-password and reset-password flows using Supabase Auth; admin can send a reset email but cannot read a user's password.
- Global financial settings, referral tier settings, per-user overrides, referral bonus review/edit/payment, and admin action audit records.
- Deposit proof upload to a private Supabase Storage bucket, selected payment-account ID validation, server-side active/time/daily-limit checks, deposit history, and admin proof preview/bonus controls.
- Withdrawal tax preview and per-user/global tax, one pending request at a time, held balance, net payout details, full refund on rejection, and withdrawal history.
- Server-side order duration, timer verification before Sell, settlement crediting, admin completion settlement, and cancellation refund protection.
- User support ticket history/replies, admin support replies/status changes, admin messages, and user notifications/toasts.
- Page instructions at the requested page locations, plus premium sidebar icons and mobile responsive layout.

## Static checks completed

- `node --check` passed for all API, library, and browser JavaScript files.
- Inline JavaScript syntax checks passed for all HTML pages.
- All local script and stylesheet references resolved to files in this package.
- ZIP integrity verified after packaging.

## Required external setup — not performed from this workspace

- The SQL migrations have **not** been run against the live Supabase database. Apply the new `202612300001_primetrade_compatibility_and_ui.sql` after the first two migrations. Back up the database, review the migrations against the existing schema, then run `202612280001_primetrade_core.sql` followed by `202612290001_primetrade_admin_controls.sql` in Supabase SQL Editor.
- Set Vercel environment variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `PUBLIC_SITE_URL`. Keep the service-role key server-side only.
- In Supabase Auth URL Configuration, set the Site URL to `https://primetrade-ive.vercel.app` and allow `https://primetrade-ive.vercel.app/reset-password.html`. Configure a working Supabase email provider/template for verification and password-reset emails.
- The private `deposit-proofs` Storage bucket is created by the second migration. Admin screenshot preview uses signed URLs.
- Live authentication, email delivery, Supabase SQL/RPC behavior, Vercel deployment, and payment flows could not be exercised without access to the user's Supabase/Vercel projects and credentials.
- Deposit transfers remain manually verified by an admin. Mark a withdrawal paid only after the external payout has actually been sent. Product returns are calculated from the admin-configured product settings; they are not guaranteed earnings. Confirm all local legal and regulatory requirements before using the site with real funds.


## Changes in this revision

- Locked the selected dark navy / electric blue / cyan / purple neon CSS direction across the site.
- Removed the requested top-level risk/legal notice and the Products-page notice.
- Product cards now emphasize configured duration and profit.
- Admin Products has Edit and Deactivate controls; deactivation is soft to preserve historical order references.
- Admin Orders has Complete and Cancel controls using the existing server-side order RPC.
- Added withdrawal account-holder capture (stored with account details) and admin display.
- Added payment-account IBAN, QR code URL and per-account bonus percentage fields.
- Added support channel management (WhatsApp, Telegram, Live Support) and user-facing active contact links.
- Admin Support profile loading no longer depends on an embedded Supabase relationship alias.
- Added compatibility migration to add/backfill canonical referral bonus columns and payment/support fields.

## Verification boundary

Static JavaScript and HTML checks are run when packaging. Live Supabase schema compatibility, RLS, Auth, email delivery, storage, RPC execution, and real payment/withdrawal settlement cannot be certified without access to the user's live Supabase and Vercel environments. Apply migrations on a backup and run the deployment smoke tests before enabling real deposits or withdrawals. The Admin Order Edit workflow and the Admin Users Control Center still require live verification against the current deployed database schema.
