const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody, updateUserBalance } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const body = await parseJsonBody(req);

    if (!body.user_id || !body.action) {
      return sendJson(res, 400, {
        error: 'User id and action are required'
      });
    }

    const client = supabaseAdmin || supabase;

    if (body.action === 'add_balance' || body.action === 'deduct_balance') {
      const amount = Number(body.amount);

      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        return sendJson(res, 400, { error: 'Valid amount required' });
      }

      const finalAmount = body.action === 'add_balance' ? amount : -amount;
      const note = body.note || (body.action === 'add_balance' ? 'Admin credit' : 'Admin debit');

      const newBalance = await updateUserBalance(
        body.user_id,
        finalAmount,
        body.action === 'add_balance' ? 'admin_credit' : 'admin_debit',
        note,
        null
      );

      return sendJson(res, 200, {
        success: true,
        balance: newBalance
      });
    }

    if (body.action === 'update_status') {
      if (!['active', 'suspended', 'blocked'].includes(body.status)) {
        return sendJson(res, 400, { error: 'Invalid status' });
      }

      const { data, error } = await client
        .from('profiles')
        .update({
          status: body.status,
          updated_at: new Date().toISOString()
        })
        .eq('id', body.user_id)
        .select('*')
        .single();

      if (error) throw error;

      return sendJson(res, 200, { success: true, user: data });
    }

    if (body.action === 'update_role') {
      if (!['user', 'admin'].includes(body.role)) {
        return sendJson(res, 400, { error: 'Invalid role' });
      }

      const { data, error } = await client
        .from('profiles')
        .update({
          role: body.role,
          updated_at: new Date().toISOString()
        })
        .eq('id', body.user_id)
        .select('*')
        .single();

      if (error) throw error;

      return sendJson(res, 200, { success: true, user: data });
    }

    return sendJson(res, 400, { error: 'Invalid action' });
  } catch (error) {
    return handleError(res, error);
  }
};