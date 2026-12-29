const { supabase, supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const auth = await requireAdmin(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const client = supabaseAdmin || supabase;

    if (req.method === 'GET') {
      const { ticket_id } = req.query;

      if (ticket_id) {
        const [ticketRes, messagesRes] = await Promise.all([
          client.from('support_tickets').select('*').eq('id', ticket_id).single(),
          client.from('support_messages').select('*').eq('ticket_id', ticket_id).order('created_at', { ascending: true })
        ]);
        if (ticketRes.error) throw ticketRes.error;
        if (messagesRes.error) throw messagesRes.error;
        const { data: profile } = await client.from('profiles').select('email,full_name').eq('id', ticketRes.data.user_id).maybeSingle();
        return sendJson(res, 200, { success: true, ticket: { ...ticketRes.data, profiles: profile || null }, messages: messagesRes.data || [] });
      }

      const { data, error } = await client.from('support_tickets').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      const userIds = [...new Set((data || []).map(t => t.user_id).filter(Boolean))];
      const { data: profiles, error: profileError } = userIds.length ? await client.from('profiles').select('id,email,full_name').in('id', userIds) : { data: [], error: null };
      if (profileError) throw profileError;
      const byId = new Map((profiles || []).map(p => [p.id, p]));
      return sendJson(res, 200, { success: true, tickets: (data || []).map(t => ({ ...t, profiles: byId.get(t.user_id) || null })) });
    }

    if (req.method === 'POST') {
      const body = await parseJsonBody(req);

      if (body.action === 'update_ticket') {
        if (!body.id) {
          return sendJson(res, 400, { error: 'Ticket id required' });
        }
        if (body.status && !['pending','answered','closed'].includes(body.status)) return sendJson(res,400,{error:'Invalid ticket status'});

        const { data, error } = await client
          .from('support_tickets')
          .update({
            status: body.status,
            priority: body.priority,
            updated_at: new Date().toISOString()
          })
          .eq('id', body.id)
          .select('*')
          .single();

        if (error) throw error;
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,user_id:data.user_id,action:'support_ticket_update',details:{ticket_id:data.id,status:data.status}});
        return sendJson(res, 200, { success: true, ticket: data });
      }

      if (body.action === 'reply') {
        if (!body.ticket_id || !body.message) {
          return sendJson(res, 400, {
            error: 'Ticket id and message are required'
          });
        }

        const { data: message, error: messageError } = await client
          .from('support_messages')
          .insert({
            ticket_id: body.ticket_id,
            sender_id: auth.user.id,
            message: body.message,
            is_admin: true
          })
          .select('*')
          .single();

        if (messageError) throw messageError;
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,action:'support_reply',details:{ticket_id:body.ticket_id,message_id:message.id}});

        await client
          .from('support_tickets')
          .update({
            status: body.status || 'answered',
            updated_at: new Date().toISOString()
          })
          .eq('id', body.ticket_id);

        return sendJson(res, 201, { success: true, message });
      }

      return sendJson(res, 400, { error: 'Invalid action' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return handleError(res, error);
  }
};