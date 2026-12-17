import { useEffect, useRef, useState } from "react";

const queue = new Set<() => Promise<void>>();
let running = 0;
function pump() {
  while (running < 2 && queue.size) {
    const task = queue.values().next().value;
    if (!task) return;
    queue.delete(task);
    running++;
    void task().finally(() => {
      running--;
      pump();
    });
  }
}

// Offscreen rows never request IPC. A pending job leaves the queue when scrolled away.
export function useVisibleImage(enabled: boolean, load: () => Promise<string>) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, set] = useState("");
  useEffect(() => {
    set("");
    if (!enabled || !ref.current) return;
    let live = true;
    const task = async () => {
      observer.disconnect();
      try {
        const url = await load();
        if (live) set(url);
      } catch {
        /* Keep the file type glyph. */
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!live) return;
      if (entry.isIntersecting) {
        queue.add(task);
        pump();
      } else queue.delete(task);
    });
    observer.observe(ref.current);
    return () => {
      live = false;
      observer.disconnect();
      queue.delete(task);
    };
  }, [enabled, load]);
  return { ref, src };
}
