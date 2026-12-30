const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  try {
    const auth = await requireUser(req);
    if (auth.error) return sendJson(res, auth.status, { error: auth.error });
    const amount = Number(req.query?.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) return sendJson(res, 400, { error: 'Invalid amount' });
    const [{ data: campaign, error: ce }, { data: approved, error: ae }, { data: settings, error: se }] = await Promise.all([
      supabaseAdmin.from('deposit_bonus_campaigns').select('*').eq('id', 1).maybeSingle(),
      supabaseAdmin.from('deposits').select('id').eq('user_id', auth.user.id).eq('status', 'approved').limit(1),
      supabaseAdmin.from('settings').select('min_deposit,is_deposit_enabled').order('created_at', { ascending: false }).limit(1).maybeSingle()
    ]);
    if (ce) throw ce; if (ae) throw ae; if (se) throw se;
    const firstDeposit = !(approved || []).length;
    const now = Date.now();
    let percent = 0, campaignEligible = false, reason = '';
    if (settings?.is_deposit_enabled === false) reason = 'Deposits are currently disabled.';
    else if (!firstDeposit) reason = 'New Year bonus is only available on your first approved deposit.';
    else if (!campaign?.is_active || now < new Date(campaign.starts_at).getTime() || now >= new Date(campaign.ends_at).getTime()) reason = 'New Year campaign is not currently active.';
    else if (amount < Number(settings?.min_deposit || 0)) reason = `Minimum deposit is Rs ${Number(settings?.min_deposit || 0).toLocaleString()}.`;
    else if (amount >= Number(campaign.tier1_min) && amount <= Number(campaign.tier1_max)) { percent = Number(campaign.tier1_percent); campaignEligible = true; }
    else if (amount >= Number(campaign.tier2_min) && amount <= Number(campaign.tier2_max)) { percent = Number(campaign.tier2_percent); campaignEligible = true; }
    else if (amount >= Number(campaign.tier3_min) && amount <= Number(campaign.tier3_max)) { percent = Number(campaign.tier3_percent); campaignEligible = true; }
    else reason = 'This amount does not fall in a New Year bonus tier.';
    const bonus = campaignEligible ? Math.min(amount * percent / 100, Number(campaign.max_bonus_amount || 1000000)) : 0;
    return sendJson(res, 200, { success: true, amount, first_approved_deposit: firstDeposit, campaign_eligible: campaignEligible, campaign_name: campaign?.campaign_name || 'New Year 2027', percent, bonus_amount: Number(bonus.toFixed(2)), total_after_approval: Number((amount + bonus).toFixed(2)), reason, min_deposit: Number(settings?.min_deposit || 0), campaign });
  } catch (error) { return handleError(res, error); }
};
