import { useEffect, useState } from "react";

/** The student's own clock. Null on the server, which does not know what day it is where they live. */
export function useToday(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  return now;
}
