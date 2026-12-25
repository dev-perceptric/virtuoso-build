import { useEffect, useRef, useState } from 'react';

export function useSmoothText({
  text,
  isWriting,
}: {
  text: string;
  isWriting: boolean;
}): { shown: string; isCatchingUp: boolean } {
  const [shown, setShown] = useState(text);
  const latest = useRef(text);
  const wasWriting = useRef(isWriting);
  latest.current = text;
  wasWriting.current ||= isWriting;
  const isSmooth = wasWriting.current && !prefersLessMotion();

  useEffect(() => {
    if (!isSmooth) {
      return;
    }
    const timer = setInterval(() => {
      setShown((current) => nextText({ current, goal: latest.current }));
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [isSmooth]);

  return isSmooth
    ? { shown, isCatchingUp: shown !== text }
    : { shown: text, isCatchingUp: false };
}

export function nextText({
  current,
  goal,
}: {
  current: string;
  goal: string;
}): string {
  if (current === goal) {
    return current;
  }
  const from = goal.startsWith(current) ? current.length : 0;
  const step = Math.max(
    MIN_STEP,
    Math.ceil((goal.length - from) / STEPS_TO_CATCH_UP),
  );
  return goal.slice(0, from + step);
}

function prefersLessMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const STEP_MS = 50;
const MIN_STEP = 2;
const STEPS_TO_CATCH_UP = 10;
