import { lightTheme, type Theme } from '@ajeita/tokens';
import { createContext, type ReactNode, useContext } from 'react';

const ThemeContext = createContext<Theme>(lightTheme);

/** Light theme at launch; dark tokens exist and will be enabled after contrast review (DESIGN_SYSTEM §2). */
export function ThemeProvider({
  children,
  theme = lightTheme,
}: {
  children: ReactNode;
  theme?: Theme;
}) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
