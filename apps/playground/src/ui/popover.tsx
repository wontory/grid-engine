import * as popover from "@zag-js/popover";
import { normalizeProps, Portal, useMachine } from "@zag-js/react";
import type { ReactNode } from "react";
import { useId } from "react";

import { css, cx } from "../../styled-system/css/index.js";
import { buttonStyle } from "./button";
import { layer, overlay } from "./styles";

const s = {
  content: css(overlay, { gap: "gap.related", padding: "padding.overlay" }),
  title: css({ textStyle: "title.xs" }),
  description: css({ textStyle: "detail", color: "fg.neutral.muted" }),
};

/** A panel opened by an outline button. */
export function Popover(props: {
  trigger: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const service = useMachine(popover.machine, {
    id: useId(),
    positioning: { strategy: "fixed", placement: "bottom-start", gutter: 4 },
  });
  const api = popover.connect(service, normalizeProps);
  return (
    <>
      <button
        {...api.getTriggerProps()}
        className={cx(buttonStyle({ variant: "outline", size: "sm" }))}
      >
        {props.trigger}
      </button>
      <Portal>
        <div {...api.getPositionerProps()} style={{ ...api.getPositionerProps().style, ...layer }}>
          <div {...api.getContentProps()} className={s.content}>
            <div {...api.getTitleProps()} className={s.title}>
              {props.title}
            </div>
            {props.description && (
              <div {...api.getDescriptionProps()} className={s.description}>
                {props.description}
              </div>
            )}
            {props.children}
          </div>
        </div>
      </Portal>
    </>
  );
}
