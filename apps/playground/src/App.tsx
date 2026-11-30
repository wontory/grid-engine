import { useState } from "react";

import { css } from "../styled-system/css/index.js";
import { DataTable } from "./table/DataTable";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Icon, icons } from "./ui/icon";
import { Select } from "./ui/select";
import { Switch } from "./ui/switch";
import type { Theme } from "./ui/theme";
import { ThemeProvider } from "./ui/theme";

export interface Config {
  rows: number;
  worker: boolean;
}

const SIZES = [10_000, 200_000, 1_000_000].map((n) => ({
  value: String(n),
  label: `${n.toLocaleString()} rows`,
}));

const shell = css({
  display: "flex",
  flexDirection: "column",
  height: "full",
  bg: "bg.canvas.default",
  color: "fg.neutral.default",
  textStyle: "body.m",
});

const appBar = css({
  display: "flex",
  alignItems: "center",
  gap: "gap.distinct",
  paddingInline: "padding.surface",
  paddingBlock: "padding.control",
  borderBlockEndWidth: "divider",
  borderBlockEndStyle: "solid",
  borderBlockEndColor: "border.neutral.default",
  bg: "bg.raised.default",
});

const title = css({ display: "flex", alignItems: "center", gap: "gap.related", flex: "1" });

export function App() {
  const [config, setConfig] = useState<Config>({ rows: 200_000, worker: true });
  const [theme, setTheme] = useState<Theme>("light");
  return (
    <ThemeProvider theme={theme}>
      <div className={shell}>
        <header className={appBar}>
          <div className={title}>
            <span className={css({ textStyle: "title.s" })}>Grid Engine</span>
            <span className={css({ color: "fg.neutral.muted", textStyle: "body.s" })}>
              TanStack Table v9 · TanStack Virtual
            </span>
            <Badge size="sm">Playground</Badge>
          </div>
          <Select
            aria-label="Rows"
            options={SIZES}
            value={String(config.rows)}
            onValueChange={(value) => setConfig({ ...config, rows: Number(value) })}
          />
          <Switch
            checked={config.worker}
            onCheckedChange={(worker) => setConfig({ ...config, worker })}
          >
            Web Worker
          </Switch>
          <Button
            iconOnly
            aria-label={theme === "light" ? "Dark theme" : "Light theme"}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            <Icon icon={theme === "light" ? icons.dark : icons.light} />
          </Button>
        </header>
        <DataTable key={`${config.rows}:${config.worker}`} config={config} />
      </div>
    </ThemeProvider>
  );
}
