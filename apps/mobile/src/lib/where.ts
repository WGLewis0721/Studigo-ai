import type { Href } from "expo-router";

/** The server answers with the website's own links, so both agree on what comes next. This is where each one is in the app. */
export function placeFor(link: string): Href {
  const [path = "", query = ""] = link.split("?"), roomId = path.match(/^\/app\/rooms\/([^/]+)/)?.[1];
  if (!roomId) return path === "/app/new" ? "/new" : "/";
  const at = (name: string) => decodeURIComponent(query.match(new RegExp(`(?:^|&)${name}=([^&]*)`))?.[1] ?? ""), mode = at("mode"), topic = at("topic");
  if (mode === "materials") return { pathname: "/class/[roomId]/bag", params: { roomId } };
  if (mode === "coach") return { pathname: "/class/[roomId]/talk", params: { roomId } };
  if (mode === "test") return { pathname: "/class/[roomId]/test", params: { roomId } };
  if (mode === "learn" && topic) return { pathname: "/class/[roomId]/lesson", params: { roomId, topic } };
  if (mode === "quiz" || mode === "learn" || mode === "cards") return { pathname: "/class/[roomId]/quiz", params: topic ? { roomId, topic } : { roomId } };
  return { pathname: "/class/[roomId]", params: { roomId } };
}
