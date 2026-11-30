import type { ReactNode } from "react";

export type Theme = "light" | "dark";

/**
 * Scopes the design tokens to a theme. `color-scheme` makes what the tokens do not paint
 * (native scrollbars, caret, autofill) follow the theme too.
 */
export function ThemeProvider({ theme, children }: { theme: Theme; children?: ReactNode }) {
  return (
    <div data-theme={theme} style={{ display: "contents", colorScheme: theme }}>
      {children}
    </div>
  );
}
