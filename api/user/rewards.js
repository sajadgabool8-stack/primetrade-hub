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
      depositsRes,
      referralsRes,
      signupRes
    ] = await Promise.all([
      supabaseAdmin.from('profiles')
        .select('full_name,address,whatsapp_number')
        .eq('id', userId)
        .single(),

      supabaseAdmin.from('deposits')
        .select('id,amount,bonus_amount,approved_at,created_at,status')
        .eq('user_id', userId)
        .eq('status', 'approved'),

      supabaseAdmin.from('referrals')
        .select('id,referred_id,referred_user_id,bonus_amount,status,created_at')
        .eq('referrer_id', userId),

      supabaseAdmin.from('balance_logs')
        .select('amount,created_at,reference_id')
        .eq('user_id', userId)
        .eq('type', 'signup_bonus')
        .eq('reference_id', userId)
    ]);

    if (profileRes.error) throw profileRes.error;
    if (depositsRes.error) throw depositsRes.error;
    if (referralsRes.error) throw referralsRes.error;
    if (signupRes.error) throw signupRes.error;

    const profile = profileRes.data;
    const profileComplete = Boolean(
      profile.full_name?.trim() &&
      profile.address?.trim() &&
      profile.whatsapp_number?.trim()
    );

    const referralIds = (referralsRes.data || []).map(r => r.id);

    let bonusRows = [];

    if (referralIds.length) {
      const { data, error } = await supabaseAdmin
        .from('referral_bonuses')
        .select('id,referral_id,amount,status,created_at,paid_at')
        .in('referral_id', referralIds)
        .order('created_at', { ascending: false });

      if (error) throw error;
      bonusRows = data || [];
    }

    const rewards = [];

    for (const deposit of depositsRes.data || []) {
      const amount = Number(deposit.bonus_amount || 0);

      if (amount > 0) {
        rewards.push({
          description: 'Deposit Bonus',
          amount,
          status: 'paid',
          created_at: deposit.approved_at || deposit.created_at
        });
      }
    }

    for (const bonus of bonusRows) {
      rewards.push({
        description: 'Referral Bonus',
        amount: Number(bonus.amount || 0),
        status: bonus.status || 'pending',
        created_at: bonus.paid_at || bonus.created_at
      });
    }

    for (const signup of signupRes.data || []) {
      rewards.push({
        description: 'Signup Bonus',
        amount: Number(signup.amount || 0),
        status: 'paid',
        created_at: signup.created_at
      });
    }

    rewards.sort((a, b) =>
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    const signupPaid = (signupRes.data || []).length > 0;

    const totalPaid = rewards
      .filter(r => r.status === 'paid')
      .reduce((sum, r) => sum + r.amount, 0);

    const totalPending = rewards
      .filter(r => r.status === 'pending')
      .reduce((sum, r) => sum + r.amount, 0);

    return sendJson(res, 200, {
      success: true,
      rewards,
      profile_complete: profileComplete,
      signup_bonus_paid: signupPaid,
      signup_bonus_amount: signupPaid ? 200 : 0,
      summary: {
        total_paid: Number(totalPaid.toFixed(2)),
        total_pending: Number(totalPending.toFixed(2))
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
};