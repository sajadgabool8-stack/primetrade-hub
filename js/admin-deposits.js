document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;

  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('depositCampaignForm')?.addEventListener('submit', saveDepositCampaign);

  await loadDeposits();
});

async function loadDeposits() {
  const tbody = document.getElementById('depositTableBody');
  if (!tbody) return;

  try {
    const res = await adminRequest('/api/admin/deposits');
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not load deposits');
    }

    if (data.campaign) fillDepositCampaign(data.campaign);

    if (data.campaign_error) {
      console.error('Campaign settings could not load:', data.campaign_error);
    }

    if (!data.deposits || data.deposits.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="loading">No deposit requests found</td></tr>';
      return;
    }

    tbody.innerHTML = data.deposits.map(d => {
      let badgeClass = 'badge-warning';
      if (d.status === 'approved') badgeClass = 'badge-success';
      if (d.status === 'rejected') badgeClass = 'badge-danger';

      return `
        <tr>
          <td>${escapeHtml(d.profiles?.email || d.profiles?.full_name || '-')}</td>
          <td>Rs ${Number(d.amount || 0).toFixed(2)}</td>
          <td>${escapeHtml(d.payment_method || d.payment_accounts?.method || '-')}</td>
          <td>
            ${escapeHtml(d.transaction_id || '-')}
            ${d.screenshot_signed_url
              ? `<br><a href="${escapeHtml(d.screenshot_signed_url)}" target="_blank" rel="noopener">View screenshot</a>`
              : ''}
          </td>
          <td>${Number(d.bonus_percent || 0)}%</td>
          <td>Rs ${Number(d.bonus_amount || 0).toFixed(2)}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(d.status || 'unknown')}</span></td>
          <td>
            ${d.status === 'pending' ? `
              <button class="btn btn-success" type="button" data-deposit-approve="${escapeHtml(d.id)}">Approve & credit</button>
              <button class="btn btn-danger" type="button" data-deposit-reject="${escapeHtml(d.id)}">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-deposit-approve]').forEach(button => {
      button.addEventListener('click', () => approveDeposit(button.dataset.depositApprove));
    });

    tbody.querySelectorAll('[data-deposit-reject]').forEach(button => {
      button.addEventListener('click', () => rejectDeposit(button.dataset.depositReject));
    });

  } catch (err) {
    console.error('Load deposits error:', err);
    tbody.innerHTML = `<tr><td colspan="8" class="loading">${escapeHtml(err.message || 'Failed to load deposits')}</td></tr>`;
  }
}

async function approveDeposit(id) {
  if (!confirm('Only approve after verifying the payment has reached your account. Continue?')) return;

  const bonusPercent = prompt(
    'Bonus percentage (leave blank to use the server campaign rule; enter 0 for no percentage bonus):',
    ''
  );
  if (bonusPercent === null) return;

  const bonusAmount = prompt(
    'Fixed bonus amount in Rs (leave blank to calculate by percentage):',
    ''
  );
  if (bonusAmount === null) return;

  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify({
        id,
        status: 'approved',
        bonus_percent: bonusPercent.trim() === '' ? undefined : Number(bonusPercent),
        bonus_amount: bonusAmount.trim() === '' ? undefined : Number(bonusAmount)
      })
    });

    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Deposit approval failed');

    showToast('Deposit approved', 'success');
    await loadDeposits();

  } catch (error) {
    showToast(error.message || 'Deposit approval failed', 'error');
  }
}

async function rejectDeposit(id) {
  if (!confirm('Reject this deposit?')) return;

  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'rejected' })
    });

    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Deposit rejection failed');

    showToast('Deposit rejected', 'success');
    await loadDeposits();

  } catch (error) {
    showToast(error.message || 'Deposit rejection failed', 'error');
  }
}

function toLocalInputValue(value) {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function fillDepositCampaign(c) {
  const map = {
    campaignName: c.campaign_name,
    campaignStarts: toLocalInputValue(c.starts_at),
    campaignEnds: toLocalInputValue(c.ends_at),
    tier1Min: c.tier1_min,
    tier1Max: c.tier1_max,
    tier1Pct: c.tier1_percent,
    tier2Min: c.tier2_min,
    tier2Max: c.tier2_max,
    tier2Pct: c.tier2_percent,
    tier3Min: c.tier3_min,
    tier3Max: c.tier3_max,
    tier3Pct: c.tier3_percent,
    campaignCap: c.max_bonus_amount
  };

  Object.entries(map).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element && value !== undefined && value !== null) element.value = value;
  });

  const active = document.getElementById('campaignActive');
  if (active) active.checked = !!c.is_active;
}

async function saveDepositCampaign(event) {
  event.preventDefault();

  const getValue = id => document.getElementById(id)?.value?.trim() ?? '';
  const active = document.getElementById('campaignActive');

  const startValue = getValue('campaignStarts');
  const endValue = getValue('campaignEnds');

  if (!startValue || !endValue) {
    showToast('Please enter campaign start and end dates', 'error');
    return;
  }

  const starts = new Date(startValue);
  const ends = new Date(endValue);

  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) {
    showToast('Please enter valid campaign dates', 'error');
    return;
  }

  const numberFields = [
    ['tier1Min', 'tier1_min'],
    ['tier1Max', 'tier1_max'],
    ['tier1Pct', 'tier1_percent'],
    ['tier2Min', 'tier2_min'],
    ['tier2Max', 'tier2_max'],
    ['tier2Pct', 'tier2_percent'],
    ['tier3Min', 'tier3_min'],
    ['tier3Max', 'tier3_max'],
    ['tier3Pct', 'tier3_percent'],
    ['campaignCap', 'max_bonus_amount']
  ];

  const body = {
    action: 'update_campaign',
    campaign_name: getValue('campaignName') || 'New Year 2027',
    is_active: !!active?.checked,
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString()
  };

  for (const [elementId, key] of numberFields) {
    const raw = getValue(elementId);
    if (raw === '' || !Number.isFinite(Number(raw))) {
      showToast(`Please enter a valid value for ${elementId}`, 'error');
      return;
    }
    body[key] = Number(raw);
  }

  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify(body)
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not save campaign');
    }

    showToast('New Year bonus rules saved', 'success');
    if (data.campaign) fillDepositCampaign(data.campaign);

  } catch (error) {
    console.error('Save campaign error:', error);
    showToast(error.message || 'Save failed', 'error');
  }
}