'use strict';
(() => {
  const menu = document.querySelector('.wb-tools');
  if (!menu) return;
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) menu.open = false; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  document.querySelector('#btnJump')?.addEventListener('click', () => { menu.open = false; });
})();
