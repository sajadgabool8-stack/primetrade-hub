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
      tbody.innerHTML = '<tr><td colspan="6" class="loading">No withdraw requests found</td></tr>';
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
          <td>${escapeHtml(w.payment_method || '-') }</td>
          <td>${escapeHtml(w.account_details || '-') }</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(w.status)}</span></td>
          <td>
            ${w.status === 'pending' ? `
              <button class="btn btn-success" onclick="approveWithdraw(${w.id})">Mark paid</button>
              <button class="btn btn-danger" onclick="rejectWithdraw(${w.id})">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" class="loading">Failed to load withdrawals</td></tr>';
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
    await loadWithdrawals();
  } catch (e) {
    alert('❌ ' + e.message);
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
    await loadWithdrawals();
  } catch (e) {
    alert('❌ ' + e.message);
  }
}