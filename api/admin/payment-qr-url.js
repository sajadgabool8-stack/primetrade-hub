const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await requireAdmin(req);
    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const body = await parseJsonBody(req);
    const path = String(body.path || '');

    if (!path.startsWith('payment-qr/')) {
      return sendJson(res, 400, { error: 'Invalid QR image path' });
    }

    const { data, error } = await supabaseAdmin.storage
      .from('deposit-proofs')
      .createSignedUrl(path, 3600);

    if (error) throw error;

    return sendJson(res, 200, {
      success: true,
      url: data.signedUrl
    });
  } catch (error) {
    return handleError(res, error, 'Could not load QR image');
  }
};