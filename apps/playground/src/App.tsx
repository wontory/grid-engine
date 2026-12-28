import { useState } from "react";

import { css } from "../styled-system/css/index.js";
import { DataTable } from "./table/DataTable";
import { Button } from "./ui/button";
import { Icon, icons } from "./ui/icon";
import { Logo } from "./ui/logo";
import { Select } from "./ui/select";
import { Separator } from "./ui/separator";
import { ThemeProvider, useTheme } from "./ui/theme";
import { Tooltip } from "./ui/tooltip";

export interface Config {
  rows: number;
  worker: boolean;
}

const SIZES = [10_000, 200_000, 1_000_000].map((n) => ({
  value: String(n),
  label: `${n.toLocaleString()} rows`,
}));

const s = {
  app: css({
    display: "flex",
    flexDirection: "column",
    height: "fill",
    bg: "bg.canvas.default",
    color: "fg.neutral.default",
    textStyle: "body.m",
  }),
  header: css({
    display: "flex",
    alignItems: "center",
    gap: "gap.distinct",
    minHeight: "control.xl",
    paddingInlineStart: "padding.surface",
    paddingInlineEnd: "padding.control",
    paddingBlock: "padding.compact",
    borderBlockEndWidth: "divider",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "border.neutral.muted",
    bg: "bg.raised.default",
  }),
  title: css({
    display: "flex",
    alignItems: "baseline",
    gap: "gap.inline",
    margin: "padding.none",
    textStyle: "title.s",
    whiteSpace: "nowrap",
  }),
  subtitle: css({ textStyle: "body.s", color: "fg.neutral.subtle" }),
  source: css({ flex: "[0 0 200px]" }),
  detail: css({
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textStyle: "body.s",
    color: "fg.neutral.subtle",
  }),
  spacer: css({ flex: "1" }),
};

export function App() {
  const [config, setConfig] = useState<Config>({ rows: 200_000, worker: true });
  const [tab, setTab] = useState("view");
  const [theme, setTheme] = useTheme();
  const nextTheme = theme === "light" ? "dark" : "light";
  const themeLabel = nextTheme === "light" ? "Light theme" : "Dark theme";
  return (
    <ThemeProvider theme={theme}>
      <div className={s.app}>
        <header className={s.header}>
          <h1 className={s.title}>
            <Logo />
            Grid Engine <span className={s.subtitle}>Playground</span>
          </h1>
          <Separator orientation="vertical" />
          <div className={s.source}>
            <Select
              aria-label="Rows"
              options={SIZES}
              value={String(config.rows)}
              onValueChange={(value) => setConfig({ ...config, rows: Number(value) })}
            />
          </div>
          <span className={s.detail}>TanStack Table v9 · TanStack Virtual</span>
          <span className={s.spacer} />
          <Tooltip placement="bottom" content={themeLabel}>
            {(trigger) => (
              <Button
                {...trigger}
                variant="ghost"
                aria-label={themeLabel}
                onClick={() => setTheme(nextTheme)}
              >
                <Icon icon={theme === "dark" ? icons.dark : icons.light} />
              </Button>
            )}
          </Tooltip>
        </header>
        <DataTable
          key={`${config.rows}:${config.worker}`}
          config={config}
          onConfig={setConfig}
          tab={tab}
          onTab={setTab}
        />
      </div>
    </ThemeProvider>
  );
}
