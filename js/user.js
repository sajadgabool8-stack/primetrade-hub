// User profile helpers
export function isAdmin() {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  return user.role === 'admin';
}

export function requireAdmin() {
  if (!requireAuth() || !isAdmin()) {
    window.location.href = '/dashboard.html';
    return false;
  }
  return true;
}