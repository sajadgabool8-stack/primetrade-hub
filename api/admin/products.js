const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody,
  validPositiveAmount
} = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        products: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      // Activate / deactivate product
      if (
        body.action === 'toggle' ||
        body.action === 'delete' ||
        body.delete === true
      ) {
        if (!body.id) {
          return sendJson(res, 400, {
            error: 'Product id required'
          });
        }

        const isActive = body.action === 'toggle'
          ? body.is_active === true
          : false;

        if (
          body.action === 'toggle' &&
          typeof body.is_active !== 'boolean'
        ) {
          return sendJson(res, 400, {
            error: 'Valid product status is required'
          });
        }

        const { data, error } = await supabaseAdmin
          .from('products')
          .update({
            is_active: isActive,
            updated_at: new Date().toISOString()
          })
          .eq('id', body.id)
          .select('*')
          .single();

        if (error) throw error;

        await supabaseAdmin.from('admin_audit_logs').insert({
          admin_id: auth.user.id,
          action: isActive
            ? 'product_activate'
            : 'product_deactivate',
          details: {
            product_id: data.id,
            product_name: data.name,
            is_active: data.is_active
          }
        });

        return sendJson(res, 200, {
          success: true,
          product: data
        });
      }

      // Create / update product
      const price = validPositiveAmount(body.price);
      const profit = Number(
        body.profit_percent ?? body.profit_percentage ?? 0
      );

      const duration = Number(
        body.duration_minutes ??
        (Number(body.duration_hours) * 60)
      );

      if (
        !String(body.name || '').trim() ||
        !price ||
        !Number.isFinite(profit) ||
        profit < 0 ||
        profit > 1000 ||
        !Number.isFinite(duration) ||
        duration < 1 ||
        duration > 525600
      ) {
        return sendJson(res, 400, {
          error: 'Enter valid product name, price, profit percentage and duration'
        });
      }

      const payload = {
        name: String(body.name).trim(),
        description: body.description || null,
        price,
        profit_percent: profit,
        duration_minutes: duration,
        image_url: body.image_url || null,
        is_active: body.is_active ?? true,
        updated_at: new Date().toISOString()
      };

      const result = body.id
        ? await supabaseAdmin
            .from('products')
            .update(payload)
            .eq('id', body.id)
            .select('*')
            .single()
        : await supabaseAdmin
            .from('products')
            .insert(payload)
            .select('*')
            .single();

      if (result.error) throw result.error;

      await supabaseAdmin.from('admin_audit_logs').insert({
        admin_id: auth.user.id,
        action: body.id ? 'product_update' : 'product_create',
        details: {
          product_id: result.data.id,
          name: result.data.name
        }
      });

      return sendJson(res, body.id ? 200 : 201, {
        success: true,
        product: result.data
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });

  } catch (error) {
    return handleError(res, error);
  }
};