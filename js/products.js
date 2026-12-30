document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadProducts();
});

let productOrderState = { activeOrder: null, completedToday: 0, remainingToday: 5 };
const money = value => `Rs ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;

async function loadProducts() {
  const container = document.getElementById('productList');
  try {
    const [productsRes, ordersRes] = await Promise.all([
      apiRequest('/api/user/products'),
      apiRequest('/api/user/orders')
    ]);
    const productsData = await productsRes.json();
    const ordersData = await ordersRes.json();
    if (!productsRes.ok || !productsData.success) throw new Error(productsData.error || 'Could not load products');
    if (!ordersRes.ok || !ordersData.success) throw new Error(ordersData.error || 'Could not load order status');

    const stats = ordersData.stats || {};
    productOrderState = {
      activeOrder: stats.active_order || null,
      completedToday: Number(stats.completed_today || 0),
      remainingToday: Number(stats.remaining_today ?? 5)
    };
    renderProductNotice();

    const products = productsData.products || [];
    if (!products.length) { container.innerHTML = '<div class="loading">No products available</div>'; return; }
    container.innerHTML = products.map(p => {
      const price = Number(p.price || 0);
      const percent = Number(p.profit_percent || 0);
      const profit = Math.round(price * percent) / 100;
      const total = price + profit;
      const hours = Number(p.duration_minutes || 0) / 60;
      const duration = hours >= 24 ? `${(hours / 24).toLocaleString('en-PK', { maximumFractionDigits: 1 })} Days` : `${hours.toLocaleString('en-PK', { maximumFractionDigits: 1 })} Hours`;
      const blocked = Boolean(productOrderState.activeOrder) || productOrderState.remainingToday <= 0;
      return `
        <article class="product-card pt-product-card">
          <div class="pt-product-art-wrap">
            <img src="${escapeHtml(safeImageUrl(p.image_url))}" alt="${escapeHtml(p.name)}" class="product-image pt-product-image" loading="lazy" />
            <span class="pt-product-duration">◷ ${duration}</span>
          </div>
          <div class="product-body pt-product-body">
            <div class="pt-product-heading"><h3 class="product-title">${escapeHtml(p.name)}</h3><span class="pt-product-tag">Investment Plan</span></div>
            ${p.description ? `<p class="pt-product-description">${escapeHtml(p.description)}</p>` : ''}
            <div class="pt-product-investment"><span>Investment Amount</span><strong>${money(price)}</strong></div>
            <div class="pt-product-metrics">
              <div><span>Profit Percentage</span><strong>${percent.toLocaleString('en-PK')}%</strong></div>
              <div><span>Profit Amount</span><strong class="pt-profit-value">${money(profit)}</strong></div>
              <div><span>Duration</span><strong>${duration}</strong></div>
            </div>
            <div class="pt-product-total"><span>Total Received on Sell</span><strong>${money(total)}</strong></div>
            <button class="btn btn-block pt-invest-button" onclick="buyProduct('${String(p.id)}', this)" ${blocked ? 'disabled' : ''}>${productOrderState.activeOrder ? 'Complete Active Order First' : productOrderState.remainingToday <= 0 ? 'Daily Limit Reached' : 'Invest Now'}</button>
          </div>
        </article>`;
    }).join('');
  } catch (err) {
    console.error(err);
    container.innerHTML = `<div class="loading">${escapeHtml(err.message || 'Failed to load products')}</div>`;
  }
}

function renderProductNotice() {
  let notice = document.getElementById('productOrderNotice');
  if (!notice) {
    notice = document.createElement('section');
    notice.id = 'productOrderNotice';
    notice.className = 'pt-order-limit-notice';
    document.getElementById('productList').before(notice);
  }
  const active = productOrderState.activeOrder;
  notice.innerHTML = `
    <div><span class="pt-notice-label">DAILY ORDER LIMIT</span><strong>${productOrderState.completedToday} / 5 completed</strong><small>${productOrderState.remainingToday} order${productOrderState.remainingToday === 1 ? '' : 's'} remaining today</small></div>
    <div class="pt-notice-state">${active ? '<b>One active order</b><small>Sell or complete your current order before investing again.</small>' : productOrderState.remainingToday > 0 ? '<b>You can invest</b><small>One active order is allowed at a time.</small>' : '<b>Daily limit reached</b><small>Your limit resets at Pakistan midnight.</small>'}</div>`;
}

function showInvestConfirm(productId, button) {
  const card = button.closest('.product-card');
  const name = card.querySelector('.product-title').textContent;
  const rows = [...card.querySelectorAll('.pt-product-investment, .pt-product-metrics > div, .pt-product-total')];
  const details = rows.map(row => {
    const label = row.querySelector('span')?.textContent || '';
    const value = row.querySelector('strong')?.textContent || '';
    return `<div class="pt-confirm-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  }).join('');
  const modal = document.createElement('div');
  modal.className = 'pt-confirm-overlay';
  modal.innerHTML = `<div class="pt-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="ptConfirmTitle"><button class="pt-confirm-close" type="button" aria-label="Close">×</button><span class="pt-confirm-kicker">INVESTMENT CONFIRMATION</span><h2 id="ptConfirmTitle">Confirm your investment</h2><p>${escapeHtml(name)}</p><div class="pt-confirm-details">${details}</div><div class="pt-confirm-warning">Your investment amount will be deducted from your available balance.</div><div class="pt-confirm-actions"><button type="button" class="btn btn-secondary pt-cancel-confirm">Cancel</button><button type="button" class="btn pt-approve-confirm">Confirm & Invest</button></div></div>`;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('.pt-confirm-close').addEventListener('click', close);
  modal.querySelector('.pt-cancel-confirm').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  modal.querySelector('.pt-approve-confirm').addEventListener('click', async () => {
    close();
    await submitProductOrder(productId, button);
  });
}

async function buyProduct(productId, button) {
  if (!productId || button?.disabled) return;
  if (productOrderState.activeOrder) { showToast('Complete your active order before buying another product', 'error'); return; }
  if (productOrderState.remainingToday <= 0) { showToast('You have completed your 5 orders for today', 'error'); return; }
  showInvestConfirm(productId, button);
}

async function submitProductOrder(productId, button) {
  try {
    button.disabled = true;
    button.textContent = 'Processing...';
    const res = await apiRequest('/api/user/orders', { method: 'POST', body: JSON.stringify({ product_id: String(productId) }) });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Purchase failed');
    showToast('Investment created successfully', 'success');
    window.location.href = '/orders.html';
  } catch (err) {
    showToast(err.message || 'Purchase failed', 'error');
    button.disabled = false;
    button.textContent = 'Invest Now';
    await loadProducts();
  }
}
