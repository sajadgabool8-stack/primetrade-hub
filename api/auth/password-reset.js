const { supabase } = require('../../lib/supabase');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const body = await parseJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: 'Enter a valid email address' });
    const redirectTo = `${req.headers.origin || process.env.PUBLIC_SITE_URL || ''}/reset-password.html`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
    return sendJson(res, 200, { success: true, message: 'If this email is registered, a password reset link has been sent.' });
  } catch (error) { return handleError(res, error, 'Unable to send password reset email'); }
};
