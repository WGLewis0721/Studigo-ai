import type { SupabaseClient, User } from "@supabase/supabase-js";
import { LIKES, readAboutMe, recallFrom, type AboutMe, type Recall } from "@studigo/learning";
import { serverLocalSession } from "./local-beta-context";
import { programFlag } from "./program-flags";
import { stampsFor } from "./progress-view";
import { listRooms, listTopics, type Topic } from "./rooms";
import { createServerSupabaseClient } from "./supabase/server";

/** Where the student's own choices are kept: on their account, so they follow them to every device and go when it goes. */
export const ABOUT_ME_KEY = "studigo";

export async function memoryOn(): Promise<boolean> {
  return programFlag("STUDIGO_COMPANION_MEMORY") && !(await serverLocalSession());
}

export const aboutMe = (user: Pick<User, "user_metadata">): AboutMe => readAboutMe(user.user_metadata?.[ABOUT_ME_KEY]);

/** Saves the whole record at once. The caller has already checked who is asking. */
export async function saveAboutMe(service: SupabaseClient, userId: string, about: AboutMe | null): Promise<void> {
  const { error } = await service.auth.admin.updateUserById(userId, { user_metadata: { [ABOUT_ME_KEY]: about } });
  if (error) throw new Error("Could not save that.");
}

/** What the student last did in a room. He says nothing rather than hold up the page when it cannot be read. */
export async function recallRoom(roomId: string, topics: readonly Topic[]): Promise<Recall | null> {
  const known = topics.flatMap((topic) => topic.canonical?.profile
    ? [{ id: topic.id, title: topic.title, supported: topic.canonical.supported, reviewDue: topic.canonical.reviewDue, profile: topic.canonical.profile }]
    : []);
  if (!known.length) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.from("learn_mission_cursors").select("topic_id, updated_at").eq("room_id", roomId).in("phase", ["show", "try", "check"]).maybeSingle();
  return recallFrom(known, data ? { topicId: data.topic_id as string, at: data.updated_at as string } : null);
}

export type RememberedRoom = { id: string; title: string; stamps: number; recall: Recall | null; unread?: boolean };
/** Reading a room's history takes a few queries, so only the latest rooms are read. The rest are one tap away. */
const ROOMS_SHOWN = 6;
export async function rememberedRooms(): Promise<{ rooms: RememberedRoom[]; more: number }> {
  const all = await listRooms();
  const recent = [...all].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, ROOMS_SHOWN);
  const rooms = await Promise.all(recent.map(async ({ id, title }): Promise<RememberedRoom> => {
    try {
      const topics = await listTopics(id);
      const stamps = topics.flatMap((topic) => topic.canonical?.profile ? stampsFor(topic.canonical.profile) : []).filter((stamp) => stamp.earned).length;
      return { id, title, stamps, recall: await recallRoom(id, topics) };
    } catch {
      return { id, title, stamps: 0, recall: null, unread: true };
    }
  }));
  return { rooms, more: all.length - rooms.length };
}

/**
 * What a model is told about the student: what they like, and nothing else. The
 * name is left out on purpose. The second rule holds even when nothing is saved.
 */
export function memoryDirectives(about: AboutMe): Array<{ name: string; instruction: string }> {
  const likes = about.likes.map((id) => LIKES.find((like) => like.id === id)!.word.toLowerCase());
  return [
    ...(likes.length ? [{ name: "Things the student likes", instruction: `${likes.join(", ")}. When you make up an example or a comparison, you may set it in one of these if it truly fits, at most once in a reply. Never use it in place of the course material, never let it change a fact, and do not say how you know.` }] : []),
    { name: "What you are", instruction: "You are a cartoon study buddy in an app, not a person. You remember nothing about this student beyond this chat and these settings, so never claim that you do. Never say you missed them, that you were waiting, or that you are a replacement for a friend, a parent or a teacher. If they tell you something private, do not ask for more and do not repeat it. If they say they are hurt, in danger or thinking about hurting themselves, stop the lesson, say that it matters, and ask them to tell a grown-up they trust right now." }
  ];
}
