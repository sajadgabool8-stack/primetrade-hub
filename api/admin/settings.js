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
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const client = supabaseAdmin || supabase;

    if (req.method === 'GET') {
      const { data, error } = await client
        .from('settings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        settings: data || null
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      for (const key of ['withdrawal_tax_percent','default_deposit_bonus_percent']) { const v=Number(body[key]??0); if(!Number.isFinite(v)||v<0||v>100) return sendJson(res,400,{error:`${key} must be between 0 and 100`}); }
      for (const key of ['min_deposit','min_withdrawal']) { const v=Number(body[key]??0); if(!Number.isFinite(v)||v<0) return sendJson(res,400,{error:`${key} must be zero or more`}); }

      const existing = await client
        .from('settings')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existing.error) throw existing.error;

      let data;
      let error;

      if (existing.data?.id) {
        const result = await client
          .from('settings')
          .update({
            site_name: body.site_name,
            support_message: body.support_message,
            deposit_instructions: body.deposit_instructions,
            withdrawal_instructions: body.withdrawal_instructions,
            order_instructions: body.order_instructions,
            min_deposit: body.min_deposit,
            min_withdrawal: body.min_withdrawal,
            is_deposit_enabled: body.is_deposit_enabled,
            is_withdrawal_enabled: body.is_withdrawal_enabled,
            is_referral_enabled: body.is_referral_enabled,
            withdrawal_tax_percent: body.withdrawal_tax_percent,
            default_deposit_bonus_percent: body.default_deposit_bonus_percent,
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.data.id)
          .select('*')
          .single();

        data = result.data;
        error = result.error;
      } else {
        const result = await client
          .from('settings')
          .insert({
            site_name: body.site_name || 'PrimeTrade',
            support_message: body.support_message || '',
            deposit_instructions: body.deposit_instructions || '',
            withdrawal_instructions: body.withdrawal_instructions || '',
            order_instructions: body.order_instructions || '',
            min_deposit: body.min_deposit ?? 0,
            min_withdrawal: body.min_withdrawal ?? 0,
            is_deposit_enabled: body.is_deposit_enabled ?? true,
            is_withdrawal_enabled: body.is_withdrawal_enabled ?? true,
            is_referral_enabled: body.is_referral_enabled ?? true,
            withdrawal_tax_percent: body.withdrawal_tax_percent ?? 0,
            default_deposit_bonus_percent: body.default_deposit_bonus_percent ?? 0
          })
          .select('*')
          .single();

        data = result.data;
        error = result.error;
      }

      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({ admin_id: auth.user.id, action: 'global_settings_update', details: body });

      return sendJson(res, 200, {
        success: true,
        settings: data
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};