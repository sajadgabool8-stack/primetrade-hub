document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();
  document.getElementById('userEmail').textContent = user.email || 'User';

  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('supportForm').addEventListener('submit', createTicket);
  document.getElementById('ticketSelect').addEventListener('change', loadThread);
  document.getElementById('ticketReplyForm').addEventListener('submit', replyTicket);

  await Promise.all([loadChannels(), loadTickets()]);
});

async function loadChannels() {
  const box = document.getElementById('supportChannels');

  try {
    const response = await apiRequest('/api/user/support-channels');
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load support contacts');
    }

    const channels = result.channels || [];

    if (!channels.length) {
      box.innerHTML = '<p class="muted">No support channels are currently available.</p>';
      return;
    }

    box.innerHTML = channels.map(channel => {
      const type = String(channel.type || '').toLowerCase();
      const value = String(channel.value || '').trim();

      let url = value;
      let icon = '💬';

      if (type === 'whatsapp') {
        icon = '🟢';
        url = /^https?:\/\//i.test(value)
          ? value
          : 'https://wa.me/' + value.replace(/\D/g, '');
      } else if (type === 'telegram') {
        icon = '✈️';
        url = /^https?:\/\//i.test(value)
          ? value
          : 'https://t.me/' + value.replace(/^@/, '');
      }

      if (!/^https?:\/\//i.test(url)) {
        return `
          <div class="card support-channel">
            <h3>${icon} ${escapeHtml(channel.title)}</h3>
            <p>${escapeHtml(channel.description || value)}</p>
          </div>`;
      }

      return `
        <div class="card support-channel">
          <h3>${icon} ${escapeHtml(channel.title)}</h3>
          <p>${escapeHtml(channel.description || '')}</p>
          <a class="btn btn-secondary" href="${escapeHtml(url)}"
             target="_blank" rel="noopener noreferrer">Contact Support</a>
        </div>`;
    }).join('');
  } catch (error) {
    box.innerHTML = '<p class="muted">Unable to load support contacts. Please try again later.</p>';
    showToast(error.message, 'error');
  }
}

async function createTicket(event) {
  event.preventDefault();

  const subject = document.getElementById('ticketSubject').value.trim();
  const message = document.getElementById('ticketMessage').value.trim();
  const button = document.getElementById('ticketBtn');

  if (!subject || !message) {
    return showToast('Subject and message are required', 'warning');
  }

  button.disabled = true;
  button.textContent = 'Sending...';

  try {
    const response = await apiRequest('/api/user/support', {
      method: 'POST',
      body: JSON.stringify({ subject, message })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Ticket creation failed');
    }

    document.getElementById('supportForm').reset();
    showToast('Support ticket created successfully', 'success');
    await loadTickets();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Send Ticket';
  }
}

async function loadTickets() {
  const select = document.getElementById('ticketSelect');

  try {
    const response = await apiRequest('/api/user/support');
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load tickets');
    }

    const tickets = result.tickets || [];

    select.innerHTML = tickets.map(ticket => `
      <option value="${escapeHtml(ticket.id)}">
        ${escapeHtml(ticket.subject)} · ${escapeHtml(ticket.status)}
      </option>
    `).join('') || '<option value="">No tickets</option>';

    if (tickets.length) {
      await loadThread();
    } else {
      document.getElementById('ticketThread').innerHTML =
        '<p class="muted">You have not created any support tickets yet.</p>';
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function loadThread() {
  const id = document.getElementById('ticketSelect').value;
  const box = document.getElementById('ticketThread');

  if (!id) {
    box.innerHTML = '<p class="muted">Select a ticket to view replies.</p>';
    return;
  }

  try {
    const response = await apiRequest(
      '/api/user/support?ticket_id=' + encodeURIComponent(id)
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Could not load conversation');
    }

    box.innerHTML = (result.messages || []).map(message => `
      <div class="chat-message ${message.is_admin ? 'admin' : 'user'}">
        <b>${message.is_admin ? 'PrimeTrade Support' : 'You'}</b>
        <p>${escapeHtml(message.message)}</p>
        <small>${message.created_at
          ? new Date(message.created_at).toLocaleString()
          : ''}</small>
      </div>
    `).join('') || '<p class="muted">No replies yet.</p>';

    box.scrollTop = box.scrollHeight;

    const ticket = result.ticket;
    const replyForm = document.getElementById('ticketReplyForm');
    const replyField = document.getElementById('ticketReply');

    const closed = ticket && ticket.status === 'closed';

    replyField.disabled = !!closed;
    replyForm.querySelector('button[type="submit"]').disabled = !!closed;

    if (closed) {
      replyField.placeholder = 'This ticket is closed.';
    } else {
      replyField.placeholder = 'Write your reply...';
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function replyTicket(event) {
  event.preventDefault();

  const id = document.getElementById('ticketSelect').value;
  const field = document.getElementById('ticketReply');
  const message = field.value.trim();

  if (!id) return showToast('Select a ticket first', 'warning');
  if (!message) return showToast('Enter your message', 'warning');

  try {
    const response = await apiRequest('/api/user/support', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reply',
        ticket_id: id,
        message
      })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Reply failed');
    }

    field.value = '';
    showToast('Reply sent successfully', 'success');
    await loadThread();
    await loadTickets();
  } catch (error) {
    showToast(error.message, 'error');
  }
}