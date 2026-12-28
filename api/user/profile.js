const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') return sendJson(res, 200, { success: true, profile: auth.profile });
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      const payload = { full_name: String(body.full_name ?? auth.profile.full_name ?? '').trim(), whatsapp_number: String(body.whatsapp_number ?? body.phone ?? auth.profile.whatsapp_number ?? '').trim(), phone: String(body.phone ?? auth.profile.phone ?? '').trim(), address: String(body.address ?? auth.profile.address ?? '').trim(), updated_at: new Date().toISOString() };
      const { data, error } = await supabaseAdmin.from('profiles').update(payload).eq('id', auth.user.id).select('*').single();
      if (error) throw error;
      return sendJson(res, 200, { success: true, profile: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
