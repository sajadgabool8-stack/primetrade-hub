const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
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
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (!body.id || !['pending', 'active', 'completed', 'cancelled', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'Order id and valid status are required' });
      const { data, error } = await supabaseAdmin.rpc('pt_admin_update_order', {
        p_order_id: body.id, p_status: body.status, p_sold_at: body.sold_at || null
      });
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, user_id: data.user_id, action: 'order_status_update', details: { order_id: data.id, status: body.status } });
      return sendJson(res, 200, { success: true, order: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
