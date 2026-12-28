document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadAdminOrders();
});

async function loadAdminOrders() {
  const tbody = document.getElementById('orderTableBody');
  try {
    const res = await adminRequest('/api/admin/orders');
    const data = await res.json();
    if (!data.success || !data.orders || data.orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="loading">No orders found</td></tr>';
      return;
    }
    tbody.innerHTML = data.orders.map(o => {
      let badgeClass = 'badge-info';
      if (o.status === 'completed') badgeClass = 'badge-success';
      if (o.status === 'waiting') badgeClass = 'badge-warning';
      if (o.status === 'cancelled') badgeClass = 'badge-danger';
      return `
        <tr>
          <td>${escapeHtml(o.profiles?.email || '-')}</td>
          <td>${escapeHtml(o.products?.name || '-')}</td>
          <td>Rs ${o.amount || 0}</td>
          <td>Rs ${o.profit_amount || 0}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(o.status)}</span></td>
          <td>${o.created_at ? new Date(o.created_at).toLocaleString() : '-'}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" class="loading">Failed to load orders</td></tr>';
  }
}