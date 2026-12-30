const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody,
  updateUserBalance
} = require('../../lib/helpers');

const allowed = [
  'full_name',
  'whatsapp_number',
  'status',
  'role',
  'admin_note',
  'referral_percent_override',
  'withdrawal_tax_percent_override',
  'deposit_bonus_percent_override'
];

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const userId = String(req.query?.id || '').trim();

      // All users list
      if (!userId) {
        const { data, error } = await supabaseAdmin
          .from('profiles')
          .select(
            'id,email,full_name,whatsapp_number,role,status,balance,held_balance,referral_code,created_at,referral_percent_override,withdrawal_tax_percent_override,deposit_bonus_percent_override'
          )
          .order('created_at', { ascending: false });

        if (error) throw error;

        return sendJson(res, 200, {
          success: true,
          users: data || []
        });
      }

      // Load selected user and their records
      const [
        profile,
        deposits,
        withdrawals,
        orders,
        referrals,
        logs,
        tickets,
        messages,
        audit
      ] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single(),

        supabaseAdmin
          .from('deposits')
          .select('id,amount,status,created_at,bonus_amount,bonus_percent')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin
          .from('withdrawals')
          .select('id,amount,status,created_at,tax_amount,net_amount,tax_percent')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin
          .from('orders')
          .select('id,amount,profit_amount,total_return,status,created_at,end_time')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin
          .from('referrals')
          .select('id,referrer_id,referred_id,status,bonus_percent,bonus_amount,created_at')
          .eq('referrer_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin
          .from('balance_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100),

        supabaseAdmin
          .from('support_tickets')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin
          .from('user_messages')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100),

        supabaseAdmin
          .from('admin_audit_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100)
      ]);

      for (const result of [
        profile,
        deposits,
        withdrawals,
        orders,
        referrals,
        logs,
        tickets,
        messages,
        audit
      ]) {
        if (result.error) throw result.error;
      }

      // Load referred users' profiles
      const referredIds = (referrals.data || [])
        .map(item => item.referred_id)
        .filter(Boolean);

      let referredProfiles = [];

      if (referredIds.length > 0) {
        const referredResult = await supabaseAdmin
          .from('profiles')
          .select('id,email,full_name')
          .in('id', referredIds);

        if (referredResult.error) throw referredResult.error;

        referredProfiles = referredResult.data || [];
      }

      const referredById = Object.fromEntries(
        referredProfiles.map(item => [item.id, item])
      );

      const referralRows = (referrals.data || []).map(item => ({
        ...item,
        referred: referredById[item.referred_id] || null
      }));

      // Load bonuses using referral_id.
      // Do not query referral_bonuses.user_id because that
      // column does not exist in the current database.
      const referralIds = referralRows
        .map(item => item.id)
        .filter(Boolean);

      let userBonuses = [];

      if (referralIds.length > 0) {
        const bonusResult = await supabaseAdmin
          .from('referral_bonuses')
          .select('*')
          .in('referral_id', referralIds)
          .order('created_at', { ascending: false });

        if (bonusResult.error) throw bonusResult.error;

        userBonuses = bonusResult.data || [];
      }

      const sum = (rows, field = 'amount') =>
        (rows || []).reduce(
          (total, item) => total + Number(item[field] || 0),
          0
        );

      const depositRows = deposits.data || [];
      const withdrawalRows = withdrawals.data || [];
      const orderRows = orders.data || [];

      return sendJson(res, 200, {
        success: true,
        profile: profile.data,

        deposits: depositRows,
        withdrawals: withdrawalRows,
        orders: orderRows,

        referrals: referralRows,
        bonuses: userBonuses,

        balance_logs: logs.data || [],
        support_tickets: tickets.data || [],
        messages: messages.data || [],
        admin_audit_logs: audit.data || [],

        totals: {
          total_deposits: sum(
            depositRows.filter(item => item.status === 'approved')
          ),

          total_withdrawals: sum(
            withdrawalRows.filter(item => item.status === 'approved')
          ),

          total_orders: orderRows.length,

          completed_orders: orderRows.filter(
            item => item.status === 'completed'
          ).length,

          referral_count: referralRows.length,

          earned_bonus: sum(
            userBonuses.filter(item => item.status === 'paid')
          )
        }
      });
    }

    // Admin actions
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const userId = String(body.user_id || '').trim();

      if (!userId || userId === auth.user.id) {
        return sendJson(res, 400, {
          error: 'Select another valid user account'
        });
      }

      // Send password reset email
      if (body.action === 'send_password_reset') {
        const { data: target, error: targetError } = await supabaseAdmin
          .from('profiles')
          .select('email')
          .eq('id', userId)
          .single();

        if (targetError) throw targetError;

        if (!target.email) {
          return sendJson(res, 400, {
            error: 'User email is unavailable'
          });
        }

        const { error } = await supabase.auth.resetPasswordForEmail(
          target.email,
          {
            redirectTo: `${
              req.headers.origin ||
              process.env.PUBLIC_SITE_URL ||
              ''
            }/reset-password.html`
          }
        );

        if (error) throw error;

        await supabaseAdmin
          .from('admin_audit_logs')
          .insert({
            admin_id: auth.user.id,
            user_id: userId,
            action: 'password_reset_email',
            details: { email: target.email }
          });

        return sendJson(res, 200, {
          success: true,
          message: 'Password reset email sent.'
        });
      }

      // Adjust user balance
      if (body.action === 'adjust_balance') {
        const amount = Number(body.amount);

        if (
          !Number.isFinite(amount) ||
          amount === 0 ||
          Math.abs(amount) > 1000000000
        ) {
          return sendJson(res, 400, {
            error: 'Enter a valid non-zero adjustment amount'
          });
        }

        const balance = await updateUserBalance(
          userId,
          amount,
          'admin_adjustment',
          String(body.note || 'Admin balance adjustment'),
          null
        );

        await supabaseAdmin
          .from('admin_audit_logs')
          .insert({
            admin_id: auth.user.id,
            user_id: userId,
            action: 'balance_adjustment',
            details: {
              amount,
              note: body.note || '',
              balance_after: balance
            }
          });

        return sendJson(res, 200, {
          success: true,
          balance
        });
      }

      if (body.action !== 'update_user') {
        return sendJson(res, 400, {
          error: 'Invalid action'
        });
      }

      // Update user profile and limits
      const updates = {};

      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(body, key)) {
          updates[key] = body[key];
        }
      }

      for (const key of [
        'referral_percent_override',
        'withdrawal_tax_percent_override',
        'deposit_bonus_percent_override'
      ]) {
        if (updates[key] === '' || updates[key] === null) {
          updates[key] = null;
        } else if (
          updates[key] !== undefined &&
          (
            !Number.isFinite(Number(updates[key])) ||
            Number(updates[key]) < 0 ||
            Number(updates[key]) > 100
          )
        ) {
          return sendJson(res, 400, {
            error: `${key} must be between 0 and 100`
          });
        } else if (updates[key] !== undefined) {
          updates[key] = Number(updates[key]);
        }
      }

      if (
        updates.status &&
        !['active', 'suspended', 'blocked'].includes(updates.status)
      ) {
        return sendJson(res, 400, {
          error: 'Invalid account status'
        });
      }

      if (
        updates.role &&
        !['user', 'admin'].includes(updates.role)
      ) {
        return sendJson(res, 400, {
          error: 'Invalid role'
        });
      }

      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({
          ...updates,
          updated_at: new Date().toISOString()
        })
        .eq('id', userId)
        .select('*')
        .single();

      if (error) throw error;

      // Recalculate referral bonuses if referral percentage changes
      if (
        Object.prototype.hasOwnProperty.call(
          updates,
          'referral_percent_override'
        )
      ) {
        const [refsRes, rulesRes] = await Promise.all([
          supabaseAdmin
            .from('referrals')
            .select('id,referred_id,status')
            .eq('referrer_id', userId),

          supabaseAdmin
            .from('referral_settings')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        ]);

        if (refsRes.error) throw refsRes.error;
        if (rulesRes.error) throw rulesRes.error;

        const refs = refsRes.data || [];
        const rules = rulesRes.data || {};
        const count = refs.length;

        const tierPct =
          count >= Number(rules.min_referrals_tier3 ?? 20)
            ? Number(rules.percent_tier3 || 0)
            : count >= Number(rules.min_referrals_tier2 ?? 10)
              ? Number(rules.percent_tier2 || 0)
              : count >= Number(rules.min_referrals_tier1 ?? 1)
                ? Number(rules.percent_tier1 || 0)
                : Number(rules.default_referral_percent || 0);

        const pct =
          updates.referral_percent_override === null
            ? tierPct
            : Number(updates.referral_percent_override);

        for (const ref of refs) {
          const { data: depRows, error: depError } = await supabaseAdmin
            .from('deposits')
            .select('amount')
            .eq('user_id', ref.referred_id)
            .eq('status', 'approved');

          if (depError) throw depError;

          const total = (depRows || []).reduce(
            (n, item) => n + Number(item.amount || 0),
            0
          );

          const bonus = Math.round((total * pct / 100) * 100) / 100;

          const { error: referralUpdateError } = await supabaseAdmin
            .from('referrals')
            .update({
              bonus_percent: pct,
              bonus_amount: bonus,
              updated_at: new Date().toISOString()
            })
            .eq('id', ref.id);

          if (referralUpdateError) throw referralUpdateError;

          const { error: bonusUpdateError } = await supabaseAdmin
            .from('referral_bonuses')
            .update({ amount: bonus })
            .eq('referral_id', ref.id)
            .eq('status', 'pending');

          if (bonusUpdateError) throw bonusUpdateError;
        }
      }

      await supabaseAdmin
        .from('admin_audit_logs')
        .insert({
          admin_id: auth.user.id,
          user_id: userId,
          action: 'profile_and_limits_update',
          details: updates
        });

      return sendJson(res, 200, {
        success: true,
        user: data
      });
    }

    return sendJson(res, 405, {
      error: 'Method not allowed'
    });

  } catch (error) {
  console.error('ADMIN USERS API ERROR:', error);

  return sendJson(res, 500, {
    success: false,
    error: 'Balance Adjustment Error',
    detail: error?.message || String(error),
    code: error?.code || null,
    hint: error?.hint || null
  });
}