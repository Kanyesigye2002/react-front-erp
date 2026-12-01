import { useCallback, useSyncExternalStore } from 'react';

/**
 * Module store (not React context) so layout + POS page always share the same
 * focus flag — context no-ops / duplicate providers previously made the toggle
 * look dead.
 */
let focusedState = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function getSnapshot() {
  return focusedState;
}

function getServerSnapshot() {
  return false;
}

/** Kept for layout API compatibility — store is global. */
export function PosFocusModeProvider({ children }: { children: React.ReactNode }) {
  return children;
}

export function usePosFocusMode() {
  const focused = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setFocused = useCallback((next: boolean) => {
    if (focusedState === next) return;
    focusedState = next;
    emit();
  }, []);

  return { focused, setFocused };
}
