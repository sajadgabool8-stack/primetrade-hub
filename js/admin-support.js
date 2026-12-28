document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadTickets();
});

async function loadTickets() {
  const tbody = document.getElementById('ticketTableBody');
  try {
    const res = await adminRequest('/api/admin/support');
    const data = await res.json();
    if (!data.success || !data.tickets || data.tickets.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="loading">No tickets found</td></tr>';
      return;
    }
    tbody.innerHTML = data.tickets.map(t => `
      <tr>
        <td>${escapeHtml(t.profiles?.email || '-') }</td>
        <td>${escapeHtml(t.subject || '-') }</td>
        <td>${escapeHtml(t.status || '-') }</td>
        <td>${t.created_at ? new Date(t.created_at).toLocaleString() : '-'}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="4" class="loading">Failed to load tickets</td></tr>';
  }
}