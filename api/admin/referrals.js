const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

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
      return sendJson(res, auth.status, {
        success: false,
        error: auth.error
      });
    }

    const client = supabaseAdmin || supabase;

    if (req.method === 'GET') {
      const [referralsRes, bonusesRes, settingsRes] = await Promise.all([
        client.from('referrals')
          .select(`
            *,
            referrer:profiles!referrals_referrer_id_fkey(
              id, email, full_name
            ),
            referred:profiles!referrals_referred_id_fkey(
              id, email, full_name
            )
          `)
          .order('created_at', { ascending: false }),

        client.from('referral_bonuses')
          .select(`
            *,
            referrer:profiles!referral_bonuses_referrer_id_fkey(
              id, email, full_name
            )
          `)
          .order('created_at', { ascending: false }),

        client.from('referral_settings')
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
        referrals: referralsRes.data || [],
        bonuses: bonusesRes.data || [],
        settings: settingsRes.data || null
      });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, {
        success: false,
        error: 'Method not allowed'
      });
    }

    const body = await parseJsonBody(req);

    if (body.action === 'update_settings') {
      const percentageFields = [
        'default_referral_percent',
        'percent_tier1',
        'percent_tier2',
        'percent_tier3',
        'bonus_percent_on_deposit'
      ];

      for (const field of percentageFields) {
        const value = Number(body[field] ?? 0);

        if (!Number.isFinite(value) || value < 0 || value > 100) {
          return sendJson(res, 400, {
            success: false,
            error: `${field} must be between 0 and 100`
          });
        }
      }

      const integerFields = [
        'min_referrals_tier1',
        'min_referrals_tier2',
        'min_referrals_tier3',
        'required_completed_orders'
      ];

      for (const field of integerFields) {
        const value = Number(body[field] ?? 0);

        if (!Number.isInteger(value) || value < 0) {
          return sendJson(res, 400, {
            success: false,
            error: `${field} must be a non-negative integer`
          });
        }
      }

      const tier1 = Number(body.min_referrals_tier1 ?? 1);
      const tier2 = Number(body.min_referrals_tier2 ?? 10);
      const tier3 = Number(body.min_referrals_tier3 ?? 20);

      if (tier1 < 1 || tier2 <= tier1 || tier3 <= tier2) {
        return sendJson(res, 400, {
          success: false,
          error: 'Referral tier minimums must increase from tier 1 to tier 3, starting at 1'
        });
      }

      const minDeposit = Number(body.min_deposit_amount ?? 0);

      if (!Number.isFinite(minDeposit) || minDeposit < 0) {
        return sendJson(res, 400, {
          success: false,
          error: 'Minimum deposit must be zero or more'
        });
      }

      const payload = {
        default_referral_percent: Number(body.default_referral_percent ?? 0),
        min_referrals_tier1: tier1,
        percent_tier1: Number(body.percent_tier1 ?? 2),
        min_referrals_tier2: tier2,
        percent_tier2: Number(body.percent_tier2 ?? 3),
        min_referrals_tier3: tier3,
        percent_tier3: Number(body.percent_tier3 ?? 5),
        bonus_percent_on_deposit: Number(body.bonus_percent_on_deposit ?? 0),
        required_completed_orders: Number(body.required_completed_orders ?? 2),
        min_deposit_amount: minDeposit,
        is_active: body.is_active !== false,
        updated_at: new Date().toISOString()
      };

      let result;
      let actionName;

      if (body.id) {
        result = await client
          .from('referral_settings')
          .update(payload)
          .eq('id', body.id)
          .select('*')
          .single();

        actionName = 'referral_settings_update';
      } else {
        // No ID supplied: update the latest settings row.
        const latest = await client
          .from('referral_settings')
          .select('id')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (latest.error) throw latest.error;

        if (latest.data?.id) {
          result = await client
            .from('referral_settings')
            .update(payload)
            .eq('id', latest.data.id)
            .select('*')
            .single();

          actionName = 'referral_settings_update';
        } else {
          result = await client
            .from('referral_settings')
            .insert(payload)
            .select('*')
            .single();

          actionName = 'referral_settings_create';
        }
      }

      if (result.error) throw result.error;

      const { error: auditError } = await client
        .from('admin_audit_logs')
        .insert({
          admin_id: auth.user.id,
          action: actionName,
          details: payload
        });

      if (auditError) {
        console.error('REFERRAL SETTINGS AUDIT ERROR:', auditError.message);
      }

      return sendJson(res, 200, {
        success: true,
        settings: result.data
      });
    }

    if (
      body.action === 'update_bonus' ||
      body.action === 'update_referral'
    ) {
      return sendJson(res, 403, {
        success: false,
        error: 'Manual referral bonus approval and payout are disabled. Eligible bonuses are credited automatically after the required completed orders.'
      });
    }

    return sendJson(res, 400, {
      success: false,
      error: 'Invalid action'
    });

  } catch (error) {
    console.error('ADMIN REFERRALS ERROR:', error);

    return handleError(
      res,
      error,
      'Unable to process referral request'
    );
  }
};