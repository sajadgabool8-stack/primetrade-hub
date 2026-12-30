document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadOrders();
  setInterval(updateCountdownLabels, 1000);
  setInterval(loadOrders, 15000);
});

function updateCountdownLabels() {
  document.querySelectorAll('[data-order-countdown]').forEach(node => {
    const ready = Date.now() >= new Date(node.dataset.orderCountdown).getTime();
    node.textContent = formatRemaining(node.dataset.orderCountdown);
    node.classList.toggle('is-ready', ready);
    const button = node.closest('tr')?.querySelector('[data-sell-order]');
    if (button) { button.disabled = !ready; button.classList.toggle('btn-success', ready); button.classList.toggle('btn-secondary', !ready); button.textContent = ready ? 'Sell Now' : 'Wait'; }
  });
}

function renderOrderStats(stats = {}) {
  const host = document.getElementById('orderStats');
  if (!host) return;
  const completed = Number(stats.completed_today || 0);
  const remaining = Number(stats.remaining_today ?? Math.max(0, 5 - completed));
  host.innerHTML = `<div class="pt-order-stat"><span>Completed Today</span><strong>${completed} / 5</strong></div><div class="pt-order-stat"><span>Remaining Today</span><strong>${remaining}</strong></div><div class="pt-order-stat"><span>Active Order</span><strong>${stats.active_order ? '1 / 1' : '0 / 1'}</strong></div>`;
}

function formatRemaining(endTime) {
  const seconds = Math.max(0, Math.ceil((new Date(endTime).getTime() - Date.now()) / 1000));
  if (!seconds) return 'Ready to Sell';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${days ? `${days}d ` : ''}${hours}h ${mins}m ${secs}s`;
}

async function loadOrders() {
  const tbody = document.getElementById('orderTableBody');
  try {
    const response = await apiRequest('/api/user/orders');
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not load orders');
    renderOrderStats(data.stats || {});
    if (!data.orders?.length) { tbody.innerHTML = '<tr><td colspan="7" class="loading">No orders found</td></tr>'; return; }
    tbody.innerHTML = data.orders.map(order => {
      const ready = order.status === 'active' && order.end_time && Date.now() >= new Date(order.end_time).getTime();
      const timer = order.status === 'active' && order.end_time ? formatRemaining(order.end_time) : '-';
      const statusClass = order.status === 'completed' ? 'badge-success' : order.status === 'active' ? 'badge-info' : 'badge-warning';
      return `<tr><td>${escapeHtml(order.products?.name || '-')}</td><td>Rs ${Number(order.amount || 0).toLocaleString('en-PK')}</td><td>Rs ${Number(order.profit_amount || 0).toLocaleString('en-PK')}</td><td><span class="badge ${statusClass}">${escapeHtml(order.status)}</span></td><td>${order.start_time ? new Date(order.start_time).toLocaleString() : '-'}</td><td>${order.status === 'active' ? `<span class="pt-countdown ${ready ? 'is-ready' : ''}" data-order-countdown="${escapeHtml(order.end_time)}">${timer}</span>` : order.end_time ? new Date(order.end_time).toLocaleString() : '-'}</td><td>${order.status === 'active' ? `<button class="btn ${ready ? 'btn-success' : 'btn-secondary'} btn-sm" data-sell-order ${ready ? '' : 'disabled'} onclick="sellOrder('${String(order.id)}')">${ready ? 'Sell Now' : 'Wait'}</button>` : '-'}</td></tr>`;
    }).join('');
  } catch (error) {
    console.error(error);
    tbody.innerHTML = `<tr><td colspan="7" class="loading">${escapeHtml(error.message || 'Could not load orders')}</td></tr>`;
  }
}

async function sellOrder(orderId) {
  if (!confirm('Confirm Sell Now? Your investment and profit will be credited to your balance.')) return;
  try {
    const response = await apiRequest('/api/user/orders', { method: 'POST', body: JSON.stringify({ action: 'sell', order_id: String(orderId) }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Sell failed');
    showToast('Order completed and balance updated', 'success');
    await loadOrders();
  } catch (error) { showToast(error.message || 'Sell failed', 'error'); }
}
