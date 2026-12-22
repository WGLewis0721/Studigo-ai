"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Wardrobe } from "@/lib/wardrobe";
import { RewardReveal } from "./reward-reveal";

type WardrobeApi = {
  /** Null when rewards are off, or the closet could not be read. */
  wardrobe: Wardrobe | null;
  /** The item he has on. */
  outfit: string | null;
  /** Something may have been won in this room. The server looks, and decides. */
  check(roomId: string): void;
  /** Makes a win wait until the returned function is called. */
  hold(): () => void;
  /** Resolves to false when it could not be saved. He goes back to what he had on. */
  wear(id: string | null): Promise<boolean>;
};

const NONE: WardrobeApi = { wardrobe: null, outfit: null, check() {}, hold: () => () => {}, wear: async () => false };
const WardrobeContext = createContext<WardrobeApi>(NONE);

/** Outside the signed-in app he simply has nothing on. */
export const useWardrobe = () => useContext(WardrobeContext);

/** While `busy`, the student is in the middle of a set or a lesson, so a win waits for the end of it. */
export function useHoldWins(busy: boolean) {
  const { hold } = useWardrobe();
  useEffect(() => (busy ? hold() : undefined), [busy, hold]);
}

/** Asks the server to look at a room whenever its topics show something new. */
export function useSettleWins(roomId: string, stamps: string) {
  const { check } = useWardrobe();
  useEffect(() => { if (stamps) check(roomId); }, [roomId, stamps, check]);
}

/** A half-written answer is not a good moment for a surprise. */
function isTyping() {
  const at = document.activeElement;
  return (at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && at.type === "text")) && at.value.trim() !== "";
}

async function ask(method: "POST" | "PATCH", body: unknown): Promise<Wardrobe | null> {
  try {
    const response = await fetch("/api/rewards", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return response.ok ? await response.json() as Wardrobe : null;
  } catch { return null; }
}

/** Long enough to read a score, or Coach's last line, before the surprise. */
const PAUSE = 1400;

export function WardrobeProvider({ initial, children }: { initial: Wardrobe | null; children: ReactNode }) {
  const [wardrobe, setWardrobe] = useState(initial);
  const [holds, setHolds] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const asking = useRef(false), again = useRef<string | null>(null);
  const saving = useRef(Promise.resolve()), saves = useRef(0), seen = useRef(new Set<string>());
  const on = initial !== null;

  /** The server's answer, unless the student has already moved on from it. */
  const take = useCallback((next: Wardrobe, wearing: boolean) => setWardrobe((current) => ({
    ...next, wearing: wearing || !current ? next.wearing : current.wearing, toReveal: next.toReveal.filter((id) => !seen.current.has(id))
  })), []);

  const check = useCallback((roomId: string) => {
    if (!on) return;
    if (asking.current) { again.current = roomId; return; }
    asking.current = true;
    void ask("POST", { roomId }).then((next) => {
      asking.current = false;
      if (next) take(next, saves.current === 0);
      const queued = again.current;
      again.current = null;
      if (queued) check(queued);
    });
  }, [on, take]);

  /** One change at a time, in the order they were made. */
  const save = useCallback((body: unknown): Promise<Wardrobe | null> => {
    saves.current += 1;
    const answer = saving.current.then(() => ask("PATCH", body)).finally(() => { saves.current -= 1; });
    saving.current = answer.then(() => {});
    return answer;
  }, []);

  const worn = useRef(initial?.wearing ?? null);
  const wear = useCallback(async (id: string | null, also: object = {}) => {
    setWardrobe((current) => current && { ...current, wearing: id });
    const saved = await save({ ...also, wearing: id });
    if (saved) worn.current = saved.wearing;
    if (saves.current === 0) setWardrobe((current) => current && { ...current, wearing: worn.current });
    return saved !== null;
  }, [save]);

  const hold = useCallback(() => {
    setHolds((count) => count + 1);
    return () => setHolds((count) => count - 1);
  }, []);

  const waiting = wardrobe?.toReveal[0] ?? null;
  useEffect(() => {
    if (!waiting || holds || open) return;
    const timer = window.setInterval(() => { if (!isTyping() && !document.hidden) setOpen(waiting); }, PAUSE);
    return () => window.clearInterval(timer);
  }, [waiting, holds, open]);

  const closeReveal = useCallback((id: string, put: boolean) => {
    setOpen(null);
    seen.current.add(id);
    setWardrobe((current) => current && { ...current, toReveal: current.toReveal.filter((item) => item !== id) });
    if (put) void wear(id, { revealed: [id] });
    else void save({ revealed: [id] });
  }, [save, wear]);

  const api = useMemo<WardrobeApi>(() => ({ wardrobe, outfit: wardrobe?.wearing ?? null, check, hold, wear: (id) => wear(id) }), [wardrobe, check, hold, wear]);
  const item = open ? wardrobe?.items.find((one) => one.id === open) : null;
  return (
    <WardrobeContext.Provider value={api}>
      {children}
      {item && <RewardReveal key={item.id} item={item} onClose={(put) => closeReveal(item.id, put)} />}
    </WardrobeContext.Provider>
  );
}
