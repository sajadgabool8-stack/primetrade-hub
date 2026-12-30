const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });

    if (req.method === 'GET') {
      const [{ data, error }, { data: campaign, error: campaignError }] = await Promise.all([
        supabaseAdmin.from('deposits')
          .select('*, profiles(email, full_name), payment_accounts(account_title, method, account_number)')
          .order('created_at', { ascending: false }),
        supabaseAdmin.from('deposit_bonus_campaigns').select('*').eq('id', 1).maybeSingle()
      ]);
      if (error) throw error;
      if (campaignError) throw campaignError;
      const deposits = await Promise.all((data || []).map(async item => {
        if (!item.screenshot_url) return item;
        const { data: signed } = await supabaseAdmin.storage.from('deposit-proofs').createSignedUrl(item.screenshot_url, 3600);
        return { ...item, screenshot_signed_url: signed?.signedUrl || null };
      }));
      return sendJson(res, 200, { success: true, deposits, campaign });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (body.action === 'update_campaign') {
        const n = (key, fallback) => body[key] === undefined ? fallback : Number(body[key]);
        const payload = {
          campaign_name: String(body.campaign_name || 'New Year 2027').slice(0, 80),
          is_active: body.is_active === true,
          starts_at: body.starts_at,
          ends_at: body.ends_at,
          tier1_min: n('tier1_min', 10000), tier1_max: n('tier1_max', 100000), tier1_percent: n('tier1_percent', 10),
          tier2_min: n('tier2_min', 100001), tier2_max: n('tier2_max', 499999), tier2_percent: n('tier2_percent', 15),
          tier3_min: n('tier3_min', 500000), tier3_max: n('tier3_max', 1000000), tier3_percent: n('tier3_percent', 20),
          max_bonus_amount: n('max_bonus_amount', 1000000),
          updated_at: new Date().toISOString()
        };
        if (!payload.starts_at || !payload.ends_at || new Date(payload.ends_at) <= new Date(payload.starts_at)) {
          return sendJson(res, 400, { error: 'Enter a valid campaign start and end date' });
        }
        for (const key of ['tier1_min','tier1_max','tier1_percent','tier2_min','tier2_max','tier2_percent','tier3_min','tier3_max','tier3_percent','max_bonus_amount']) {
          if (!Number.isFinite(payload[key]) || payload[key] < 0) return sendJson(res, 400, { error: `Invalid ${key}` });
        }
        for (const tier of [1,2,3]) if (payload[`tier${tier}_max`] < payload[`tier${tier}_min`] || payload[`tier${tier}_percent`] > 100) return sendJson(res, 400, { error: `Invalid tier ${tier}` });
        const { data, error } = await supabaseAdmin.from('deposit_bonus_campaigns').upsert({ id: 1, ...payload }).select('*').single();
        if (error) throw error;
        await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, action: 'deposit_campaign_update', details: payload });
        return sendJson(res, 200, { success: true, campaign: data });
      }

      const id = String(body.id || '');
      if (!/^[1-9]\d{0,17}$/.test(id) || !['approved', 'rejected'].includes(body.status)) {
        return sendJson(res, 400, { error: 'A valid deposit ID and status are required' });
      }
      const pct = body.bonus_percent === '' || body.bonus_percent === undefined ? null : Number(body.bonus_percent);
      const bonus = body.bonus_amount === '' || body.bonus_amount === undefined ? null : Number(body.bonus_amount);
      if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) return sendJson(res, 400, { error: 'Bonus percentage must be between 0 and 100' });
      if (bonus !== null && (!Number.isFinite(bonus) || bonus < 0)) return sendJson(res, 400, { error: 'Bonus amount must be zero or more' });
      const { data, error } = await supabaseAdmin.rpc('pt_review_deposit', {
        p_deposit_id: Number(id), p_status: body.status, p_admin_note: body.admin_note || null,
        p_bonus_percent: pct, p_bonus_amount: bonus
      });
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({
        admin_id: auth.user.id, user_id: data.user_id, action: `deposit_${body.status}`,
        details: { deposit_id: data.id, amount: data.amount, bonus_amount: data.bonus_amount || 0, admin_note: body.admin_note || null }
      });
      return sendJson(res, 200, { success: true, deposit: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
