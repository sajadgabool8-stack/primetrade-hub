document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('paymentForm').addEventListener('submit', savePaymentAccount);
  await loadPaymentAccounts();
});
async function loadPaymentAccounts() {
  const tbody = document.getElementById('paymentAccountsBody');
  try {
    const response = await adminRequest('/api/admin/payment-accounts');
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Could not load accounts');
    tbody.innerHTML = (result.accounts || []).map(account => `<tr><td>${escapeHtml(account.method)}</td><td>${escapeHtml(account.account_title)}</td><td>${escapeHtml(account.account_number || account.usdt_address || '—')}</td><td>${Number(account.daily_limit||0)>0?'Rs '+Number(account.daily_limit).toLocaleString():'Unlimited'}</td><td>Rs ${Number(account.used_today||0).toLocaleString()}</td><td>${escapeHtml(account.available_from||'Any')} – ${escapeHtml(account.available_until||'time')}</td><td><span class="badge ${account.is_active ? 'badge-success' : 'badge-danger'}">${account.is_active ? 'Active' : 'Inactive'}</span> <button class="btn btn-secondary btn-sm" onclick="toggleAccount(${account.id},${!account.is_active})">${account.is_active?'Deactivate':'Activate'}</button> <button class="btn btn-secondary btn-sm" onclick="editAccount(${account.id})">Edit</button> <button class="btn btn-secondary btn-sm" onclick="resetAccountLimit(${account.id})">Reset limit</button></td></tr>`).join('') || '<tr><td colspan="7" class="loading">No payment accounts configured</td></tr>';
  } catch (error) { tbody.innerHTML = `<tr><td colspan="7" class="loading">${escapeHtml(error.message)}</td></tr>`; }
}
async function savePaymentAccount(event) {
  event.preventDefault();
  const button = document.getElementById('paymentBtn');
  const message = document.getElementById('message');
  button.disabled = true; button.textContent = 'Saving…'; message.textContent = ''; message.className = 'alert';
  try {
    const payload = { id: document.getElementById('paymentForm').dataset.editId || undefined, method: document.getElementById('method').value, account_title: document.getElementById('accountTitle').value.trim(), account_number: document.getElementById('accountNumber').value.trim(), bank_name: document.getElementById('bankName').value.trim(), iban: document.getElementById('iban').value.trim(), qr_code: document.getElementById('qrCode').value.trim(), bonus_percent: Number(document.getElementById('bonusPercent').value||0), mobile_number: document.getElementById('mobileNumber').value.trim(), network: document.getElementById('network').value.trim(), usdt_address: document.getElementById('usdtAddress').value.trim(), instructions: document.getElementById('instructions').value.trim(), daily_limit: Number(document.getElementById('dailyLimit').value||0), available_from: document.getElementById('availableFrom').value||null, available_until: document.getElementById('availableUntil').value||null, is_active: document.getElementById('paymentForm').dataset.editId ? document.getElementById('paymentForm').dataset.editActive === 'true' : true };
    const response = await adminRequest('/api/admin/payment-accounts', { method: 'POST', body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Could not save account');
    message.textContent = 'Payment account saved.'; showToast('Payment account saved','success'); message.classList.add('alert-success'); event.target.reset(); delete document.getElementById('paymentForm').dataset.editId; await loadPaymentAccounts();
  } catch (error) { message.textContent = error.message; showToast(error.message,'error'); message.classList.add('alert-error'); }
  finally { button.disabled = false; button.textContent = 'Save account'; }
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function editAccount(id){try{const r=await adminRequest('/api/admin/payment-accounts');const d=await r.json();const a=(d.accounts||[]).find(x=>Number(x.id)===Number(id));if(!a)throw new Error('Account not found');const f=document.getElementById('paymentForm');f.dataset.editId=a.id;f.dataset.editActive=String(a.is_active);document.getElementById('method').value=a.method;document.getElementById('accountTitle').value=a.account_title||'';document.getElementById('accountNumber').value=a.account_number||a.usdt_address||'';document.getElementById('bankName').value=a.bank_name||'';document.getElementById('iban').value=a.iban||'';document.getElementById('qrCode').value=a.qr_code||'';document.getElementById('bonusPercent').value=a.bonus_percent||0;document.getElementById('mobileNumber').value=a.mobile_number||'';document.getElementById('network').value=a.network||'';document.getElementById('usdtAddress').value=a.usdt_address||'';document.getElementById('instructions').value=a.instructions||'';document.getElementById('dailyLimit').value=a.daily_limit||0;document.getElementById('availableFrom').value=a.available_from||'';document.getElementById('availableUntil').value=a.available_until||'';document.getElementById('paymentBtn').textContent='Update account';f.scrollIntoView({behavior:'smooth'});}catch(e){showToast(e.message,'error');}}
async function toggleAccount(id,active){try{const r=await adminRequest('/api/admin/payment-accounts');const d=await r.json();const a=(d.accounts||[]).find(x=>Number(x.id)===Number(id));const payload={...a,is_active:active};const save=await adminRequest('/api/admin/payment-accounts',{method:'POST',body:JSON.stringify(payload)});const out=await save.json();if(!save.ok||!out.success)throw new Error(out.error||'Could not update account');showToast('Payment account updated','success');await loadPaymentAccounts();}catch(e){showToast(e.message,'error');}}

async function resetAccountLimit(id){try{const r=await adminRequest('/api/admin/payment-accounts',{method:'POST',body:JSON.stringify({action:'reset_limit',id})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Could not reset limit');showToast('Daily limit reset','success');await loadPaymentAccounts();}catch(e){showToast(e.message,'error');}}
