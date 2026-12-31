function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const profile = JSON.parse(localStorage.getItem('profile') || '{}');
    return { ...user, ...profile };
  } catch {
    return {};
  }
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  localStorage.removeItem('profile');
  window.location.href = '/login.html';
}

function adminLogout() {
  logout();
}

function isAdmin() {
  return getUser().role === 'admin';
}

function requireAdmin() {
  if (!getToken() || !isAdmin()) {
    window.location.href = '/login.html';
    return false;
  }
  return true;
}

async function adminRequest(url, options = {}) {
  const token = getToken();

  if (!token) {
    logout();
    throw new Error('Your session has expired. Please log in again.');
  }

  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  if (response.status === 401) {
    logout();
    throw new Error('Session expired. Please log in again.');
  }

  return response;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}