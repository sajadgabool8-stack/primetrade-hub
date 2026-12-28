const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const [users, orders, deposits, withdrawals, recent] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('orders').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('deposits').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabaseAdmin.from('withdrawals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabaseAdmin.from('profiles').select('id,email,full_name,created_at').order('created_at', { ascending: false }).limit(6)
    ]);
    for (const result of [users, orders, deposits, withdrawals, recent]) if (result.error) throw result.error;
    return sendJson(res, 200, { success: true, total_users: users.count || 0, total_orders: orders.count || 0, pending_deposits: deposits.count || 0, pending_withdrawals: withdrawals.count || 0, recent_users: recent.data || [] });
  } catch (error) { return handleError(res, error); }
};
