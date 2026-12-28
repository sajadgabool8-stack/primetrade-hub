// Admin authentication helpers
function getToken() {
  return localStorage.getItem('token');
}
function getUser() {
  try { return { ...JSON.parse(localStorage.getItem('user') || '{}'), ...JSON.parse(localStorage.getItem('profile') || '{}') }; }
  catch { return {}; }
}
function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  localStorage.removeItem('profile');
  window.location.href = '/login.html';
}
function isAdmin() {
  const user = getUser();
  return user.role === 'admin';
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
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + token,
    ...options.headers
  };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    logout();
    throw new Error('Session expired');
  }
  return res;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}
