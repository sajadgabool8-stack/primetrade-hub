const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody, validPositiveAmount } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('deposits')
        .select('*, payment_accounts(account_title, method, account_number)')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { success: true, deposits: data || [] });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const amount = validPositiveAmount(body.amount);
      if (!amount) return sendJson(res, 400, { error: 'Enter a valid deposit amount' });
      const { data: settings, error: settingsError } = await supabaseAdmin.from('settings').select('min_deposit,is_deposit_enabled').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (settingsError) throw settingsError;
      if (settings?.is_deposit_enabled === false) return sendJson(res, 403, { error: 'Deposits are currently disabled' });
      if (amount < Number(settings?.min_deposit || 0)) return sendJson(res, 400, { error: `Minimum deposit is Rs ${Number(settings.min_deposit)}` });
      const accountId = Number(body.payment_account_id);
      if (!Number.isInteger(accountId) || accountId <= 0) return sendJson(res, 400, { error: 'Select a valid payment account' });
      const { data: paymentAccount, error: accountError } = await supabaseAdmin.from('payment_accounts').select('id,method').eq('id', accountId).eq('is_active', true).single();
      if (accountError || !paymentAccount) return sendJson(res, 400, { error: 'Selected payment account is unavailable' });
      const insert = { user_id: auth.user.id, amount, payment_account_id: accountId, transaction_id: String(body.transaction_id || '').trim() || null, screenshot_url: body.screenshot_url || null, status: 'pending' };
      insert.payment_method = String(paymentAccount.method || body.payment_method || '').trim() || null;
      const { data, error } = await supabaseAdmin.from('deposits').insert(insert).select('*').single();
      if (error) throw error;
      return sendJson(res, 201, { success: true, deposit: data, message: 'Deposit request submitted for manual review.' });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
