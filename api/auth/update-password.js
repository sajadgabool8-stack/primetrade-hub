const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const { password } = await parseJsonBody(req);
    if (typeof password !== 'string' || password.length < 8) return sendJson(res, 400, { error: 'Password must be at least 8 characters' });
    const { error } = await supabaseAdmin.auth.admin.updateUserById(auth.user.id, { password });
    if (error) throw error;
    return sendJson(res, 200, { success: true, message: 'Password updated. Please sign in again.' });
  } catch (error) { return handleError(res, error, 'Unable to update password'); }
};
