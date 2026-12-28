document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  const profile = getProfile();
  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('fullName').value = profile.full_name || '';
  document.getElementById('phone').value = profile.phone || '';
  document.getElementById('address').value = profile.address || '';

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const full_name = document.getElementById('fullName').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const address = document.getElementById('address').value.trim();
    const msg = document.getElementById('message');
    const btn = document.getElementById('updateBtn');

    msg.textContent = '';
    msg.className = 'alert';
    btn.disabled = true;
    btn.textContent = 'Updating...';

    try {
      const res = await apiRequest('/api/user/profile', {
        method: 'POST',
        body: JSON.stringify({ full_name, phone, address })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Update failed');
      localStorage.setItem('profile', JSON.stringify({ ...profile, full_name, phone, address }));
      msg.textContent = '✅ Profile updated successfully!';
      msg.classList.add('alert-success');
    } catch (err) {
      msg.textContent = '❌ ' + err.message;
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Profile';
    }
  });
});