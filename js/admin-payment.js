document.addEventListener('DOMContentLoaded', () => {
  if (!requireAdmin()) return;

  const $ = id => document.getElementById(id);

  const form = $('paymentForm');
  const message = $('message');
  const paymentBtn = $('paymentBtn');
  const accountsBody = $('paymentAccountsBody');
  const qrInput = $('qrImage');
  const qrPreview = $('qrPreview');
  const qrCode = $('qrCode');
  const cancelEditBtn = $('cancelEditBtn');

  let editingId = null;
  let removeExistingQr = false;
  let accountsCache = [];

  if ($('adminEmail')) {
    $('adminEmail').textContent = getUser().email || 'Admin';
  }

  $('logoutBtn')?.addEventListener('click', logout);

  function showMessage(text, type = 'info') {
    if (!message) return;
    message.textContent = text;
    message.className = 'alert ' + (
      type === 'success' ? 'alert-success' :
      type === 'error' ? 'alert-error' : ''
    );
  }

  function clearMessage() {
    if (!message) return;
    message.textContent = '';
    message.className = 'alert';
  }

  async function api(url, options = {}) {
    const response = await adminRequest(url, options);
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(result.error || `Request failed (${response.status})`);
    }

    return result;
  }

  function preview(src) {
    if (!qrPreview) return;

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
    preview('');
    paymentBtn.textContent = 'Save account';
    if (cancelEditBtn) cancelEditBtn.hidden = true;
    clearMessage();
  }

  qrInput?.addEventListener('change', () => {
    const file = qrInput.files[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showMessage('Only JPG, PNG and WEBP images are allowed.', 'error');
      qrInput.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      showMessage('QR image must be 2 MB or smaller.', 'error');
      qrInput.value = '';
      return;
    }

    removeExistingQr = false;
    preview(URL.createObjectURL(file));
    clearMessage();
  });

  $('removeQrBtn')?.addEventListener('click', () => {
    qrInput.value = '';
    qrCode.value = '';
    removeExistingQr = true;
    preview('');
  });

  cancelEditBtn?.addEventListener('click', resetForm);

  async function uploadQr(file) {
    const fileData = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Unable to read QR image'));
      reader.readAsDataURL(file);
    });

    const result = await api('/api/admin/payment-qr-upload', {
      method: 'POST',
      body: JSON.stringify({ file_data: fileData })
    });

    return result.path;
  }

  async function loadAccounts() {
    try {
      accountsBody.innerHTML =
        '<tr><td colspan="8">Loading accounts...</td></tr>';

      const result = await api('/api/admin/payment-accounts');
      accountsCache = result.accounts || [];

      if (!accountsCache.length) {
        accountsBody.innerHTML =
          '<tr><td colspan="8">No payment accounts found.</td></tr>';
        return;
      }

      accountsBody.innerHTML = accountsCache.map(a => `
        <tr>
          <td>${escapeHtml(a.method)}</td>
          <td>${escapeHtml(a.account_title)}</td>
          <td>${escapeHtml(a.account_number || a.mobile_number || a.usdt_address || '-')}</td>
          <td>${a.qr_code ? 'Uploaded' : 'No QR'}</td>
          <td>${Number(a.daily_limit || 0).toLocaleString()}</td>
          <td>${Number(a.used_today || 0).toLocaleString()}</td>
          <td>${escapeHtml((a.available_from || '-') + ' – ' + (a.available_until || '-'))}</td>
          <td>
            <div class="account-actions">
              <span>${a.is_active ? 'Active' : 'Inactive'}</span>
              <button type="button" class="btn btn-secondary" data-edit="${escapeHtml(a.id)}">Edit</button>
              <button type="button" class="btn btn-secondary"
                data-toggle="${escapeHtml(a.id)}"
                data-active="${a.is_active}">
                ${a.is_active ? 'Deactivate' : 'Activate'}
              </button>
              <button type="button" class="btn btn-secondary"
                data-reset="${escapeHtml(a.id)}">Reset limit</button>
            </div>
          </td>
        </tr>
      `).join('');

    } catch (error) {
      accountsBody.innerHTML =
        `<tr><td colspan="8">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  async function editAccount(account) {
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

    if (account.qr_code && /^https?:\/\//i.test(account.qr_code)) {
      preview(account.qr_code);
    } else if (account.qr_code) {
      try {
        const result = await api('/api/admin/payment-qr-url', {
          method: 'POST',
          body: JSON.stringify({ path: account.qr_code })
        });
        preview(result.url);
      } catch {
        preview('');
      }
    } else {
      preview('');
    }

    paymentBtn.textContent = 'Update account';
    cancelEditBtn.hidden = false;
    clearMessage();
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  accountsBody?.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;

    try {
      if (button.dataset.edit) {
        const account = accountsCache.find(
          a => String(a.id) === String(button.dataset.edit)
        );
        if (account) await editAccount(account);
      }

      if (button.dataset.toggle) {
        const newStatus = button.dataset.active !== 'true';

        await api('/api/admin/payment-accounts', {
          method: 'POST',
          body: JSON.stringify({
            action: 'toggle',
            id: button.dataset.toggle,
            is_active: newStatus
          })
        });

        showMessage(
          newStatus ? 'Payment account activated.' : 'Payment account deactivated.',
          'success'
        );

        await loadAccounts();
      }

      if (button.dataset.reset) {
        await api('/api/admin/payment-accounts', {
          method: 'POST',
          body: JSON.stringify({
            action: 'reset_limit',
            id: button.dataset.reset
          })
        });

        showMessage('Daily limit reset successfully.', 'success');
        await loadAccounts();
      }
    } catch (error) {
      showMessage(error.message, 'error');
    }
  });

  form?.addEventListener('submit', async event => {
    event.preventDefault();

    paymentBtn.disabled = true;
    paymentBtn.textContent = 'Saving...';

    try {
      let qrPath = qrCode.value || null;

      if (qrInput.files[0]) {
        showMessage('Uploading QR image...', 'info');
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

      resetForm();
      showMessage('Payment account saved successfully.', 'success');
      await loadAccounts();

    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      paymentBtn.disabled = false;
      paymentBtn.textContent = editingId ? 'Update account' : 'Save account';
    }
  });

  loadAccounts();
});