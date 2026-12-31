const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });

    if (req.method === 'GET') {
      return sendJson(res, 200, {
        success: true,
        profile: auth.profile
      });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    const body = await parseJsonBody(req);

    const payload = {
      full_name: String(body.full_name ?? auth.profile.full_name ?? '').trim(),
      whatsapp_number: String(
        body.whatsapp_number ?? body.phone ?? auth.profile.whatsapp_number ?? ''
      ).trim(),
      phone: String(body.phone ?? auth.profile.phone ?? '').trim(),
      address: String(body.address ?? auth.profile.address ?? '').trim(),
      updated_at: new Date().toISOString()
    };

    const { data: profile, error } = await supabaseAdmin
      .from('profiles')
      .update(payload)
      .eq('id', auth.user.id)
      .select('*')
      .single();

    if (error) throw error;

    let signupBonus = {
      credited: false,
      amount: 0,
      message: 'Complete your profile to receive the Rs. 200 signup bonus.'
    };

    const complete = Boolean(
      profile.full_name &&
      profile.address &&
      profile.whatsapp_number
    );

    if (complete) {
      const { data, error: bonusError } = await supabaseAdmin.rpc(
        'pt_award_signup_bonus',
        { p_user_id: auth.user.id }
      );

      if (bonusError) throw bonusError;

      const result = Array.isArray(data) ? data[0] : data;

      signupBonus = {
        credited: Boolean(result?.credited),
        amount: Number(result?.amount || 0),
        new_balance: Number(result?.new_balance || profile.balance || 0),
        message: result?.message || 'Signup bonus status updated.'
      };
    }

    const { data: updatedProfile, error: refreshError } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', auth.user.id)
      .single();

    if (refreshError) throw refreshError;

    return sendJson(res, 200, {
      success: true,
      profile: updatedProfile,
      signup_bonus: signupBonus
    });

  } catch (error) {
    return handleError(res, error);
  }
};