document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadAllUsers();
});

async function loadAllUsers() {
  const tbody = document.getElementById('userTableBody');
  try {
    const res = await adminRequest('/api/admin/users');
    const data = await res.json();
    if (!data.success || !data.users || data.users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="loading">No users found</td></tr>';
      return;
    }
    tbody.innerHTML = data.users.map(u => {
      const badgeClass = u.role === 'admin' ? 'badge-success' : 'badge-warning';
      return `
        <tr>
          <td>${escapeHtml(u.full_name || '-')}</td>
          <td>${escapeHtml(u.email || '-')}</td>
          <td>Rs ${u.balance || 0}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(u.role || 'user')}</span></td>
          <td>${u.created_at ? new Date(u.created_at).toLocaleString() : '-'}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5" class="loading">Failed to load users</td></tr>';
  }
}