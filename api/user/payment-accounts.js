const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');

const QR_BUCKET = 'deposit-proofs';
const QR_URL_EXPIRY = 60 * 60; // 1 hour

async function getQrUrl(qrCode) {
  if (!qrCode) return null;

  const value = String(qrCode).trim();

  // Already a complete URL
  if (/^https?:\/\//i.test(value)) return value;

  // Support paths saved with or without bucket prefix
  const path = value.replace(/^\/+/, '').replace(/^deposit-proofs\//, '');

  const { data, error } = await supabaseAdmin.storage
    .from(QR_BUCKET)
    .createSignedUrl(path, QR_URL_EXPIRY);

  if (error) {
    console.error('Payment QR signed URL error:', error.message);
    return null;
  }

  return data?.signedUrl || null;
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await requireUser(req);

    if (auth.error) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const { data, error } = await supabaseAdmin
      .from('payment_accounts')
      .select(`
        id,
        method,
        account_title,
        account_number,
        mobile_number,
        bank_name,
        iban,
        qr_code,
        bonus_percent,
        network,
        usdt_address,
        instructions,
        daily_limit,
        used_today,
        available_from,
        available_until,
        limit_date
      `)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const now = new Date();

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Karachi',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now);

    const time =
      `${parts.find(p => p.type === 'hour')?.value || '00'}:` +
      `${parts.find(p => p.type === 'minute')?.value || '00'}`;

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);

    const availableAccounts = (data || []).filter(account => {
      const used = account.limit_date === today
        ? Number(account.used_today || 0)
        : 0;

      const from = String(account.available_from || '').slice(0, 5);
      const until = String(account.available_until || '').slice(0, 5);

      const inWindow =
        !from || !until || (time >= from && time <= until);

      const withinLimit =
        !Number(account.daily_limit || 0) ||
        used < Number(account.daily_limit);

      return inWindow && withinLimit;
    });

    // Generate signed URLs for private QR images.
    const accounts = await Promise.all(
      availableAccounts.map(async account => ({
        ...account,
        qr_code_url: await getQrUrl(account.qr_code)
      }))
    );

    return sendJson(res, 200, {
      success: true,
      accounts
    });

  } catch (error) {
    return handleError(res, error);
  }
};