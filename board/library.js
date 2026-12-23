// The view buttons in the top bar. Sandbox (tabs.js) handles Split and Unified.
(()=>{
  const nav=document.createElement('nav');
  nav.id='viewTabs';nav.setAttribute('aria-label','Chat layout and plugins');
  nav.innerHTML='<button data-view="unified">Unified</button><button data-view="split">Split</button><button data-view="plugins" aria-haspopup="dialog" aria-expanded="false">Plugins<svg viewBox="0 0 12 12" class="chev" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5"/></svg></button>';
  $('.brand').after(nav);
  nav.onclick=e=>{if(e.target.closest('[data-view]')?.dataset.view==='plugins')window.pluginMenu(e.target.closest('[data-view]'))};
})();
