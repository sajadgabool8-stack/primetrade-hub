document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadPaymentAccounts();
  await loadDepositBonusPreview();
  await loadDepositHistory();
  document.getElementById('depositMethod')?.addEventListener('change',showPaymentAccountInfo);
  document.getElementById('paymentMethod').addEventListener('change', showPaymentAccountInfo);

  document.getElementById('depositForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = document.getElementById('depositAmount').value;
    const selected = document.getElementById('paymentMethod').selectedOptions[0];
    const method = selected?.dataset.method || '';
    const payment_account_id = document.getElementById('paymentMethod').value;
    const txid = document.getElementById('transactionId').value;
    const screenshot = document.getElementById('depositScreenshot').files[0];
    const msg = document.getElementById('message');
    const btn = document.getElementById('depositBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      if (!screenshot) throw new Error('Please attach your payment screenshot');
      if (screenshot.size > 2 * 1024 * 1024) throw new Error('Screenshot must be 2 MB or smaller');
      const fileData = await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(screenshot);});
      const uploadRes = await apiRequest('/api/user/deposit-upload',{method:'POST',body:JSON.stringify({file_data:fileData})});
      const uploadData = await uploadRes.json(); if(!uploadRes.ok||!uploadData.success) throw new Error(uploadData.error||'Screenshot upload failed');
      const res = await apiRequest('/api/user/deposits', {
        method: 'POST',
        body: JSON.stringify({ amount, payment_account_id, payment_method: method, transaction_id: txid, screenshot_url: uploadData.path })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Request failed');
      msg.textContent = 'Deposit request submitted successfully!'; showToast('Deposit request submitted','success');
      msg.classList.add('alert-success');
      e.target.reset();
    } catch (err) {
      msg.textContent = err.message; showToast(err.message,'error');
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
    if (!availablePaymentAccounts.length) { select.innerHTML = '<option value="">No payment accounts available</option>'; const info=document.getElementById('paymentAccountInfo'); if(info) info.textContent='Payment accounts are currently unavailable or their daily limits are complete. Please check again later or contact Support.'; }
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
  const details = [account.account_title, account.account_number, account.mobile_number, account.bank_name, account.network, account.usdt_address, account.instructions].filter(Boolean);
  target.innerHTML = details.map(value => `<div>${escapeHtml(value)}</div>`).join('');
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function loadDepositBonusPreview(){try{const [r,p]=await Promise.all([apiRequest('/api/user/settings'),apiRequest('/api/user/profile')]);const d=await r.json(),pd=await p.json();const referralPct=pd.profile?.referred_by?d.referral_settings?.bonus_percent_on_deposit:null;amount.min=String(d.settings?.min_deposit||0);if(d.settings?.is_deposit_enabled===false){document.getElementById('depositBtn').disabled=true;box.textContent='Deposits are currently disabled by the administrator.';}const pct=Number(pd.profile?.deposit_bonus_percent_override??referralPct??d.settings?.default_deposit_bonus_percent??0);const amount=document.getElementById('depositAmount');const box=document.getElementById('depositBonusPreview');const update=()=>{const a=Number(amount.value||0),b=a*pct/100;box.textContent=`Current estimated bonus: ${pct}% · Bonus on this amount: Rs ${b.toFixed(2)} · Estimated total credit after approval: Rs ${(a+b).toFixed(2)}. Final bonus is confirmed by admin when the deposit is approved.`;};amount.addEventListener('input',update);update();}catch(e){console.debug(e);}}

async function loadDepositHistory(){const tbody=document.getElementById('depositHistory');if(!tbody)return;try{const r=await apiRequest('/api/user/deposits');const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Could not load deposits');tbody.innerHTML=(d.deposits||[]).map(x=>`<tr><td>Rs ${Number(x.amount||0).toFixed(2)}</td><td>Rs ${Number(x.bonus_amount||0).toFixed(2)}</td><td>${escapeHtml(x.payment_method||x.payment_accounts?.method||'-')}</td><td>${escapeHtml(x.transaction_id||'-')}</td><td><span class="badge">${escapeHtml(x.status)}</span></td><td>${new Date(x.created_at).toLocaleString()}</td></tr>`).join('')||'<tr><td colspan="6">No deposits yet</td></tr>';}catch(e){tbody.innerHTML=`<tr><td colspan="6">${escapeHtml(e.message)}</td></tr>`;}}
