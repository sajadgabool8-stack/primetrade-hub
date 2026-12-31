
document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();

  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('paymentMethod')?.addEventListener(
    'change',
    showPaymentAccountInfo
  );

  document.getElementById('depositAmount')?.addEventListener(
    'input',
    debounce(refreshDepositBonusPreview, 300)
  );

  document.getElementById('depositForm').addEventListener(
    'submit',
    submitDeposit
  );

  document.getElementById('paymentQrImage')?.addEventListener('click', openQrModal);
  document.getElementById('closeQrModal')?.addEventListener('click', closeQrModal);
  document.getElementById('qrZoomModal')?.addEventListener('click', event => {
    if (event.target.id === 'qrZoomModal') closeQrModal();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeQrModal();
  });

  await loadPaymentAccounts();
  await refreshDepositBonusPreview();
  await loadDepositHistory();
});

let availablePaymentAccounts = [];
let currentBonusPreview = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function formatRs(value) {
  return 'Rs. ' + Number(value || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function debounce(callback, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
}

function setAlert(message, type = 'error') {
  const msg = document.getElementById('message');
  if (!msg) return;

  msg.textContent = message;
  msg.className = 'alert ' +
    (type === 'success' ? 'alert-success' : 'alert-error');
}

async function copyText(value, button) {
  const text = String(value || '').trim();
  if (!text) return;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const input = document.createElement('textarea');
      input.value = text;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();

      const copied = document.execCommand('copy');
      input.remove();

      if (!copied) throw new Error('Copy failed');
    }

    const original = button.textContent;
    button.textContent = 'Copied!';
    button.classList.add('copy-feedback');

    if (typeof showToast === 'function') {
      showToast('Copied to clipboard', 'success');
    }

    setTimeout(() => {
      button.textContent = original;
      button.classList.remove('copy-feedback');
    }, 1600);

  } catch (error) {
    console.error('Copy error:', error);

    if (typeof showToast === 'function') {
      showToast('Could not copy. Please copy manually.', 'error');
    }
  }
}

async function loadPaymentAccounts() {
  const select = document.getElementById('paymentMethod');
  const info = document.getElementById('paymentAccountInfo');

  if (!select) return;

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
          data-method="${escapeHtml(account.method || '')}">
          ${escapeHtml(account.method || 'Payment')} ·
          ${escapeHtml(account.account_title || account.account_name || account.bank_name || 'Account')}
        </option>
      `).join('');

    if (!availablePaymentAccounts.length) {
      select.innerHTML =
        '<option value="">No payment accounts available</option>';

      if (info) {
        info.innerHTML = `
          <p>Payment accounts are currently unavailable or their daily limits are complete.</p>
          <p>Please check again later or contact Support.</p>
        `;
      }
    }

  } catch (error) {
    console.error('Payment account loading error:', error);

    select.innerHTML =
      '<option value="">Payment methods unavailable</option>';

    if (info) info.textContent = error.message;
  }

  showPaymentAccountInfo();
}

function getAccountDetails(account) {
  const fields = [
    ['Account Title', account.account_title || account.account_name || account.recipient_name],
    ['Account Number', account.account_number],
    ['Mobile Number', account.mobile_number],
    ['Bank Name', account.bank_name],
    ['IBAN', account.iban],
    ['Wallet Name', account.wallet_name],
    ['Network', account.network],
    ['USDT Address', account.usdt_address]
  ];

  return fields.filter(([, value]) =>
    value !== null &&
    value !== undefined &&
    String(value).trim() !== ''
  );
}

function showPaymentAccountInfo() {
  const select = document.getElementById('paymentMethod');
  const target = document.getElementById('paymentAccountInfo');
  const qrSection = document.getElementById('paymentQrSection');
  const qrImage = document.getElementById('paymentQrImage');
  const qrError = document.getElementById('paymentQrError');

  closeQrModal();

  if (!target) return;

  const account = availablePaymentAccounts.find(
    item => String(item.id) === String(select?.value)
  );

  if (!account) {
    target.innerHTML = `
      <h3>Payment Recipient Details</h3>
      <p>Select a payment account to view its recipient details.</p>
    `;

    if (qrSection) qrSection.hidden = true;

    if (qrImage) {
      qrImage.removeAttribute('src');
      qrImage.hidden = true;
    }

    return;
  }

  const details = getAccountDetails(account);

  target.innerHTML = `
    <h3>Payment Recipient Details</h3>
    <p>Send your payment only to the following verified recipient details.</p>

    <div class="recipient-details-grid">
      ${details.map(([label, value]) => {
        const copyable = ['Account Number', 'IBAN'].includes(label);

        return `
          <div class="recipient-detail-box">
            <div class="recipient-detail-value">
              <span>${escapeHtml(label)}</span>
              <strong>${escapeHtml(value)}</strong>
            </div>

            ${copyable ? `
              <button
                type="button"
                class="copy-detail-btn"
                data-copy-value="${escapeHtml(value)}">
                Copy
              </button>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>

    ${account.instructions ? `
      <div class="recipient-instructions">
        <strong>Payment Instructions</strong>
        <p>${escapeHtml(account.instructions)}</p>
      </div>
    ` : ''}
  `;

  target.querySelectorAll('[data-copy-value]').forEach(button => {
    button.addEventListener('click', () => {
      copyText(button.dataset.copyValue, button);
    });
  });

  const qrUrl = account.qr_code_url || '';

  if (qrSection && qrImage) {
    qrImage.onload = () => {
      qrImage.hidden = false;
      qrSection.hidden = false;
      if (qrError) qrError.hidden = true;
    };

    qrImage.onerror = () => {
      qrImage.hidden = true;
      qrSection.hidden = false;

      if (qrError) qrError.hidden = false;
    };

    if (qrUrl) {
      qrImage.hidden = true;
      qrSection.hidden = false;

      if (qrError) qrError.hidden = true;

      qrImage.src = qrUrl;
    } else {
      qrImage.removeAttribute('src');
      qrImage.hidden = true;
      qrSection.hidden = true;
    }
  }
}

function openQrModal() {
  const image = document.getElementById('paymentQrImage');
  const modal = document.getElementById('qrZoomModal');
  const zoomImage = document.getElementById('qrZoomImage');

  if (!image || !image.src || image.hidden || !modal || !zoomImage) return;

  zoomImage.src = image.src;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeQrModal() {
  const modal = document.getElementById('qrZoomModal');
  const zoomImage = document.getElementById('qrZoomImage');

  if (modal) modal.hidden = true;
  if (zoomImage) zoomImage.removeAttribute('src');

  document.body.style.overflow = '';
}

async function refreshDepositBonusPreview() {
  const amountInput = document.getElementById('depositAmount');
  const preview = document.getElementById('depositBonusPreview');

  if (!amountInput || !preview) return;

  const amount = Number(amountInput.value || 0);

  if (!Number.isFinite(amount) || amount <= 0) {
    currentBonusPreview = null;
    renderBonusPreview(null);
    return;
  }

  preview.textContent = 'Calculating your campaign bonus...';

  try {
    const response = await apiRequest(
      '/api/user/deposit-bonus-preview?amount=' +
      encodeURIComponent(amount)
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Bonus preview unavailable');
    }

    currentBonusPreview = data;
    renderBonusPreview(data);

  } catch (error) {
    console.error('Deposit bonus preview error:', error);

    currentBonusPreview = null;
    preview.textContent =
      error.message || 'Bonus preview unavailable.';
  }
}

function renderBonusPreview(data) {
  const campaignCard = document.getElementById('depositCampaignCard');

  const campaignName = document.getElementById('campaignName');
  const campaignDescription = document.getElementById('campaignDescription');
  const campaignEligibility = document.getElementById('campaignEligibility');

  const previewCampaignName = document.getElementById('previewCampaignName');
  const previewDepositAmount = document.getElementById('previewDepositAmount');
  const previewBonusPercent = document.getElementById('previewBonusPercent');
  const previewBonusAmount = document.getElementById('previewBonusAmount');
  const previewTotalAmount = document.getElementById('previewTotalAmount');
  const previewMessage = document.getElementById('depositBonusPreview');

  const amount = Number(
    document.getElementById('depositAmount')?.value || 0
  );

  if (!data) {
    if (campaignCard) campaignCard.hidden = true;

    if (previewCampaignName) {
      previewCampaignName.textContent = 'No active campaign';
    }

    if (previewDepositAmount) {
      previewDepositAmount.textContent = formatRs(amount);
    }

    if (previewBonusPercent) previewBonusPercent.textContent = '0%';
    if (previewBonusAmount) previewBonusAmount.textContent = formatRs(0);

    if (previewTotalAmount) {
      previewTotalAmount.textContent = formatRs(amount);
    }

    if (previewMessage) {
      previewMessage.textContent =
        'Enter your deposit amount to check your eligible campaign bonus. Bonus is credited only after admin approval.';
    }

    return;
  }

  const name = data.campaign_name || 'Deposit Bonus Campaign';
  const percent = Number(data.percent || 0);
  const bonus = Number(data.bonus_amount || 0);
  const total = Number(data.total_after_approval ?? (amount + bonus));
  const reason = data.reason || '';

  const hasCampaign = Boolean(
    data.campaign_name || data.campaign_active
  );

  if (campaignCard) campaignCard.hidden = !hasCampaign;

  if (campaignName) campaignName.textContent = name;

  if (campaignDescription) {
    campaignDescription.textContent = data.description ||
      'Check your deposit amount against the campaign eligibility rules.';
  }

  if (campaignEligibility) {
    campaignEligibility.textContent = reason ||
      (bonus > 0
        ? 'Your entered amount qualifies for this campaign preview.'
        : 'Your entered amount does not currently qualify for a campaign bonus.');
  }

  if (previewCampaignName) {
    previewCampaignName.textContent =
      hasCampaign ? name : 'No active campaign';
  }

  if (previewDepositAmount) {
    previewDepositAmount.textContent = formatRs(amount);
  }

  if (previewBonusPercent) {
    previewBonusPercent.textContent = percent.toFixed(2) + '%';
  }

  if (previewBonusAmount) {
    previewBonusAmount.textContent = formatRs(bonus);
  }

  if (previewTotalAmount) {
    previewTotalAmount.textContent = formatRs(total);
  }

  if (previewMessage) {
    previewMessage.innerHTML = bonus > 0
      ? `<strong>${escapeHtml(name)}</strong><br>
         Eligible bonus: ${percent.toFixed(2)}% (${escapeHtml(formatRs(bonus))})<br>
         Expected total after approval: <strong>${escapeHtml(formatRs(total))}</strong><br>
         <small>Final eligibility and bonus are verified by the server when admin approves your deposit.</small>`
      : `${escapeHtml(reason || 'No bonus is currently available for this amount.')}<br>
         <small>Your deposit request can still be submitted. Any bonus is subject to campaign eligibility and approval.</small>`;
  }
}

async function submitDeposit(event) {
  event.preventDefault();

  const amountInput = document.getElementById('depositAmount');
  const paymentSelect = document.getElementById('paymentMethod');
  const txInput = document.getElementById('transactionId');
  const screenshotInput = document.getElementById('depositScreenshot');

  const amount = Number(amountInput.value);
  const paymentAccountId = paymentSelect.value;
  const selected = paymentSelect.selectedOptions[0];
  const method = selected?.dataset.method || '';
  const txid = txInput.value.trim();
  const screenshot = screenshotInput.files[0];

  const btn = document.getElementById('depositBtn');

  setAlert('', 'success');
  btn.disabled = true;
  btn.textContent = 'Submitting...';

  try {
    if (!Number.isFinite(amount) || amount < 100) {
      throw new Error('Minimum deposit amount is Rs. 100');
    }

    if (!paymentAccountId) {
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

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(screenshot.type)) {
      throw new Error('Only JPG, PNG or WEBP screenshots are allowed');
    }

    const fileData = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read screenshot'));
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
        payment_account_id: paymentAccountId,
        payment_method: method,
        transaction_id: txid,
        screenshot_url: uploadData.path
      })
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Deposit request failed');
    }

    setAlert('Deposit request submitted successfully!', 'success');
    showToast('Deposit request submitted', 'success');

    event.target.reset();

    showPaymentAccountInfo();
    await refreshDepositBonusPreview();
    await loadDepositHistory();
    await loadPaymentAccounts();

  } catch (error) {
    console.error('Deposit submission error:', error);

    setAlert(error.message || 'Deposit request failed');
    showToast(error.message || 'Deposit request failed', 'error');

  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit Deposit Request';
  }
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
        <td>${escapeHtml(formatRs(item.amount))}</td>
        <td>${escapeHtml(formatRs(item.bonus_amount))}</td>
        <td>${escapeHtml(
          item.payment_method || item.payment_accounts?.method || '-'
        )}</td>
        <td>${escapeHtml(item.transaction_id || '-')}</td>
        <td><span class="badge">${escapeHtml(item.status || 'pending')}</span></td>
        <td>${item.created_at
          ? escapeHtml(new Date(item.created_at).toLocaleString())
          : '-'}</td>
      </tr>
    `).join('') || '<tr><td colspan="6">No deposits yet</td></tr>';

  } catch (error) {
    console.error('Deposit history error:', error);

    tbody.innerHTML =
      `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
  }
}