import type { IconNode } from "lucide";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
  ChevronsUpDown,
  EllipsisVertical,
  Minus,
  Moon,
  Pause,
  Play,
  Sun,
  Trash2,
} from "lucide";
import { createElement } from "react";

export const icons = {
  check: Check,
  minus: Minus,
  select: ChevronsUpDown,
  chevronRight: ChevronRight,
  sortAsc: ArrowUp,
  sortDesc: ArrowDown,
  sortable: ArrowUpDown,
  more: EllipsisVertical,
  play: Play,
  pause: Pause,
  remove: Trash2,
  light: Sun,
  dark: Moon,
};

/** A lucide icon, sized by the surrounding text (1em) and coloured by `currentColor`. */
export function Icon({ icon, className }: { icon: IconNode; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      className={className}
    >
      {icon.map(([tag, attributes]) =>
        createElement(tag, { key: JSON.stringify(attributes), ...attributes }),
      )}
    </svg>
  );
}
