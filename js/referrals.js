document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  await loadReferralData();
});

async function loadReferralData() {
  const linkInput = document.getElementById('referralLink');
  const tbody = document.getElementById('referralTableBody');

  try {
    const res = await apiRequest('/api/user/referrals');
    const data = await res.json();
    const stats=document.getElementById('referralStats'); if(stats) stats.innerHTML=[['Total referrals',data.total_referrals||0],['Active referrals',data.active_referrals||0],['Referral deposits','Rs '+Number(data.referral_deposit_total||0).toLocaleString()],['Completed orders',data.completed_orders||0],['Pending bonus','Rs '+Number(data.pending_bonus||0).toFixed(2)],['Paid bonus','Rs '+Number(data.total_bonus||0).toFixed(2)]].map(([k,v])=>`<div class="stat-card"><div class="stat-label">${k}</div><div class="stat-value">${v}</div></div>`).join('');
    const rules=data.rules;const rulesBox=document.getElementById('referralRules');if(rulesBox&&rules){const ul=rulesBox.querySelector('ul');ul.textContent='';[['Default',0,rules.default_referral_percent],['Tier 1',rules.min_referrals_tier1,rules.percent_tier1],['Tier 2',rules.min_referrals_tier2,rules.percent_tier2],['Tier 3',rules.min_referrals_tier3,rules.percent_tier3]].forEach(([name,min,pct])=>{const li=document.createElement('li');li.textContent=`${name}: ${min||0}+ referrals · ${pct||0}%`;ul.appendChild(li);});const li=document.createElement('li');li.textContent=`Eligibility: ${rules.required_completed_orders||0} completed orders and minimum deposit Rs ${rules.min_deposit_amount||0}.`;ul.appendChild(li);}
    const bonusBody=document.getElementById('referralBonusBody');
    if(bonusBody) bonusBody.innerHTML=(data.bonuses||[]).map(b=>`<tr><td>Rs ${Number(b.amount||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</td><td><span class="badge">${escapeHtml(b.status==='pending'?'Waiting for admin approval':b.status)}</span></td><td>${b.created_at?new Date(b.created_at).toLocaleString():'-'}</td><td>${b.paid_at?new Date(b.paid_at).toLocaleString():'-'}</td></tr>`).join('')||'<tr><td colspan="4">No referral bonus records yet</td></tr>';
    const baseUrl = window.location.origin;
    if (!data.success || !data.referral_code) throw new Error('Your referral code is not assigned yet. Please contact support.');
    linkInput.value = baseUrl + '/register.html?ref=' + encodeURIComponent(data.referral_code);

    if (!data.success || !data.referrals || data.referrals.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="loading">No referrals yet</td></tr>'; 
      return;
    }
    tbody.innerHTML = data.referrals.map(r => `
      <tr>
        <td>${escapeHtml(r.referred?.full_name || '-') }</td>
        <td>${escapeHtml(r.referred?.email || '-') }</td>
        <td>${r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</td><td>Rs ${Number(r.deposit_total||0).toFixed(2)}</td><td>${r.completed_orders||0}</td><td>${Number(r.bonus_percent||0)}%</td><td>Rs ${Number(r.bonus_amount||0).toFixed(2)}</td><td>${escapeHtml(r.status||'pending')}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="8" class="loading">Failed to load referrals</td></tr>';
  }
}

function copyLink() {
  const link = document.getElementById('referralLink');
  link.select();
  navigator.clipboard.writeText(link.value).then(() => {
    showToast('Referral link copied','success');
  });
}