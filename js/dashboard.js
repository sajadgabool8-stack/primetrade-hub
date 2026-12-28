document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  await loadDashboardData();
  await loadOrders();
});

async function loadDashboardData() {
  try {
    const res = await apiRequest('/api/user/dashboard');
    const data = await res.json();
    if (data.success) {
      document.getElementById('userBalance').textContent = 'Rs ' + (data.stats?.balance || 0);
    }
  } catch (err) {
    console.error('Dashboard error:', err);
  }
}

async function loadOrders() {
  try {
    const res = await apiRequest('/api/user/orders');
    const data = await res.json();
    const container = document.getElementById('activeOrders');
    if (!data.success || !data.orders || data.orders.length === 0) {
      container.innerHTML = '<div class="loading">No active orders</div>';
      return;
    }
    const waiting = data.orders.filter(o => ['pending', 'active'].includes(o.status));
    if (waiting.length === 0) {
      container.innerHTML = '<div class="loading">No active orders</div>';
      return;
    }
    container.innerHTML = waiting.map(o => `
      <div class="order-card" data-end="${o.end_time || ''}">
        <h4>${escapeHtml(o.products?.name || 'Product')}</h4>
        <p>Amount: Rs ${o.amount}</p>
        <p>Illustrative projection: Rs ${Number(o.profit_amount || 0).toFixed(2)}</p>
        <p>Status: <span class="badge badge-warning">${escapeHtml(o.status)}</span></p>
        <p>${o.end_time ? `Ends: ${new Date(o.end_time).toLocaleString()}` : 'Awaiting admin processing'}</p>
      </div>
    `).join('');
  } catch (err) {
    console.error('Orders error:', err);
  }
}

