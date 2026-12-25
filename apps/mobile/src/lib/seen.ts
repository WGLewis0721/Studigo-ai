import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import type { FindId } from "@studigo/learning";

const SEEN = "facts:finds-seen";
/** Which finds have not been looked at on this phone yet. Only for the welcome: what was found is always the server's to say. */
export function useFreshFinds(found: readonly FindId[] | null, looking: boolean): FindId[] {
  const [fresh, setFresh] = useState<FindId[]>([]), ids = found?.join(",") ?? null;
  useEffect(() => {
    if (!found) return;
    let gone = false;
    void AsyncStorage.getItem(SEEN).catch(() => null).then((kept) => {
      const news = found.filter((id) => !(kept ?? "").split(",").includes(id));
      if (!gone) setFresh(news);
      if (looking && news.length) void AsyncStorage.setItem(SEEN, found.join(",")).catch(() => undefined);
    });
    return () => { gone = true; };
  }, [ids, looking]); // eslint-disable-line react-hooks/exhaustive-deps -- `ids` says all of `found`
  return fresh;
}
