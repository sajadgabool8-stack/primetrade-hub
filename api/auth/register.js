const { supabase, supabaseAdmin } = require('../../lib/supabase');

const {
  sendJson,
  handleError,
  parseJsonBody,
  generateUniqueReferralCode
} = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      error: 'Method not allowed'
    });
  }

  try {
    const body = await parseJsonBody(req);

    const email = String(body.email || '').trim().toLowerCase();
    const password = body.password;
    const fullName = String(body.full_name || '').trim();
    const whatsappNumber = String(body.whatsapp_number || '').trim();

    const requestedReferral = String(
      body.referral_code ||
      body.referred_by ||
      body.ref ||
      ''
    ).trim().toUpperCase();

    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password ||
      !fullName
    ) {
      return sendJson(res, 400, {
        success: false,
        error: 'Valid email, full name and password are required'
      });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return sendJson(res, 400, {
        success: false,
        error: 'Password must be at least 8 characters'
      });
    }

    if (!supabaseAdmin) {
      throw new Error('Supabase admin client is not configured');
    }

    // Find referrer using referral code.
    let referrer = null;

    if (requestedReferral) {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('id, referral_code')
        .eq('referral_code', requestedReferral)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        referrer = data;
      }
    }

    // Create authentication account.
    const { data: authData, error: authError } =
      await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName
          }
        }
      });

    if (authError) throw authError;

    if (!authData || !authData.user) {
      return sendJson(res, 200, {
        success: true,
        message: 'Registration submitted. Please verify your email.'
      });
    }

    const userId = authData.user.id;

    // Prevent self-referral.
    if (referrer && referrer.id === userId) {
      referrer = null;
    }

    // Check whether an Auth trigger already created the profile.
    const { data: existingProfile, error: profileLookupError } =
      await supabaseAdmin
        .from('profiles')
        .select('id, referral_code, referred_by')
        .eq('id', userId)
        .maybeSingle();

    if (profileLookupError) throw profileLookupError;

    let referralCode = existingProfile?.referral_code;

    if (!referralCode) {
      referralCode = await generateUniqueReferralCode();
    }

    // Store the referrer's UUID, not their referral code.
    const referredBy =
      existingProfile?.referred_by ||
      (referrer ? referrer.id : null);

    if (!existingProfile) {
      const { error } = await supabaseAdmin
        .from('profiles')
        .insert({
          id: userId,
          email,
          full_name: fullName,
          whatsapp_number: whatsappNumber,
          referral_code: referralCode,
          referred_by: referredBy,
          role: 'user',
          status: 'active',
          balance: 0,
          held_balance: 0
        });

      if (error) throw error;
    } else {
      const updates = {};

      if (!existingProfile.referral_code) {
        updates.referral_code = referralCode;
      }

      if (!existingProfile.referred_by && referrer) {
        updates.referred_by = referrer.id;
      }

      if (fullName) {
        updates.full_name = fullName;
      }

      if (whatsappNumber) {
        updates.whatsapp_number = whatsappNumber;
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = new Date().toISOString();

        const { error } = await supabaseAdmin
          .from('profiles')
          .update(updates)
          .eq('id', userId);

        if (error) throw error;
      }
    }

    // Create referral record using the actual database columns.
    if (referrer) {
      const { data: existingReferral, error: referralLookupError } =
        await supabaseAdmin
          .from('referrals')
          .select('id, referrer_id, referred_id')
          .eq('referred_id', userId)
          .maybeSingle();

      if (referralLookupError) throw referralLookupError;

      if (!existingReferral) {
        const { error: referralInsertError } =
          await supabaseAdmin
            .from('referrals')
            .insert({
              user_id: referrer.id,
              referrer_id: referrer.id,
              referred_id: userId,
              referred_user_id: userId,
              referral_code: referrer.referral_code,
              referred_email: email,
              status: 'pending',
              commission: 0,
              total_deposit: 0,
              completed_orders: 0,
              bonus_percent: 0,
              bonus_amount: 0
            });

        if (
          referralInsertError &&
          referralInsertError.code !== '23505'
        ) {
          throw referralInsertError;
        }
      }
    }

    return sendJson(res, 201, {
      success: true,
      message: 'Registration successful. Please verify your email.',
      referral_attached: Boolean(referrer),
      user: authData.user
    });

  } catch (error) {
    console.error('REGISTRATION API ERROR:', error);

    return sendJson(res, 500, {
      success: false,
      error: 'Registration failed',
      detail: error?.message || String(error),
      code: error?.code || null,
      hint: error?.hint || null
    });
  }
};