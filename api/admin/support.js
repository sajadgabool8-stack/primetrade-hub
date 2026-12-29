const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const auth = await requireAdmin(req);
    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    if (req.method === 'GET') {
      const ticketId = req.query?.ticket_id;

      if (ticketId) {
        if (!UUID.test(String(ticketId))) {
          return sendJson(res, 400, { error: 'Invalid ticket ID' });
        }

        const { data: ticket, error: ticketError } = await supabaseAdmin
          .from('support_tickets')
          .select('*')
          .eq('id', ticketId)
          .single();

        if (ticketError) throw ticketError;

        const [messagesRes, profileRes] = await Promise.all([
          supabaseAdmin.from('support_messages')
            .select('*')
            .eq('ticket_id', ticketId)
            .order('created_at', { ascending: true }),
          supabaseAdmin.from('profiles')
            .select('id,email,full_name')
            .eq('id', ticket.user_id)
            .maybeSingle()
        ]);

        if (messagesRes.error) throw messagesRes.error;
        if (profileRes.error) throw profileRes.error;

        return sendJson(res, 200, {
          success: true,
          ticket: { ...ticket, profiles: profileRes.data || null },
          messages: messagesRes.data || []
        });
      }

      const { data: tickets, error } = await supabaseAdmin
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const userIds = [...new Set((tickets || []).map(t => t.user_id).filter(Boolean))];

      let profiles = [];
      if (userIds.length) {
        const result = await supabaseAdmin
          .from('profiles')
          .select('id,email,full_name')
          .in('id', userIds);

        if (result.error) throw result.error;
        profiles = result.data || [];
      }

      const profileMap = new Map(profiles.map(p => [p.id, p]));

      return sendJson(res, 200, {
        success: true,
        tickets: (tickets || []).map(ticket => ({
          ...ticket,
          profiles: profileMap.get(ticket.user_id) || null
        }))
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'reply') {
        const ticketId = String(body.ticket_id || '');
        const messageText = String(body.message || '').trim();

        if (!UUID.test(ticketId)) {
          return sendJson(res, 400, { error: 'Valid ticket ID required' });
        }
        if (!messageText) {
          return sendJson(res, 400, { error: 'Reply message is required' });
        }

        const { data: ticket, error: ticketError } = await supabaseAdmin
          .from('support_tickets')
          .select('id,status,user_id')
          .eq('id', ticketId)
          .single();

        if (ticketError) throw ticketError;

        if (ticket.status === 'closed') {
          return sendJson(res, 409, { error: 'This ticket is closed' });
        }

        const { data: message, error: messageError } = await supabaseAdmin
          .from('support_messages')
          .insert({
            ticket_id: ticketId,
            sender_id: auth.user.id,
            message: messageText,
            is_admin: true
          })
          .select('*')
          .single();

        if (messageError) throw messageError;

        const nextStatus = ['pending', 'answered', 'closed'].includes(body.status)
          ? body.status
          : 'answered';

        const { error: updateError } = await supabaseAdmin
          .from('support_tickets')
          .update({
            status: nextStatus,
            updated_at: new Date().toISOString()
          })
          .eq('id', ticketId);

        if (updateError) throw updateError;

        await supabaseAdmin.from('admin_audit_logs').insert({
          admin_id: auth.user.id,
          user_id: ticket.user_id,
          action: 'support_reply',
          details: { ticket_id: ticketId, message_id: message.id }
        });

        return sendJson(res, 201, { success: true, message });
      }

      if (body.action === 'update_ticket') {
        const id = String(body.id || '');

        if (!UUID.test(id)) {
          return sendJson(res, 400, { error: 'Valid ticket ID required' });
        }

        if (!['pending', 'answered', 'closed'].includes(body.status)) {
          return sendJson(res, 400, { error: 'Invalid ticket status' });
        }

        const updates = {
          status: body.status,
          updated_at: new Date().toISOString()
        };

        if (['low', 'normal', 'high', 'urgent'].includes(body.priority)) {
          updates.priority = body.priority;
        }

        const { data, error } = await supabaseAdmin
          .from('support_tickets')
          .update(updates)
          .eq('id', id)
          .select('*')
          .single();

        if (error) throw error;

        await supabaseAdmin.from('admin_audit_logs').insert({
          admin_id: auth.user.id,
          user_id: data.user_id,
          action: 'support_ticket_update',
          details: { ticket_id: data.id, status: data.status }
        });

        return sendJson(res, 200, { success: true, ticket: data });
      }

      return sendJson(res, 400, { error: 'Invalid action' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};