// Нажатие на значок расширения: на сайте магазина — запустить помощника,
// на любой другой странице — открыть список покупок на сайте меню.
const SITE = 'https://dmitrydenschikov.github.io/MyFoodMenu/';

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { wm: 'run' });
  } catch (e) {
    // на этой вкладке нет магазина (или её открыли до установки расширения)
    await chrome.tabs.create({ url: SITE + 'shopping.html' });
  }
});
