const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { sendJson, handleError, parseJsonBody, generateUniqueReferralCode } = require('../../lib/helpers');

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
    const body = await parseJsonBody(req);

    const email = String(body.email || '').trim().toLowerCase();
    const password = body.password;
    const fullName = String(body.full_name || '').trim();
    const whatsappNumber = String(body.whatsapp_number || '').trim();
    const requestedReferral = String(body.referred_by || body.referral_code || '').trim().toUpperCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || !fullName) {
      return sendJson(res, 400, {
        error: 'A valid email, full name and password are required'
      });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return sendJson(res, 400, {
        error: 'Password must be at least 8 characters'
      });
    }

    const client = supabaseAdmin || supabase;

    const { data: authData, error: authError } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName
        }
      }
    });

    if (authError) throw authError;

    if (!authData?.user) {
      return sendJson(res, 200, {
        success: true,
        message: 'Registration successful. Please verify your email.'
      });
    }

    const referralCode = await generateUniqueReferralCode();
    let referredBy = null;
    if (requestedReferral) {
      const { data: referrer, error: refError } = await client.from('profiles').select('id, referral_code').eq('referral_code', requestedReferral).maybeSingle();
      if (refError) throw refError;
      if (referrer && referrer.id !== authData.user.id) referredBy = referrer.referral_code;
    }

    const { data: existingProfile } = await client
      .from('profiles')
      .select('id')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (!existingProfile) {
      const { error: profileError } = await client
        .from('profiles')
        .insert({
          id: authData.user.id,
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

      if (profileError) throw profileError;
      if (referredBy) {
        const { data: referrer } = await client.from('profiles').select('id').eq('referral_code', referredBy).maybeSingle();
        if (referrer) {
          const { error: referralError } = await client.from('referrals').insert({ referrer_id: referrer.id, referred_id: authData.user.id, status: 'registered' });
          if (referralError && referralError.code !== '23505') throw referralError;
        }
      }
    }

    return sendJson(res, 201, {
      success: true,
      message: 'Registration successful',
      user: authData.user
    });
  } catch (error) {
    return handleError(res, error);
  }
};