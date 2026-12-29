const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const { data, error } = await supabaseAdmin.from('payment_accounts')
      .select('id,method,account_title,account_number,mobile_number,bank_name,iban,qr_code,bonus_percent,network,usdt_address,instructions,daily_limit,used_today,available_from,available_until,limit_date')
      .eq('is_active', true).order('created_at', { ascending: false });
    if (error) throw error;
    const now = new Date(); const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now); const time = `${parts.find(p=>p.type==='hour')?.value||'00'}:${parts.find(p=>p.type==='minute')?.value||'00'}`; const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const accounts = (data || []).filter(a => { const used = a.limit_date === today ? Number(a.used_today||0) : 0; const from=String(a.available_from||'').slice(0,5), until=String(a.available_until||'').slice(0,5); const inWindow = !from || !until || (time >= from && time <= until); const withinLimit = !Number(a.daily_limit||0) || used < Number(a.daily_limit); return inWindow && withinLimit; });
    return sendJson(res, 200, { success: true, accounts });
  } catch (error) { return handleError(res, error); }
};
