export function createFocusTrap(modalElement, triggerElement = null) {
  if (!modalElement) return () => {};

  const focusableElementsString = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  // Se calcula en cada Tab: el contenido de la ventana puede cambiar.
  const tabStops = () => Array.from(modalElement.querySelectorAll(focusableElementsString)).filter(el => !el.disabled);

  const handleKeyDown = (e) => {
    if (e.key === 'Tab') {
      const stops = tabStops();
      const firstTabStop = stops[0];
      const lastTabStop = stops[stops.length - 1];
      if (!firstTabStop) return;
      if (e.shiftKey) {
        if (document.activeElement === firstTabStop) {
          e.preventDefault();
          lastTabStop.focus();
        }
      } else {
        if (document.activeElement === lastTabStop) {
          e.preventDefault();
          firstTabStop.focus();
        }
      }
    }
  };

  modalElement.addEventListener('keydown', handleKeyDown);
  tabStops()[0]?.focus();

  return () => {
    modalElement.removeEventListener('keydown', handleKeyDown);
    if (triggerElement && typeof triggerElement.focus === 'function') {
      triggerElement.focus();
    }
  };
}
