import { WorkspacePage } from '@/pages/workspace';
import { ThemeProvider, useTheme } from '@/shared/ui';

export function App() {
  const [theme, setTheme] = useTheme();
  return (
    <ThemeProvider theme={theme}>
      <WorkspacePage theme={theme} onTheme={setTheme} />
    </ThemeProvider>
  );
}
