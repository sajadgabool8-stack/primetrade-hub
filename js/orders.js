let orderRefreshInterval = null;
let orderTimerInterval = null;
let isSellingOrder = false;

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();

  const emailElement = document.getElementById('userEmail');
  const logoutButton = document.getElementById('logoutBtn');
  const tbody = document.getElementById('orderTableBody');

  if (emailElement) {
    emailElement.textContent = user.email || 'User';
  }

  if (logoutButton) {
    logoutButton.addEventListener('click', logout);
  }

  if (tbody) {
    tbody.addEventListener('click', (event) => {
      const button = event.target.closest('[data-sell-order]');

      if (!button || button.disabled) return;

      const orderId = button.getAttribute('data-order-id');

      if (orderId) {
        sellOrder(orderId, button);
      }
    });
  }

  await loadOrders();

  // Update countdown every second without reloading the page
  orderTimerInterval = setInterval(updateOrderTimers, 1000);

  // Refresh order status periodically from server
  orderRefreshInterval = setInterval(() => {
    if (!isSellingOrder) {
      loadOrders();
    }
  }, 30000);
});

async function loadOrders() {
  const tbody = document.getElementById('orderTableBody');

  if (!tbody) return;

  try {
    const response = await apiRequest('/api/user/orders');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not load orders');
    }

    const orders = data.orders || [];

    if (!orders.length) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="loading">No orders found</td></tr>';
      return;
    }

    tbody.innerHTML = orders.map((order) => {
      const orderId = String(order.id || '');
      const safeId = escapeHtml(orderId);
      const productName = escapeHtml(order.products?.name || '-');

      const amount = Number(order.amount || 0);
      const profit = Number(order.profit_amount || 0);

      const status = String(order.status || '').toLowerCase();

      const startTime = order.start_time
        ? new Date(order.start_time).toLocaleString()
        : '-';

      const endTime = order.end_time
        ? new Date(order.end_time).toLocaleString()
        : '-';

      let actionHtml = '-';

      if (status === 'active') {
        actionHtml = `
          <button
            type="button"
            class="btn btn-secondary order-sell-btn"
            data-sell-order="true"
            data-order-id="${safeId}"
            data-end-time="${escapeHtml(order.end_time || '')}"
            disabled
            style="min-width:150px;min-height:48px;font-size:15px;font-weight:800;"
          >
            Loading timer...
          </button>
        `;
      } else if (status === 'completed') {
        actionHtml = `
          <span class="badge badge-success">Sold</span>
        `;
      } else {
        actionHtml = `
          <span class="badge badge-warning">${escapeHtml(status)}</span>
        `;
      }

      return `
        <tr>
          <td>${productName}</td>
          <td>Rs ${amount.toFixed(2)}</td>
          <td>Rs ${profit.toFixed(2)}</td>
          <td>
            <span class="badge ${
              status === 'completed' ? 'badge-success' : 'badge-warning'
            }">
              ${escapeHtml(status)}
            </span>
          </td>
          <td>${escapeHtml(startTime)}</td>
          <td>${escapeHtml(endTime)}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    }).join('');

    updateOrderTimers();

  } catch (error) {
    console.error('LOAD ORDERS ERROR:', error);

    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="loading">
          ${escapeHtml(error.message || 'Could not load orders')}
        </td>
      </tr>
    `;
  }
}

function updateOrderTimers() {
  const buttons = document.querySelectorAll('[data-sell-order]');

  buttons.forEach((button) => {
    if (button.dataset.selling === 'true') return;

    const endTime = button.getAttribute('data-end-time');
    const endTimestamp = new Date(endTime).getTime();

    if (!endTime || !Number.isFinite(endTimestamp)) {
      button.disabled = true;
      button.textContent = 'Timer unavailable';
      button.className = 'btn btn-secondary order-sell-btn';
      return;
    }

    const remaining = Math.max(
      0,
      Math.ceil((endTimestamp - Date.now()) / 1000)
    );

    if (remaining > 0) {
      const hours = Math.floor(remaining / 3600);
      const minutes = Math.floor((remaining % 3600) / 60);
      const seconds = remaining % 60;

      const timerText =
        `${String(hours).padStart(2, '0')}:` +
        `${String(minutes).padStart(2, '0')}:` +
        `${String(seconds).padStart(2, '0')}`;

      button.disabled = true;
      button.textContent = `Wait ${timerText}`;
      button.className = 'btn btn-secondary order-sell-btn';

    } else {
      button.disabled = false;
      button.textContent = 'SELL NOW';
      button.className = 'btn btn-success order-sell-btn';
    }
  });
}

async function sellOrder(orderId, button) {
  if (isSellingOrder) return;

  isSellingOrder = true;

  if (button) {
    button.disabled = true;
    button.dataset.selling = 'true';
    button.textContent = 'Selling...';
  }

  try {
    const response = await apiRequest('/api/user/orders', {
      method: 'POST',
      body: JSON.stringify({
        action: 'sell',
        order_id: String(orderId)
      })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Order could not be sold');
    }

    if (typeof showToast === 'function') {
      showToast('Order sold successfully. Balance updated.', 'success');
    }

    await loadOrders();

  } catch (error) {
    console.error('SELL ORDER ERROR:', error);

    if (typeof showToast === 'function') {
      showToast(error.message || 'Sell failed', 'error');
    }

    await loadOrders();

  } finally {
    isSellingOrder = false;
  }
}