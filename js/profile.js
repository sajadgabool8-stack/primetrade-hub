document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  const user = getUser();
  const profile = getProfile();
  document.getElementById('userEmail').textContent = user.email || 'User';
  const displayName = document.getElementById('profileDisplayName'); if (displayName) displayName.textContent = profile.full_name || 'My Account';
  const displayEmail = document.getElementById('profileDisplayEmail'); if (displayEmail) displayEmail.textContent = user.email || profile.email || '';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('fullName').value = profile.full_name || '';
  document.getElementById('phone').value = profile.whatsapp_number || profile.phone || '';
  const summary=document.getElementById('profileSummary'); if(summary) summary.innerHTML=[['Email',profile.email||user.email],['Referral code',profile.referral_code],['Available balance','Rs '+Number(profile.balance||0).toLocaleString()],['Held balance','Rs '+Number(profile.held_balance||0).toLocaleString()],['Tier',profile.tier||'Standard'],['Account status',profile.status||'—'],['Joined',profile.created_at?new Date(profile.created_at).toLocaleDateString():'—']].map(([k,v])=>`<div class="profile-item"><small>${escapeHtml(k)}</small><strong>${escapeHtml(v??'—')}</strong></div>`).join('');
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
      localStorage.setItem('profile', JSON.stringify({ ...profile, full_name, whatsapp_number:phone, phone, address }));
      msg.textContent = 'Profile updated successfully!'; showToast('Profile updated successfully','success');
      msg.classList.add('alert-success');
    } catch (err) {
      msg.textContent = err.message; showToast(err.message,'error');
      msg.classList.add('alert-error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Profile';
    }
  });
});