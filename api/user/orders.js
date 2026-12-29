const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
        .from('orders')
        .select('*, products(name, image_url, profit_percent, duration_minutes)')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        orders: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'sell') {
        const orderId = String(body.order_id || '');

        if (!UUID_PATTERN.test(orderId)) {
          return sendJson(res, 400, {
            error: 'Valid order ID required'
          });
        }

        const { data: sold, error: sellError } =
          await supabaseAdmin.rpc('pt_sell_order', {
            p_order_id: orderId,
            p_user_id: auth.user.id
          });

        if (sellError) {
          if (/timer has not finished/i.test(sellError.message || '')) {
            return sendJson(res, 409, {
              error: 'Sell is available after the order timer ends'
            });
          }

          if (/Order not found|Order is not sellable/i.test(sellError.message || '')) {
            return sendJson(res, 400, {
              error: sellError.message
            });
          }

          throw sellError;
        }

        return sendJson(res, 200, {
          success: true,
          order: sold
        });
      }

      const productId = String(body.product_id || '');

      if (!UUID_PATTERN.test(productId)) {
        return sendJson(res, 400, {
          error: 'Valid product ID is required'
        });
      }

      const { data, error } = await supabaseAdmin.rpc(
        'pt_create_order',
        {
          p_user_id: auth.user.id,
          p_product_id: productId
        }
      );

      if (error) {
        if (/Insufficient balance/i.test(error.message || '')) {
          return sendJson(res, 400, {
            error: 'Insufficient balance'
          });
        }

        if (/Product unavailable/i.test(error.message || '')) {
          return sendJson(res, 404, {
            error: 'Product not found or inactive'
          });
        }

        throw error;
      }

      return sendJson(res, 201, {
        success: true,
        order: data
      });
    }

    return sendJson(res, 405, {
      error: 'Method not allowed'
    });

  } catch (error) {
    return handleError(res, error);
  }
};