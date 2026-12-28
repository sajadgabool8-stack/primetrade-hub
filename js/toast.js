// Simple toast notifications
export function toast(message, type = 'info') {
  const colors = {
    success: '#10b981',
    error: '#ef4444',
    warning: '#f59e0b',
    info: '#3b82f6'
  };
  const box = document.createElement('div');
  box.style.cssText = `
    position: fixed; top: 20px; right: 20px; background: ${colors[type]};
    color: #0f172a; padding: 14px 24px; border-radius: 12px;
    font-weight: 700; z-index: 9999; box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  `;
  box.textContent = message;
  document.body.appendChild(box);
  setTimeout(() => box.style.opacity = '0', 3500);
  setTimeout(() => box.remove(), 4000);
}