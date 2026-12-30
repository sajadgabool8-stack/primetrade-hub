# PrimeTrade Consolidated Update

This is the complete project source based on the ZIP you uploaded, with a consolidated rewards/PWA/products/orders update.

## Included
- Product card investment/profit/total-return details and confirmation flow.
- Order limit: max 5 completed orders per Pakistan calendar day; one active order at a time.
- Sell timer on My Orders; admin/user settlement RPCs use BIGINT order IDs.
- New Year 2027 first-approved-deposit campaign: 10% for Rs 10,000–100,000; 15% for Rs 100,001–499,999; 20% for Rs 500,000–1,000,000. Default campaign window: 1 Jan 2027 through 31 Jan 2027 (Pakistan time). Admin can edit dates, tiers and enable/disable it in Admin > Deposits.
- Deposit amount preview is calculated by the server. Actual bonus is rechecked and credited only when the admin approves the deposit.
- One-time Rs 200 signup reward after both full name and WhatsApp number are saved.
- Referral tiers: 1+ referrals 2%, 10+ referrals 3%, 20+ referrals 5%; referred member needs at least 2 completed orders and the configured qualifying deposit amount. Eligible rewards are automatically placed in Waiting/Pending status for admin approval/payment.
- User dashboard rewards ledger and referral bonus statuses.
- PWA install support with PrimeTrade branding and Download App button.

## Safe application order
1. Make a backup of your current project and Supabase database.
2. Copy the project files from this ZIP into your existing project folder. Keep your real `.env` file and Supabase/Vercel environment variables; this archive only includes `.env.example`.
3. In Supabase SQL Editor, run these migrations in order:
   - `supabase/migrations/202612300002_order_limits_and_settlement.sql`
   - `supabase/migrations/202612300003_rewards_new_year_and_referrals.sql`
   The earlier migrations in your project must already have been applied, including `202612300001_primetrade_compatibility_and_ui.sql`.
4. Verify the SQL completes successfully before deploying.
5. Test deposits with a test user and small amounts, including rejection and first approved deposit; test referral requirements with test accounts. Do not test with real money until verified.
6. Commit/push and deploy only after testing.

## Important
- No payment-account management source files were edited.
- No live Supabase database or Vercel deployment was accessed or changed during preparation.
- The SQL migrations are prepared but not executed against your Supabase project. JavaScript syntax checks are not a substitute for database testing.
- Preserve your existing `.env` and production credentials.
