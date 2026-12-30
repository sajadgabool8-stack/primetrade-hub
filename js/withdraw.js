document.addEventListener('DOMContentLoaded', async () => {
  if (typeof requireAuth === 'function' && !requireAuth()) return;

  const amountInput = document.getElementById('withdrawAmount');
  const methodInput = document.getElementById('withdrawMethod');
  const titleInput = document.getElementById('accountTitle');
  const accountInput = document.getElementById('accountNumber');
  const form = document.getElementById('withdrawForm');
  const button = document.getElementById('withdrawBtn');
  const message = document.getElementById('message');
  const historyBody = document.getElementById('withdrawHistory');

  const previewAmount = document.getElementById('previewAmount');
  const previewFee = document.getElementById('previewFee');
  const previewNet = document.getElementById('previewNet');
  const feePercentLabel = document.getElementById('feePercent');
  const feeNotice = document.getElementById('withdrawTaxPreview');

  const money = value => 'Rs ' + Number(value || 0).toLocaleString(
    'en-PK',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );

  let taxPercent = 0;
  let minWithdrawal = 0;
  let withdrawalsEnabled = true;

  const showMessage = (text, success = false) => {
    if (!message) return;
    message.textContent = text;
    message.style.display = 'block';
    message.style.color = success ? '#16a34a' : '#ef4444';
  };

  const escapeHTML = value => String(value ?? '').replace(
    /[&<>"']/g,
    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]
  );

  const preview = () => {
    const amount = Math.max(0, Number(amountInput?.value) || 0);
    const fee = Math.round(amount * taxPercent) / 100;
    const net = Math.max(0, amount - fee);

    if (previewAmount) previewAmount.textContent = money(amount);
    if (previewFee) previewFee.textContent = money(fee);
    if (previewNet) previewNet.textContent = money(net);
    if (feePercentLabel) feePercentLabel.textContent = taxPercent;
  };

  const apiRequest = async (url, options = {}) => {
    const response = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(result.error || 'Request failed. Please try again.');
    }

    return result;
  };

  const loadHistory = withdrawals => {
    if (!historyBody) return;

    if (!withdrawals.length) {
      historyBody.innerHTML =
        '<tr><td colspan="8">No withdrawal history found.</td></tr>';
      return;
    }

    historyBody.innerHTML = withdrawals.map(item => {
      let accountTitle = '';
      let accountNumber = '';

      try {
        const details = typeof item.account_details === 'string'
          ? JSON.parse(item.account_details)
          : (item.account_details || {});

        accountTitle = details.account_holder_name || '';
        accountNumber = details.account_details || '';
      } catch (_) {
        accountNumber = item.account_details || '';
      }

      const status = String(item.status || 'pending');
      const statusColor = status === 'approved' || status === 'paid'
        ? '#16a34a'
        : status === 'rejected'
          ? '#ef4444'
          : '#d69e00';

      return `
        <tr>
          <td>${money(item.amount)}</td>
          <td>${money(item.tax_amount)}</td>
          <td>${money(item.net_amount)}</td>
          <td>${escapeHTML(item.payment_method || '-')}</td>
          <td>${escapeHTML(accountTitle || '-')}</td>
          <td>${escapeHTML(accountNumber || '-')}</td>
          <td style="color:${statusColor};font-weight:600;">
            ${escapeHTML(status)}
          </td>
          <td>${item.created_at
            ? escapeHTML(new Date(item.created_at).toLocaleString())
            : '-'}</td>
        </tr>
      `;
    }).join('');
  };

  const loadData = async () => {
    try {
      const result = await apiRequest('/api/user/withdrawals');

      taxPercent = Math.max(
        0,
        Number(result.tax_percent) || 0
      );

      minWithdrawal = Math.max(
        0,
        Number(result.min_withdrawal) || 0
      );

      withdrawalsEnabled = result.is_withdrawal_enabled !== false;

      if (amountInput) {
        amountInput.min = String(minWithdrawal || 500);
      }

      if (feeNotice) {
        feeNotice.textContent =
          `Withdrawal fee: ${taxPercent}% | Minimum withdrawal: ${money(minWithdrawal)}`;
      }

      if (!withdrawalsEnabled) {
        if (button) button.disabled = true;
        if (feeNotice) {
          feeNotice.textContent = 'Withdrawals are currently disabled.';
        }
      }

      loadHistory(result.withdrawals || []);
      preview();

    } catch (error) {
      if (feeNotice) {
        feeNotice.textContent = error.message;
      }

      if (historyBody) {
        historyBody.innerHTML =
          '<tr><td colspan="8">Unable to load withdrawal history.</td></tr>';
      }
    }
  };

  amountInput?.addEventListener('input', preview);

  form?.addEventListener('submit', async event => {
    event.preventDefault();

    if (!withdrawalsEnabled) {
      showMessage('Withdrawals are currently disabled.');
      return;
    }

    const amount = Number(amountInput?.value);
    const paymentMethod = methodInput?.value?.trim() || '';
    const accountHolderName = titleInput?.value?.trim() || '';
    const accountDetails = accountInput?.value?.trim() || '';

    if (!Number.isFinite(amount) || amount <= 0) {
      showMessage('Please enter a valid withdrawal amount.');
      return;
    }

    if (amount < minWithdrawal) {
      showMessage(`Minimum withdrawal amount is ${money(minWithdrawal)}.`);
      return;
    }

    if (!paymentMethod) {
      showMessage('Please select a withdrawal method.');
      return;
    }

    if (!accountHolderName) {
      showMessage('Please enter your account title.');
      titleInput?.focus();
      return;
    }

    if (!accountDetails) {
      showMessage('Please enter your account number.');
      accountInput?.focus();
      return;
    }

    const fee = Math.round(amount * taxPercent) / 100;
    const net = amount - fee;

    if (net <= 0) {
      showMessage('Withdrawal amount must be greater than the withdrawal fee.');
      return;
    }

    const confirmed = window.confirm(
      `Withdrawal Amount: ${money(amount)}\n` +
      `Withdrawal Fee (${taxPercent}%): ${money(fee)}\n` +
      `You Will Receive: ${money(net)}\n\n` +
      `Account Title: ${accountHolderName}\n` +
      `Account Number: ${accountDetails}\n\n` +
      'Submit this withdrawal request?'
    );

    if (!confirmed) return;

    try {
      button.disabled = true;
      button.textContent = 'Submitting...';
      showMessage('');

      await apiRequest('/api/user/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          payment_method: paymentMethod,
          account_holder_name: accountHolderName,
          account_details: accountDetails
        })
      });

      showMessage('Withdrawal request submitted successfully.', true);

      form.reset();
      preview();

      await loadData();

    } catch (error) {
      showMessage(error.message || 'Unable to submit withdrawal request.');
    } finally {
      button.disabled = !withdrawalsEnabled;
      button.textContent = 'Submit Withdrawal Request';
    }
  });

  document.getElementById('menuToggle')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    if (typeof logout === 'function') {
      logout();
    } else {
      window.location.href = '/login.html';
    }
  });

  const user = typeof getUser === 'function' ? getUser() : null;
  const emailElement = document.getElementById('userEmail');

  if (emailElement && user?.email) {
    emailElement.textContent = user.email;
  }

  preview();
  await loadData();
});