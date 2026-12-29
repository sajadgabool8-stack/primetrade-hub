const { supabaseAdmin } = require('./supabase');

function sendJson(res, status, data) { return res.status(status).json(data); }
function handleError(res, error, fallback = 'Something went wrong') {
  console.error('API ERROR:', error?.message || error);
  return sendJson(res, 500, { error: fallback });
}
function generateReferralCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
async function generateUniqueReferralCode() {
  for (let i = 0; i < 10; i++) {
    const code = generateReferralCode();
    const { data, error } = await supabaseAdmin.from('profiles').select('id').eq('referral_code', code).maybeSingle();
    if (error) throw error;
    if (!data) return code;
  }
  throw new Error('Could not generate a unique referral code');
}
async function addBalanceLog({ userId, type, amount, balanceBefore, balanceAfter, referenceId = null, note = null }) {
  const { error } = await supabaseAdmin.from('balance_logs').insert({
    user_id: userId, type, amount: Number(amount), balance_before: Number(balanceBefore),
    balance_after: Number(balanceAfter), reference_id: referenceId, note
  });
  if (error) throw error;
}
async function updateUserBalance(userId, amount, type, note = null, referenceId = null) {
  const { data, error } = await supabaseAdmin.rpc('pt_adjust_balance', {
    p_user_id: userId, p_amount: Number(amount), p_type: type,
    p_note: note, p_reference_id: referenceId
  });
  if (error) throw error;
  return Number(data);
}
function parseJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > maxBytes) reject(new Error('Request body too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}
function validPositiveAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 && amount <= 1000000000 ? amount : null;
}
module.exports = { sendJson, handleError, generateReferralCode, generateUniqueReferralCode, addBalanceLog, updateUserBalance, parseJsonBody, validPositiveAmount };
