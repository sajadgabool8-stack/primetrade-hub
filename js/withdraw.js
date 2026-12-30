document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();
  const amountInput = document.getElementById('withdrawAmount');
  const methodInput = document.getElementById('withdrawMethod');
  const titleInput = document.getElementById('accountTitle');
  const accountInput = document.getElementById('accountNumber');
  const form = document.getElementById('withdrawForm');
  const button = document.getElementById('withdrawBtn');
  const message = document.getElementById('message');
  const historyBody = document.getElementById('withdrawHistory');

  let taxPercent = 0;
  let minWithdrawal = 0;
  let withdrawalsEnabled = true;

  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn')?.addEventListener('click', logout);

  const money = value => 'Rs ' + Number(value || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);

  function showMessage(text, success = false) {
    message.textContent = text;
    message.className = 'alert ' + (success ? 'alert-success' : 'alert-error');
  }

  function preview() {
    const amount = Math.max(0, Number(amountInput.value) || 0);
    const fee = Math.round(amount * taxPercent) / 100;

    document.getElementById('previewAmount').textContent = money(amount);
    document.getElementById('previewFee').textContent = money(fee);
    document.getElementById('previewNet').textContent = money(Math.max(0, amount - fee));
    document.getElementById('feePercent').textContent = taxPercent;
  }

  async function loadData() {
    const response = await apiRequest('/api/user/withdrawals');
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load withdrawal details');
    }

    taxPercent = Math.max(0, Number(result.tax_percent) || 0);
    minWithdrawal = Math.max(0, Number(result.min_withdrawal) || 0);
    withdrawalsEnabled = result.is_withdrawal_enabled !== false;

    amountInput.min = String(minWithdrawal || 500);

    document.getElementById('withdrawTaxPreview').textContent =
      `Withdrawal fee: ${taxPercent}% | Minimum withdrawal: ${money(minWithdrawal)}`;

    button.disabled = !withdrawalsEnabled;

    renderHistory(result.withdrawals || []);
    preview();
  }

  function renderHistory(items) {
    if (!items.length) {
      historyBody.innerHTML = '<tr><td colspan="8">No withdrawal history found.</td></tr>';
      return;
    }

    historyBody.innerHTML = items.map(item => {
      let title = '-';
      let account = '-';

      try {
        const details = typeof item.account_details === 'string'
          ? JSON.parse(item.account_details)
          : item.account_details || {};

        title = details.account_holder_name || '-';
        account = details.account_details || '-';
      } catch (_) {
        account = item.account_details || '-';
      }

      return `<tr>
        <td>${money(item.amount)}</td>
        <td>${money(item.tax_amount)}</td>
        <td>${money(item.net_amount)}</td>
        <td>${escapeHtml(item.payment_method || '-')}</td>
        <td>${escapeHtml(title)}</td>
        <td>${escapeHtml(account)}</td>
        <td><span class="badge">${escapeHtml(item.status || 'pending')}</span></td>
        <td>${item.created_at ? escapeHtml(new Date(item.created_at).toLocaleString()) : '-'}</td>
      </tr>`;
    }).join('');
  }

  amountInput.addEventListener('input', preview);

  form.addEventListener('submit', async event => {
    event.preventDefault();

    if (!withdrawalsEnabled) {
      return showMessage('Withdrawals are currently disabled.');
    }

    const amount = Number(amountInput.value);
    const paymentMethod = methodInput.value.trim();
    const accountHolderName = titleInput.value.trim();
    const accountDetails = accountInput.value.trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      return showMessage('Enter a valid withdrawal amount.');
    }

    if (amount < minWithdrawal) {
      return showMessage(`Minimum withdrawal is ${money(minWithdrawal)}.`);
    }

    if (!paymentMethod || !accountHolderName || !accountDetails) {
      return showMessage('Complete all payment and account details.');
    }

    const fee = Math.round(amount * taxPercent) / 100;
    const net = amount - fee;

    if (net <= 0) {
      return showMessage('Withdrawal amount must exceed the withdrawal fee.');
    }

    if (!confirm(
      `Withdrawal Amount: ${money(amount)}\n` +
      `Withdrawal Fee (${taxPercent}%): ${money(fee)}\n` +
      `You Will Receive: ${money(net)}\n\n` +
      `Account Title: ${accountHolderName}\n` +
      `Account Number: ${accountDetails}\n\nConfirm withdrawal?`
    )) return;

    button.disabled = true;
    button.textContent = 'Submitting...';

    try {
      const response = await apiRequest('/api/user/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          payment_method: paymentMethod,
          account_holder_name: accountHolderName,
          account_details: accountDetails
        })
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Withdrawal request failed');
      }

      showMessage('Withdrawal request submitted successfully!', true);
      if (typeof showToast === 'function') {
        showToast('Withdrawal request submitted', 'success');
      }

      form.reset();
      preview();
      await loadData();

    } catch (error) {
      showMessage(error.message || 'Withdrawal request failed');

      if (typeof showToast === 'function') {
        showToast(error.message, 'error');
      }
    } finally {
      button.disabled = !withdrawalsEnabled;
      button.textContent = 'Submit Withdrawal Request';
    }
  });

  try {
    await loadData();
  } catch (error) {
    document.getElementById('withdrawTaxPreview').textContent = error.message;
    historyBody.innerHTML =
      `<tr><td colspan="8">${escapeHtml(error.message)}</td></tr>`;
  }
});