document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadAdminOrders();
});

async function loadAdminOrders() {
  const tbody = document.getElementById('orderTableBody');
  try {
    const res = await adminRequest('/api/admin/orders');
    const data = await res.json();
    if (!data.success || !data.orders || data.orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="loading">No orders found</td></tr>';
      return;
    }
    tbody.innerHTML = data.orders.map(o => {
      let badgeClass = 'badge-info';
      if (o.status === 'completed') badgeClass = 'badge-success';
      if (o.status === 'waiting') badgeClass = 'badge-warning';
      if (o.status === 'cancelled') badgeClass = 'badge-danger';
      return `
        <tr>
          <td>${escapeHtml(o.profiles?.email || '-')}</td>
          <td>${escapeHtml(o.products?.name || '-')}</td>
          <td>Rs ${o.amount || 0}</td>
          <td>Rs ${o.profit_amount || 0}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(o.status)}</span></td>
          <td>${o.created_at ? new Date(o.created_at).toLocaleString() : '-'}</td>
          <td>${o.status==='active'||o.status==='pending'?`<button class="btn btn-secondary btn-sm" type="button" data-order-edit="${escapeHtml(o.id)}" data-profit="${Number(o.profit_amount||0)}" data-total="${Number(o.total_return||0)}">Edit</button> <button class="btn btn-success btn-sm" type="button" data-order-status="completed" data-order-id="${escapeHtml(o.id)}">Complete</button> <button class="btn btn-danger btn-sm" type="button" data-order-status="cancelled" data-order-id="${escapeHtml(o.id)}">Cancel</button>`:'—'}</td>
        </tr>
      `;
    }).join('');
    tbody.querySelectorAll('[data-order-edit]').forEach(b => b.addEventListener('click', () => editOrder(b.dataset.orderEdit, Number(b.dataset.profit), Number(b.dataset.total))));
    tbody.querySelectorAll('[data-order-status]').forEach(b => b.addEventListener('click', () => setOrderStatus(b.dataset.orderId, b.dataset.orderStatus)));
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="7" class="loading">Failed to load orders</td></tr>';
  }
}
async function setOrderStatus(id,status){const promptText=status==='completed'?'Confirm this order is eligible for settlement?':'Cancel this order and refund its reserved amount if applicable?';if(!confirm(promptText))return;try{const r=await adminRequest('/api/admin/orders',{method:'POST',body:JSON.stringify({id,status})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Order update failed');showToast('Order updated','success');await loadAdminOrders();}catch(e){showToast(e.message,'error');}}

async function editOrder(id,profit,total){const nextProfit=prompt('Set order profit amount (Rs):',String(profit));if(nextProfit===null)return;const nextTotal=prompt('Set total return amount (Rs):',String(total));if(nextTotal===null)return;try{const r=await adminRequest('/api/admin/orders',{method:'POST',body:JSON.stringify({action:'edit',id,profit_amount:Number(nextProfit),total_return:Number(nextTotal)})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Order edit failed');showToast('Order updated','success');await loadAdminOrders();}catch(e){showToast(e.message,'error');}}
