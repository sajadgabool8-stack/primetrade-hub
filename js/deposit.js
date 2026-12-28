document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadPaymentAccounts();
  document.getElementById('paymentMethod').addEventListener('change', showPaymentAccountInfo);

  document.getElementById('depositForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = document.getElementById('depositAmount').value;
    const selected = document.getElementById('paymentMethod').selectedOptions[0];
    const method = selected?.dataset.method || '';
    const payment_account_id = document.getElementById('paymentMethod').value;
    const txid = document.getElementById('transactionId').value;
    const msg = document.getElementById('message');
    const btn = document.getElementById('depositBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      const res = await apiRequest('/api/user/deposits', {
        method: 'POST',
        body: JSON.stringify({ amount, payment_account_id, payment_method: method, transaction_id: txid })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Request failed');
      msg.textContent = '✅ Deposit request submitted successfully!';
      msg.classList.add('alert-success');
      e.target.reset();
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Deposit Request';
    }
  });
});

let availablePaymentAccounts = [];
async function loadPaymentAccounts() {
  const select = document.getElementById('paymentMethod');
  try {
    const response = await apiRequest('/api/user/payment-accounts');
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Could not load payment accounts');
    availablePaymentAccounts = result.accounts || [];
    select.innerHTML = '<option value="">Select payment account</option>' + availablePaymentAccounts.map(account => `<option value="${account.id}" data-method="${escapeHtml(account.method)}">${escapeHtml(account.method)} · ${escapeHtml(account.account_title)}</option>`).join('');
    if (!availablePaymentAccounts.length) select.innerHTML = '<option value="">No payment accounts available</option>';
  } catch (error) {
    console.error(error);
    select.innerHTML = '<option value="">Payment methods unavailable</option>';
  }
}
function showPaymentAccountInfo() {
  const account = availablePaymentAccounts.find(item => String(item.id) === document.getElementById('paymentMethod').value);
  const target = document.getElementById('paymentAccountInfo');
  if (!target) return;
  if (!account) { target.textContent = ''; return; }
  const details = [account.account_title, account.account_number, account.mobile_number, account.bank_name, account.usdt_address, account.instructions].filter(Boolean);
  target.innerHTML = details.map(value => `<div>${escapeHtml(value)}</div>`).join('');
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
