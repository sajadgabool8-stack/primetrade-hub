document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAdmin()) return;

  const user = typeof getUser === 'function' ? getUser() : {};
  document.getElementById('adminEmail').textContent = user.email || 'Admin';

  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('supportChannelForm').addEventListener('submit', saveChannel);
  document.getElementById('channelReset').addEventListener('click', resetChannel);
  document.getElementById('adminTicketReply').addEventListener('submit', sendAdminReply);

  await Promise.all([loadChannels(), loadTickets()]);
});

let activeAdminTicketId = null;

function adminSupportEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

async function adminSupportRequest(url, options = {}) {
  const response = await adminRequest(url, options);
  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.error || 'Request failed');
  }

  return result;
}

function supportNotice(message, type = 'success') {
  if (typeof showToast === 'function') {
    showToast(message, type);
  } else {
    alert(message);
  }
}

// SUPPORT CHANNELS

async function loadChannels() {
  const tbody = document.getElementById('supportChannelsBody');

  try {
    const result = await adminSupportRequest('/api/admin/support-channels');

    tbody.innerHTML = (result.channels || []).map(channel => `
      <tr>
        <td>${adminSupportEscape(channel.type)}</td>
        <td>${adminSupportEscape(channel.title)}</td>
        <td>${adminSupportEscape(channel.value)}</td>
        <td>${channel.is_active ? 'Active' : 'Inactive'}</td>
        <td>
          <button class="btn btn-secondary btn-sm"
            data-action="edit-channel"
            data-id="${adminSupportEscape(channel.id)}">Edit</button>
          <button class="btn btn-secondary btn-sm"
            data-action="toggle-channel"
            data-id="${adminSupportEscape(channel.id)}">
            ${channel.is_active ? 'Deactivate' : 'Activate'}
          </button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="5">No support channels added.</td></tr>';

    tbody.querySelectorAll('[data-action]').forEach(button => {
      button.addEventListener('click', () => {
        const id = button.dataset.id;
        if (button.dataset.action === 'edit-channel') editChannel(id);
        if (button.dataset.action === 'toggle-channel') toggleChannel(id);
      });
    });
  } catch (error) {
    tbody.innerHTML = '<tr><td colspan="5">Unable to load support channels.</td></tr>';
    supportNotice(error.message, 'error');
  }
}

async function saveChannel(event) {
  event.preventDefault();

  const id = document.getElementById('channelId').value.trim();

  const payload = {
    title: document.getElementById('channelLabel').value.trim(),
    type: document.getElementById('channelType').value,
    value: document.getElementById('channelValue').value.trim(),
    is_active: document.getElementById('channelActive').value === 'true'
  };

  if (!payload.title || !payload.value) {
    return supportNotice('Display name and contact are required', 'warning');
  }

  if (id) payload.id = id;

  try {
    await adminSupportRequest('/api/admin/support-channels', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    resetChannel();
    supportNotice('Support contact saved successfully');
    await loadChannels();
  } catch (error) {
    supportNotice(error.message, 'error');
  }
}

async function editChannel(id) {
  try {
    const result = await adminSupportRequest('/api/admin/support-channels');
    const channel = (result.channels || []).find(item => String(item.id) === String(id));

    if (!channel) throw new Error('Support channel not found');

    document.getElementById('channelId').value = channel.id;
    document.getElementById('channelType').value = channel.type;
    document.getElementById('channelLabel').value = channel.title;
    document.getElementById('channelValue').value = channel.value;
    document.getElementById('channelActive').value = String(channel.is_active);

    document.getElementById('supportChannelForm')
      .scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    supportNotice(error.message, 'error');
  }
}

async function toggleChannel(id) {
  try {
    await adminSupportRequest('/api/admin/support-channels', {
      method: 'PATCH',
      body: JSON.stringify({ id, action: 'toggle' })
    });

    supportNotice('Support channel status updated');
    await loadChannels();
  } catch (error) {
    supportNotice(error.message, 'error');
  }
}

function resetChannel() {
  document.getElementById('supportChannelForm').reset();
  document.getElementById('channelId').value = '';
  document.getElementById('channelActive').value = 'true';
  document.getElementById('channelType').value = 'whatsapp';
}

// SUPPORT TICKETS

async function loadTickets() {
  const tbody = document.getElementById('ticketTableBody');

  try {
    const result = await adminSupportRequest('/api/admin/support');
    const tickets = result.tickets || [];

    tbody.innerHTML = tickets.map(ticket => `
      <tr>
        <td>${adminSupportEscape(ticket.profiles?.email || ticket.profiles?.full_name || 'User')}</td>
        <td>${adminSupportEscape(ticket.subject)}</td>
        <td>${adminSupportEscape(ticket.status)}</td>
        <td>${ticket.created_at
          ? adminSupportEscape(new Date(ticket.created_at).toLocaleString())
          : '-'}</td>
        <td>
          <button class="btn btn-secondary btn-sm"
            data-ticket-id="${adminSupportEscape(ticket.id)}">Open</button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="5">No support tickets found.</td></tr>';

    tbody.querySelectorAll('[data-ticket-id]').forEach(button => {
      button.addEventListener('click', () => openAdminTicket(button.dataset.ticketId));
    });
  } catch (error) {
    tbody.innerHTML = '<tr><td colspan="5">Unable to load support tickets.</td></tr>';
    supportNotice(error.message, 'error');
  }
}

async function openAdminTicket(id) {
  try {
    const result = await adminSupportRequest(
      '/api/admin/support?ticket_id=' + encodeURIComponent(id)
    );

    activeAdminTicketId = String(id);

    document.getElementById('adminTicketPanel').hidden = false;
    document.getElementById('adminTicketTitle').textContent =
      'Ticket: ' + (result.ticket?.subject || 'Support ticket');

    document.getElementById('adminTicketStatus').value =
      result.ticket?.status || 'pending';

    const thread = document.getElementById('adminTicketThread');

    thread.innerHTML = (result.messages || []).map(message => `
      <div class="chat-message ${message.is_admin ? 'admin' : 'user'}">
        <b>${message.is_admin ? 'PrimeTrade Support' : 'User'}</b>
        <p>${adminSupportEscape(message.message)}</p>
        <small>${message.created_at
          ? adminSupportEscape(new Date(message.created_at).toLocaleString())
          : ''}</small>
      </div>
    `).join('') || '<p>No messages yet.</p>';

    thread.scrollTop = thread.scrollHeight;

    document.getElementById('adminTicketPanel')
      .scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    supportNotice(error.message, 'error');
  }
}

async function sendAdminReply(event) {
  event.preventDefault();

  if (!activeAdminTicketId) {
    return supportNotice('Please open a ticket first', 'warning');
  }

  const messageField = document.getElementById('adminReplyText');
  const message = messageField.value.trim();
  const status = document.getElementById('adminTicketStatus').value;

  if (!message) {
    return supportNotice('Please enter a reply', 'warning');
  }

  try {
    await adminSupportRequest('/api/admin/support', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reply',
        ticket_id: activeAdminTicketId,
        message,
        status
      })
    });

    messageField.value = '';
    supportNotice('Reply sent successfully');

    await openAdminTicket(activeAdminTicketId);
    await loadTickets();
  } catch (error) {
    supportNotice(error.message, 'error');
  }
}