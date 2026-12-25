"use client";

import "./memory.css";
import Link from "next/link";
import { recallLines, type AboutMe, type Recall } from "@studigo/learning";
import { useToday } from "./use-today";

/** What Studigo says when a student comes back: who they are, where they left off, and nothing he cannot back up. */
export function HomeHello({ about, recall, test }: { about: AboutMe; recall: Recall | null; test: string | null }) {
  const now = useToday();
  const lines = recall ? recallLines(recall, now) : null;
  return (
    <div className="homeSay">
      <div className="hello">
        <h1 id="home-title">{about.name ? `Hey, ${about.name}!` : "Hey! Studigo here."}</h1>
        <p>{lines ? <>{lines.happened} <b>{lines.next}</b></> : "Nothing to look back on yet. Let's go make some memories. Study ones."}</p>
        <Link href="/app/memory">{about.name ? "What I remember" : "Tell me what to call you"}</Link>
      </div>
      {test && <p className="helloTest">{test}</p>}
    </div>
  );
}
