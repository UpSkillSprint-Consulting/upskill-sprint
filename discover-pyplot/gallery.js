const dialog = document.querySelector('dialog');
const enlarged = dialog.querySelector('img');
const title = dialog.querySelector('h2');

for (const link of document.querySelectorAll('a.plot')) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (typeof dialog.showModal !== 'function') return;
    event.preventDefault();

    const article = link.closest('article');
    const thumbnail = link.querySelector('img');
    title.textContent = article.querySelector('h2, h3').textContent;
    enlarged.src = link.href;
    enlarged.alt = thumbnail.alt;
    dialog.showModal();
  });
}
