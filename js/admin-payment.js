document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;

  document.getElementById('adminEmail').textContent =
    getUser().email || 'Admin';

  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('paymentForm').addEventListener('submit', savePaymentAccount);

  await loadPaymentAccounts();
});

async function loadPaymentAccounts() {
  const tbody = document.getElementById('paymentAccountsBody');

  try {
    const response = await adminRequest('/api/admin/payment-accounts');
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load accounts');
    }

    tbody.innerHTML = (result.accounts || []).map(account => `
      <tr>
        <td>${escapeHtml(account.method)}</td>
        <td>${escapeHtml(account.account_title)}</td>
        <td>${escapeHtml(account.account_number || account.usdt_address || '—')}</td>
        <td>
          ${Number(account.daily_limit || 0) > 0
            ? 'Rs ' + Number(account.daily_limit).toLocaleString()
            : 'Unlimited'}
        </td>
        <td>Rs ${Number(account.used_today || 0).toLocaleString()}</td>
        <td>
          ${escapeHtml(account.available_from || 'Any')}
          –
          ${escapeHtml(account.available_until || 'time')}
        </td>
        <td>
          <span class="badge ${account.is_active ? 'badge-success' : 'badge-danger'}">
            ${account.is_active ? 'Active' : 'Inactive'}
          </span>

          <button class="btn btn-secondary btn-sm"
            onclick="toggleAccount('${escapeHtml(account.id)}', ${!account.is_active})">
            ${account.is_active ? 'Deactivate' : 'Activate'}
          </button>

          <button class="btn btn-secondary btn-sm"
            onclick="editAccount('${escapeHtml(account.id)}')">
            Edit
          </button>

          <button class="btn btn-secondary btn-sm"
            onclick="resetAccountLimit('${escapeHtml(account.id)}')">
            Reset limit
          </button>
        </td>
      </tr>
    `).join('') || `
      <tr>
        <td colspan="7" class="loading">
          No payment accounts configured
        </td>
      </tr>
    `;

  } catch (error) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="loading">
          ${escapeHtml(error.message)}
        </td>
      </tr>
    `;
  }
}

async function savePaymentAccount(event) {
  event.preventDefault();

  const button = document.getElementById('paymentBtn');
  const message = document.getElementById('message');
  const form = document.getElementById('paymentForm');

  button.disabled = true;
  button.textContent = 'Saving…';
  message.textContent = '';
  message.className = 'alert';

  try {
    const payload = {
      id: form.dataset.editId || undefined,
      method: document.getElementById('method').value,
      account_title: document.getElementById('accountTitle').value.trim(),
      account_number: document.getElementById('accountNumber').value.trim(),
      bank_name: document.getElementById('bankName').value.trim(),
      iban: document.getElementById('iban').value.trim(),
      qr_code: document.getElementById('qrCode').value.trim(),
      bonus_percent: Number(document.getElementById('bonusPercent').value || 0),
      mobile_number: document.getElementById('mobileNumber').value.trim(),
      network: document.getElementById('network').value.trim(),
      usdt_address: document.getElementById('usdtAddress').value.trim(),
      instructions: document.getElementById('instructions').value.trim(),
      daily_limit: Number(document.getElementById('dailyLimit').value || 0),
      available_from: document.getElementById('availableFrom').value || null,
      available_until: document.getElementById('availableUntil').value || null,
      is_active: form.dataset.editId
        ? form.dataset.editActive === 'true'
        : true
    };

    const response = await adminRequest('/api/admin/payment-accounts', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not save account');
    }

    message.textContent = 'Payment account saved.';
    showToast('Payment account saved', 'success');
    message.classList.add('alert-success');

    form.reset();
    delete form.dataset.editId;
    delete form.dataset.editActive;

    button.textContent = 'Save account';

    await loadPaymentAccounts();

  } catch (error) {
    message.textContent = error.message;
    showToast(error.message, 'error');
    message.classList.add('alert-error');

  } finally {
    button.disabled = false;
    button.textContent = 'Save account';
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

async function editAccount(id) {
  try {
    const response = await adminRequest('/api/admin/payment-accounts');
    const result = await response.json();

    const account = (result.accounts || []).find(
      item => String(item.id) === String(id)
    );

    if (!account) {
      throw new Error('Account not found');
    }

    const form = document.getElementById('paymentForm');

    form.dataset.editId = account.id;
    form.dataset.editActive = String(account.is_active);

    document.getElementById('method').value = account.method || '';
    document.getElementById('accountTitle').value = account.account_title || '';
    document.getElementById('accountNumber').value = account.account_number || '';
    document.getElementById('bankName').value = account.bank_name || '';
    document.getElementById('iban').value = account.iban || '';
    document.getElementById('qrCode').value = account.qr_code || '';
    document.getElementById('bonusPercent').value = account.bonus_percent || 0;
    document.getElementById('mobileNumber').value = account.mobile_number || '';
    document.getElementById('network').value = account.network || '';
    document.getElementById('usdtAddress').value = account.usdt_address || '';
    document.getElementById('instructions').value = account.instructions || '';
    document.getElementById('dailyLimit').value = account.daily_limit || 0;
    document.getElementById('availableFrom').value =
      account.available_from ? String(account.available_from).slice(0, 5) : '';
    document.getElementById('availableUntil').value =
      account.available_until ? String(account.available_until).slice(0, 5) : '';

    document.getElementById('paymentBtn').textContent = 'Update account';

    form.scrollIntoView({ behavior: 'smooth' });

  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function toggleAccount(id, active) {
  try {
    const response = await adminRequest('/api/admin/payment-accounts');
    const result = await response.json();

    const account = (result.accounts || []).find(
      item => String(item.id) === String(id)
    );

    if (!account) {
      throw new Error('Account not found');
    }

    const payload = {
      ...account,
      is_active: active
    };

    const saveResponse = await adminRequest('/api/admin/payment-accounts', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const saveResult = await saveResponse.json();

    if (!saveResponse.ok || !saveResult.success) {
      throw new Error(saveResult.error || 'Could not update account');
    }

    showToast('Payment account updated', 'success');
    await loadPaymentAccounts();

  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function resetAccountLimit(id) {
  try {
    const response = await adminRequest('/api/admin/payment-accounts', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reset_limit',
        id: id
      })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not reset limit');
    }

    showToast('Daily limit reset', 'success');
    await loadPaymentAccounts();

  } catch (error) {
    showToast(error.message, 'error');
  }
}