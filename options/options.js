const patternsInput = document.getElementById('patterns');
const noWrapInput = document.getElementById('no-wrap');
const saveButton = document.getElementById('save');
const status = document.getElementById('status');

async function showSettings() {
  const settings = await loadSettings();
  patternsInput.value = settings.autoViewPatterns.join('\n');
  noWrapInput.checked = settings.noWrap;
}

async function saveSettings() {
  const autoViewPatterns = patternsInput.value
    .split('\n')
    .map(line => line.trim())
    .filter(line => line);
  await chrome.storage.sync.set({ autoViewPatterns, noWrap: noWrapInput.checked });
  status.textContent = 'Saved. Open pull request tabs pick this up right away.';
  setTimeout(() => { status.textContent = ''; }, 3000);
}

saveButton.addEventListener('click', saveSettings);
document.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key === 's') {
    event.preventDefault();
    saveSettings();
  }
});

showSettings();
