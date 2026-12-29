const { supabaseAdmin, supabase } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const {
  sendJson,
  handleError,
  parseJsonBody
} = require('../../lib/helpers');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const client = supabaseAdmin || supabase;

    if (req.method === 'GET') {
      const { ticket_id } = req.query;

      if (ticket_id) {
        if (!UUID_PATTERN.test(String(ticket_id))) {
          return sendJson(res, 400, { error: 'Invalid ticket ID' });
        }

        const [ticketRes, messagesRes] = await Promise.all([
          client
            .from('support_tickets')
            .select('*')
            .eq('id', ticket_id)
            .eq('user_id', auth.user.id)
            .single(),

          client
            .from('support_messages')
            .select('*')
            .eq('ticket_id', ticket_id)
            .order('created_at', { ascending: true })
        ]);

        if (ticketRes.error) throw ticketRes.error;
        if (messagesRes.error) throw messagesRes.error;

        return sendJson(res, 200, {
          success: true,
          ticket: ticketRes.data,
          messages: messagesRes.data || []
        });
      }

      const { data, error } = await client
        .from('support_tickets')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return sendJson(res, 200, {
        success: true,
        tickets: data || []
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'reply') {
        const ticketId = String(body.ticket_id || '');
        const message = String(body.message || '').trim();

        if (!UUID_PATTERN.test(ticketId) || !message) {
          return sendJson(res, 400, {
            error: 'Valid ticket ID and message are required'
          });
        }

        const { data: ticket, error: ticketError } = await client
          .from('support_tickets')
          .select('id,status')
          .eq('id', ticketId)
          .eq('user_id', auth.user.id)
          .single();

        if (ticketError) throw ticketError;

        if (!ticket) {
          return sendJson(res, 404, { error: 'Ticket not found' });
        }

        if (ticket.status === 'closed') {
          return sendJson(res, 409, {
            error: 'This ticket is closed. Create a new ticket to contact support.'
          });
        }

        const { data, error } = await client
          .from('support_messages')
          .insert({
            ticket_id: ticketId,
            sender_id: auth.user.id,
            message,
            is_admin: false
          })
          .select('*')
          .single();

        if (error) throw error;

        const { error: updateError } = await client
          .from('support_tickets')
          .update({
            status: 'pending',
            updated_at: new Date().toISOString()
          })
          .eq('id', ticketId)
          .eq('user_id', auth.user.id);

        if (updateError) throw updateError;

        return sendJson(res, 201, {
          success: true,
          message: data
        });
      }

      const subject = String(body.subject || '').trim();
      const message = String(body.message || '').trim();

      if (!subject || !message) {
        return sendJson(res, 400, {
          error: 'Subject and message required'
        });
      }

      const { data: ticket, error: ticketError } = await client
        .from('support_tickets')
        .insert({
          user_id: auth.user.id,
          subject,
          message,
          status: 'pending',
          priority: body.priority || 'normal'
        })
        .select('*')
        .single();

      if (ticketError) throw ticketError;

      const { data: messageData, error: messageError } = await client
        .from('support_messages')
        .insert({
          ticket_id: ticket.id,
          sender_id: auth.user.id,
          message,
          is_admin: false
        })
        .select('*')
        .single();

      if (messageError) {
        console.error('Support message insert failed:', messageError);
        return sendJson(res, 500, {
          error: 'Ticket was created, but its message could not be saved. Please contact support.'
        });
      }

      return sendJson(res, 201, {
        success: true,
        ticket,
        message: messageData
      });
    }

    return sendJson(res, 405, {
      error: 'Method not allowed'
    });

  } catch (error) {
    return handleError(res, error);
  }
};