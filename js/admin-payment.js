document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('paymentForm');
  const message = document.getElementById('message');
  const paymentBtn = document.getElementById('paymentBtn');
  const accountsBody = document.getElementById('paymentAccountsBody');
  const qrInput = document.getElementById('qrImage');
  const qrPreview = document.getElementById('qrPreview');
  const qrCode = document.getElementById('qrCode');
  const removeQrBtn = document.getElementById('removeQrBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');

  let editingId = null;
  let removeExistingQr = false;

  const $ = id => document.getElementById(id);

  function alertMessage(text, type = 'info') {
    message.textContent = text;
    message.className = `alert ${type}`;
  }

  function clearMessage() {
    message.textContent = '';
    message.className = 'alert';
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        ...(options.body instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.success === false) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  }

  function showQrPreview(src) {
    if (!src) {
      qrPreview.removeAttribute('src');
      qrPreview.style.display = 'none';
      return;
    }

    qrPreview.src = src;
    qrPreview.style.display = 'block';
  }

  function resetForm() {
    form.reset();
    editingId = null;
    removeExistingQr = false;
    qrCode.value = '';
    qrInput.value = '';
    showQrPreview('');
    paymentBtn.textContent = 'Save account';
    cancelEditBtn.hidden = true;
    clearMessage();
  }

  qrInput.addEventListener('change', () => {
    const file = qrInput.files[0];

    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowed.includes(file.type)) {
      alertMessage('Only JPG, PNG or WEBP images are allowed.', 'error');
      qrInput.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alertMessage('QR image must be 2 MB or smaller.', 'error');
      qrInput.value = '';
      return;
    }

    removeExistingQr = false;
    showQrPreview(URL.createObjectURL(file));
    clearMessage();
  });

  removeQrBtn.addEventListener('click', () => {
    qrInput.value = '';
    qrCode.value = '';
    removeExistingQr = true;
    showQrPreview('');
  });

  cancelEditBtn.addEventListener('click', resetForm);

  async function uploadQr(file) {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read QR image'));

      reader.readAsDataURL(file);
    });

    const result = await api('/api/admin/payment-qr-upload', {
      method: 'POST',
      body: JSON.stringify({ file_data: base64 })
    });

    return result.path;
  }

  async function loadAccounts() {
    try {
      const result = await api('/api/admin/payment-accounts');

      const accounts = result.accounts || [];

      if (!accounts.length) {
        accountsBody.innerHTML =
          '<tr><td colspan="8">No payment accounts found.</td></tr>';
        return;
      }

      accountsBody.innerHTML = accounts.map(account => `
        <tr>
          <td>${escapeHtml(account.method)}</td>
          <td>${escapeHtml(account.account_title)}</td>
          <td>${escapeHtml(account.account_number || account.mobile_number || account.usdt_address || '-')}</td>
          <td>${account.qr_code ? 'Uploaded' : 'No QR'}</td>
          <td>${Number(account.daily_limit || 0).toLocaleString()}</td>
          <td>${Number(account.used_today || 0).toLocaleString()}</td>
          <td>${escapeHtml((account.available_from || '-') + ' – ' + (account.available_until || '-'))}</td>
          <td>
            <span>${account.is_active ? 'Active' : 'Inactive'}</span>
            <button class="btn btn-secondary" data-edit="${account.id}">Edit</button>
            <button class="btn btn-secondary" data-toggle="${account.id}" data-active="${account.is_active}">
              ${account.is_active ? 'Deactivate' : 'Activate'}
            </button>
            <button class="btn btn-secondary" data-reset="${account.id}">Reset limit</button>
          </td>
        </tr>
      `).join('');

    } catch (error) {
      accountsBody.innerHTML =
        `<tr><td colspan="8">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  function editAccount(account) {
    editingId = account.id;
    removeExistingQr = false;

    $('method').value = account.method || '';
    $('accountTitle').value = account.account_title || '';
    $('accountNumber').value = account.account_number || '';
    $('bankName').value = account.bank_name || '';
    $('iban').value = account.iban || '';
    $('bonusPercent').value = account.bonus_percent || 0;
    $('mobileNumber').value = account.mobile_number || '';
    $('network').value = account.network || '';
    $('usdtAddress').value = account.usdt_address || '';
    $('dailyLimit').value = account.daily_limit || 0;
    $('availableFrom').value = account.available_from || '';
    $('availableUntil').value = account.available_until || '';
    $('instructions').value = account.instructions || '';

    qrCode.value = account.qr_code || '';
    qrInput.value = '';

    // The QR path is retained when editing an account.
    // The image preview is shown when the stored value is a usable URL.
    showQrPreview(
      account.qr_code && /^https?:\/\//i.test(account.qr_code)
        ? account.qr_code
        : ''
    );

    paymentBtn.textContent = 'Update account';
    cancelEditBtn.hidden = false;
    clearMessage();

    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  accountsBody.addEventListener('click', async event => {
    const editId = event.target.dataset.edit;
    const toggleId = event.target.dataset.toggle;
    const resetId = event.target.dataset.reset;

    try {
      if (editId) {
        const result = await api('/api/admin/payment-accounts');
        const account = (result.accounts || []).find(a => a.id === editId);

        if (account) editAccount(account);
      }

      if (toggleId) {
        const active = event.target.dataset.active === 'true';

        const result = await api('/api/admin/payment-accounts', {
          method: 'POST',
          body: JSON.stringify({
            id: toggleId,
            action: 'toggle',
            is_active: !active
          })
        });

        await loadAccounts();
      }

      if (resetId) {
        await api('/api/admin/payment-accounts', {
          method: 'POST',
          body: JSON.stringify({
            id: resetId,
            action: 'reset_limit'
          })
        });

        await loadAccounts();
      }
    } catch (error) {
      alertMessage(error.message, 'error');
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();

    paymentBtn.disabled = true;
    paymentBtn.textContent = 'Saving...';
    clearMessage();

    try {
      let qrPath = qrCode.value || null;

      if (qrInput.files[0]) {
        alertMessage('Uploading QR image...', 'info');
        qrPath = await uploadQr(qrInput.files[0]);
      } else if (removeExistingQr) {
        qrPath = null;
      }

      const payload = {
        id: editingId,
        method: $('method').value,
        account_title: $('accountTitle').value.trim(),
        account_number: $('accountNumber').value.trim(),
        bank_name: $('bankName').value.trim(),
        iban: $('iban').value.trim(),
        bonus_percent: Number($('bonusPercent').value || 0),
        mobile_number: $('mobileNumber').value.trim(),
        network: $('network').value.trim(),
        usdt_address: $('usdtAddress').value.trim(),
        qr_code: qrPath,
        daily_limit: Number($('dailyLimit').value || 0),
        available_from: $('availableFrom').value || null,
        available_until: $('availableUntil').value || null,
        instructions: $('instructions').value.trim(),
        is_active: true
      };

      await api('/api/admin/payment-accounts', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      alertMessage('Payment account saved successfully.', 'success');
      resetForm();
      await loadAccounts();

    } catch (error) {
      alertMessage(error.message, 'error');
    } finally {
      paymentBtn.disabled = false;
      paymentBtn.textContent = editingId ? 'Update account' : 'Save account';
    }
  });

  // Existing admin authentication and logout behavior.
  if (typeof requireAdmin === 'function') {
    requireAdmin();
  }

  const email = localStorage.getItem('adminEmail');
  if (email && $('adminEmail')) $('adminEmail').textContent = email;

  const logoutBtn = $('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      if (typeof adminLogout === 'function') adminLogout();
      else window.location.href = '../login.html';
    });
  }

  loadAccounts();
});