document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);
  await loadMessages();
});

async function loadMessages() {
  const container = document.getElementById('messageList');
  try {
    const res = await apiRequest('/api/user/messages');
    const data = await res.json();
    if (!data.success || !data.messages || data.messages.length === 0) {
      container.innerHTML = '<div class="loading">No messages yet</div>';
      return;
    }
    const unread=(data.messages||[]).filter(m=>!m.is_read); if(unread.length){ showToast(`You have ${unread.length} unread admin message(s)`,'info'); await apiRequest('/api/user/messages',{method:'POST',body:JSON.stringify({action:'mark_read',ids:unread.map(m=>m.id)})}); }
    container.innerHTML = data.messages.map(m => `
      <div class="message-item">
        <h4>${escapeHtml(m.subject || 'Message')}</h4>
        <p>${escapeHtml(m.content || m.message || '')}</p>
        <small style="color:#94a3b8;">${m.created_at ? new Date(m.created_at).toLocaleString() : ''}</small>
      </div>
    `).join('');
  } catch (err) {
    console.error(err);
    container.innerHTML = '<div class="loading">Failed to load messages</div>';
  }
}