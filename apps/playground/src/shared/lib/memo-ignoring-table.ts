import { memo } from 'react';
import type { ComponentType, MemoExoticComponent } from 'react';

/**
 * `memo` that ignores the `table` prop. TanStack returns a new table object on every render (its
 * options are new each time), while the instance underneath and its methods stay the same; what
 * changes what a component shows is the table state, which callers pass separately.
 */
export function memoIgnoringTable<P extends object>(
  component: ComponentType<P>,
): MemoExoticComponent<ComponentType<P>> {
  return memo(component, (a, b) => {
    for (const key of Object.keys({ ...a, ...b })) {
      if (key === 'table') continue;
      if (!Object.is(Reflect.get(a, key), Reflect.get(b, key))) return false;
    }
    return true;
  });
}
