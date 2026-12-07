'use strict';

function installComparisonMenu(comparison, views, { isReady, canExport, onExport, onMode, onFileInfo }) {
  const menu = document.querySelector('.comparison-menu');
  const fileActions = menu.querySelector('[data-file-actions]');
  const fileActionsSeparator = menu.querySelector('[data-file-actions-separator]');
  const comparisonActions = menu.querySelector('[data-comparison-actions]');
  const items = [...menu.querySelectorAll('button')];
  const enabledItems = () => items.filter(item => !item.disabled && !item.closest('[hidden]'));
  let focusTarget;
  let contextEvent;
  let sourceIndex = null;

  function close(restoreFocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    views.resumePointer();
    if (restoreFocus) focusTarget?.focus({ preventScroll: true });
    focusTarget = undefined;
    contextEvent = undefined;
    sourceIndex = null;
  }

  function open(event, x, y) {
    const ready = isReady();
    event.preventDefault();
    event.stopPropagation();

    close(false);
    const header = event.target.closest('header');
    const viewport = event.target.closest('.viewport');
    const sourcePane = event.target.closest('[data-source-index]');
    const combinedViewport = viewport && comparison.classList.contains('layered') && comparison.dataset.mode !== 'split';
    focusTarget = header?.hasAttribute('tabindex') ? header : viewport ?? document.activeElement;
    if (viewport) {
      contextEvent = event;
      views.pausePointer(event);
    }
    sourceIndex = sourcePane && !combinedViewport ? Number(sourcePane.dataset.sourceIndex) : null;
    fileActionsSeparator.hidden = !ready;
    comparisonActions.hidden = !ready;
    menu.hidden = false;
    const canSave = canExport();
    for (const item of items) {
      if (item.dataset.mode) item.setAttribute('aria-checked', String(item.dataset.mode === comparison.dataset.mode));
      if (item.dataset.action) item.disabled = !canSave;
    }
    menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - menu.offsetHeight))}px`;
    const initial = header || !ready ? fileActions.querySelector('button') : menu.querySelector('[aria-checked="true"]');
    (initial ?? enabledItems()[0])?.focus({ preventScroll: true });
  }

  comparison.addEventListener('contextmenu', event => {
    open(event, event.clientX, event.clientY);
  });
  comparison.addEventListener('keydown', event => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    const { left, bottom } = event.target.getBoundingClientRect();
    open(event, left, bottom);
  });

  menu.addEventListener('pointerenter', () => {
    if (contextEvent) views.pausePointer(contextEvent);
  });
  menu.addEventListener('pointerleave', () => views.resumePointer());
  // The first move after opening can land outside the menu without ever entering it.
  comparison.addEventListener('pointermove', () => views.resumePointer(), true);

  for (const item of items) {
    item.addEventListener('pointerenter', () => item.focus({ preventScroll: true }));
    item.addEventListener('click', () => {
      if (item.dataset.fileInfo) {
        onFileInfo(sourceIndex, item.dataset.fileInfo);
        close(true);
      } else if (item.dataset.mode) {
        close(true);
        onMode(item.dataset.mode);
        if (!comparison.contains(document.activeElement) || !document.activeElement.getClientRects().length) {
          comparison.querySelector('.viewport').focus({ preventScroll: true });
        }
      } else {
        void onExport(item.dataset.action);
      }
    });
  }
  menu.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      close(true);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const enabled = enabledItems();
      const index = enabled.indexOf(document.activeElement);
      enabled[(index + step + enabled.length) % enabled.length].focus({ preventScroll: true });
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close(false);
  }, true);
  window.addEventListener('blur', () => close(false));

  document.addEventListener('keydown', event => {
    if (!isReady() || !event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key !== 's' && key !== 'c') return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) void onExport(key === 's' ? 'save' : 'copy');
  }, true);

  return close;
}
