const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const client = supabaseAdmin || supabase;

    const { data: profile, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', auth.user.id)
      .single();

    if (error) throw error;

    return sendJson(res, 200, {
      success: true,
      user: auth.user,
      profile
    });
  } catch (error) {
    return handleError(res, error);
  }
};