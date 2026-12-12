import { useEffect, useState } from 'react';

function formatCurrentClock(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')} : ${String(d.getMinutes()).padStart(2, '0')}`;
}

export function useWorkspaceClock(pinnedClock: string | null): string {
  const [liveClock, setLiveClock] = useState<string>(() => pinnedClock ?? formatCurrentClock());

  useEffect(() => {
    if (pinnedClock !== null) {
      return;
    }
    setLiveClock(formatCurrentClock());
    const timer = setInterval(() => {
      setLiveClock(formatCurrentClock());
    }, 5000);
    return () => clearInterval(timer);
  }, [pinnedClock]);

  return pinnedClock ?? liveClock;
}
