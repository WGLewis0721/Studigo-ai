/** Program flags. The rule and the registry are in docs/program/FLAGS.md. Server only. */
export type ProgramFlag = "STUDIGO_MATH_COACH" | "STUDIGO_OWN_QUESTIONS" | "STUDIGO_TRY_AGAIN" | "STUDIGO_DOCUMENT_MATH" | "STUDIGO_GUIDED_JOURNEY" | "STUDIGO_SMART_PRACTICE" | "STUDIGO_LEARNER_PROFILE" | "STUDIGO_LEARNING_LOOP" | "STUDIGO_PLAY_FIRST" | "STUDIGO_GROWN_UPS" | "STUDIGO_COMPANION_MEMORY" | "STUDIGO_COMPANION_3D" | "STUDIGO_FAMILY_PLAN";

export function programFlag(name: ProgramFlag, env: Record<string, string | undefined> = process.env): boolean {
  if (env[name] === "1") return true;
  if (env[name] === "0") return false;
  return env.VERCEL_ENV !== "production";
}

/** The game side needs the grown-ups area as well: signing out and account settings live there. */
export function playFirst(env: Record<string, string | undefined> = process.env): boolean {
  return programFlag("STUDIGO_PLAY_FIRST", env) && programFlag("STUDIGO_GROWN_UPS", env);
}
