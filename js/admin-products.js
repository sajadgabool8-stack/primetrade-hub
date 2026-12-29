document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadAdminProducts();

  document.getElementById('addProductForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('pName').value.trim();
    const price = parseFloat(document.getElementById('pPrice').value);
    const profit = parseFloat(document.getElementById('pProfit').value);
    const duration = parseInt(document.getElementById('pDuration').value);
    const image_url = document.getElementById('pImage').value.trim();
    const description = document.getElementById('pDesc').value.trim();
    const msg = document.getElementById('productMessage');
    const btn = document.getElementById('addProductBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Adding...';

    try {
      const res = await adminRequest('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({ name, price, profit_percent: profit, duration_minutes: duration * 60, image_url, description })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to add product');
      msg.textContent = '✅ Product added successfully!';
      msg.classList.add('alert-success');
      e.target.reset();
      await loadAdminProducts();
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Add Product';
    }
  });
});

async function loadAdminProducts() {
  const tbody = document.getElementById('productTableBody');
  try {
    const res = await adminRequest('/api/admin/products');
    const data = await res.json();
    if (!data.success || !data.products || data.products.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="loading">No products found</td></tr>';
      return;
    }
    tbody.innerHTML = data.products.map(p => `
      <tr>
        <td>${escapeHtml(p.name || '-')}</td>
        <td>Rs ${p.price || 0}</td>
        <td>${p.profit_percent || 0}%</td>
        <td>${Math.ceil((p.duration_minutes || 0) / 60) || 0}h</td>
        <td><button class="btn btn-danger" onclick="deleteProduct(${p.id})">Delete</button></td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5" class="loading">Failed to load products</td></tr>';
  }
}

async function deleteProduct(id) {
  if (!confirm('❌ Delete this product?')) return;
  try {
    const res = await adminRequest('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({ id, action: 'delete' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    await loadAdminProducts();
  } catch (e) {
    showToast(e.message,'error');
  }
}