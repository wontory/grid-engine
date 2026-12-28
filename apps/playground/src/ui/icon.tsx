import type { IconNode } from "lucide";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  EllipsisVertical,
  Layers,
  Minus,
  Moon,
  Sun,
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
  columns: Columns3,
  more: EllipsisVertical,
  group: Layers,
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
      strokeWidth={2}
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
