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
      const deposits = await Promise.all((data || []).map(async item => {
        if (!item.screenshot_url) return item;
        const { data: signed } = await supabaseAdmin.storage.from('deposit-proofs').createSignedUrl(item.screenshot_url, 3600);
        return { ...item, screenshot_signed_url: signed?.signedUrl || null };
      }));
      return sendJson(res, 200, { success: true, deposits });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (!body.id || !['approved', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'A deposit id and valid status (approved/rejected) are required' });
      const pct = body.bonus_percent === '' || body.bonus_percent === undefined ? null : Number(body.bonus_percent);
      const bonus = body.bonus_amount === '' || body.bonus_amount === undefined ? null : Number(body.bonus_amount);
      if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) return sendJson(res, 400, { error: 'Bonus percentage must be between 0 and 100' });
      if (bonus !== null && (!Number.isFinite(bonus) || bonus < 0)) return sendJson(res, 400, { error: 'Bonus amount must be zero or more' });
      const { data, error } = await supabaseAdmin.rpc('pt_review_deposit_uuid', { p_deposit_id: body.id, p_status: body.status, p_admin_note: body.admin_note || null, p_bonus_percent: pct, p_bonus_amount: bonus });
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, user_id: data.user_id, action: `deposit_${body.status}`, details: { deposit_id: data.id, amount: data.amount, bonus_amount: data.bonus_amount || 0, admin_note: body.admin_note || null } });
      return sendJson(res, 200, { success: true, deposit: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
