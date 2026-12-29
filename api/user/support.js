const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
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
          messages: messagesRes.data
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
        tickets: data
      });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'reply') {
        if (!body.ticket_id || !body.message) {
          return sendJson(res, 400, { error: 'Ticket id and message required' });
        }

        const { data: ticket, error: ticketError } = await client
          .from('support_tickets')
          .select('id,status')
          .eq('id', body.ticket_id)
          .eq('user_id', auth.user.id)
          .single();

        if (ticketError) throw ticketError;
        if (!ticket) return sendJson(res, 404, { error: 'Ticket not found' });
        if (ticket.status === 'closed') return sendJson(res, 409, { error: 'This ticket is closed. Create a new ticket to contact support.' });

        const { data, error } = await client
          .from('support_messages')
          .insert({
            ticket_id: body.ticket_id,
            sender_id: auth.user.id,
            message: body.message,
            is_admin: false
          })
          .select('*')
          .single();

        if (error) throw error;

        await client
          .from('support_tickets')
          .update({ status: 'pending', updated_at: new Date().toISOString() })
          .eq('id', body.ticket_id);

        return sendJson(res, 201, { success: true, message: data });
      }

      if (!body.subject || !body.message) {
        return sendJson(res, 400, { error: 'Subject and message required' });
      }

      const { data: ticket, error: ticketError } = await client
        .from('support_tickets')
        .insert({
          user_id: auth.user.id,
          subject: body.subject,
          status: 'pending',
          priority: body.priority || 'normal'
        })
        .select('*')
        .single();

      if (ticketError) throw ticketError;

      const { error: messageError } = await client
        .from('support_messages')
        .insert({
          ticket_id: ticket.id,
          sender_id: auth.user.id,
          message: body.message,
          is_admin: false
        });

      if (messageError) throw messageError;

      return sendJson(res, 201, { success: true, ticket });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};