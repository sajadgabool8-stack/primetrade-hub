const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody, validPositiveAmount } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const [{ data, error }, { data: settings, error: settingsError }] = await Promise.all([supabaseAdmin.from('withdrawals').select('*').eq('user_id', auth.user.id).order('created_at', { ascending: false }), supabaseAdmin.from('settings').select('withdrawal_tax_percent,min_withdrawal,is_withdrawal_enabled').order('created_at', { ascending: false }).limit(1).maybeSingle()]);
      if (error) throw error; if (settingsError) throw settingsError;
      const taxPercent = Number(auth.profile.withdrawal_tax_percent_override ?? settings?.withdrawal_tax_percent ?? 0);
      return sendJson(res, 200, { success: true, withdrawals: data || [], tax_percent: taxPercent, min_withdrawal:Number(settings?.min_withdrawal||0), is_withdrawal_enabled:settings?.is_withdrawal_enabled!==false });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const amount = validPositiveAmount(body.amount);
      if (!amount) return sendJson(res, 400, { error: 'Enter a valid withdrawal amount' });
      const { data: settings, error: settingsError } = await supabaseAdmin.from('settings').select('min_withdrawal,is_withdrawal_enabled').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (settingsError) throw settingsError;
      if (settings?.is_withdrawal_enabled === false) return sendJson(res, 403, { error: 'Withdrawals are currently disabled' });
      if (amount < Number(settings?.min_withdrawal || 0)) return sendJson(res, 400, { error: `Minimum withdrawal is Rs ${Number(settings.min_withdrawal)}` });
      const paymentMethod = String(body.payment_method || body.withdraw_method || '').trim();
      const accountDetails = String(body.account_details || body.account_number || '').trim();
      const accountHolderName = String(body.account_holder_name || '').trim();
      if (!paymentMethod || !accountDetails || !accountHolderName) return sendJson(res, 400, { error: 'Payment method, account holder name and account details are required' });
      const { data, error } = await supabaseAdmin.rpc('pt_create_withdrawal', {
        p_user_id: auth.user.id, p_amount: amount, p_payment_method: paymentMethod, p_account_details: JSON.stringify({ account_holder_name: accountHolderName, account_details: accountDetails })
      });
      if (error) {
        if (error.message?.includes('Insufficient balance')) return sendJson(res, 400, { error: 'Insufficient available balance' });
        throw error;
      }
      return sendJson(res, 201, { success: true, withdrawal: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
