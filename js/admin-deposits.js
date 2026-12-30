document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('depositCampaignForm')?.addEventListener('submit', saveDepositCampaign);
  await loadDeposits();
});

async function loadDeposits() {
  const tbody = document.getElementById('depositTableBody');
  try {
    const res = await adminRequest('/api/admin/deposits');
    const data = await res.json();
    if (data.campaign) fillDepositCampaign(data.campaign);
    if (!data.success || !data.deposits || data.deposits.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="loading">No deposit requests found</td></tr>';
      return;
    }
    tbody.innerHTML = data.deposits.map(d => {
      let badgeClass = 'badge-warning';
      if (d.status === 'approved') badgeClass = 'badge-success';
      if (d.status === 'rejected') badgeClass = 'badge-danger';
      return `
        <tr>
          <td>${escapeHtml(d.profiles?.email || '-') }</td>
          <td>Rs ${d.amount || 0}</td>
          <td>${escapeHtml(d.payment_method || d.payment_accounts?.method || '-') }</td>
          <td>${escapeHtml(d.transaction_id || '-') }${d.screenshot_signed_url?`<br><a href="${escapeHtml(d.screenshot_signed_url)}" target="_blank" rel="noopener">View screenshot</a>`:''}</td>
          <td>${Number(d.bonus_percent||0)}%</td><td>Rs ${Number(d.bonus_amount||0).toFixed(2)}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(d.status)}</span></td>
          <td>
            ${d.status === 'pending' ? `
              <button class="btn btn-success" type="button" data-deposit-approve="${escapeHtml(d.id)}">Approve & credit</button>
              <button class="btn btn-danger" type="button" data-deposit-reject="${escapeHtml(d.id)}">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `;
    }).join('');
    tbody.querySelectorAll('[data-deposit-approve]').forEach(b => b.addEventListener('click', () => approveDeposit(b.dataset.depositApprove)));
    tbody.querySelectorAll('[data-deposit-reject]').forEach(b => b.addEventListener('click', () => rejectDeposit(b.dataset.depositReject)));
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="8" class="loading">Failed to load deposits</td></tr>';
  }
}

async function approveDeposit(id) {
  if (!confirm('Only approve after verifying the payment has reached your account. Continue?')) return;
  const bonusPercent = prompt('Bonus percentage (leave blank to use the user/global setting; enter 0 for no percentage bonus):','');
  if (bonusPercent === null) return;
  const bonusAmount = prompt('Fixed bonus amount in Rs (leave blank to calculate by percentage; if entered, this fixed amount takes priority):', '');
  if (bonusAmount === null) return;
  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'approved', bonus_percent: bonusPercent.trim() === '' ? undefined : Number(bonusPercent), bonus_amount: bonusAmount.trim() === '' ? undefined : Number(bonusAmount) })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    showToast('Deposit approved','success'); await loadDeposits();
  } catch (e) {
    showToast(e.message,'error');
  }
}

async function rejectDeposit(id) {
  if (!confirm('❌ Reject this deposit?')) return;
  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'rejected' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    showToast('Deposit rejected','success'); await loadDeposits();
  } catch (e) {
    showToast(e.message,'error');
  }
}
function toLocalInputValue(value) {
  const d = value ? new Date(value) : new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0,16);
}
function fillDepositCampaign(c) {
  const map = {
    campaignName:c.campaign_name, campaignStarts:toLocalInputValue(c.starts_at), campaignEnds:toLocalInputValue(c.ends_at),
    tier1Min:c.tier1_min,tier1Max:c.tier1_max,tier1Pct:c.tier1_percent,
    tier2Min:c.tier2_min,tier2Max:c.tier2_max,tier2Pct:c.tier2_percent,
    tier3Min:c.tier3_min,tier3Max:c.tier3_max,tier3Pct:c.tier3_percent,campaignCap:c.max_bonus_amount
  };
  Object.entries(map).forEach(([id,v])=>{const el=document.getElementById(id);if(el&&v!==undefined)el.value=v;});
  const active=document.getElementById('campaignActive');if(active)active.checked=!!c.is_active;
}
async function saveDepositCampaign(e) {
  e.preventDefault();
  const val=id=>document.getElementById(id)?.value;
  const body={
    action:'update_campaign',campaign_name:val('campaignName'),is_active:document.getElementById('campaignActive').checked,
    starts_at:new Date(val('campaignStarts')).toISOString(),ends_at:new Date(val('campaignEnds')).toISOString(),
    tier1_min:+val('tier1Min'),tier1_max:+val('tier1Max'),tier1_percent:+val('tier1Pct'),
    tier2_min:+val('tier2Min'),tier2_max:+val('tier2Max'),tier2_percent:+val('tier2Pct'),
    tier3_min:+val('tier3Min'),tier3_max:+val('tier3Max'),tier3_percent:+val('tier3Pct'),max_bonus_amount:+val('campaignCap')
  };
  try {
    const res=await adminRequest('/api/admin/deposits',{method:'POST',body:JSON.stringify(body)});
    const data=await res.json();if(!res.ok||!data.success)throw new Error(data.error||'Could not save campaign');
    showToast('New Year bonus rules saved','success');fillDepositCampaign(data.campaign);
  } catch(err){showToast(err.message||'Save failed','error');}
}
