const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    const client = supabaseAdmin || supabase;
    const userId = auth.user.id;

    const [profileRes, ordersRes, depositsRes, withdrawalsRes, referralsRes, bonusesRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', userId).single(),
      client.from('orders').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('deposits').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('withdrawals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('referrals').select('*').eq('referrer_id', userId).order('created_at', { ascending: false }),
      client.from('referral_bonuses').select('amount,status,referral_id').order('created_at', { ascending: false })
    ]);

    if (profileRes.error) throw profileRes.error;
    if (ordersRes.error) throw ordersRes.error;
    if (depositsRes.error) throw depositsRes.error;
    if (withdrawalsRes.error) throw withdrawalsRes.error;
    if (referralsRes.error) throw referralsRes.error;
    if (bonusesRes.error) throw bonusesRes.error;
    const referralIds = (referralsRes.data || []).map(r => r.id);
    const userBonuses = (bonusesRes.data || []).filter(b => referralIds.includes(b.referral_id));

    const orders = ordersRes.data || [];
    const deposits = depositsRes.data || [];
    const withdrawals = withdrawalsRes.data || [];

    const totalOrders = orders.length;
    const totalProfit = orders.filter(o=>o.status==='completed').reduce((sum,o)=>sum+Number(o.profit_amount||0),0);
    const referralEarnings = userBonuses.filter(b=>b.status==='paid').reduce((sum,b)=>sum+Number(b.amount||0),0);
    const completedOrders = orders.filter(o => o.status === 'completed').length;
    const pendingOrders = orders.filter(o => o.status === 'pending' || o.status === 'active').length;
    const totalDeposits = deposits
      .filter(d => d.status === 'approved')
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const totalWithdrawals = withdrawals
      .filter(w => w.status === 'approved')
      .reduce((sum, w) => sum + Number(w.amount || 0), 0);

    return sendJson(res, 200, {
      success: true,
      profile: profileRes.data,
      stats: {
        balance: Number(profileRes.data.balance || 0),
        held_balance: Number(profileRes.data.held_balance || 0),
        total_orders: totalOrders,
        completed_orders: completedOrders,
        pending_orders: pendingOrders,
        total_deposits: totalDeposits,
        total_withdrawals: totalWithdrawals,
        total_profit: totalProfit,
        referral_earnings: referralEarnings,
        referral_count: (referralsRes.data || []).length
      },
      recent_orders: orders.slice(0, 5),
      recent_deposits: deposits.slice(0, 5),
      recent_withdrawals: withdrawals.slice(0, 5)
    });
  } catch (error) {
    return handleError(res, error);
  }
};