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
    tbody.innerHTML = (result.accounts || []).map(account => `<tr><td>${escapeHtml(account.method)}</td><td>${escapeHtml(account.account_title)}</td><td>${escapeHtml(account.account_number || account.usdt_address || '—')}</td><td><span class="badge ${account.is_active ? 'badge-success' : 'badge-danger'}">${account.is_active ? 'Active' : 'Inactive'}</span></td></tr>`).join('') || '<tr><td colspan="4" class="loading">No payment accounts configured</td></tr>';
  } catch (error) { tbody.innerHTML = `<tr><td colspan="4" class="loading">${escapeHtml(error.message)}</td></tr>`; }
}
async function savePaymentAccount(event) {
  event.preventDefault();
  const button = document.getElementById('paymentBtn');
  const message = document.getElementById('message');
  button.disabled = true; button.textContent = 'Saving…'; message.textContent = ''; message.className = 'alert';
  try {
    const payload = { method: document.getElementById('method').value, account_title: document.getElementById('accountTitle').value.trim(), account_number: document.getElementById('accountNumber').value.trim(), bank_name: document.getElementById('bankName').value.trim(), instructions: document.getElementById('instructions').value.trim(), is_active: true };
    const response = await adminRequest('/api/admin/payment-accounts', { method: 'POST', body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Could not save account');
    message.textContent = 'Payment account saved.'; message.classList.add('alert-success'); event.target.reset(); await loadPaymentAccounts();
  } catch (error) { message.textContent = error.message; message.classList.add('alert-error'); }
  finally { button.disabled = false; button.textContent = 'Save account'; }
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
