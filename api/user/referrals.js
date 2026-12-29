const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, generateUniqueReferralCode } = require('../../lib/helpers');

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

    const [profileRes, referralsRes, bonusesRes, rulesRes] = await Promise.all([
      client.from('profiles').select('referral_code, referred_by').eq('id', userId).single(),
      client
        .from('referrals')
        .select('*, referred:profiles!referrals_referred_id_fkey(email, full_name, created_at)')
        .eq('referrer_id', userId)
        .order('created_at', { ascending: false }),
      client
        .from('referral_bonuses')
        .select('*')
        .order('created_at', { ascending: false }),
      client.from('referral_settings').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle()
    ]);

    if (profileRes.error) throw profileRes.error;
    if (!profileRes.data.referral_code) { const code = await generateUniqueReferralCode(); const { data: updated, error: updateError } = await client.from('profiles').update({ referral_code: code, updated_at: new Date().toISOString() }).eq('id', userId).select('referral_code,referred_by').single(); if (updateError) throw updateError; profileRes.data = updated; }
    if (referralsRes.error) throw referralsRes.error;
    if (bonusesRes.error) throw bonusesRes.error; if (rulesRes.error) throw rulesRes.error;

    const referrals = referralsRes.data || [];
    const referralIds = referrals.map(r => r.id);
    const bonuses = (bonusesRes.data || []).filter(b => referralIds.includes(b.referral_id) || b.user_id === userId);
    const ids = referrals.map(r => r.referred_id);
    let deposits = [], orders = [];
    if (ids.length) {
      const [dr, or] = await Promise.all([client.from('deposits').select('user_id,amount,status').in('user_id',ids),client.from('orders').select('user_id,status').in('user_id',ids)]);
      if (dr.error) throw dr.error; if (or.error) throw or.error; deposits=dr.data||[]; orders=or.data||[];
    }
    const enriched = referrals.map(r => { const ds=deposits.filter(x=>x.user_id===r.referred_id&&x.status==='approved'); const os=orders.filter(x=>x.user_id===r.referred_id); return {...r,deposit_total:ds.reduce((n,x)=>n+Number(x.amount||0),0),completed_orders:os.filter(x=>x.status==='completed').length,total_orders:os.length}; });
    const totalBonus = bonuses.filter(b => b.status === 'paid').reduce((sum, b) => sum + Number(b.amount || 0), 0);
    return sendJson(res, 200, { success:true, referral_code:profileRes.data.referral_code, referred_by:profileRes.data.referred_by, referral_link:`${req.headers.origin || ''}/register.html?ref=${profileRes.data.referral_code || ''}`, total_referrals:referrals.length, active_referrals:enriched.filter(x=>x.status==='eligible'||x.status==='paid').length, referral_deposit_total:enriched.reduce((n,x)=>n+x.deposit_total,0), completed_orders:enriched.reduce((n,x)=>n+x.completed_orders,0), pending_bonus:bonuses.filter(b=>b.status==='pending').reduce((n,b)=>n+Number(b.amount||0),0), total_bonus:totalBonus, rules:rulesRes.data||null, referrals:enriched, bonuses });
  } catch (error) {
    return handleError(res, error);
  }
};