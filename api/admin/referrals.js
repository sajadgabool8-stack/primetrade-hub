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
        for (const k of ['default_referral_percent','percent_tier1','percent_tier2','percent_tier3','bonus_percent_on_deposit']) { const n=Number(body[k]??0); if(!Number.isFinite(n)||n<0||n>100) return sendJson(res,400,{error:`${k} must be between 0 and 100`}); }
        const payload = {
          default_referral_percent: body.default_referral_percent ?? 0,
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
          await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,action:'referral_settings_update',details:payload});
          return sendJson(res, 200, { success: true, settings: data });
        }

        const { data, error } = await client
          .from('referral_settings')
          .insert(payload)
          .select('*')
          .single();

        if (error) throw error;
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,action:'referral_settings_create',details:payload});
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
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,user_id:data.referrer_id,action:'referral_record_update',details:{referral_id:data.id,status:data.status,bonus_percent:data.bonus_percent,bonus_amount:data.bonus_amount}});
        return sendJson(res, 200, { success: true, referral: data });
      }

      if (body.action === 'update_bonus') {
        if (!body.id) {
          return sendJson(res, 400, { error: 'Bonus id required' });
        }

        if (body.status === 'paid') {
          const { data, error } = await client.rpc('pt_pay_referral_bonus', { p_bonus_id: body.id, p_admin_note: body.admin_note || null });
          if (error) throw error;
          if (data.referral_id) await supabaseAdmin.from('referrals').update({status:'paid',updated_at:new Date().toISOString()}).eq('id',data.referral_id);
          await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,user_id:data.user_id,action:'referral_bonus_paid',details:{bonus_id:data.id,amount:data.amount}});
          return sendJson(res, 200, { success: true, bonus: data });
        }
        if (body.status && !['pending', 'rejected'].includes(body.status)) return sendJson(res, 400, { error: 'Invalid bonus status' });
        const updates = { admin_note: body.admin_note || null };
        if (body.status) updates.status = body.status;
        if (body.amount !== undefined) { const amount=Number(body.amount); if(!Number.isFinite(amount)||amount<0) return sendJson(res,400,{error:'Bonus amount must be zero or more'}); updates.amount=amount; }
        const { data, error } = await client.from('referral_bonuses').update(updates).eq('id', body.id).select('*').single();
        if (error) throw error;
        if (body.status === 'rejected' && data.referral_id) await supabaseAdmin.from('referrals').update({status:'rejected',updated_at:new Date().toISOString()}).eq('id',data.referral_id);
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,user_id:data.user_id,action:'referral_bonus_update',details:{bonus_id:data.id,status:data.status,amount:data.amount}});
        return sendJson(res, 200, { success: true, bonus: data });
      }

      return sendJson(res, 400, { error: 'Invalid action' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};