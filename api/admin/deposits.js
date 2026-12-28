const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('deposits')
        .select('*, profiles(email, full_name), payment_accounts(account_title, method, account_number)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { success: true, deposits: data || [] });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (!body.id || !['approved', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'A deposit id and valid status (approved/rejected) are required' });
      const { data, error } = await supabaseAdmin.rpc('pt_review_deposit', { p_deposit_id: body.id, p_status: body.status, p_admin_note: body.admin_note || null });
      if (error) throw error;
      return sendJson(res, 200, { success: true, deposit: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
