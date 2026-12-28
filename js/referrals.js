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
    const baseUrl = window.location.origin;
    linkInput.value = baseUrl + '/register.html?ref=' + (data.referral_code || '');

    if (!data.success || !data.referrals || data.referrals.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="loading">No referrals yet</td></tr>';
      return;
    }
    tbody.innerHTML = data.referrals.map(r => `
      <tr>
        <td>${escapeHtml(r.referred?.full_name || '-') }</td>
        <td>${escapeHtml(r.referred?.email || '-') }</td>
        <td>${r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="3" class="loading">Failed to load referrals</td></tr>';
  }
}

function copyLink() {
  const link = document.getElementById('referralLink');
  link.select();
  navigator.clipboard.writeText(link.value).then(() => {
    alert('✅ Referral link copied!');
  });
}