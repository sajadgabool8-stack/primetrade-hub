const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

const BIGINT_ID = /^[1-9]\d{0,17}$/;
const UUID_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_STATUSES = [
  'pending',
  'active',
  'completed',
  'cancelled',
  'rejected'
];

function getOrderId(body) {
  const id = String(body.id || body.order_id || '').trim();

  if (UUID_ID.test(id)) {
    return { id, type: 'uuid' };
  }

  if (BIGINT_ID.test(id)) {
    return { id, type: 'bigint' };
  }

  return null;
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, {
        success: false,
        error: auth.error
      });
    }

    // GET: Load all orders
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, profiles(email, full_name), products(name, image_url)')
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        orders: data || []
      });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, {
        success: false,
        error: 'Method not allowed'
      });
    }

    const body = await parseJsonBody(req);
    const order = getOrderId(body);

    if (!order) {
      return sendJson(res, 400, {
        success: false,
        error: 'A valid order ID is required'
      });
    }

    // EDIT ORDER
    if (body.action === 'edit') {
      const { data: current, error: currentError } =
        await supabaseAdmin
          .from('orders')
          .select('*')
          .eq('id', order.id)
          .maybeSingle();

      if (currentError) throw currentError;

      if (!current) {
        return sendJson(res, 404, {
          success: false,
          error: 'Order not found'
        });
      }

      if (!['pending', 'active'].includes(current.status)) {
        return sendJson(res, 409, {
          success: false,
          error: 'Only pending or active orders can be edited'
        });
      }

      const profit = Number(body.profit_amount);
      const total = Number(body.total_return);

      if (
        !Number.isFinite(profit) ||
        profit < 0 ||
        !Number.isFinite(total) ||
        total < Number(current.amount)
      ) {
        return sendJson(res, 400, {
          success: false,
          error: 'Enter valid profit and total return values'
        });
      }

      const patch = {
        profit_amount: profit,
        total_return: total,
        updated_at: new Date().toISOString()
      };

      if (body.end_time) {
        const endTime = new Date(body.end_time);

        if (Number.isNaN(endTime.getTime())) {
          return sendJson(res, 400, {
            success: false,
            error: 'Invalid end time'
          });
        }

        patch.end_time = endTime.toISOString();
      }

      const { data, error } = await supabaseAdmin
        .from('orders')
        .update(patch)
        .eq('id', order.id)
        .select('*')
        .single();

      if (error) throw error;

      await supabaseAdmin
        .from('admin_audit_logs')
        .insert({
          admin_id: auth.user.id,
          user_id: data.user_id,
          action: 'order_edit',
          details: {
            order_id: data.id,
            changes: patch
          }
        });

      return sendJson(res, 200, {
        success: true,
        message: 'Order updated successfully',
        order: data
      });
    }

    // COMPLETE / CANCEL ORDER
    const status = String(body.status || '').toLowerCase();

    if (!VALID_STATUSES.includes(status)) {
      return sendJson(res, 400, {
        success: false,
        error: 'Order ID and valid status are required'
      });
    }

    // Select the correct database function for the ID type.
    const rpcName = order.type === 'uuid'
      ? 'pt_admin_update_order_uuid'
      : 'pt_admin_update_order';

    const { data, error } = await supabaseAdmin.rpc(rpcName, {
      p_order_id: order.id,
      p_status: status,
      p_sold_at: body.sold_at || null
    });

    if (error) {
      if (/daily limit/i.test(error.message || '')) {
        return sendJson(res, 409, {
          success: false,
          error: error.message
        });
      }

      throw error;
    }

    if (!data) {
      return sendJson(res, 404, {
        success: false,
        error: 'Order not found or update returned no order'
      });
    }

    await supabaseAdmin
      .from('admin_audit_logs')
      .insert({
        admin_id: auth.user.id,
        user_id: data.user_id,
        action: 'order_status_update',
        details: {
          order_id: data.id,
          status
        }
      });

    return sendJson(res, 200, {
      success: true,
      message: 'Order status updated successfully',
      order: data
    });

  } catch (error) {
    console.error('ADMIN ORDERS API ERROR:', error);
    return handleError(res, error);
  }
};