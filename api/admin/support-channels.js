const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireAdmin(req);
    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('support_channels')
        .select('*')
        .order('sort_order', { ascending: true });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        channels: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      const title = String(body.title || body.name || '').trim();
      const type = String(body.type || '').trim().toLowerCase();
      const value = String(body.value || body.url || body.contact || '').trim();

      if (!title || !type || !value) {
        return sendJson(res, 400, {
          error: 'Title, type and contact value are required'
        });
      }

      if (!['whatsapp', 'telegram', 'live_support'].includes(type)) {
        return sendJson(res, 400, { error: 'Invalid support channel type' });
      }

      const payload = {
        title,
        type,
        value,
        description: String(body.description || '').trim(),
        is_active: body.is_active !== false,
        sort_order: Number.isFinite(Number(body.sort_order))
          ? Number(body.sort_order)
          : 0,
        updated_at: new Date().toISOString()
      };

      let query;

      if (body.id) {
        const { data, error } = await supabaseAdmin
          .from('support_channels')
          .update(payload)
          .eq('id', String(body.id))
          .select('*')
          .single();

        if (error) throw error;
        return sendJson(res, 200, { success: true, channel: data });
      } else {
        const { data, error } = await supabaseAdmin
          .from('support_channels')
          .insert(payload)
          .select('*')
          .single();

        if (error) throw error;
        return sendJson(res, 201, { success: true, channel: data });
      }
    }

    if (req.method === 'PATCH') {
      const body = await parseJsonBody(req);

      if (!body.id) {
        return sendJson(res, 400, { error: 'Channel ID required' });
      }

      const updates = {};

      if (typeof body.is_active === 'boolean') {
        updates.is_active = body.is_active;
      }

      if (body.action === 'toggle') {
        const { data: current, error: fetchError } = await supabaseAdmin
          .from('support_channels')
          .select('is_active')
          .eq('id', String(body.id))
          .single();

        if (fetchError) throw fetchError;
        updates.is_active = !current.is_active;
      }

      if (Object.keys(updates).length === 0) {
        return sendJson(res, 400, { error: 'No valid changes supplied' });
      }

      updates.updated_at = new Date().toISOString();

      const { data, error } = await supabaseAdmin
        .from('support_channels')
        .update(updates)
        .eq('id', String(body.id))
        .select('*')
        .single();

      if (error) throw error;

      return sendJson(res, 200, { success: true, channel: data });
    }

    if (req.method === 'DELETE') {
      const body = await parseJsonBody(req);
      const id = String(body.id || req.query?.id || '');

      if (!id) {
        return sendJson(res, 400, { error: 'Channel ID required' });
      }

      const { error } = await supabaseAdmin
        .from('support_channels')
        .delete()
        .eq('id', id);

      if (error) throw error;

      return sendJson(res, 200, { success: true });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};