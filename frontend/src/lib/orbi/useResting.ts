import { useEffect, useState } from 'react';

export function useResting(idle: boolean) {
  const [resting, setResting] = useState(false);
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const engage = () => {
      clearTimeout(timeout);
      setResting(false);
      if (idle) timeout = setTimeout(() => setResting(true), 90000);
    };
    engage();
    const events = ['pointerdown', 'keydown', 'focus', 'wheel'];
    events.forEach((name) => window.addEventListener(name, engage, { passive: true }));
    return () => {
      clearTimeout(timeout);
      events.forEach((name) => window.removeEventListener(name, engage));
    };
  }, [idle]);
  return resting;
}
