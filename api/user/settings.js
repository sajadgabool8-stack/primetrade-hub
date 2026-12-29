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

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    const client = supabaseAdmin || supabase;

    const [{ data, error }, { data: referralSettings, error: referralError }] = await Promise.all([client
      .from('settings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(), client.from('referral_settings').select('*').order('created_at',{ascending:false}).limit(1).maybeSingle()]);

    if (error) throw error; if (referralError) throw referralError;

    return sendJson(res, 200, {
      success: true,
      settings: data || null, referral_settings: referralSettings || null
    });
  } catch (error) {
    return handleError(res, error);
  }
};