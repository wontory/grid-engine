import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** Inner size of an element, kept up to date. */
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(
    function observeSize() {
      const el = ref.current;
      if (!el) return;
      const observer = new ResizeObserver(() =>
        setSize({ width: el.clientWidth, height: el.clientHeight }),
      );
      observer.observe(el);
      return () => observer.disconnect();
    },
    [ref],
  );
  return size;
}
