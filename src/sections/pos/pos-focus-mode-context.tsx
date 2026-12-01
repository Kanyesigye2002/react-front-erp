import { useMemo, useState, useContext, createContext } from 'react';

type PosFocusModeContextValue = {
  focused: boolean;
  setFocused: (focused: boolean) => void;
};

const PosFocusModeContext = createContext<PosFocusModeContextValue | null>(null);

export function PosFocusModeProvider({ children }: { children: React.ReactNode }) {
  const [focused, setFocused] = useState(false);
  const value = useMemo(() => ({ focused, setFocused }), [focused]);
  return <PosFocusModeContext.Provider value={value}>{children}</PosFocusModeContext.Provider>;
}

export function usePosFocusMode() {
  const ctx = useContext(PosFocusModeContext);
  if (!ctx) {
    return { focused: false, setFocused: (_: boolean) => {} };
  }
  return ctx;
}
