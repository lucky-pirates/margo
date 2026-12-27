// The small menu under the mouse cursor after text is selected on a web page.
// Runs in every page as a content script (a plain script, not a module). It reads the selected
// text only to show the menu, and passes it to Margo only after a click on one of the actions.
(() => {
  // After an update Margo is injected again into open pages: the previous copy must go.
  globalThis.margoSelectionMenu?.remove();

  const GAP = 14; // px between the cursor and the menu
  const EDGE = 8; // px kept free at the edges of the window
  const MAX_TEXT = 100000;
  const AROUND = 700; // characters of surrounding text on each side

  const ICONS = {
    explain: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8', 'M12 16.8v.1'],
    translate: ['M3 6h11', 'M8.5 3.5V6', 'M12 6c-1 4-4.2 7.2-8 8.8', 'M5.5 9c1.2 2.5 3.6 4.6 6.5 5.8', 'm12.5 20.5 4.3-10 4.3 10', 'M14 17h5.6'],
    ask: ['M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.5A7.5 7.5 0 1 1 20 11.5Z'],
    summarize: ['M4 6h16', 'M4 11h16', 'M4 16h9'],
  };

  const CSS = `
    :host { all: initial; position: fixed; z-index: 2147483647; left: 0; top: 0; }
    .menu {
      display: flex; gap: 1px; padding: 3px; box-sizing: border-box;
      font: 13px/1.3 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #1f2a3c; background: #fff; border: 1px solid #dcdfe4; border-radius: 10px;
      box-shadow: 0 4px 16px rgb(20 28 42 / 18%);
    }
    button {
      all: unset; display: flex; align-items: center; gap: 5px; box-sizing: border-box;
      padding: 5px 9px; border-radius: 7px; cursor: pointer; white-space: nowrap;
      transition: background-color .15s ease-out;
    }
    button:hover, button:focus-visible { background: #f29d12; color: #1f2a3c; }
    svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; opacity: .8; }
    .note { padding: 5px 9px; max-width: 280px; }
    @media (prefers-color-scheme: dark) {
      .menu { color: #e6e7ea; background: #22232c; border-color: #383b41; box-shadow: 0 4px 16px rgb(0 0 0 / 45%); }
    }
  `;

  let host = null;
  let selectedNode = null; // where the selection is, to notice when that part of the page scrolls
  let selectionChanged = false;
  let turn = 0; // drops answers that arrive after the menu was closed or another text was selected

  const inMenu = (e) => !!host && e.composedPath().includes(host);

  function hide() {
    turn++;
    host?.remove();
    host = null;
  }

  function remove() {
    hide();
    for (const [target, type, fn] of LISTENERS) target.removeEventListener(type, fn, true);
  }

  /** Margo was updated or removed: this copy of the script can no longer reach it. */
  function orphaned() {
    if (chrome.runtime?.id) return false;
    remove();
    return true;
  }

  /** Text fields are left alone: there the menu would get in the way of writing. */
  function isEditable(node) {
    const e = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    return !!e && (e.isContentEditable || !!e.closest('input, textarea, select'));
  }

  function selectedText() {
    return String(window.getSelection() || '').trim();
  }

  /** A piece of the page around the selected text, so a single word can be explained in its context. */
  function textAround(selected) {
    if (selected.length > 2000) return '';
    const sel = window.getSelection();
    if (!sel.rangeCount) return '';
    let node = sel.getRangeAt(0).commonAncestorContainer;
    if (node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
    while (node?.parentElement && node !== document.body && (node.innerText || '').length < selected.length + 300) {
      node = node.parentElement;
    }
    const text = node?.innerText || '';
    const at = text.indexOf(selected);
    if (at < 0) return text.slice(0, 2 * AROUND);
    return text.slice(Math.max(0, at - AROUND), at + selected.length + AROUND).trim();
  }

  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ICONS[name] || []) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  /** Below the cursor; above it only when there is no room below. */
  function place(menu, x, y) {
    const { width, height } = menu.getBoundingClientRect();
    const left = Math.max(EDGE, Math.min(x - width / 2, window.innerWidth - width - EDGE));
    const fitsBelow = y + GAP + height + EDGE <= window.innerHeight;
    const top = fitsBelow ? y + GAP : Math.max(EDGE, y - GAP - height);
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  }

  function show(items, x, y) {
    host = document.createElement('margo-selection-menu');
    const root = host.attachShadow({ mode: 'closed' });
    // A constructed stylesheet works also on pages whose security policy forbids inline styles.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Margo');
    for (const { action, label } of items) {
      const b = document.createElement('button');
      b.setAttribute('role', 'menuitem');
      b.tabIndex = 0;
      b.append(icon(action), label);
      b.addEventListener('click', (e) => {
        if (e.isTrusted) run(action, menu, x, y); // the page itself cannot press the buttons
      });
      menu.append(b);
    }
    // Keeps the text selected while the menu is clicked.
    menu.addEventListener('mousedown', (e) => e.preventDefault());
    root.append(menu);
    document.documentElement.append(host);
    place(menu, x, y);
  }

  async function run(action, menu, x, y) {
    if (orphaned()) return;
    const text = selectedText().slice(0, MAX_TEXT);
    if (!text) return hide();
    const around = action === 'explain' || action === 'ask' ? textAround(text) : '';
    const mine = turn;
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ type: 'selection-action', action, text, around });
    } catch {
      /* handled below as a reply that says nothing */
    }
    if (mine !== turn) return;
    if (!reply?.note) return hide();
    menu.textContent = '';
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = reply.note;
    menu.append(note);
    place(menu, x, y);
  }

  function onMouseDown(e) {
    if (inMenu(e)) return;
    hide();
    selectionChanged = false;
  }

  function onMouseUp(e) {
    if (e.button !== 0 || !e.isTrusted || inMenu(e)) return;
    const target = e.composedPath()[0];
    const { clientX: x, clientY: y } = e;
    // The browser updates the selection only after this event.
    setTimeout(async () => {
      const text = selectedText();
      // Clicks that leave an older selection as it was do not bring the menu back.
      if (!selectionChanged || !/[\p{L}\p{N}]/u.test(text)) return;
      const node = window.getSelection().anchorNode;
      if (isEditable(target) || isEditable(node) || isEditable(document.activeElement)) return;
      if (orphaned()) return;
      hide();
      const mine = turn;
      let items = null;
      try {
        items = await chrome.runtime.sendMessage({ type: 'selection-menu' });
      } catch {
        return;
      }
      if (mine !== turn || !items?.length) return;
      selectedNode = node;
      show(items, x, y);
    }, 20);
  }

  function onScroll(e) {
    if (host && e.target.contains?.(selectedNode)) hide();
  }

  const LISTENERS = [
    [window, 'mousedown', onMouseDown],
    [window, 'mouseup', onMouseUp],
    [window, 'scroll', onScroll],
    [window, 'resize', hide],
    [window, 'keydown', (e) => e.key === 'Escape' && hide()],
    [document, 'selectionchange', () => (selectionChanged = true)],
  ];
  for (const [target, type, fn] of LISTENERS) target.addEventListener(type, fn, { capture: true, passive: true });
  globalThis.margoSelectionMenu = { remove };
})();
