const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
    const { data, error } = await supabaseAdmin.from('profiles').select('id,email,full_name,whatsapp_number,role,status,balance,held_balance,created_at').order('created_at', { ascending: false });
    if (error) throw error;
    return sendJson(res, 200, { success: true, users: data || [] });
  } catch (error) { return handleError(res, error); }
};
