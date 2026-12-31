document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;

  const email = document.getElementById('adminEmail');
  if (email) email.textContent = getUser().email || 'Admin';

  document.getElementById('logoutBtn')?.addEventListener('click', logout);

  await loadAdminProducts();

  const form = document.getElementById('addProductForm');

  form?.addEventListener('submit', async event => {
    event.preventDefault();

    const name = document.getElementById('pName').value.trim();
    const price = Number(document.getElementById('pPrice').value);
    const profit = Number(document.getElementById('pProfit').value);
    const duration = Number(document.getElementById('pDuration').value);
    const image_url = document.getElementById('pImage').value.trim();
    const description = document.getElementById('pDesc').value.trim();

    const msg = document.getElementById('productMessage');
    const btn = document.getElementById('addProductBtn');
    const editId = form.dataset.editId || null;

    msg.textContent = '';
    msg.className = 'alert';

    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      const res = await adminRequest('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          id: editId || undefined,
          name,
          price,
          profit_percent: profit,
          duration_minutes: duration * 60,
          image_url,
          description
        })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not save product');
      }

      msg.textContent = editId
        ? 'Product updated successfully.'
        : 'Product added successfully.';

      msg.classList.add('alert-success');

      form.reset();
      delete form.dataset.editId;
      btn.textContent = 'Add Product';

      await loadAdminProducts();

    } catch (error) {
      msg.textContent = error.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = form.dataset.editId
        ? 'Update Product'
        : 'Add Product';
    }
  });
});

async function loadAdminProducts() {
  const tbody = document.getElementById('productTableBody');

  if (!tbody) return;

  try {
    tbody.innerHTML =
      '<tr><td colspan="5">Loading products...</td></tr>';

    const res = await adminRequest('/api/admin/products');
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not load products');
    }

    const products = data.products || [];

    if (!products.length) {
      tbody.innerHTML =
        '<tr><td colspan="5">No products found.</td></tr>';
      return;
    }

    tbody.innerHTML = products.map(product => {
      const active = product.is_active === true;

      return `
        <tr>
          <td>${escapeHtml(product.name || '-')}</td>
          <td>Rs ${Number(product.price || 0).toLocaleString()}</td>
          <td>${Number(product.profit_percent || 0)}%</td>
          <td>${Math.ceil(Number(product.duration_minutes || 0) / 60)}h</td>
          <td>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <span class="badge ${active ? 'badge-success' : 'badge-error'}">
                ${active ? 'Active' : 'Inactive'}
              </span>

              <button class="btn btn-secondary"
                type="button"
                data-product-edit="${escapeHtml(product.id)}">
                Edit
              </button>

              <button class="btn ${active ? 'btn-danger' : 'btn-secondary'}"
                type="button"
                data-product-toggle="${escapeHtml(product.id)}"
                data-active="${active}">
                ${active ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

  } catch (error) {
    console.error('Product loading error:', error);

    tbody.innerHTML =
      `<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;
  }
}

document.addEventListener('click', async event => {
  const editButton = event.target.closest('[data-product-edit]');
  const toggleButton = event.target.closest('[data-product-toggle]');

  if (editButton) {
    await editProduct(editButton.dataset.productEdit);
  }

  if (toggleButton) {
    const id = toggleButton.dataset.productToggle;
    const currentlyActive = toggleButton.dataset.active === 'true';
    await toggleProduct(id, !currentlyActive);
  }
});

async function toggleProduct(id, newStatus) {
  const actionText = newStatus ? 'activate' : 'deactivate';

  if (!confirm(`Are you sure you want to ${actionText} this product?`)) {
    return;
  }

  try {
    const res = await adminRequest('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        id,
        action: 'toggle',
        is_active: newStatus
      })
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not update product status');
    }

    showToast(
      newStatus ? 'Product activated successfully.' :
        'Product deactivated successfully.',
      'success'
    );

    await loadAdminProducts();

  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function editProduct(id) {
  try {
    const response = await adminRequest('/api/admin/products');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not load products');
    }

    const product = (data.products || []).find(
      item => String(item.id) === String(id)
    );

    if (!product) throw new Error('Product not found');

    const form = document.getElementById('addProductForm');

    form.dataset.editId = product.id;

    document.getElementById('pName').value = product.name || '';
    document.getElementById('pPrice').value = product.price || '';
    document.getElementById('pProfit').value = product.profit_percent || 0;

    document.getElementById('pDuration').value = Math.max(
      1,
      Math.ceil(Number(product.duration_minutes || 60) / 60)
    );

    document.getElementById('pImage').value = product.image_url || '';
    document.getElementById('pDesc').value = product.description || '';

    document.getElementById('addProductBtn').textContent = 'Update Product';

    form.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });

  } catch (error) {
    showToast(error.message, 'error');
  }
}