import { useEffect, useState } from "react";
import type { FindId } from "@studigo/learning";

const KEY = "studigo:finds-seen";
const read = (): string[] => { try { return (localStorage.getItem(KEY) ?? "").split(",").filter(Boolean); } catch { return []; } };

/** Which finds have not been looked at on this device yet. Only for the welcome: what was found is always the server's to say. */
export function useFreshFinds(found: readonly FindId[], looking: boolean): FindId[] {
  const [fresh, setFresh] = useState<FindId[]>([]);
  const ids = found.join(",");
  useEffect(() => {
    const seen = read(), news = found.filter((id) => !seen.includes(id));
    setFresh(news);
    if (looking && news.length) { try { localStorage.setItem(KEY, ids); } catch { /* it will be news again next time */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` says all of `found`
  }, [ids, looking]);
  return fresh;
}
