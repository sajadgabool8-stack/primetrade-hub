const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin.from('orders')
        .select('*, products(name, image_url, profit_percent, duration_minutes)')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { success: true, orders: data || [] });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (body.action === 'sell') {
        const orderId = Number(body.order_id);
        if (!Number.isInteger(orderId) || orderId <= 0) return sendJson(res, 400, { error: 'Valid order id required' });
        const { data: sold, error: sellError } = await supabaseAdmin.rpc('pt_sell_order', { p_order_id: orderId, p_user_id: auth.user.id });
        if (sellError) { if (sellError.message?.includes('timer has not finished')) return sendJson(res, 409, { error: 'Sell is available after the order timer ends' }); throw sellError; }
        return sendJson(res, 200, { success: true, order: sold });
      }
      if (!body.product_id) return sendJson(res, 400, { error: 'Product id is required' });
      const { data, error } = await supabaseAdmin.rpc('pt_create_order', {
        p_user_id: auth.user.id, p_product_id: body.product_id
      });
      if (error) {
        if (error.message?.includes('Insufficient balance')) return sendJson(res, 400, { error: 'Insufficient balance' });
        if (error.message?.includes('Product unavailable')) return sendJson(res, 404, { error: 'Product not found or inactive' });
        throw error;
      }
      return sendJson(res, 201, { success: true, order: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
