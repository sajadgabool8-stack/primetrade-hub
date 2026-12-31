document.addEventListener('DOMContentLoaded', async () => {
    if (!requireAdmin()) return;

    document.getElementById('adminEmail').textContent =
        getUser()?.email || 'Admin';

    document.getElementById('logoutBtn')
        .addEventListener('click', logout);

    document.getElementById('referralSettingsForm')
        .addEventListener('submit', saveReferralSettings);

    await loadAdminReferrals();
});

async function loadAdminReferrals() {
    const tbody = document.getElementById('referralTableBody');
    const bonusBody = document.getElementById('bonusTableBody');

    try {
        const response = await adminRequest('/api/admin/referrals');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.error || 'Could not load referrals');
        }

        const settings = data.settings || {};

        const fields = [
            ['defaultReferralPercent', settings.default_referral_percent],
            ['min1', settings.min_referrals_tier1],
            ['pct1', settings.percent_tier1],
            ['min2', settings.min_referrals_tier2],
            ['pct2', settings.percent_tier2],
            ['min3', settings.min_referrals_tier3],
            ['pct3', settings.percent_tier3],
            ['refBonus', settings.bonus_percent_on_deposit],
            ['requiredOrders', settings.required_completed_orders],
            ['minRefDeposit', settings.min_deposit_amount]
        ];

        fields.forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) element.value = value ?? 0;
        });

        const active = document.getElementById('referralActive');
        if (active) active.checked = settings.is_active !== false;

        // Referral members
        if (!data.referrals?.length) {
            tbody.innerHTML =
                '<tr><td colspan="6" class="loading">No referrals found</td></tr>';
        } else {
            tbody.innerHTML = data.referrals.map(item => `
                <tr>
                    <td>${escapeHtml(item.referrer?.email || '-')}</td>
                    <td>${escapeHtml(item.referred?.email || '-')}</td>
                    <td>${formatDate(item.created_at)}</td>
                    <td>${Number(item.bonus_percent || 0)}%</td>
                    <td>Rs ${Number(item.bonus_amount || 0).toFixed(2)}</td>
                    <td>${escapeHtml(item.status || 'pending')}</td>
                </tr>
            `).join('');
        }

        // Bonus history: read-only, no manual payout controls
        if (!data.bonuses?.length) {
            bonusBody.innerHTML =
                '<tr><td colspan="6">No bonus records</td></tr>';
        } else {
            bonusBody.innerHTML = data.bonuses.map(item => `
                <tr>
                    <td>${escapeHtml(item.referrer?.email || '-')}</td>
                    <td>Rs ${Number(item.amount || 0).toFixed(2)}</td>
                    <td>${escapeHtml(item.status || '-')}</td>
                    <td>${formatDate(item.created_at)}</td>
                    <td>${formatDate(item.paid_at)}</td>
                    <td>${escapeHtml(item.admin_note || '-')}</td>
                </tr>
            `).join('');
        }

    } catch (error) {
        tbody.innerHTML = `
            <tr><td colspan="6">${escapeHtml(error.message)}</td></tr>
        `;

        bonusBody.innerHTML = `
            <tr><td colspan="6">Unable to load bonus history</td></tr>
        `;
    }
}

function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? '-'
        : date.toLocaleString();
}

async function saveReferralSettings(event) {
    event.preventDefault();

    const getValue = id => {
        const element = document.getElementById(id);
        return element ? Number(element.value) : 0;
    };

    const values = {
        default_referral_percent: getValue('defaultReferralPercent'),
        min_referrals_tier1: getValue('min1'),
        percent_tier1: getValue('pct1'),
        min_referrals_tier2: getValue('min2'),
        percent_tier2: getValue('pct2'),
        min_referrals_tier3: getValue('min3'),
        percent_tier3: getValue('pct3'),
        bonus_percent_on_deposit: getValue('refBonus'),
        required_completed_orders: getValue('requiredOrders'),
        min_deposit_amount: getValue('minRefDeposit'),
        is_active: document.getElementById('referralActive').checked
    };

    if (Object.values(values).some(value =>
        typeof value === 'number' && !Number.isFinite(value)
    )) {
        showToast('Please enter valid numeric values', 'error');
        return;
    }

    if (
        values.min_referrals_tier1 < 1 ||
        values.min_referrals_tier2 <= values.min_referrals_tier1 ||
        values.min_referrals_tier3 <= values.min_referrals_tier2
    ) {
        showToast('Referral tier minimums must be in ascending order', 'error');
        return;
    }

    const button = event.submitter;
    if (button) button.disabled = true;

    try {
        const response = await adminRequest('/api/admin/referrals', {
            method: 'POST',
            body: JSON.stringify({
                action: 'update_settings',
                ...values
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.error || 'Could not save referral settings');
        }

        showToast('Referral settings saved successfully', 'success');
        await loadAdminReferrals();

    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        if (button) button.disabled = false;
    }
}