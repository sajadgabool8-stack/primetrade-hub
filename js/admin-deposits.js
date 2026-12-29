document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadDeposits();
});

async function loadDeposits() {
  const tbody = document.getElementById('depositTableBody');
  try {
    const res = await adminRequest('/api/admin/deposits');
    const data = await res.json();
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