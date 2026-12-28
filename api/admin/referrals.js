const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const client = supabaseAdmin || supabase;

    if (req.method === 'GET') {
      const [referralsRes, bonusesRes, settingsRes] = await Promise.all([
        client
          .from('referrals')
          .select('*, referrer:profiles!referrals_referrer_id_fkey(email, full_name), referred:profiles!referrals_referred_id_fkey(email, full_name)')
          .order('created_at', { ascending: false }),
        client
          .from('referral_bonuses')
          .select('*, referrer:profiles(email, full_name)')
          .order('created_at', { ascending: false }),
        client
          .from('referral_settings')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      ]);

      if (referralsRes.error) throw referralsRes.error;
      if (bonusesRes.error) throw bonusesRes.error;
      if (settingsRes.error) throw settingsRes.error;

      return sendJson(res, 200, {
        success: true,
        referrals: referralsRes.data,
        bonuses: bonusesRes.data,
        settings: settingsRes.data || null
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'update_settings') {
        const payload = {
          min_referrals_tier1: body.min_referrals_tier1 ?? 0,
          percent_tier1: body.percent_tier1 ?? 0,
          min_referrals_tier2: body.min_referrals_tier2 ?? 0,
          percent_tier2: body.percent_tier2 ?? 0,
          min_referrals_tier3: body.min_referrals_tier3 ?? 0,
          percent_tier3: body.percent_tier3 ?? 0,
          bonus_percent_on_deposit: body.bonus_percent_on_deposit ?? 0,
          required_completed_orders: body.required_completed_orders ?? 0,
          min_deposit_amount: body.min_deposit_amount ?? 0,
          is_active: body.is_active ?? true,
          updated_at: new Date().toISOString()
        };

        if (body.id) {
          const { data, error } = await client
            .from('referral_settings')
            .update(payload)
            .eq('id', body.id)
            .select('*')
            .single();

          if (error) throw error;
          return sendJson(res, 200, { success: true, settings: data });
        }

        const { data, error } = await client
          .from('referral_settings')
          .insert(payload)
          .select('*')
          .single();

        if (error) throw error;
        return sendJson(res, 201, { success: true, settings: data });
      }

      if (body.action === 'update_referral') {
        if (!body.id) {
          return sendJson(res, 400, { error: 'Referral id required' });
        }

        const { data, error } = await client
          .from('referrals')
          .update({
            status: body.status,
            admin_note: body.admin_note || null,
            bonus_percent: body.bonus_percent,
            bonus_amount: body.bonus_amount,
            updated_at: new Date().toISOString()
          })
          .eq('id', body.id)
          .select('*')
          .single();

        if (error) throw error;
        return sendJson(res, 200, { success: true, referral: data });
      }

      if (body.action === 'update_bonus') {
        if (!body.id) {
          return sendJson(res, 400, { error: 'Bonus id required' });
        }

        if (body.status === 'paid') {
          const { data, error } = await client.rpc('pt_pay_referral_bonus', { p_bonus_id: body.id, p_admin_note: body.admin_note || null });
          if (error) throw error;
          return sendJson(res, 200, { success: true, bonus: data });
        }
        if (!['pending', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'Invalid bonus status' });
        const { data, error } = await client.from('referral_bonuses').update({ status: body.status, admin_note: body.admin_note || null }).eq('id', body.id).select('*').single();
        if (error) throw error;
        return sendJson(res, 200, { success: true, bonus: data });
      }

      return sendJson(res, 400, { error: 'Invalid action' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};