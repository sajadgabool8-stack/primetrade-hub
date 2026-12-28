const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('payment_accounts').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { success: true, accounts: data || [] });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const method = String(body.method || '').trim();
      const title = String(body.account_title || '').trim();
      if (!method || !title) return sendJson(res, 400, { error: 'Payment method and account title are required' });
      const payload = { method, account_title: title, account_number: body.account_number || null, mobile_number: body.mobile_number || null, bank_name: body.bank_name || null, network: body.network || null, usdt_address: body.usdt_address || null, instructions: body.instructions || null, daily_limit: Math.max(0, Number(body.daily_limit || 0)), is_active: body.is_active ?? true, updated_at: new Date().toISOString() };
      const result = body.id ? await supabaseAdmin.from('payment_accounts').update(payload).eq('id', body.id).select('*').single() : await supabaseAdmin.from('payment_accounts').insert(payload).select('*').single();
      if (result.error) throw result.error;
      return sendJson(res, body.id ? 200 : 201, { success: true, account: result.data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
