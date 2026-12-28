function getToken() {
  return localStorage.getItem('token');
}
function getRefreshToken() {
  return localStorage.getItem('refresh_token');
}
function getUser() {
  try { return { ...JSON.parse(localStorage.getItem('user') || '{}'), ...JSON.parse(localStorage.getItem('profile') || '{}') }; }
  catch { return {}; }
}
function getProfile() {
  try { return JSON.parse(localStorage.getItem('profile') || '{}'); }
  catch { return {}; }
}

function setAuth(token, refreshToken, user, profile = null) {
  localStorage.setItem('token', token);
  if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
  if (user) localStorage.setItem('user', JSON.stringify(user));
  if (profile) localStorage.setItem('profile', JSON.stringify(profile));
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  localStorage.removeItem('profile');
  window.location.href = '/login.html';
}

function requireAuth() {
  if (!getToken()) {
    window.location.href = '/login.html';
    return false;
  }
  return true;
}

async function apiRequest(url, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  if (token) headers['Authorization'] = 'Bearer ' + token;

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    logout();
    throw new Error('Session expired. Please login again.');
  }
  return res;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}

function safeImageUrl(value) { const raw = String(value || ''); return /^https?:\/\//i.test(raw) ? raw : '/placeholder.svg'; }
