const DEFAULT_SETTINGS = Object.freeze({
  autoViewPatterns: ['*.Designer.cs'],
  noWrap: false,
});

function loadSettings() {
  return chrome.storage.sync.get(DEFAULT_SETTINGS);
}
