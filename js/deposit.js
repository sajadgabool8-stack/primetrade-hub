document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();

  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  await loadPaymentAccounts();
  await loadDepositBonusPreview();
  await loadDepositHistory();

  document.getElementById('depositMethod')?.addEventListener(
    'change',
    showPaymentAccountInfo
  );

  document.getElementById('paymentMethod')?.addEventListener(
    'change',
    showPaymentAccountInfo
  );

  document.getElementById('depositForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const amount = document.getElementById('depositAmount').value;
    const paymentSelect = document.getElementById('paymentMethod');
    const selected = paymentSelect.selectedOptions[0];
    const method = selected?.dataset.method || '';
    const payment_account_id = paymentSelect.value;
    const txid = document.getElementById('transactionId').value.trim();
    const screenshot = document.getElementById('depositScreenshot').files[0];
    const msg = document.getElementById('message');
    const btn = document.getElementById('depositBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      if (!payment_account_id) {
        throw new Error('Please select a payment account');
      }

      if (!txid) {
        throw new Error('Transaction ID is required');
      }

      if (!screenshot) {
        throw new Error('Please attach your payment screenshot');
      }

      if (screenshot.size > 2 * 1024 * 1024) {
        throw new Error('Screenshot must be 2 MB or smaller');
      }

      const fileData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(screenshot);
      });

      const uploadRes = await apiRequest('/api/user/deposit-upload', {
        method: 'POST',
        body: JSON.stringify({ file_data: fileData })
      });

      const uploadData = await uploadRes.json();

      if (!uploadRes.ok || !uploadData.success) {
        throw new Error(uploadData.error || 'Screenshot upload failed');
      }

      const res = await apiRequest('/api/user/deposits', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          payment_account_id,
          payment_method: method,
          transaction_id: txid,
          screenshot_url: uploadData.path
        })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Deposit request failed');
      }

      msg.textContent = 'Deposit request submitted successfully!';
      showToast('Deposit request submitted', 'success');
      msg.classList.add('alert-success');

      e.target.reset();

      showPaymentAccountInfo();
      await loadDepositHistory();
      await loadPaymentAccounts();

    } catch (err) {
      msg.textContent = err.message;
      showToast(err.message, 'error');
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

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load payment accounts');
    }

    availablePaymentAccounts = result.accounts || [];

    select.innerHTML =
      '<option value="">Select payment account</option>' +
      availablePaymentAccounts.map(account => `
        <option value="${escapeHtml(account.id)}"
          data-method="${escapeHtml(account.method)}">
          ${escapeHtml(account.method)} · ${escapeHtml(account.account_title)}
        </option>
      `).join('');

    if (!availablePaymentAccounts.length) {
      select.innerHTML =
        '<option value="">No payment accounts available</option>';

      const info = document.getElementById('paymentAccountInfo');

      if (info) {
        info.textContent =
          'Payment accounts are currently unavailable or their daily limits are complete. Please check again later or contact Support.';
      }
    }

  } catch (error) {
    console.error(error);
    select.innerHTML =
      '<option value="">Payment methods unavailable</option>';

    const info = document.getElementById('paymentAccountInfo');

    if (info) {
      info.textContent = error.message;
    }
  }
}

function showPaymentAccountInfo() {
  const select = document.getElementById('paymentMethod');

  const account = availablePaymentAccounts.find(
    item => String(item.id) === String(select?.value)
  );

  const target = document.getElementById('paymentAccountInfo');

  if (!target) return;

  if (!account) {
    target.textContent = '';
    return;
  }

  const details = [
    account.account_title,
    account.account_number,
    account.mobile_number,
    account.bank_name,
    account.iban ? `IBAN: ${account.iban}` : '',
    account.network,
    account.usdt_address,
    account.instructions,
    Number(account.bonus_percent || 0) > 0
      ? `Deposit bonus: ${Number(account.bonus_percent)}%`
      : ''
  ].filter(Boolean);

  target.innerHTML = details.map(value =>
    `<div>${escapeHtml(value)}</div>`
  ).join('');

  if (account.qr_code) {
    const image = document.createElement('img');
    image.src = account.qr_code;
    image.alt = 'Payment QR Code';
    image.style.maxWidth = '180px';
    image.style.display = 'block';
    image.style.marginTop = '12px';
    target.appendChild(image);
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

async function loadDepositBonusPreview() {
  const amountInput = document.getElementById('depositAmount');
  const box = document.getElementById('depositBonusPreview');
  if (!amountInput || !box) return;
  let timer = null;
  const refresh = async () => {
    const amount = Number(amountInput.value || 0);
    if (!amount) {
      box.textContent = 'Enter a deposit amount to see your estimated New Year bonus. Bonus is credited only after admin approval.';
      return;
    }
    try {
      const response = await apiRequest('/api/user/deposit-bonus-preview?amount=' + encodeURIComponent(amount));
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Bonus preview unavailable');
      box.innerHTML = `<strong>${escapeHtml(data.campaign_name)}</strong><br>` +
        `Bonus rate: ${Number(data.percent).toFixed(2)}% · Bonus: Rs ${Number(data.bonus_amount).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}<br>` +
        `Estimated total after admin approval: <strong>Rs ${Number(data.total_after_approval).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</strong>` +
        (data.reason ? `<br><small>${escapeHtml(data.reason)}</small>` : '<br><small>First approved deposit campaign. Final eligibility is rechecked securely by the server when admin approves.</small>');
    } catch (error) {
      box.textContent = error.message || 'Bonus preview unavailable.';
    }
  };
  amountInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 250);
  });
  await refresh();
}

async function loadDepositHistory() {
  const tbody = document.getElementById('depositHistory');

  if (!tbody) return;

  try {
    const response = await apiRequest('/api/user/deposits');
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load deposits');
    }

    tbody.innerHTML = (result.deposits || []).map(item => `
      <tr>
        <td>Rs ${Number(item.amount || 0).toFixed(2)}</td>
        <td>Rs ${Number(item.bonus_amount || 0).toFixed(2)}</td>
        <td>${escapeHtml(
          item.payment_method || item.payment_accounts?.method || '-'
        )}</td>
        <td>${escapeHtml(item.transaction_id || '-')}</td>
        <td><span class="badge">${escapeHtml(item.status)}</span></td>
        <td>${new Date(item.created_at).toLocaleString()}</td>
      </tr>
    `).join('') || '<tr><td colspan="6">No deposits yet</td></tr>';

  } catch (error) {
    tbody.innerHTML =
      `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
  }
}