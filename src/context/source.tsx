import { createContext, useContext, type ReactNode } from 'react';

import { sourceAccents, type AccentTokens } from '@/theme';
import type { AppSource } from '@/types/models';

interface SourceContextValue {
  source: AppSource;
  showChooser: () => void;
}

const SourceContext = createContext<SourceContextValue>({
  source: 'chophim',
  showChooser: () => {},
});

export function SourceProvider({
  source,
  showChooser,
  children,
}: {
  source: AppSource;
  showChooser: () => void;
  children: ReactNode;
}) {
  return (
    <SourceContext.Provider value={{ source, showChooser }}>
      {children}
    </SourceContext.Provider>
  );
}

export function useSource() {
  return useContext(SourceContext);
}

/** Accent palette for the active source (gold for Chophim, red for Hentaizet). */
export function useAccent(): AccentTokens {
  const { source } = useContext(SourceContext);
  return sourceAccents[source];
}
