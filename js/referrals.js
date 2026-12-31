document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const user = getUser();
  const emailElement = document.getElementById('userEmail');
  const logoutButton = document.getElementById('logoutBtn');

  if (emailElement) {
    emailElement.textContent = user.email || 'User';
  }

  if (logoutButton) {
    logoutButton.addEventListener('click', logout);
  }

  await loadReferralData();
});

function referralEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function referralMoney(value) {
  return Number(value || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function referralStatusLabel(status) {
  const labels = {
    paid: 'Bonus Successfully Added',
    pending: 'Pending — Orders Required',
    eligible: 'Eligible',
    rejected: 'Rejected',
    waiting: 'Waiting for First Approved Deposit'
  };

  return labels[status] || labels.waiting;
}

function referralStatusClass(status) {
  if (status === 'paid') return 'paid';
  if (status === 'pending') return 'pending';
  if (status === 'eligible') return 'eligible';
  return 'waiting';
}

async function loadReferralData() {
  const linkInput = document.getElementById('referralLink');
  const tbody = document.getElementById('referralTableBody');
  const bonusBody = document.getElementById('referralBonusBody');
  const stats = document.getElementById('referralStats');

  try {
    const response = await apiRequest('/api/user/referrals');
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Unable to load referral data');
    }

    if (linkInput) {
      linkInput.value = data.referral_link ||
        `${window.location.origin}/register.html?ref=${encodeURIComponent(data.referral_code || '')}`;
    }

    // Referral overview.
    if (stats) {
      const statItems = [
        ['Total Registered Referrals', data.total_referrals || 0],
        ['Active Referrals', data.active_referrals || 0],
        ['Referral Deposits', `Rs ${referralMoney(data.referral_deposit_total)}`],
        ['Completed Orders', data.completed_orders || 0],
        ['Pending Bonus', `Rs ${referralMoney(data.pending_bonus)}`],
        ['Paid Bonus', `Rs ${referralMoney(data.total_bonus)}`]
      ];

      stats.innerHTML = statItems.map(([label, value]) => `
        <div class="stat-card">
          <div class="stat-label">${referralEscape(label)}</div>
          <div class="stat-value">${referralEscape(value)}</div>
        </div>
      `).join('');
    }

    renderReferralRules(data.rules);

    // Referral members.
    if (tbody) {
      const referrals = data.referrals || [];

      if (!referrals.length) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" class="loading">
              No referrals yet. Share your referral link to invite members.
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = referrals.map(referral => {
          const completed = Number(referral.completed_orders || 0);
          const required = Number(referral.required_orders ?? 2);
          const remaining = Math.max(
            0,
            Number(referral.remaining_orders ?? required - completed)
          );

          const progress = required > 0
            ? Math.min(100, Math.round(completed / required * 100))
            : 100;

          const status = referral.bonus_status === 'paid' ||
            referral.status === 'paid'
              ? 'paid'
              : referral.bonus_status === 'pending'
                ? 'pending'
                : referral.status === 'eligible'
                  ? 'eligible'
                  : referral.bonus_status === 'rejected'
                    ? 'rejected'
                    : 'waiting';

          let progressText = `${completed}/${required} completed`;

          if (status === 'paid') {
            progressText = 'Requirement completed';
          } else if (remaining > 0) {
            progressText += ` · ${remaining} remaining`;
          }

          const name =
            referral.referred_name ||
            referral.referred?.full_name ||
            'User';

          const email =
            referral.referred_email ||
            referral.referred?.email ||
            '-';

          const joined =
            referral.referred?.created_at ||
            referral.created_at;

          return `
            <tr>
              <td>${referralEscape(name)}</td>
              <td>${referralEscape(email)}</td>
              <td>${joined ? new Date(joined).toLocaleDateString() : '-'}</td>
              <td>Rs ${referralMoney(referral.first_approved_deposit)}</td>
              <td>${completed}</td>
              <td>
                <div class="referral-progress">
                  <span>${referralEscape(progressText)}</span>
                  <div class="referral-progress-track">
                    <div
                      class="referral-progress-fill"
                      style="width:${progress}%"
                    ></div>
                  </div>
                </div>
              </td>
              <td>${Number(referral.bonus_percent || 0)}%</td>
              <td>Rs ${referralMoney(referral.bonus_amount)}</td>
              <td>
                <span class="referral-status ${status}">
                  ${referralEscape(referralStatusLabel(status))}
                </span>
              </td>
            </tr>
          `;
        }).join('');
      }
    }

    // Referral bonus history.
    if (bonusBody) {
      const bonuses = data.bonuses || [];

      bonusBody.innerHTML = bonuses.length
        ? bonuses.map(bonus => {
            const status = bonus.status || 'pending';

            let details = 'Waiting for first approved deposit';

            if (status === 'paid') {
              details = 'Automatically credited to your balance';
            } else if (status === 'pending') {
              details = 'Waiting for required completed orders';
            } else if (status === 'rejected') {
              details = 'Bonus rejected';
            }

            return `
              <tr>
                <td>Rs ${referralMoney(bonus.amount)}</td>
                <td>
                  <span class="referral-status ${referralStatusClass(status)}">
                    ${referralEscape(referralStatusLabel(status))}
                  </span>
                </td>
                <td>
                  ${bonus.created_at
                    ? new Date(bonus.created_at).toLocaleString()
                    : '-'}
                </td>
                <td>
                  ${bonus.paid_at
                    ? new Date(bonus.paid_at).toLocaleString()
                    : '-'}
                </td>
                <td>${referralEscape(details)}</td>
              </tr>
            `;
          }).join('')
        : '<tr><td colspan="5">No referral bonus records yet</td></tr>';
    }

  } catch (error) {
    console.error('Referral page error:', error);

    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="loading">
            Failed to load referrals. Please refresh the page.
          </td>
        </tr>
      `;
    }

    if (bonusBody) {
      bonusBody.innerHTML = `
        <tr>
          <td colspan="5">Unable to load bonus history</td>
        </tr>
      `;
    }

    if (typeof showToast === 'function') {
      showToast(error.message || 'Failed to load referral data', 'error');
    }
  }
}

function renderReferralRules(rules) {
  const note = document.getElementById('referralEligibilityNote');
  if (!rules) return;

  const required = Number(rules.required_completed_orders ?? 2);
  const tier1 = Number(rules.min_referrals_tier1 ?? 1);
  const tier2 = Number(rules.min_referrals_tier2 ?? 10);
  const tier3 = Number(rules.min_referrals_tier3 ?? 20);

  const pct1 = Number(rules.percent_tier1 ?? 2);
  const pct2 = Number(rules.percent_tier2 ?? 3);
  const pct3 = Number(rules.percent_tier3 ?? 5);

  const minDeposit = Number(rules.min_deposit_amount ?? 0);

  const rulesList = document.querySelector(
    '#referralRules .referral-rules-list'
  );

  if (rulesList) {
    rulesList.innerHTML = `
      <li>Every new member who registers using your referral link is counted immediately.</li>
      <li>Commission is calculated only on the referred user's first approved deposit.</li>
      <li>${tier1}–${tier2 - 1} registered referrals: ${pct1}% commission.</li>
      <li>${tier2}–${tier3 - 1} registered referrals: ${pct2}% commission.</li>
      <li>${tier3} or more registered referrals: ${pct3}% commission.</li>
      <li>Minimum qualifying first deposit: Rs ${referralMoney(minDeposit)}.</li>
      <li>The bonus remains pending until ${required} successful orders are completed.</li>
      <li>After the required orders, the bonus is automatically credited to your balance.</li>
      <li>No administrator approval is required for referral payouts.</li>
    `;
  }

  if (note) {
    note.textContent =
      `Your commission is based on the first approved deposit. The bonus is automatically credited after ${required} completed orders.`;
  }
}

// Copy referral link.
async function copyLink() {
  const link = document.getElementById('referralLink');

  if (!link || !link.value) {
    if (typeof showToast === 'function') {
      showToast('Referral link is not ready yet', 'error');
    }
    return;
  }

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link.value);
    } else {
      link.focus();
      link.select();

      const copied = document.execCommand('copy');

      if (!copied) {
        throw new Error('Copy failed');
      }
    }

    if (typeof showToast === 'function') {
      showToast('Referral link copied', 'success');
    }

  } catch (error) {
    link.focus();
    link.select();

    if (typeof showToast === 'function') {
      showToast('Please copy the selected referral link', 'error');
    }
  }
}