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

    const [profileRes, referralsRes, bonusesRes] = await Promise.all([
      client.from('profiles').select('referral_code, referred_by').eq('id', userId).single(),
      client
        .from('referrals')
        .select('*, referred:profiles!referrals_referred_id_fkey(email, full_name, created_at)')
        .eq('referrer_id', userId)
        .order('created_at', { ascending: false }),
      client
        .from('referral_bonuses')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
    ]);

    if (profileRes.error) throw profileRes.error;
    if (referralsRes.error) throw referralsRes.error;
    if (bonusesRes.error) throw bonusesRes.error;

    const referrals = referralsRes.data || [];
    const bonuses = bonusesRes.data || [];
    const totalBonus = bonuses
      .filter(b => b.status === 'paid')
      .reduce((sum, b) => sum + Number(b.amount || 0), 0);

    return sendJson(res, 200, {
      success: true,
      referral_code: profileRes.data.referral_code,
      referred_by: profileRes.data.referred_by,
      referral_link: `${req.headers.origin || ''}/register.html?ref=${profileRes.data.referral_code || ''}`,
      total_referrals: referrals.length,
      total_bonus: totalBonus,
      referrals,
      bonuses
    });
  } catch (error) {
    return handleError(res, error);
  }
};