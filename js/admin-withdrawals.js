document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadWithdrawals();
});

async function loadWithdrawals() {
  const tbody = document.getElementById('withdrawTableBody');
  try {
    const res = await adminRequest('/api/admin/withdrawals');
    const data = await res.json();
    if (!data.success || !data.withdrawals || data.withdrawals.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="loading">No withdraw requests found</td></tr>';
      return;
    }
    tbody.innerHTML = data.withdrawals.map(w => {
      let badgeClass = 'badge-warning';
      if (w.status === 'approved') badgeClass = 'badge-success';
      if (w.status === 'rejected') badgeClass = 'badge-danger';
      return `
        <tr>
          <td>${escapeHtml(w.profiles?.email || '-') }</td>
          <td>Rs ${w.amount || 0}</td>
          <td>Rs ${Number(w.tax_amount||0).toFixed(2)} (${Number(w.tax_percent||0)}%)</td>
          <td>Rs ${Number(w.net_amount??w.amount??0).toFixed(2)}</td>
          <td>${escapeHtml(w.payment_method || '-') }</td>
          <td><b>${escapeHtml(w.account_holder_name||'—')}</b><br>${escapeHtml(w.account_details_display||w.account_details||'-')}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(w.status)}</span></td>
          <td>
            ${w.status === 'pending' ? `
              <button class="btn btn-success" type="button" data-withdraw-approve="${escapeHtml(w.id)}">Mark paid</button>
              <button class="btn btn-danger" type="button" data-withdraw-reject="${escapeHtml(w.id)}">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `;
    }).join('');
    tbody.querySelectorAll('[data-withdraw-approve]').forEach(b => b.addEventListener('click', () => approveWithdraw(b.dataset.withdrawApprove)));
    tbody.querySelectorAll('[data-withdraw-reject]').forEach(b => b.addEventListener('click', () => rejectWithdraw(b.dataset.withdrawReject)));
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="8" class="loading">Failed to load withdrawals</td></tr>';
  }
}

async function approveWithdraw(id) {
  if (!confirm('Confirm the external payment has been sent before marking this withdrawal paid. Continue?')) return;
  try {
    const res = await adminRequest('/api/admin/withdrawals', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'approved' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    showToast('Withdrawal marked paid','success'); await loadWithdrawals();
  } catch (e) {
    showToast(e.message,'error');
  }
}

async function rejectWithdraw(id) {
  if (!confirm('❌ Reject this withdraw request?')) return;
  try {
    const res = await adminRequest('/api/admin/withdrawals', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'rejected' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    showToast('Withdrawal rejected and balance released','success'); await loadWithdrawals();
  } catch (e) {
    showToast(e.message,'error');
  }
}