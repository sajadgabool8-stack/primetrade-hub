document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('withdrawForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = document.getElementById('withdrawAmount').value;
    const method = document.getElementById('withdrawMethod').value;
    const account = document.getElementById('accountNumber').value;
    const msg = document.getElementById('message');
    const btn = document.getElementById('withdrawBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      const res = await apiRequest('/api/user/withdrawals', {
        method: 'POST',
        body: JSON.stringify({ amount, payment_method: method, account_details: account })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Request failed');
      msg.textContent = '✅ Withdraw request submitted successfully!';
      msg.classList.add('alert-success');
      e.target.reset();
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Withdraw Request';
    }
  });
});