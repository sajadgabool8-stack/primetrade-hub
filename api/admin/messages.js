const { supabaseAdmin } = require('../../lib/supabase');
const { requireAdmin } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    if (req.method === 'GET') {
      const { user_id } = req.query;
      let query = supabaseAdmin.from('user_messages').select('*, profiles(email, full_name)').order('created_at', { ascending: false });
      if (user_id) query = query.eq('user_id', user_id);
      const { data, error } = await query;
      if (error) throw error;
      return sendJson(res, 200, { success: true, messages: data || [] });
    }
    if (req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (body.action === 'broadcast') {
        const subject = String(body.subject || '').trim();
        const content = String(body.content || body.message || '').trim();
        if (!subject || !content) return sendJson(res, 400, { error: 'Subject and message are required' });
        const { data: users, error: usersError } = await supabaseAdmin.from('profiles').select('id').eq('status', 'active');
        if (usersError) throw usersError;
        if (!users?.length) return sendJson(res, 200, { success: true, sent: 0 });
        const rows = users.map(user => ({ user_id: user.id, sender_id: auth.user.id, subject, content, message: content, is_read: false }));
        const { error } = await supabaseAdmin.from('user_messages').insert(rows);
        if (error) throw error;
        await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,action:'message_broadcast',details:{subject,recipients:rows.length}});
        return sendJson(res, 201, { success: true, sent: rows.length });
      }
      if (!body.user_id || !body.message) return sendJson(res, 400, { error: 'User id and message are required' });
      const { data, error } = await supabaseAdmin.from('user_messages').insert({ user_id: body.user_id, sender_id: auth.user.id, subject: body.subject || null, content: body.message, message: body.message, is_read: false }).select('*').single();
      if (error) throw error;
      await supabaseAdmin.from('admin_audit_logs').insert({admin_id:auth.user.id,user_id:body.user_id,action:'user_message_send',details:{message_id:data.id,subject:body.subject||null}});
      return sendJson(res, 201, { success: true, message: data });
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) { return handleError(res, error); }
};
