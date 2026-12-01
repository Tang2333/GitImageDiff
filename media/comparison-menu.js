'use strict';

function installComparisonMenu(comparison, views, canExport, onAction, onMode) {
  const menu = document.querySelector('.comparison-menu');
  const items = [...menu.querySelectorAll('button')];
  let focusTarget;
  let contextEvent;

  function close(restoreFocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    views.resumePointer();
    if (restoreFocus) focusTarget?.focus({ preventScroll: true });
    focusTarget = undefined;
    contextEvent = undefined;
  }

  comparison.addEventListener('contextmenu', event => {
    event.preventDefault();
    event.stopPropagation();

    close(false);
    focusTarget = event.target.closest('.viewport') ?? document.activeElement;
    contextEvent = event;
    views.pausePointer(event);
    menu.hidden = false;
    const canSave = canExport();
    for (const item of items) {
      if (item.dataset.mode) item.setAttribute('aria-checked', String(item.dataset.mode === comparison.dataset.mode));
      else item.disabled = !canSave;
    }
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
    menu.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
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
      if (item.dataset.mode) {
        close(true);
        onMode(item.dataset.mode);
        if (!comparison.contains(document.activeElement) || !document.activeElement.getClientRects().length) {
          comparison.querySelector('.viewport').focus({ preventScroll: true });
        }
      } else {
        void onAction(item.dataset.action);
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
      const enabled = items.filter(item => !item.disabled);
      const index = enabled.indexOf(document.activeElement);
      enabled[(index + step + enabled.length) % enabled.length].focus({ preventScroll: true });
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close(false);
  }, true);
  window.addEventListener('blur', () => close(false));

  document.addEventListener('keydown', event => {
    if (!event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key !== 's' && key !== 'c') return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) void onAction(key === 's' ? 'save' : 'copy');
  }, true);

  return close;
}
