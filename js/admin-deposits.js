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
      tbody.innerHTML = '<tr><td colspan="6" class="loading">No deposit requests found</td></tr>';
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
          <td>${escapeHtml(d.transaction_id || '-') }</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(d.status)}</span></td>
          <td>
            ${d.status === 'pending' ? `
              <button class="btn btn-success" onclick="approveDeposit(${d.id})">Approve & credit</button>
              <button class="btn btn-danger" onclick="rejectDeposit(${d.id})">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" class="loading">Failed to load deposits</td></tr>';
  }
}

async function approveDeposit(id) {
  if (!confirm('Only approve after verifying the payment has reached your account. Continue?')) return;
  try {
    const res = await adminRequest('/api/admin/deposits', {
      method: 'POST',
      body: JSON.stringify({ id, status: 'approved' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    await loadDeposits();
  } catch (e) {
    alert('❌ ' + e.message);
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
    await loadDeposits();
  } catch (e) {
    alert('❌ ' + e.message);
  }
}