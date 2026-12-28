const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { sendJson, handleError } = require('../../lib/helpers');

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
    const client = supabaseAdmin || supabase;

    const { error } = await client.auth.signOut();

    if (error) throw error;

    return sendJson(res, 200, {
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    return handleError(res, error);
  }
};