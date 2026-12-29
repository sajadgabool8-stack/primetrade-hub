const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('withdrawals').select('*, profiles(email, full_name)').order('created_at', { ascending: false });
      if (error) throw error;
      const withdrawals = (data || []).map(w => { let details = w.account_details; try { const parsed = JSON.parse(details || '{}'); if (parsed && typeof parsed === 'object') details = { ...parsed, account_holder_name: w.account_holder_name || parsed.account_holder_name || '' }; } catch (_) { details = { account_details: details || '', account_holder_name: w.account_holder_name || '' }; } return { ...w, account_details_display: details.account_details || w.account_details || '', account_holder_name: details.account_holder_name || w.account_holder_name || '' }; });
      return sendJson(res, 200, { success: true, withdrawals });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (!body.id || !['approved', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'A withdrawal id and valid status (approved/rejected) are required' });
      const { data, error } = await supabaseAdmin.rpc('pt_review_withdrawal_uuid', { p_withdrawal_id: body.id, p_status: body.status, p_admin_note: body.admin_note || null });
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, user_id: data.user_id, action: `withdrawal_${body.status}`, details: { withdrawal_id: data.id, amount: data.amount, tax_amount: data.tax_amount, net_amount: data.net_amount, admin_note: body.admin_note || null } });
      return sendJson(res, 200, { success: true, withdrawal: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
