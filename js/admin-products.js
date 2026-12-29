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
        body: JSON.stringify({ id: document.getElementById('addProductForm').dataset.editId || undefined, name, price, profit_percent: profit, duration_minutes: duration * 60, image_url, description })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to add product');
      msg.textContent = document.getElementById('addProductForm').dataset.editId ? 'Product updated successfully.' : 'Product added successfully!';
      msg.classList.add('alert-success');
      e.target.reset(); delete e.target.dataset.editId; document.getElementById('addProductBtn').textContent='Save package';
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
        <td><button class="btn btn-secondary" type="button" data-product-edit="${escapeHtml(p.id)}">Edit</button> <button class="btn btn-danger" type="button" data-product-deactivate="${escapeHtml(p.id)}">Deactivate</button></td>
      </tr>
    `).join('');
    tbody.querySelectorAll('[data-product-edit]').forEach(b => b.addEventListener('click', () => editProduct(b.dataset.productEdit)));
    tbody.querySelectorAll('[data-product-deactivate]').forEach(b => b.addEventListener('click', () => deleteProduct(b.dataset.productDeactivate)));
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
async function editProduct(id){try{const r=await adminRequest('/api/admin/products');const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Could not load products');const p=(d.products||[]).find(x=>String(x.id)===String(id));if(!p)throw new Error('Product not found');const f=document.getElementById('addProductForm');f.dataset.editId=p.id;document.getElementById('pName').value=p.name||'';document.getElementById('pPrice').value=p.price||'';document.getElementById('pProfit').value=p.profit_percent||0;document.getElementById('pDuration').value=Math.max(1,Math.ceil(Number(p.duration_minutes||60)/60));document.getElementById('pImage').value=p.image_url||'';document.getElementById('pDesc').value=p.description||'';document.getElementById('addProductBtn').textContent='Update Product';f.scrollIntoView({behavior:'smooth'});}catch(e){showToast(e.message,'error');}}
