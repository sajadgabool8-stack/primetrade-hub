document.addEventListener('DOMContentLoaded',()=>{
  if(!document.querySelector('.app')||location.pathname.startsWith('/admin/'))return;
  const items=[
    ['dashboard.html','⌂','Home'],
    ['products.html','▥','Invest'],
    ['deposit.html','▣','Wallet'],
    ['orders.html','◷','History'],
    ['profile.html','●','Profile']
  ];
  const current=location.pathname.split('/').pop()||'dashboard.html';
  const nav=document.createElement('nav');
  nav.className='mobile-bottom-nav';
  nav.setAttribute('aria-label','Primary navigation');
  nav.innerHTML=items.map(([href,icon,label])=>`<a href="/${href}" class="${current===href||((current==='withdraw.html')&&(href==='deposit.html'))?'active':''}"><span aria-hidden="true">${icon}</span><small>${label}</small></a>`).join('');
  document.body.appendChild(nav);
});
