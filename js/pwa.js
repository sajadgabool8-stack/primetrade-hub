(function(){
  let deferred=null;
  const addButton=()=>{
    const topbar=document.querySelector('.topbar');
    if(!topbar||document.getElementById('ptInstallApp'))return;
    const btn=document.createElement('button');btn.id='ptInstallApp';btn.type='button';btn.className='btn btn-secondary';btn.textContent='⬇ Download App';btn.style.marginRight='10px';
    const userInfo=topbar.querySelector('.user-info');
    if(userInfo)userInfo.prepend(btn);else topbar.appendChild(btn);
    btn.addEventListener('click',async()=>{
      if(deferred){deferred.prompt();await deferred.userChoice;deferred=null;btn.textContent='PrimeTrade App';return;}
      if(/iphone|ipad|ipod/i.test(navigator.userAgent)){alert('iPhone/iPad: Safari ke Share button par tap karein, phir “Add to Home Screen” select karein.');return;}
      alert('Browser menu (⋮) kholein aur “Install app” ya “Add to Home screen” select karein.');
    });
  };
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;addButton();});
  window.addEventListener('appinstalled',()=>{deferred=null;const b=document.getElementById('ptInstallApp');if(b)b.textContent='App Installed';});
  document.addEventListener('DOMContentLoaded',()=>{
    const head=document.head;
    if(head&&!head.querySelector('link[rel="manifest"]')){const l=document.createElement('link');l.rel='manifest';l.href='/manifest.webmanifest';head.appendChild(l);}
    if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(err=>console.warn('PWA registration failed',err));
    addButton();
  });
})();
