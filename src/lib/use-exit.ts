import { useEffect, useState } from "react";

export function useExit<T>(value: T | null, ms: number): { shown: T | null; leaving: boolean } {
  const [kept, setKept] = useState(value);
  if (value !== null && value !== kept) setKept(value);

  useEffect(() => {
    if (value !== null || kept === null) return;
    const timer = window.setTimeout(() => setKept(null), ms);
    return () => window.clearTimeout(timer);
  }, [value, kept, ms]);

  return { shown: value ?? kept, leaving: value === null && kept !== null };
}
