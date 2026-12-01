// Расширение «Меню на неделю» на сайте магазина (Е-доставка, Green) — работает в контексте страницы.
// Запускает того же помощника, что и закладка «🧺 Меню на неделю»:
//  • само — если вкладку открыли кнопкой «Собрать корзину» на сайте меню (метка #wm-auto в адресе);
//  • по нажатию на значок расширения (сигнал приходит из store.js событием weekmenu-run).
// Загружается только помощник с сайта меню на GitHub Pages — адрес зашит здесь и из страницы не берётся.
(() => {
  const SITE = 'https://dmitrydenschikov.github.io/MyFoodMenu/';
  const auto = /(^#|&)wm-auto(&|$)/.test(location.hash);
  if (auto) {
    // убираем метку сразу, чтобы обновление страницы (например, после добавления в корзину) не запускало сборку снова
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ничего */ }
  }
  function inject() {
    if (window.__wmConnector) { window.__wmConnector.show(); return; }
    const s = document.createElement('script');
    s.src = SITE + 'connector.js?v=' + Date.now();
    s.addEventListener('load', () => s.remove());
    (document.head || document.documentElement).appendChild(s);
  }
  const ready = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, { once: true }) : fn());
  if (auto) ready(inject);
  window.addEventListener('weekmenu-run', () => ready(inject));
})();
