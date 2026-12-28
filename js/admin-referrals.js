document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadAdminReferrals();
});

async function loadAdminReferrals() {
  const tbody = document.getElementById('referralTableBody');
  try {
    const res = await adminRequest('/api/admin/referrals');
    const data = await res.json();
    if (!data.success || !data.referrals || data.referrals.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="loading">No referrals found</td></tr>';
      return;
    }
    tbody.innerHTML = data.referrals.map(r => `
      <tr>
        <td>${escapeHtml(r.referrer?.email || '-') }</td>
        <td>${escapeHtml(r.referred?.email || '-') }</td>
        <td>${r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="3" class="loading">Failed to load referrals</td></tr>';
  }
}