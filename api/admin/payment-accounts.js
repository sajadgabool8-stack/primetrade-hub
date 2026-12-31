const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('payment_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        accounts: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      // Activate / deactivate
      if (body.action === 'toggle' && body.id) {
        if (typeof body.is_active !== 'boolean') {
          return sendJson(res, 400, {
            error: 'Valid account status is required'
          });
        }

        const { data, error } = await supabaseAdmin
          .from('payment_accounts')
          .update({
            is_active: body.is_active,
            updated_at: new Date().toISOString()
          })
          .eq('id', body.id)
          .select('*')
          .single();

        if (error) throw error;

        await supabaseAdmin.from('admin_audit_logs').insert({
          admin_id: auth.user.id,
          action: 'payment_account_status_changed',
          details: {
            account_id: data.id,
            is_active: data.is_active
          }
        });

        return sendJson(res, 200, {
          success: true,
          account: data
        });
      }

      // Reset daily limit
      if (body.action === 'reset_limit' && body.id) {
        const { data, error } = await supabaseAdmin
          .from('payment_accounts')
          .update({
            used_today: 0,
            limit_date: null,
            updated_at: new Date().toISOString()
          })
          .eq('id', body.id)
          .select('*')
          .single();

        if (error) throw error;

        await supabaseAdmin.from('admin_audit_logs').insert({
          admin_id: auth.user.id,
          action: 'payment_account_daily_limit_reset',
          details: { account_id: data.id }
        });

        return sendJson(res, 200, {
          success: true,
          account: data
        });
      }

      const method = String(body.method || '').trim();
      const title = String(body.account_title || '').trim();

      if (!method || !title) {
        return sendJson(res, 400, {
          error: 'Payment method and account title are required'
        });
      }

      const bonusPercent = Number(body.bonus_percent || 0);
      const dailyLimit = Number(body.daily_limit || 0);

      if (!Number.isFinite(bonusPercent) ||
          bonusPercent < 0 || bonusPercent > 100) {
        return sendJson(res, 400, {
          error: 'Invalid bonus percentage'
        });
      }

      if (!Number.isFinite(dailyLimit) || dailyLimit < 0) {
        return sendJson(res, 400, {
          error: 'Invalid daily limit'
        });
      }

      const payload = {
        method,
        account_title: title,
        account_number: body.account_number || null,
        mobile_number: body.mobile_number || null,
        bank_name: body.bank_name || null,
        iban: body.iban || null,
        network: body.network || null,
        usdt_address: body.usdt_address || null,
        qr_code: body.qr_code || null,
        bonus_percent: bonusPercent,
        instructions: body.instructions || null,
        daily_limit: dailyLimit,
        available_from: body.available_from || null,
        available_until: body.available_until || null,
        is_active: body.is_active ?? true,
        updated_at: new Date().toISOString()
      };

      const result = body.id
        ? await supabaseAdmin
            .from('payment_accounts')
            .update(payload)
            .eq('id', body.id)
            .select('*')
            .single()
        : await supabaseAdmin
            .from('payment_accounts')
            .insert(payload)
            .select('*')
            .single();

      if (result.error) throw result.error;

      await supabaseAdmin.from('admin_audit_logs').insert({
        admin_id: auth.user.id,
        action: body.id
          ? 'payment_account_update'
          : 'payment_account_create',
        details: {
          account_id: result.data.id,
          method: result.data.method,
          is_active: result.data.is_active
        }
      });

      return sendJson(res, body.id ? 200 : 201, {
        success: true,
        account: result.data
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });

  } catch (error) {
    return handleError(res, error);
  }
};