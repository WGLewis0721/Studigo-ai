import type { SupabaseClient } from "@supabase/supabase-js";
import type { Worn } from "./closet";
import { findsOn } from "./finds-store";
import { programFlag } from "./program-flags";
import { itemKey } from "./skins";

/** What he has on is the student's own choice, so it is kept on their account, beside what they told him. */
export const WORN_KEY = "studigo_worn";

/** His things are solid and sit on his 3D body, so there is no closet without it. */
export const closetOn = async () => programFlag("STUDIGO_COMPANION_3D") && await findsOn();

/** The caller has already checked who is asking and that it is open to them. */
export async function saveWorn(service: SupabaseClient, userId: string, worn: Worn | null): Promise<void> {
  const { error } = await service.auth.admin.updateUserById(userId, { user_metadata: { [WORN_KEY]: worn && itemKey(worn) } });
  if (error) throw new Error("Could not save that.");
}
