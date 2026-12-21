// Supports both GitHub diff pages: the newer React one at /pull/N/changes
// and the classic server-rendered one at /pull/N/files.
const FILE_SELECTOR = [
  '[role="region"][id^="diff-"]',
  '[class*="diffTargetable"][id^="diff-"]',
  'div.js-file[id^="diff-"]',
].join(',');
const FILE_ID_PATTERN = /^diff-[0-9a-f]{20,}$/;
const HEADER_SELECTOR = '[data-diff-header-wrapper], .file-header';
const VIEWED_TOGGLE_SELECTOR = [
  'button[aria-pressed][aria-label="Viewed"]',
  'button[aria-pressed][aria-label="Not Viewed"]',
  'input.js-reviewed-checkbox',
].join(',');
const PULL_REQUEST_PATH = /^\/[^/]+\/[^/]+\/pull\/\d+/;
const DIFF_PAGE_PATH = /^\/[^/]+\/[^/]+\/pull\/\d+\/(files|changes)(\/|$)/;
const NO_WRAP_CLASS = 'gep-nowrap';

let autoViewPatterns = [];
let reviewStepRunning = false;
const autoViewSeen = new Set();

function isDiffPage() {
  return DIFF_PAGE_PATH.test(location.pathname);
}

function diffFiles() {
  return [...document.querySelectorAll(FILE_SELECTOR)].filter(file =>
    FILE_ID_PATTERN.test(file.id)
    && !file.parentElement.closest(FILE_SELECTOR)
    && file.checkVisibility());
}

function viewedToggleOf(file) {
  return file.querySelector(VIEWED_TOGGLE_SELECTOR);
}

function isViewed(file) {
  const toggle = viewedToggleOf(file);
  if (!toggle) return null;
  return toggle instanceof HTMLInputElement
    ? toggle.checked
    : toggle.getAttribute('aria-pressed') === 'true';
}

function filePath(file) {
  const headingId = file.getAttribute('aria-labelledby');
  const text = file.dataset.tagsearchPath
    ?? file.querySelector('.file-header[data-path]')?.dataset.path
    ?? (headingId && document.getElementById(headingId)?.textContent)
    ?? file.querySelector('h3')?.textContent
    ?? '';
  return renamedFileTarget(text.replace(/[\u200e\u200f]/g, '')).trim();
}

function renamedFileTarget(text) {
  return text.split(/\s+→\s+|\s{2,}/).filter(part => part.trim()).at(-1) ?? '';
}

function scrollContainerOf(element) {
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return null;
}

function visibleAreaOf(scrollContainer) {
  if (!scrollContainer) return { top: 0, bottom: window.innerHeight };
  const rect = scrollContainer.getBoundingClientRect();
  return { top: Math.max(rect.top, 0), bottom: Math.min(rect.bottom, window.innerHeight) };
}

function scrollDown(scrollContainer, pixels) {
  (scrollContainer ?? window).scrollBy({ top: pixels, behavior: 'instant' });
}

function headerOf(file) {
  return file.querySelector(HEADER_SELECTOR);
}

function headerHeightOf(file) {
  return headerOf(file)?.getBoundingClientRect().height ?? 0;
}

// The y where the file's header sits once it sticks, just below GitHub's own sticky toolbar.
function stickyHeaderTopOf(file, visibleArea) {
  const header = headerOf(file);
  const stickyElement = [header, header?.firstElementChild]
    .find(element => element && getComputedStyle(element).position === 'sticky');
  const offset = stickyElement ? parseFloat(getComputedStyle(stickyElement).top) || 0 : 0;
  return visibleArea.top + offset;
}

// Viewed files that are fully on screen are skipped: at the bottom of the page the last
// files can't scroll up to the top, so they would otherwise never get their turn.
function fileToReviewOf(files, visibleArea) {
  return files.find(file =>
    file.getBoundingClientRect().bottom - headerHeightOf(file) > stickyHeaderTopOf(file, visibleArea) + 1
    && !(isViewed(file) === true && isEndVisible(file, visibleArea)));
}

function isEndVisible(file, visibleArea) {
  return file.getBoundingClientRect().bottom <= visibleArea.bottom + 1;
}

function scrollOnePage(file, scrollContainer, visibleArea) {
  const contentTop = stickyHeaderTopOf(file, visibleArea) + headerHeightOf(file);
  const cutOffRowTop = rowCutOffAtBottom(file, visibleArea)?.getBoundingClientRect().top;
  const distance = cutOffRowTop > contentTop ? cutOffRowTop - contentTop : visibleArea.bottom - contentTop;
  scrollDown(scrollContainer, Math.max(distance, 40));
}

function rowCutOffAtBottom(file, visibleArea) {
  const fileRect = file.getBoundingClientRect();
  const row = document.elementFromPoint(fileRect.left + fileRect.width / 2, visibleArea.bottom - 1)?.closest('tr');
  if (!row || !file.contains(row)) return null;
  return row.getBoundingClientRect().bottom > visibleArea.bottom + 1 ? row : null;
}

function distanceToStickyPosition(fileId) {
  const file = document.getElementById(fileId);
  if (!file) return 0;
  const visibleArea = visibleAreaOf(scrollContainerOf(file));
  return file.getBoundingClientRect().top - stickyHeaderTopOf(file, visibleArea);
}

function scrollFileToTop(fileId) {
  const file = document.getElementById(fileId);
  if (file) scrollDown(scrollContainerOf(file), distanceToStickyPosition(fileId));
}

async function reviewStep({ markEvenIfEndNotVisible }) {
  const files = diffFiles();
  if (files.length === 0) return;

  const scrollContainer = scrollContainerOf(files[0]);
  const visibleArea = visibleAreaOf(scrollContainer);
  const file = fileToReviewOf(files, visibleArea);
  if (!file) {
    showToast('No unviewed files from here down');
    return;
  }
  if (file.getBoundingClientRect().top >= visibleArea.bottom) {
    scrollFileToTop(file.id);
    return;
  }

  if (!markEvenIfEndNotVisible && !isEndVisible(file, visibleArea)) {
    scrollOnePage(file, scrollContainer, visibleArea);
    return;
  }

  const next = files.slice(files.indexOf(file) + 1).find(candidate => isViewed(candidate) !== true);
  const marked = await markViewed(file.id);
  if (!marked) return;

  if (!next) {
    showToast('No unviewed files below this one');
    return;
  }
  await scrollFileToTopOnceSettled(next.id);
}

// Marks every file from the top of the pull request up to the one you're reading,
// that one included only when its end is on screen.
async function markScrolledPastFilesViewed() {
  const files = diffFiles();
  if (files.length === 0) return;

  const visibleArea = visibleAreaOf(scrollContainerOf(files[0]));
  const current = fileToReviewOf(files, visibleArea);
  const currentFullySeen = current && isEndVisible(current, visibleArea);
  const seenCount = current ? files.indexOf(current) + (currentFullySeen ? 1 : 0) : files.length;
  const unviewedIds = files.slice(0, seenCount).filter(file => isViewed(file) === false).map(file => file.id);
  if (unviewedIds.length === 0) {
    showToast('All files above are already viewed');
    return;
  }

  const fileToKeepInPlace = currentFullySeen ? null : current;
  const topBeforeMarking = fileToKeepInPlace?.getBoundingClientRect().top;
  const markedCount = await clickViewedToggles(unviewedIds);
  showToast(`Marked ${markedCount} file${markedCount === 1 ? '' : 's'} as viewed`);

  if (fileToKeepInPlace) {
    await afterLayoutSettles();
    const file = document.getElementById(fileToKeepInPlace.id);
    if (file) scrollDown(scrollContainerOf(file), file.getBoundingClientRect().top - topBeforeMarking);
  } else if (currentFullySeen) {
    const next = files.slice(seenCount).find(file => isViewed(file) !== true);
    if (next) await scrollFileToTopOnceSettled(next.id);
  }
}

async function scrollFileToTopOnceSettled(fileId) {
  await afterLayoutSettles();
  scrollFileToTop(fileId);
  await sleep(300);
  if (Math.abs(distanceToStickyPosition(fileId)) > 2) scrollFileToTop(fileId);
}

async function clickViewedToggles(fileIds) {
  let clickedCount = 0;
  for (const fileId of fileIds) {
    const file = document.getElementById(fileId);
    if (file && isViewed(file) === false) {
      viewedToggleOf(file).click();
      clickedCount++;
      await sleep(100);
    }
  }
  return clickedCount;
}

async function markViewed(fileId) {
  const file = () => document.getElementById(fileId);
  const toggle = viewedToggleOf(file());
  if (!toggle) {
    showToast('No "Viewed" checkbox on this file. Are you signed in to GitHub?');
    return false;
  }
  if (isViewed(file()) === true) return true;

  toggle.click();
  return waitUntil(() => file() && isViewed(file()) === true, 2000);
}

function pullRequestKey() {
  return location.pathname.match(PULL_REQUEST_PATH)?.[0];
}

// A file is only ever auto-marked once per page load, so un-marking it by hand sticks.
async function autoViewMatchingFiles() {
  if (!isDiffPage() || autoViewPatterns.length === 0) return;

  const toMark = [];
  for (const file of diffFiles()) {
    const key = `${pullRequestKey()}|${file.id}`;
    const viewed = isViewed(file);
    if (viewed === null || autoViewSeen.has(key)) continue;
    if (!findMatchingPattern(filePath(file), autoViewPatterns)) continue;

    autoViewSeen.add(key);
    if (!viewed) toMark.push(file.id);
  }

  const markedCount = await clickViewedToggles(toMark);
  if (markedCount > 0) {
    showToast(`Marked ${markedCount} generated file${markedCount === 1 ? '' : 's'} as viewed`);
  }
}

function isNoWrapOn() {
  return document.documentElement.classList.contains(NO_WRAP_CLASS);
}

// Split diffs give each side a fixed half of the table, so without wrapping the old side's
// long lines would run over the new side. Widening the table keeps both halves equal.
function fitSplitDiffToLongestLine(table) {
  table.style.width = '';
  if (!isNoWrapOn() || !table.checkVisibility()) return;

  const lineNumbersWidth = [...table.querySelectorAll('col[width]')]
    .reduce((sum, column) => sum + Number(column.getAttribute('width')), 0);
  const longestLine = Math.max(0, ...Array.from(
    table.querySelectorAll('td.blob-code:not(.blob-code-hunk)'),
    cell => cell.scrollWidth));
  const neededWidth = lineNumbersWidth + 2 * longestLine;
  if (neededWidth > table.clientWidth + 2) table.style.width = `${neededWidth}px`;
}

// Fires when a table first shows, when a collapsed file opens and when context lines are added.
const splitDiffResizeObserver = new ResizeObserver(entries => {
  for (const entry of entries) fitSplitDiffToLongestLine(entry.target);
});

function watchSplitDiffs() {
  for (const table of document.querySelectorAll('.js-file table.file-diff-split:not([data-gep-watched])')) {
    table.dataset.gepWatched = '';
    splitDiffResizeObserver.observe(table);
  }
}

function refitSplitDiffs() {
  document.querySelectorAll('table[data-gep-watched]').forEach(fitSplitDiffToLongestLine);
}

let pageScanScheduled = false;

function schedulePageScan() {
  if (pageScanScheduled || !isDiffPage()) return;
  pageScanScheduled = true;
  setTimeout(() => {
    pageScanScheduled = false;
    watchSplitDiffs();
    autoViewMatchingFiles();
  }, 300);
}

function isTypingTarget(element) {
  return element instanceof Element && (
    element.isContentEditable
    || element.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit])'));
}

function onKeyDown(event) {
  if (event.code !== 'Space' || !event.ctrlKey || event.metaKey) return;
  if (!isDiffPage() || isTypingTarget(event.target)) return;

  event.preventDefault();
  event.stopPropagation();
  if (event.repeat || reviewStepRunning) return;

  reviewStepRunning = true;
  const step = event.altKey
    ? markScrolledPastFilesViewed()
    : reviewStep({ markEvenIfEndNotVisible: event.shiftKey });
  step.finally(() => { reviewStepRunning = false; });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Background tabs don't run animation frames, so don't wait on one forever.
function nextFrame() {
  return new Promise(resolve => {
    requestAnimationFrame(() => resolve());
    setTimeout(resolve, 50);
  });
}

async function afterLayoutSettles() {
  await nextFrame();
  await nextFrame();
}

async function waitUntil(condition, timeoutMs) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (condition()) return true;
    await nextFrame();
  }
  return condition();
}

let toastTimer;

function showToast(message) {
  let toast = document.getElementById('gep-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'gep-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('gep-toast-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('gep-toast-visible'), 3000);
}

function applySettings(settings) {
  autoViewPatterns = settings.autoViewPatterns;
  document.documentElement.classList.toggle(NO_WRAP_CLASS, settings.noWrap);
  refitSplitDiffs();
  schedulePageScan();
}

async function start() {
  window.addEventListener('keydown', onKeyDown, true);
  new MutationObserver(schedulePageScan).observe(document.documentElement, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener(async () => applySettings(await loadSettings()));
  applySettings(await loadSettings());
}

start();
