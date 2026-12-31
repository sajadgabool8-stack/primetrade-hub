document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();

  document.getElementById('userEmail').textContent = user.email || 'User';
  document.getElementById('logoutBtn').addEventListener('click', logout);

  await loadDashboard();
  await loadRewards();
});

async function loadDashboard() {
  try {
    const response = await apiRequest('/api/user/dashboard');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Dashboard unavailable');
    }

    const stats = data.stats || {};
    const signup = data.signup_bonus || {};

    document.getElementById('balance').textContent =
      'Rs ' + Number(stats.balance || 0).toLocaleString();

    document.getElementById('heldBalance').textContent =
      'Rs ' + Number(stats.held_balance || 0).toLocaleString();

    document.getElementById('totalBalance').textContent =
      'Rs ' + (
        Number(stats.balance || 0) +
        Number(stats.held_balance || 0)
      ).toLocaleString();

    document.getElementById('totalInvested').textContent =
      'Rs ' + Number(stats.total_deposits || 0).toLocaleString();

    document.getElementById('totalProfit').textContent =
      'Rs ' + Number(stats.total_profit || 0).toLocaleString();

    document.getElementById('referralEarnings').textContent =
      'Rs ' + Number(stats.referral_earnings || 0).toLocaleString();

    const banner = document.getElementById('signupBonusBanner');

    if (banner) {
      banner.hidden = !signup.show_banner;

      if (signup.profile_complete && !signup.paid) {
        banner.querySelector('p').textContent =
          'Your profile is complete. Your Rs. 200 signup bonus is being processed.';
        banner.querySelector('a').hidden = true;
      }
    }

    const body = document.getElementById('recentOrders');

    body.innerHTML = data.recent_orders?.length
      ? data.recent_orders.map(order => `
          <tr>
            <td>${escapeHtml(order.product_name || order.products?.name || 'Order')}</td>
            <td>Rs ${Number(order.amount || 0).toFixed(2)}</td>
            <td>Rs ${Number(order.profit_amount || 0).toFixed(2)}</td>
            <td><span class="badge">${escapeHtml(order.status || '')}</span></td>
            <td>${new Date(order.created_at).toLocaleDateString()}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="loading">No orders yet</td></tr>';

  } catch (error) {
    console.error(error);
    showToast(error.message, 'error');
  }
}

async function loadRewards() {
  const body = document.getElementById('rewardLedger');
  if (!body) return;

  try {
    const response = await apiRequest('/api/user/rewards');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Rewards unavailable');
    }

    body.innerHTML = (data.rewards || []).map(reward => `
      <tr>
        <td>${escapeHtml(reward.description || 'Reward')}</td>
        <td>Rs ${Number(reward.amount || 0).toFixed(2)}</td>
        <td><span class="badge">${escapeHtml(reward.status || '')}</span></td>
        <td>${reward.created_at ? new Date(reward.created_at).toLocaleString() : '-'}</td>
      </tr>
    `).join('') || `
      <tr>
        <td colspan="4">
          ${data.profile_complete
            ? 'No rewards yet.'
            : 'Complete your full name, address and WhatsApp number to receive your Rs. 200 signup bonus.'}
        </td>
      </tr>
    `;

  } catch (error) {
    console.error(error);
    body.innerHTML = `
      <tr><td colspan="4">${escapeHtml(error.message || 'Rewards unavailable')}</td></tr>
    `;
  }
}