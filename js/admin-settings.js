document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;
  document.getElementById('adminEmail').textContent = getUser().email || 'Admin';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('messageForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = document.getElementById('msgSubject').value.trim();
    const content = document.getElementById('msgContent').value.trim();
    const msg = document.getElementById('message');
    const btn = document.getElementById('sendMsgBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Sending...';

    try {
      const res = await adminRequest('/api/admin/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'broadcast', subject, content })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to send message');
      msg.textContent = '✅ Global message sent successfully!';
      msg.classList.add('alert-success');
      e.target.reset();
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Message';
    }
  });
});