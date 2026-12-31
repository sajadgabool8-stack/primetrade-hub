const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  generateUniqueReferralCode
} = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  try {
    const auth = await requireUser(req);
    if (auth.error) {
      return sendJson(res, auth.status, { success: false, error: auth.error });
    }

    const client = supabaseAdmin || supabase;
    const userId = auth.user.id;

    const [profileRes, referralsRes, bonusesRes, rulesRes] = await Promise.all([
      client.from('profiles')
        .select('id, referral_code, referred_by')
        .eq('id', userId)
        .single(),

      client.from('referrals')
        .select('id, referrer_id, referred_id, status, bonus_percent, bonus_amount, admin_note, created_at, updated_at, referred:profiles!referrals_referred_id_fkey(email, full_name, created_at)')
        .eq('referrer_id', userId)
        .order('created_at', { ascending: false }),

      client.from('referral_bonuses')
        .select('id, user_id, referral_id, amount, status, admin_note, paid_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),

      client.from('referral_settings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
    ]);

    if (profileRes.error) throw profileRes.error;
    if (referralsRes.error) throw referralsRes.error;
    if (bonusesRes.error) throw bonusesRes.error;
    if (rulesRes.error) throw rulesRes.error;

    let profile = profileRes.data;

    if (!profile.referral_code) {
      const code = await generateUniqueReferralCode();
      const { data, error } = await client.from('profiles')
        .update({ referral_code: code, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('id, referral_code, referred_by')
        .single();

      if (error) throw error;
      profile = data;
    }

    const referrals = referralsRes.data || [];
    const bonuses = bonusesRes.data || [];
    const referralIds = referrals.map(r => r.referred_id);

    let deposits = [];
    let orders = [];

    if (referralIds.length) {
      const [depositRes, orderRes] = await Promise.all([
        client.from('deposits')
          .select('id, user_id, amount, status, created_at')
          .in('user_id', referralIds)
          .eq('status', 'approved')
          .order('created_at', { ascending: true }),

        client.from('orders')
          .select('id, user_id, status')
          .in('user_id', referralIds)
      ]);

      if (depositRes.error) throw depositRes.error;
      if (orderRes.error) throw orderRes.error;

      deposits = depositRes.data || [];
      orders = orderRes.data || [];
    }

    const enriched = referrals.map(referral => {
      const userDeposits = deposits
        .filter(d => d.user_id === referral.referred_id)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      const userOrders = orders.filter(o => o.user_id === referral.referred_id);
      const completedOrders = userOrders.filter(o => o.status === 'completed').length;
      const firstDeposit = userDeposits[0] || null;

      const bonus = bonuses.find(b => b.referral_id === referral.id) || null;

      return {
        ...referral,
        first_approved_deposit: Number(firstDeposit?.amount || 0),
        deposit_total: userDeposits.reduce((sum, d) => sum + Number(d.amount || 0), 0),
        completed_orders: completedOrders,
        total_orders: userOrders.length,
        required_orders: Number(rulesRes.data?.required_completed_orders ?? 2),
        remaining_orders: Math.max(
          0,
          Number(rulesRes.data?.required_completed_orders ?? 2) - completedOrders
        ),
        bonus_status: bonus?.status || 'waiting',
        bonus_paid_at: bonus?.paid_at || null
      };
    });

    const paidBonus = bonuses
      .filter(b => b.status === 'paid')
      .reduce((sum, b) => sum + Number(b.amount || 0), 0);

    const pendingBonus = bonuses
      .filter(b => b.status === 'pending')
      .reduce((sum, b) => sum + Number(b.amount || 0), 0);

    const totalReferralDeposits = enriched
      .reduce((sum, r) => sum + r.deposit_total, 0);

    const origin = req.headers.origin ||
      `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host || ''}`;

    const referralLink = `${origin.replace(/\/$/, '')}/register.html?ref=${encodeURIComponent(profile.referral_code)}`;

    return sendJson(res, 200, {
      success: true,
      referral_code: profile.referral_code,
      referred_by: profile.referred_by,
      referral_link: referralLink,
      total_referrals: referrals.length,
      active_referrals: enriched.filter(r => r.status === 'eligible' || r.status === 'paid').length,
      referral_deposit_total: totalReferralDeposits,
      completed_orders: enriched.reduce((sum, r) => sum + r.completed_orders, 0),
      pending_bonus: pendingBonus,
      total_bonus: paidBonus,
      rules: rulesRes.data || null,
      referrals: enriched,
      bonuses
    });

  } catch (error) {
    console.error('USER REFERRALS ERROR:', error);
    return handleError(res, error, 'Unable to load referral information');
  }
};