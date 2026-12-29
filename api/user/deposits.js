const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody,
  validPositiveAmount
} = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('deposits')
        .select('*, payment_accounts(account_title, method, account_number)')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        deposits: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      const amount = validPositiveAmount(body.amount);

      if (!amount) {
        return sendJson(res, 400, {
          error: 'Enter a valid deposit amount'
        });
      }

      const { data: settings, error: settingsError } =
        await supabaseAdmin
          .from('settings')
          .select('min_deposit,is_deposit_enabled')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

      if (settingsError) throw settingsError;

      if (settings?.is_deposit_enabled === false) {
        return sendJson(res, 403, {
          error: 'Deposits are currently disabled'
        });
      }

      if (amount < Number(settings?.min_deposit || 0)) {
        return sendJson(res, 400, {
          error: `Minimum deposit is Rs ${Number(settings.min_deposit)}`
        });
      }

      const screenshotUrl = String(body.screenshot_url || '');

      if (
        !screenshotUrl ||
        !screenshotUrl.startsWith(`${auth.user.id}/`)
      ) {
        return sendJson(res, 400, {
          error: 'Upload your payment screenshot before submitting'
        });
      }

      const transactionId = String(body.transaction_id || '').trim();

      if (!transactionId) {
        return sendJson(res, 400, {
          error: 'Transaction ID is required'
        });
      }

      const accountId = String(body.payment_account_id || '');

      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      if (!uuidPattern.test(accountId)) {
        return sendJson(res, 400, {
          error: 'Select a valid payment account'
        });
      }

      const { data, error } = await supabaseAdmin.rpc(
        'pt_create_deposit',
        {
          p_user_id: auth.user.id,
          p_account_id: accountId,
          p_amount: amount,
          p_transaction_id: transactionId,
          p_screenshot_url: screenshotUrl
        }
      );

      if (error) {
        if (
          /Invalid payment method|unavailable|daily limit|Invalid amount|Transaction ID|screenshot/i.test(
            error.message || ''
          )
        ) {
          return sendJson(res, 400, {
            error: error.message
          });
        }

        throw error;
      }

      return sendJson(res, 201, {
        success: true,
        deposit: data,
        message: 'Deposit request submitted for manual review.'
      });
    }

    return sendJson(res, 405, {
      error: 'Method not allowed'
    });

  } catch (error) {
    return handleError(res, error);
  }
};