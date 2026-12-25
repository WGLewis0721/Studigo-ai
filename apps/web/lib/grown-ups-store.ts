import type { User } from "@supabase/supabase-js";
import { testDateOf } from "@/components/grown-ups/plan-choices";
import { betaDeletionLabel } from "./account-retention";
import { memoryOn } from "./companion-memory";
import { grownUpsReport, type GrownUpsReport } from "./grown-ups-report";
import { playFirst } from "./program-flags";
import { listRooms, listTopics, type Topic } from "./rooms";

/** `topics` is null when a class's history cannot be read. It is reported as such, never as an empty class. */
export type PlanRoom = { id: string; title: string; testDate: string | null; topics: Topic[] | null };
export type GrownUpsFacts = { now: number; report: GrownUpsReport; rooms: PlanRoom[]; /** A child's name and picks are kept, and can be wiped. */ remembers: boolean; /** Said where the sidebar's notice does not show. */ retention: string | null };

/** What a parent is told, from saved answers. The website's page and the phone app both read it here. */
export async function grownUpsFacts(user: User, now = Date.now()): Promise<GrownUpsFacts> {
  const rooms = await listRooms();
  const [topicsByRoom, remembers, retention] = await Promise.all([
    Promise.all(rooms.map(async ({ id }) => [id, await listTopics(id).catch(() => null)] as const)).then((read) => new Map(read)),
    memoryOn(),
    playFirst() ? betaDeletionLabel(user.id) : null
  ]);
  return {
    now, remembers, retention, report: grownUpsReport(rooms, topicsByRoom, now),
    rooms: rooms.map(({ id, title, test_date }) => ({ id, title, testDate: testDateOf(test_date), topics: topicsByRoom.get(id) ?? null }))
  };
}
