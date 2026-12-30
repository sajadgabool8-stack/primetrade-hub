const { supabase } = require('../../lib/supabase');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

const SITE_URL = 'https://primetradelive.company';

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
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

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, {
        success: false,
        error: 'Enter a valid email address.'
      });
    }

    const redirectTo = `${SITE_URL}/reset-password.html`;

    const { error } = await supabase.auth.resetPasswordForEmail(
      email,
      { redirectTo }
    );

    if (error) {
      throw error;
    }

    return sendJson(res, 200, {
      success: true,
      message: 'If this email is registered, a password reset link has been sent.'
    });

  } catch (error) {
    return handleError(
      res,
      error,
      'Unable to send password reset email.'
    );
  }
};