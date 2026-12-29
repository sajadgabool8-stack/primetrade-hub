document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadProducts();
});

async function loadProducts() {
  const container = document.getElementById('productList');
  try {
    const res = await apiRequest('/api/user/products');
    const data = await res.json();
    if (!data.success || !data.products || data.products.length === 0) {
      container.innerHTML = '<div class="loading">No products available</div>';
      return;
    }
    container.innerHTML = data.products.map(p => `
      <div class="product-card">
        <img src="${escapeHtml(safeImageUrl(p.image_url))}" alt="${escapeHtml(p.name)}" class="product-image" />
        <div class="product-body">
          <h3 class="product-title">${escapeHtml(p.name)}</h3>
          <div class="product-meta"><span class="duration-chip">◷ ${Math.ceil((p.duration_minutes || 0) / 60)} Hours</span><span class="profit-chip">↗ ${Number(p.profit_percent||0)}% Profit</span></div>
          <div class="product-price">Rs ${Number(p.price||0).toLocaleString()}</div>
          <button class="btn btn-block" onclick="buyProduct(${p.id})">Buy Now</button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error(err);
    container.innerHTML = '<div class="loading">Failed to load products</div>';
  }
}

async function buyProduct(productId) {
  if (!confirm('Are you sure you want to buy this product?')) return;
  try {
    const res = await apiRequest('/api/user/orders', {
      method: 'POST',
      body: JSON.stringify({ product_id: productId })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Purchase failed');
    showToast('Product purchased successfully','success');
    window.location.href = '/orders.html';
  } catch (err) {
    showToast(err.message,'error');
  }
}