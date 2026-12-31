const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });

    const userId = auth.user.id;

    const [
      profileRes,
      ordersRes,
      depositsRes,
      withdrawalsRes,
      referralsRes,
      signupRes
    ] = await Promise.all([
      supabaseAdmin.from('profiles')
        .select('*').eq('id', userId).single(),

      supabaseAdmin.from('orders')
        .select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }),

      supabaseAdmin.from('deposits')
        .select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }),

      supabaseAdmin.from('withdrawals')
        .select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }),

      supabaseAdmin.from('referrals')
        .select('*').eq('referrer_id', userId)
        .order('created_at', { ascending: false }),

      supabaseAdmin.from('balance_logs')
        .select('amount,created_at')
        .eq('user_id', userId)
        .eq('type', 'signup_bonus')
        .eq('reference_id', userId)
        .limit(1)
    ]);

    if (profileRes.error) throw profileRes.error;
    if (ordersRes.error) throw ordersRes.error;
    if (depositsRes.error) throw depositsRes.error;
    if (withdrawalsRes.error) throw withdrawalsRes.error;
    if (referralsRes.error) throw referralsRes.error;
    if (signupRes.error) throw signupRes.error;

    const profile = profileRes.data;
    const orders = ordersRes.data || [];
    const deposits = depositsRes.data || [];
    const withdrawals = withdrawalsRes.data || [];
    const referrals = referralsRes.data || [];

    const referralIds = referrals.map(r => r.id);
    let referralBonuses = [];

    if (referralIds.length) {
      const { data, error } = await supabaseAdmin
        .from('referral_bonuses')
        .select('amount,status,referral_id')
        .in('referral_id', referralIds);

      if (error) throw error;
      referralBonuses = data || [];
    }

    const totalProfit = orders
      .filter(o => o.status === 'completed')
      .reduce((sum, o) => sum + Number(o.profit_amount || 0), 0);

    const referralEarnings = referralBonuses
      .filter(b => b.status === 'paid')
      .reduce((sum, b) => sum + Number(b.amount || 0), 0);

    const completedOrders = orders.filter(o => o.status === 'completed').length;

    const pendingOrders = orders.filter(o =>
      o.status === 'pending' || o.status === 'active'
    ).length;

    const totalDeposits = deposits
      .filter(d => d.status === 'approved')
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);

    const totalWithdrawals = withdrawals
      .filter(w => w.status === 'approved')
      .reduce((sum, w) => sum + Number(w.amount || 0), 0);

    const profileComplete = Boolean(
      profile.full_name?.trim() &&
      profile.address?.trim() &&
      profile.whatsapp_number?.trim()
    );

    const signupBonusPaid = (signupRes.data || []).length > 0;

    return sendJson(res, 200, {
      success: true,
      profile,
      signup_bonus: {
        amount: 200,
        profile_complete: profileComplete,
        paid: signupBonusPaid,
        show_banner: !signupBonusPaid
      },
      stats: {
        balance: Number(profile.balance || 0),
        held_balance: Number(profile.held_balance || 0),
        total_orders: orders.length,
        completed_orders: completedOrders,
        pending_orders: pendingOrders,
        total_deposits: totalDeposits,
        total_withdrawals: totalWithdrawals,
        total_profit: totalProfit,
        referral_earnings: referralEarnings,
        referral_count: referrals.length
      },
      recent_orders: orders.slice(0, 5),
      recent_deposits: deposits.slice(0, 5),
      recent_withdrawals: withdrawals.slice(0, 5)
    });

  } catch (error) {
    return handleError(res, error);
  }
};