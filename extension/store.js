// Расширение «Меню на неделю» на сайте магазина — изолированная часть.
// Принимает нажатие на значок расширения и передаёт его странице (store-main.js) событием weekmenu-run.
// Сам скрипт помощника вставляет store-main.js: вставка отсюда блокировалась бы политикой безопасности расширения.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.wm === 'run') {
    window.dispatchEvent(new CustomEvent('weekmenu-run'));
    reply({ ok: true });
  }
});
