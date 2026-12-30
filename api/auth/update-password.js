const { supabaseAdmin } = require('../../lib/supabase');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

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
    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);

    if (!match) {
      return sendJson(res, 401, {
        success: false,
        error: 'Password reset session is missing or expired.'
      });
    }

    const accessToken = match[1].trim();

    // Verify the recovery access token
    const { data, error: authError } =
      await supabaseAdmin.auth.getUser(accessToken);

    if (authError || !data?.user) {
      return sendJson(res, 401, {
        success: false,
        error: 'Invalid or expired reset link. Please request a new one.'
      });
    }

    const { password } = await parseJsonBody(req);

    if (typeof password !== 'string' || password.length < 8) {
      return sendJson(res, 400, {
        success: false,
        error: 'Password must be at least 8 characters.'
      });
    }

    // Update password for the verified account
    const { error: updateError } =
      await supabaseAdmin.auth.admin.updateUserById(
        data.user.id,
        { password }
      );

    if (updateError) {
      throw updateError;
    }

    return sendJson(res, 200, {
      success: true,
      message: 'Password updated successfully.'
    });

  } catch (error) {
    return handleError(
      res,
      error,
      'Unable to update password'
    );
  }
};