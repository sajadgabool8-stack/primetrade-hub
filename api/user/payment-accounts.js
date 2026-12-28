const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const { data, error } = await supabaseAdmin.from('payment_accounts')
      .select('id,method,account_title,account_number,mobile_number,bank_name,network,usdt_address,instructions')
      .eq('is_active', true).order('created_at', { ascending: false });
    if (error) throw error;
    return sendJson(res, 200, { success: true, accounts: data || [] });
  } catch (error) { return handleError(res, error); }
};
