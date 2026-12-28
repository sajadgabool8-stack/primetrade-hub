document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('supportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = document.getElementById('ticketSubject').value.trim();
    const message = document.getElementById('ticketMessage').value.trim();
    const msg = document.getElementById('message');
    const btn = document.getElementById('ticketBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Sending...';

    try {
      const res = await apiRequest('/api/user/support', {
        method: 'POST',
        body: JSON.stringify({ subject, message })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to send ticket');
      msg.textContent = '✅ Support ticket sent successfully!';
      msg.classList.add('alert-success');
      e.target.reset();
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Ticket';
    }
  });
});