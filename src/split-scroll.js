// Without line wrap, each side of a split diff scrolls sideways on its own while staying in
// step with the other, like VS Code's side-by-side diff. A side whose lines all fit stays put.
// The scrollbars live in a bar that sticks to the bottom of the window while the file is on screen.
const SPLIT_SIDES = ['left', 'right'];
const SPLIT_TABLE_SELECTOR = '.js-file table.file-diff-split';
const SPLIT_SCROLLBAR_CLASS = 'gep-split-scrollbar';
const WHEEL_LINE_HEIGHT = 40;

const splitScrolls = new WeakMap();

const splitDiffResizeObserver = new ResizeObserver(entries => {
  for (const entry of entries) splitScrolls.get(entry.target)?.measure();
});

function watchSplitDiffs() {
  for (const table of document.querySelectorAll(SPLIT_TABLE_SELECTOR)) {
    if (splitScrolls.has(table)) continue;
    splitScrolls.set(table, new SplitScroll(table));
    splitDiffResizeObserver.observe(table);
  }
}

function remeasureSplitDiffs() {
  for (const table of document.querySelectorAll(SPLIT_TABLE_SELECTOR)) splitScrolls.get(table)?.measure();
}

function codeLinesOf(table, side) {
  return table.querySelectorAll(`td.blob-code[data-split-side="${side}"] > .blob-code-inner`);
}

function widestOverflowOf(lines) {
  let widest = 0;
  for (const line of lines) widest = Math.max(widest, line.scrollWidth - line.clientWidth);
  return widest > 1 ? widest : 0;
}

// A shared CSS variable would be simpler, but changing one restyles every element in the table:
// several times slower than styling just the lines.
function shiftLines(lines, offset) {
  const transform = offset ? `translateX(${-offset}px)` : '';
  const clipPath = offset ? `inset(0 ${-offset}px 0 ${offset}px)` : '';
  for (const line of lines) {
    line.style.transform = transform;
    line.style.clipPath = clipPath;
  }
}

class SplitScroll {
  offset = 0;
  overflow = { left: 0, right: 0 };
  shiftedBy = { left: 0, right: 0 };
  scrollerPositions = { left: 0, right: 0 };
  renderScheduled = false;

  constructor(table) {
    this.table = table;
    this.bar = document.createElement('div');
    this.bar.className = SPLIT_SCROLLBAR_CLASS;
    this.bar.hidden = true;
    this.scrollers = Object.fromEntries(SPLIT_SIDES.map(side => [side, this.createScroller(side)]));

    const anchor = table.closest('.js-blob-wrapper') ?? table;
    if (anchor.nextElementSibling?.classList.contains(SPLIT_SCROLLBAR_CLASS)) anchor.nextElementSibling.remove();
    anchor.after(this.bar);
  }

  get canScroll() {
    return this.overflow.left > 0 || this.overflow.right > 0;
  }

  createScroller(side) {
    const scroller = document.createElement('div');
    scroller.className = 'gep-split-scroller';
    scroller.append(document.createElement('div'));
    // render() setting scrollLeft fires this too; only the user's own scrolling should move the other side.
    scroller.addEventListener('scroll', () => {
      const position = this.scrollerPositions[side];
      if (position !== null && Math.abs(scroller.scrollLeft - position) <= 1) return;
      this.scrollerPositions[side] = scroller.scrollLeft;
      this.scrollTo(scroller.scrollLeft);
    });
    this.bar.append(scroller);
    return scroller;
  }

  offsetOf(side) {
    return Math.min(this.offset, this.overflow[side]);
  }

  scrollTo(offset) {
    this.offset = Math.min(Math.max(offset, 0), Math.max(this.overflow.left, this.overflow.right));
    if (this.renderScheduled) return;
    this.renderScheduled = true;
    requestAnimationFrame(() => this.render());
  }

  // Once per frame: a wheel fires several events per frame, and on a page this size every
  // scrollLeft write costs milliseconds.
  render() {
    this.renderScheduled = false;
    for (const side of SPLIT_SIDES) {
      const sideOffset = this.offsetOf(side);
      if (sideOffset !== this.shiftedBy[side]) {
        shiftLines(codeLinesOf(this.table, side), sideOffset);
        this.shiftedBy[side] = sideOffset;
      }
      const position = this.scrollerPositions[side];
      if (position === null || Math.abs(sideOffset - position) > 1) {
        this.scrollers[side].scrollLeft = sideOffset;
        this.scrollerPositions[side] = sideOffset;
      }
    }
  }

  // Also runs when expanding hidden lines adds rows, and those still need shifting.
  measure() {
    const measurable = isNoWrapOn() && this.table.checkVisibility();
    for (const side of SPLIT_SIDES) {
      this.overflow[side] = measurable ? widestOverflowOf(codeLinesOf(this.table, side)) : 0;
      this.shiftedBy[side] = null;
      this.scrollerPositions[side] = null;
    }

    this.bar.hidden = !this.canScroll;
    if (this.canScroll) this.alignScrollersWithCode();
    this.scrollTo(this.offset);
    this.render();
  }

  alignScrollersWithCode() {
    let previousRight = this.bar.getBoundingClientRect().left;
    for (const side of SPLIT_SIDES) {
      const scroller = this.scrollers[side];
      const cell = this.table.querySelector(`td.blob-code[data-split-side="${side}"]`)?.getBoundingClientRect();
      scroller.hidden = !cell;
      if (!cell) continue;

      scroller.style.marginLeft = `${cell.left - previousRight}px`;
      scroller.style.width = `${cell.width}px`;
      scroller.firstElementChild.style.width = `${cell.width + this.overflow[side]}px`;
      previousRight = cell.right;
    }
  }
}

function horizontalWheelPixels(event) {
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX
    : event.shiftKey ? event.deltaY
    : 0;
  return event.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * WHEEL_LINE_HEIGHT : delta;
}

// The code cells clip their lines, so the browser has nothing to scroll sideways by itself.
function scrollSplitDiffOnWheel(event) {
  if (!isNoWrapOn() || !(event.target instanceof Element)) return;
  const pixels = horizontalWheelPixels(event);
  const scroll = pixels && splitScrolls.get(event.target.closest('table.file-diff-split'));
  if (!scroll?.canScroll) return;

  event.preventDefault();
  scroll.scrollTo(scroll.offset + pixels);
}
