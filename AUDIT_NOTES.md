# PrimeTrade code review notes

## Changes made in this pass

- Repaired the truncated `api/admin/users.js` and `api/admin/orders.js` files.
- Rebuilt the truncated admin Products, Withdrawals, and Messages pages; replaced the old payment form with a payment-account manager.
- Moved shared server modules from `api/lib/` to root `lib/` so Vercel does not expose shared modules as API routes.
- Standardized frontend API URLs to the actual `/api/user/*` and `/api/admin/*` functions; added the missing admin dashboard and user payment-account endpoints.
- Updated product field names to `profit_percent` and `duration_minutes` throughout the API/UI.
- Added admin authorization to admin product/payment/settings reads and made the server require the Supabase service-role key.
- Added server-side validation for deposit/withdrawal amounts and selected payment accounts.
- Added SQL RPC-based atomic operations for wallet adjustments, deposit approvals, withdrawal reservation/rejection, package purchases, referral-bonus payments, and order cancellation refunds.
- Added a Supabase migration, `.env.example`, deployment README, security headers, and a responsive premium dark fintech CSS refresh.
- Removed `.git` history and `node_modules` from the deliverable archive; they are not source files needed for Vercel deployment.

## Checks completed

- Node syntax check passed for all API functions, shared server modules, and browser JavaScript files.
- HTML closing tags and inline JavaScript syntax checks passed.
- Local script references and frontend API route references were checked.
- No actual Supabase credentials were found in the source files included in this deliverable.

## Not verified in this workspace

- The migration has not been executed against your Supabase project. Your current live schema was not included in the ZIP, so review the migration and back up your database before running it.
- Vercel deployment and live Supabase authentication/database requests could not be exercised because no project credentials or live environment were supplied.
- Dependency installation/build could not be run offline because the Vercel CLI package was not cached in this environment.
- Payment transfers are still manual. Admin must independently verify the incoming transfer before approving a deposit, and must send the outgoing transfer before marking a withdrawal approved.
- Automatic profit settlement, payment gateway verification, image uploads, password reset, email notifications, and a full support-chat workflow are not implemented in this pass.

Do not use real customer funds until the Supabase migration, access controls, balance flows, legal authorisations, and all production tests have been independently verified.
