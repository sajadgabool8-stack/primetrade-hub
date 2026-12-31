const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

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

    if (!email || !password) {
      return sendJson(res, 400, {
        success: false,
        error: 'Email and password are required'
      });
    }

    // IMPORTANT: Authenticate with the public anon client.
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      const code = String(error.code || '').toLowerCase();
      const message = String(error.message || '').toLowerCase();

      if (
        code === 'email_not_confirmed' ||
        message.includes('email not confirmed') ||
        message.includes('email_not_confirmed')
      ) {
        return sendJson(res, 403, {
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          error: 'Your email is not verified yet. Please check your inbox and verify your email before logging in.'
        });
      }

      console.error('LOGIN AUTH ERROR:', code, error.message);

      return sendJson(res, 401, {
        success: false,
        error: 'Invalid email or password'
      });
    }

    if (!data?.user || !data?.session) {
      return sendJson(res, 401, {
        success: false,
        error: 'Invalid email or password'
      });
    }

    if (!data.user.email_confirmed_at) {
      return sendJson(res, 403, {
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Your email is not verified yet. Please check your inbox and verify your email before logging in.'
      });
    }

    // Use admin client only for reading the user's profile.
    const profileClient = supabaseAdmin || supabase;

    const { data: profile, error: profileError } = await profileClient
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    if (!profile) {
      return sendJson(res, 404, {
        success: false,
        error: 'Profile not found'
      });
    }

    if (profile.status !== 'active') {
      return sendJson(res, 403, {
        success: false,
        error: 'Your account is not active'
      });
    }

    return sendJson(res, 200, {
      success: true,
      token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      user: data.user,
      profile
    });

  } catch (error) {
    console.error('LOGIN API ERROR:', error);
    return handleError(res, error);
  }
};