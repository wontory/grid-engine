import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  EllipsisVertical,
  Moon,
  Pause,
  Play,
  Sun,
  Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Line icons; size comes from the surrounding text (1em), color from currentColor. */
const ICONS = {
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
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  const Glyph = ICONS[name];
  return <Glyph aria-hidden="true" focusable="false" size="1em" strokeWidth={1.75} />;
}
