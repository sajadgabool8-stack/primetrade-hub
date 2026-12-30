const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

const BIGINT_ID = /^[1-9]\d{0,17}$/;

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });

    if (req.method === 'GET') {
      const userId = auth.user.id;
      const todayParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      const today = `${todayParts.find(p => p.type === 'year').value}-${todayParts.find(p => p.type === 'month').value}-${todayParts.find(p => p.type === 'day').value}`;
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, products(name, image_url, profit_percent, duration_minutes)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const orders = data || [];
      const completedToday = orders.filter(o => o.status === 'completed' && o.sold_at &&
        new Date(o.sold_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) === today).length;
      const activeOrder = orders.find(o => ['pending', 'active'].includes(o.status)) || null;
      return sendJson(res, 200, {
        success: true,
        orders,
        stats: { completed_today: completedToday, daily_limit: 5, remaining_today: Math.max(0, 5 - completedToday), active_order: activeOrder }
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (body.action === 'sell') {
        const orderId = String(body.order_id || '');
        if (!BIGINT_ID.test(orderId)) return sendJson(res, 400, { error: 'Valid order ID required' });
        const { data, error } = await supabaseAdmin.rpc('pt_sell_order', { p_order_id: Number(orderId), p_user_id: auth.user.id });
        if (error) {
          if (/timer has not finished/i.test(error.message || '')) return sendJson(res, 409, { error: 'Sell is available after the order timer ends' });
          if (/daily order limit/i.test(error.message || '')) return sendJson(res, 409, { error: error.message });
          if (/Order not found|Order is not sellable/i.test(error.message || '')) return sendJson(res, 400, { error: error.message });
          throw error;
        }
        return sendJson(res, 200, { success: true, order: data });
      }

      const productId = String(body.product_id || '');
      if (!BIGINT_ID.test(productId)) return sendJson(res, 400, { error: 'Valid product ID is required' });
      const { data, error } = await supabaseAdmin.rpc('pt_create_order', { p_user_id: auth.user.id, p_product_id: Number(productId) });
      if (error) {
        const message = error.message || '';
        if (/Insufficient balance/i.test(message)) return sendJson(res, 400, { error: 'Insufficient balance' });
        if (/Product unavailable/i.test(message)) return sendJson(res, 404, { error: 'Product not found or inactive' });
        if (/already active/i.test(message)) return sendJson(res, 409, { error: message });
        if (/daily order limit/i.test(message)) return sendJson(res, 409, { error: message });
        throw error;
      }
      return sendJson(res, 201, { success: true, order: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
