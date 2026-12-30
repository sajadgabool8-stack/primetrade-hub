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

    // GET: User list and individual user details
    if (req.method === 'GET') {
      const userId = String(req.query?.id || '').trim();

      if (!userId) {
        const { data, error } = await supabaseAdmin
          .from('profiles')
          .select('id,email,full_name,whatsapp_number,role,status,balance,held_balance,referral_code,created_at,referral_percent_override,withdrawal_tax_percent_override,deposit_bonus_percent_override')
          .order('created_at', { ascending: false });

        if (error) throw error;

        return sendJson(res, 200, {
          success: true,
          users: data || []
        });
      }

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
        supabaseAdmin.from('profiles')
          .select('*')
          .eq('id', userId)
          .single(),

        supabaseAdmin.from('deposits')
          .select('id,amount,status,created_at,bonus_amount,bonus_percent')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin.from('withdrawals')
          .select('id,amount,status,created_at,tax_amount,net_amount,tax_percent')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin.from('orders')
          .select('id,amount,profit_amount,total_return,status,created_at,end_time')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin.from('referrals')
          .select('id,referred_id,status,bonus_percent,bonus_amount,created_at')
          .eq('referrer_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin.from('balance_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100),

        supabaseAdmin.from('support_tickets')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabaseAdmin.from('user_messages')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100),

        supabaseAdmin.from('admin_audit_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100)
      ]);

      for (const result of [
        profile, deposits, withdrawals, orders,
        referrals, logs, tickets, messages, audit
      ]) {
        if (result.error) throw result.error;
      }

      // Fetch referred users
      const referralRowsRaw = referrals.data || [];
      const referredIds = referralRowsRaw
        .map(item => item.referred_id)
        .filter(Boolean);

      let referredProfiles = [];

      if (referredIds.length) {
        const result = await supabaseAdmin
          .from('profiles')
          .select('id,email,full_name')
          .in('id', referredIds);

        if (result.error) throw result.error;
        referredProfiles = result.data || [];
      }

      const referredById = Object.fromEntries(
        referredProfiles.map(item => [item.id, item])
      );

      const referralRows = referralRowsRaw.map(item => ({
        ...item,
        referred: referredById[item.referred_id] || null
      }));

      // Fetch referral bonuses by referral_id, not user_id
      const referralIds = referralRows
        .map(item => item.id)
        .filter(Boolean);

      let userBonuses = [];

      if (referralIds.length) {
        const result = await supabaseAdmin
          .from('referral_bonuses')
          .select('*')
          .in('referral_id', referralIds)
          .order('created_at', { ascending: false });

        if (result.error) throw result.error;
        userBonuses = result.data || [];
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
            depositRows.filter(x => x.status === 'approved')
          ),
          total_withdrawals: sum(
            withdrawalRows.filter(x => x.status === 'approved')
          ),
          total_orders: orderRows.length,
          completed_orders: orderRows.filter(
            x => x.status === 'completed'
          ).length,
          referral_count: referralRows.length,
          earned_bonus: sum(
            userBonuses.filter(x => x.status === 'paid')
          )
        }
      });
    }

    // POST: Admin actions
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const userId = String(body.user_id || '').trim();

      if (!userId || userId === auth.user.id) {
        return sendJson(res, 400, {
          success: false,
          error: 'Select another valid user account'
        });
      }

      // Password reset
      if (body.action === 'send_password_reset') {
        const { data: target, error } = await supabaseAdmin
          .from('profiles')
          .select('email')
          .eq('id', userId)
          .single();

        if (error) throw error;

        if (!target.email) {
          return sendJson(res, 400, {
            success: false,
            error: 'User email is unavailable'
          });
        }

        const { error: resetError } =
          await supabase.auth.resetPasswordForEmail(
            target.email,
            {
              redirectTo: `${
                req.headers.origin ||
                process.env.PUBLIC_SITE_URL ||
                ''
              }/reset-password.html`
            }
          );

        if (resetError) throw resetError;

        const auditResult = await supabaseAdmin
          .from('admin_audit_logs')
          .insert({
            admin_id: auth.user.id,
            user_id: userId,
            action: 'password_reset_email',
            details: { email: target.email }
          });

        if (auditResult.error) throw auditResult.error;

        return sendJson(res, 200, {
          success: true,
          message: 'Password reset email sent.'
        });
      }

      // Balance adjustment
      if (body.action === 'adjust_balance') {
        const amount = Number(body.amount);

        if (
          !Number.isFinite(amount) ||
          amount === 0 ||
          Math.abs(amount) > 1000000000
        ) {
          return sendJson(res, 400, {
            success: false,
            error: 'Enter a valid non-zero adjustment amount'
          });
        }

        // Keep the existing atomic database RPC.
        // It updates the balance and creates the balance log.
        const balance = await updateUserBalance(
          userId,
          amount,
          'admin_adjustment',
          String(body.note || 'Admin balance adjustment'),
          null
        );

        const auditResult = await supabaseAdmin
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

        if (auditResult.error) {
          console.error('Balance audit log error:', auditResult.error);
        }

        return sendJson(res, 200, {
          success: true,
          balance
        });
      }

      if (body.action !== 'update_user') {
        return sendJson(res, 400, {
          success: false,
          error: 'Invalid action'
        });
      }

      // Update profile settings
      const updates = {};

      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(body, key)) {
          updates[key] = body[key];
        }
      }

      const percentageFields = [
        'referral_percent_override',
        'withdrawal_tax_percent_override',
        'deposit_bonus_percent_override'
      ];

      for (const key of percentageFields) {
        if (updates[key] === '' || updates[key] === null) {
          updates[key] = null;
        } else if (updates[key] !== undefined) {
          const value = Number(updates[key]);

          if (
            !Number.isFinite(value) ||
            value < 0 ||
            value > 100
          ) {
            return sendJson(res, 400, {
              success: false,
              error: `${key} must be between 0 and 100`
            });
          }

          updates[key] = value;
        }
      }

      if (
        updates.status &&
        !['active', 'suspended', 'blocked'].includes(updates.status)
      ) {
        return sendJson(res, 400, {
          success: false,
          error: 'Invalid account status'
        });
      }

      if (
        updates.role &&
        !['user', 'admin'].includes(updates.role)
      ) {
        return sendJson(res, 400, {
          success: false,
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

      const auditResult = await supabaseAdmin
        .from('admin_audit_logs')
        .insert({
          admin_id: auth.user.id,
          user_id: userId,
          action: 'profile_and_limits_update',
          details: updates
        });

      if (auditResult.error) {
        console.error('Admin audit log error:', auditResult.error);
      }

      return sendJson(res, 200, {
        success: true,
        user: data
      });
    }

    return sendJson(res, 405, {
      success: false,
      error: 'Method not allowed'
    });

  } catch (error) {
    console.error('ADMIN USERS API ERROR:', error);

    return sendJson(res, 500, {
      success: false,
      error: 'Admin users API failed',
      detail: error?.message || String(error),
      code: error?.code || null,
      hint: error?.hint || null
    });
  }
};