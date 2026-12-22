// The view buttons in the top bar. Sandbox (tabs.js) handles Split and Unified.
(()=>{
  const nav=document.createElement('nav');
  nav.id='viewTabs';nav.setAttribute('aria-label','Chat layout and plugins');
  nav.innerHTML='<button data-view="unified">Unified</button><button data-view="split">Split</button><button data-view="plugins">Plugins</button>';
  $('.brand').after(nav);
  nav.onclick=e=>{if(e.target.closest('[data-view]')?.dataset.view==='plugins')window.openPlugins()};
})();
