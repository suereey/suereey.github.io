const englishArticle = document.documentElement.lang === 'en';

for (const button of document.querySelectorAll('[data-copy]')) {
  const promptText = document.getElementById(button.dataset.copy);
  button.hidden = false;
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promptText.textContent);
      button.textContent = englishArticle ? 'Copied' : '已复制';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(promptText);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = englishArticle ? 'Text selected for copying' : '已选中，可手动复制';
    }
  });
}
