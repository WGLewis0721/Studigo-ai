/** Program flags. The rule and the registry are in docs/program/FLAGS.md. Server only. */
export type ProgramFlag = "STUDIGO_MATH_COACH" | "STUDIGO_DOCUMENT_MATH" | "STUDIGO_GUIDED_JOURNEY" | "STUDIGO_SMART_PRACTICE" | "STUDIGO_LEARNER_PROFILE" | "STUDIGO_COMPANION_MEMORY";

export function programFlag(name: ProgramFlag, env: Record<string, string | undefined> = process.env): boolean {
  if (env[name] === "1") return true;
  if (env[name] === "0") return false;
  return env.VERCEL_ENV !== "production";
}
