document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();

  document.getElementById('userEmail').textContent =
    user.email || 'User';

  document.getElementById('logoutBtn').addEventListener('click', logout);

  await loadProducts();
});

async function loadProducts() {
  const container = document.getElementById('productList');

  try {
    const res = await apiRequest('/api/user/products');
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not load products');
    }

    if (!data.products || data.products.length === 0) {
      container.innerHTML =
        '<div class="loading">No products available</div>';
      return;
    }

    container.innerHTML = data.products.map(p => `
      <div class="product-card">
        <img
          src="${escapeHtml(safeImageUrl(p.image_url))}"
          alt="${escapeHtml(p.name)}"
          class="product-image"
        />

        <div class="product-body">
          <h3 class="product-title">
            ${escapeHtml(p.name)}
          </h3>

          <div class="product-meta">
            <span class="duration-chip">
              ◷ ${Math.ceil((p.duration_minutes || 0) / 60)} Hours
            </span>

            <span class="profit-chip">
              ↗ ${Number(p.profit_percent || 0)}% Profit
            </span>
          </div>

          <div class="product-price">
            Rs ${Number(p.price || 0).toLocaleString()}
          </div>

          <button
            class="btn btn-block"
            onclick="buyProduct('${escapeHtml(p.id)}', this)"
          >
            Buy Now
          </button>
        </div>
      </div>
    `).join('');

  } catch (err) {
    console.error(err);
    container.innerHTML = `
      <div class="loading">
        ${escapeHtml(err.message || 'Failed to load products')}
      </div>
    `;
  }
}

async function buyProduct(productId, button) {
  if (!productId) {
    showToast('Invalid product ID', 'error');
    return;
  }

  if (button?.disabled) return;

  if (!confirm('Are you sure you want to buy this product?')) {
    return;
  }

  try {
    if (button) {
      button.disabled = true;
      button.textContent = 'Processing...';
    }

    const res = await apiRequest('/api/user/orders', {
      method: 'POST',
      body: JSON.stringify({
        product_id: String(productId)
      })
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Purchase failed');
    }

    showToast('Product purchased successfully', 'success');

    window.location.href = '/orders.html';

  } catch (err) {
    showToast(err.message || 'Purchase failed', 'error');

    if (button) {
      button.disabled = false;
      button.textContent = 'Buy Now';
    }
  }
}