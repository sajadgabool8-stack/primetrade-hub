# PrimeTrade — Vercel + Supabase

This project is a static HTML/CSS/JavaScript frontend with Vercel serverless API functions and Supabase Auth/Postgres.

## Important before going live

- This code has **not** been connected to your live Supabase project or Vercel account from this workspace. Run the checks and setup below before accepting any real payments.
- Never put `SUPABASE_SERVICE_ROLE_KEY` in frontend JavaScript, HTML, or a `VITE_`/`NEXT_PUBLIC_` variable. Add it only as a server-side Vercel environment variable.
- The wallet API now uses Postgres RPC functions for atomic balance updates, deposit approvals, withdrawal holds/refunds, and package purchases. Apply the SQL migration before deploying the API changes.
- Deposit requests are manually reviewed; the site does not verify bank/mobile-wallet transfers automatically.
- Package percentages are illustrative projections, not guaranteed returns. No automatic investment/profit payout is implemented. Obtain legal and regulatory advice before offering financial products or accepting public funds.

## 1. Supabase setup

1. Open your Supabase project.
2. Go to **SQL Editor**.
3. Back up your current database first.
4. Review `supabase/migrations/202612280001_primetrade_core.sql` against your existing table structure. It uses `CREATE TABLE IF NOT EXISTS` and additive columns; it does not drop tables, but existing tables with incompatible primary keys, data types, or foreign keys may need a tailored migration.
5. Run the migration.
6. In Supabase **Project Settings → API**, copy the Project URL, anon/public key, and service_role key.
7. After the first account is created, set that account as admin from SQL Editor (replace the email):

```sql
update public.profiles
set role = 'admin'
where lower(email) = lower('YOUR_ADMIN_EMAIL');
```

Keep the service role key private. It bypasses Row Level Security.

## 2. Vercel environment variables

In Vercel → Project → Settings → Environment Variables, add all three values for **Production**, **Preview**, and **Development**:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Do not add the service role key to any `js/` or `.html` file. Redeploy after changing environment variables.

## 3. GitHub deployment

1. Extract the ZIP.
2. Open the extracted `primetrade-live` folder in VS Code.
3. Confirm `.env` and `node_modules` are not committed. `.gitignore` excludes them.
4. Push the source files to the GitHub repository connected to Vercel.
5. Vercel should deploy the static pages and `/api/*` serverless functions.

## 4. Local development (optional)

```bash
npm install
cp .env.example .env
# Fill .env with your own Supabase values
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp` if needed.

## 5. First checks after deployment

- Open `/login.html` and register a test account.
- Verify the profile row appears in `public.profiles`.
- Set the test admin role using the SQL above.
- Add one payment account in `/admin/payment.html`.
- Submit a small test deposit request and approve it once from `/admin/deposits.html`.
- Submit a test withdrawal and test both rejection (balance returns) and approval (reserved amount is released from held balance).
- Create a test product and place a test order.
- Check Vercel Function Logs and Supabase logs if anything fails.

Do not test with real funds until all flows, permissions, balances, and legal requirements have been independently verified.
