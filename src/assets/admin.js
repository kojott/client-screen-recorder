let hide;
document.addEventListener('click', async e => {
  const button = e.target.closest('[data-copy]');
  if (!button) return;
  const link = location.href.split(/[?#]/)[0] + button.dataset.copy;
  if (await copyText(link)) $('copied').textContent = t('js.copied');
  else prompt(t('js.copy_help'), link);
  clearTimeout(hide); hide = setTimeout(() => { $('copied').textContent = ''; }, 3000);
});
document.addEventListener('submit', e => {
  const question = e.target.dataset.confirm;
  if (question && !confirm(question)) e.preventDefault();
});
