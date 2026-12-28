document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadOrders();
});

async function loadOrders() {
  const tbody = document.getElementById('orderTableBody');
  try {
    const res = await apiRequest('/api/user/orders');
    const data = await res.json();
    if (!data.success || !data.orders || data.orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="loading">No orders found</td></tr>';
      return;
    }
    tbody.innerHTML = data.orders.map(o => {
      let badgeClass = 'badge-info';
      if (o.status === 'completed') badgeClass = 'badge-success';
      if (o.status === 'pending' || o.status === 'active') badgeClass = 'badge-warning';
      if (o.status === 'cancelled') badgeClass = 'badge-danger';
      return `
        <tr>
          <td>${escapeHtml(o.products?.name || '-')}</td>
          <td>Rs ${o.amount || 0}</td>
          <td>Rs ${o.profit_amount || 0}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(o.status)}</span></td>
          <td>${o.start_time ? new Date(o.start_time).toLocaleString() : '-'}</td>
          <td>${o.end_time ? new Date(o.end_time).toLocaleString() : '-'}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" class="loading">Failed to load orders</td></tr>';
  }
}