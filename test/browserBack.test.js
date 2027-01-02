import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onWindowOpen, registerWindow, topWindowClose, unregisterWindow } from '../src/utils/backWindows.js';
import { confirmNextExit, isClosedEntry, markClosedEntry, takeConfirmedExit } from '../src/utils/navHistory.js';

describe('ventanas que cierra el botón atrás', () => {
  it('cierra siempre la última que se abrió, aunque las de debajo se repinten', () => {
    const below = {}; const above = {};
    const closeBelow = vi.fn(); const closeAbove = vi.fn();
    const opened = vi.fn();
    const off = onWindowOpen(opened);
    expect(topWindowClose()).toBeNull();
    registerWindow(below, closeBelow);
    registerWindow(above, closeAbove);
    // Al repintarse, React la quita y la vuelve a apuntar.
    unregisterWindow(below);
    registerWindow(below, closeBelow);
    expect(topWindowClose()).toBe(closeAbove);
    expect(opened).toHaveBeenCalledTimes(2);
    unregisterWindow(above);
    expect(topWindowClose()).toBe(closeBelow);
    unregisterWindow(below);
    expect(topWindowClose()).toBeNull();
    off();
  });
});

describe('constructores cerrados', () => {
  beforeEach(() => {
    const data = new Map();
    vi.stubGlobal('window', { sessionStorage: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('recuerda la entrada que se cerró y no las demás', () => {
    markClosedEntry('abc');
    expect(isClosedEntry('abc')).toBe(true);
    expect(isClosedEntry('otra')).toBe(false);
  });
  it('una salida confirmada vale para una sola navegación', () => {
    confirmNextExit();
    expect(takeConfirmedExit()).toBe(true);
    expect(takeConfirmedExit()).toBe(false);
  });
});
