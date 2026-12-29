(function(){
  window.showToast = function(message, type='info') {
    const icons={success:'✓',error:'!',warning:'⚠',info:'i'};
    const node=document.createElement('div'); node.className='pt-toast pt-toast-'+type; node.setAttribute('role','status');
    node.innerHTML='<span class="pt-toast-icon">'+icons[type]+'</span><span class="pt-toast-message"></span><button class="pt-toast-close" aria-label="Close">×</button>';
    node.querySelector('.pt-toast-message').textContent=String(message||'');
    node.querySelector('.pt-toast-close').onclick=()=>node.remove();
    document.body.appendChild(node); requestAnimationFrame(()=>node.classList.add('visible'));
    setTimeout(()=>{node.classList.remove('visible');setTimeout(()=>node.remove(),250)},4200);
  };
})();
