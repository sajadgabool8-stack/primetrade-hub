const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
const BIGINT_ID = /^[1-9]\d{0,17}$/;

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('orders').select('*, profiles(email, full_name), products(name, image_url)').order('created_at', { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { success: true, orders: data || [] });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });

    const body = await parseJsonBody(req);
    if (body.action === 'edit') {
      const id = String(body.id || '');
      if (!BIGINT_ID.test(id)) return sendJson(res, 400, { error: 'Valid order ID required' });
      const { data: current, error: currentError } = await supabaseAdmin.from('orders').select('*').eq('id', Number(id)).single();
      if (currentError) throw currentError;
      if (!['pending', 'active'].includes(current.status)) return sendJson(res, 409, { error: 'Only pending or active orders can be edited' });
      const profit = Number(body.profit_amount);
      const total = Number(body.total_return);
      if (!Number.isFinite(profit) || profit < 0 || !Number.isFinite(total) || total < Number(current.amount)) return sendJson(res, 400, { error: 'Enter valid profit and total return values' });
      const patch = { profit_amount: profit, total_return: total, updated_at: new Date().toISOString() };
      if (body.end_time) { const t = new Date(body.end_time); if (Number.isNaN(t.getTime())) return sendJson(res, 400, { error: 'Invalid end time' }); patch.end_time = t.toISOString(); }
      const { data, error } = await supabaseAdmin.from('orders').update(patch).eq('id', Number(id)).select('*').single();
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, user_id: data.user_id, action: 'order_edit', details: { order_id: data.id, changes: patch } });
      return sendJson(res, 200, { success: true, order: data });
    }

    const id = String(body.id || '');
    if (!BIGINT_ID.test(id) || !['pending', 'active', 'completed', 'cancelled', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'Order ID and valid status are required' });
    const { data, error } = await supabaseAdmin.rpc('pt_admin_update_order', { p_order_id: Number(id), p_status: body.status, p_sold_at: body.sold_at || null });
    if (error) {
      if (/daily limit/i.test(error.message || '')) return sendJson(res, 409, { error: error.message });
      throw error;
    }
    await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, user_id: data.user_id, action: 'order_status_update', details: { order_id: data.id, status: body.status } });
    return sendJson(res, 200, { success: true, order: data });
  } catch (error) { return handleError(res, error); }
};
