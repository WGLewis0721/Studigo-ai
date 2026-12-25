import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { LIKES, MOST_LIKES, cleanName, type AboutMe, type LikeId } from "@studigo/learning";
import { forgetRoomSpeech } from "@/lib/companion-prefs";

const HELLO = "Go on, quiz me about you.", WHO = "Hi! I'm Studigo. Who are you?";
const SORRY = "That didn't save. Try it again.";

/** Everything a student can change about what Studigo knows. Both faces of the page use it. */
export function useAboutMeEditor(saved: AboutMe, onSaved?: () => void) {
  const router = useRouter();
  const [about, setAbout] = useState(saved);
  const [typed, setTyped] = useState(saved.name ?? "");
  const [says, setSays] = useState(saved.name ? HELLO : WHO);
  const [nameProblem, setNameProblem] = useState(false);
  // One at a time and in order, so two quick taps cannot save over each other.
  const line = useRef<Promise<unknown>>(Promise.resolve());

  function send(method: "PATCH" | "DELETE", change: Partial<AboutMe> | null, reply: string) {
    const before = about;
    if (change) setAbout({ ...about, ...change });
    line.current = line.current.then(async () => {
      const response = await fetch("/api/companion/memory", { method, ...(change ? { headers: { "content-type": "application/json" }, body: JSON.stringify(change) } : {}) });
      if (!response.ok) throw new Error("not saved");
      return await response.json() as AboutMe;
    }).then((kept) => {
      if (!change) { setAbout(kept); setTyped(""); setNameProblem(false); }
      setSays(reply);
      onSaved?.();
      router.refresh();
    }, () => {
      setAbout((current) => Object.fromEntries(Object.entries(current).map(([key, value]) => [key, change && key in change ? before[key as keyof AboutMe] : value])) as AboutMe);
      setSays(SORRY);
    });
  }

  return {
    about, typed, says, nameProblem,
    full: about.likes.length >= MOST_LIKES,
    anything: about.name !== null || about.likes.length > 0 || about.talk,
    type(value: string) { setTyped(value); setNameProblem(false); },
    saveName(event: FormEvent) {
      event.preventDefault();
      const name = typed.trim() ? cleanName(typed) : null;
      const problem = Boolean(typed.trim()) && !name;
      setNameProblem(problem);
      if (problem || name === about.name) return;
      setTyped(name ?? "");
      send("PATCH", { name }, name ? `${name}. Got it. Great name.` : "Okay, no name. Very mysterious.");
    },
    pick(id: LikeId, on: boolean) {
      const word = LIKES.find((like) => like.id === id)!.word;
      send("PATCH", { likes: on ? [...about.likes, id] : about.likes.filter((like) => like !== id) }, on ? `${word}? Excellent taste.` : `Okay, no more ${word.toLowerCase()}.`);
    },
    talk(on: boolean) {
      if (on) forgetRoomSpeech();
      send("PATCH", { talk: on }, on ? "Finally. I have so much to say." : "My lips are sealed.");
    },
    forget() { send("DELETE", null, `All gone. ${WHO}`); }
  };
}
