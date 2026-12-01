// Расширение «Меню на неделю» на сайте магазина (Е-доставка, Green) — работает в контексте страницы.
// Запускает того же помощника, что и закладка «🧺 Меню на неделю»:
//  • само — если вкладку открыли кнопкой на сайте меню (метка #wm-auto в адресе);
//  • по нажатию на значок расширения (сигнал приходит из store.js событием weekmenu-run).
// Загружается только помощник с сайта меню на GitHub Pages — адрес зашит здесь и из страницы не берётся.
(() => {
  const SITE = 'https://dmitrydenschikov.github.io/MyFoodMenu/';
  const KEY = 'weekmenu-auto'; // та же метка, что снимает помощник (connector.js), когда сделал своё
  const marked = /(^#|&)wm-auto(&|$)/.test(location.hash);
  if (marked) {
    // убираем метку из адреса, а запоминаем её на 2 минуты в памяти вкладки: магазин иногда сам
    // перезагружает страницу сразу после открытия — тогда помощник запустится ещё раз
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ничего */ }
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) { /* ничего */ }
  }
  let pending = marked;
  try {
    const t = +sessionStorage.getItem(KEY);
    pending = t > 0 && Date.now() - t < 120000;
    if (!pending) sessionStorage.removeItem(KEY);
  } catch (e) { /* хранилище недоступно — обойдёмся меткой в адресе */ }

  function inject() {
    if (window.__wmConnector) { window.__wmConnector.show(); return; }
    if (document.querySelector('script[data-weekmenu]')) return; // уже загружается
    const s = document.createElement('script');
    s.src = SITE + 'connector.js?v=' + Date.now();
    s.dataset.weekmenu = '1';
    s.addEventListener('load', () => s.remove());
    s.addEventListener('error', () => s.remove());
    (document.head || document.documentElement).appendChild(s);
  }
  // само — когда страница догрузилась: если магазин перезагрузит её раньше, метка в памяти вкладки останется
  if (pending) {
    const go = () => setTimeout(inject, 400);
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  }
  window.addEventListener('weekmenu-run', () => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', inject, { once: true }) : inject()));
})();
