import { useCallback, useEffect, useRef } from 'react';

export function useStayAtBottom() {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const isAtBottom = useRef(true);
  const lastTop = useRef(0);

  const toBottom = useCallback(() => {
    isAtBottom.current = true;
    if (box.current !== null) {
      box.current.scrollTop = box.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    if (
      content.current === null ||
      box.current === null ||
      typeof ResizeObserver === 'undefined'
    ) {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (isAtBottom.current) {
        toBottom();
      }
    });
    observer.observe(content.current);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [toBottom]);

  const onScroll = () => {
    if (box.current !== null) {
      const { scrollHeight, scrollTop, clientHeight } = box.current;
      const isNear = scrollHeight - scrollTop - clientHeight < NEAR_PX;
      const wentUp = scrollTop < lastTop.current;
      isAtBottom.current = isNear || (isAtBottom.current && !wentUp);
      lastTop.current = scrollTop;
    }
  };

  return { box, content, onScroll, toBottom };
}

const NEAR_PX = 80;
