const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

execFileSync(process.execPath, [path.join(__dirname, "scripts/pack.mjs")], { stdio: "inherit" });

const repo = path.resolve(__dirname, "../.."), web = path.join(repo, "apps/web"), config = getDefaultConfig(__dirname);

config.watchFolders = [path.join(repo, "packages"), path.join(web, "lib"), path.join(web, "components"), path.join(web, "public")];
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];

/** The rules of the game live in the website and in packages/. The app reads them from there, so the two cannot disagree. */
const shared = (name) => {
  if (name === "@/lib/supabase/client") return path.join(__dirname, "src/lib/session");
  if (name.startsWith("@/")) return path.join(web, name.slice(2));
  if (name.startsWith("~/")) return path.join(__dirname, "src", name.slice(2));
  if (name === "@studigo/documents") return path.join(repo, "packages/documents/src/phone");
  const [, own, file] = name.match(/^@studigo\/([a-z]+)(?:\/(.+))?$/) ?? [];
  return own ? path.join(repo, "packages", own, "src", file ?? "index") : null;
};
config.resolver.resolveRequest = (context, name, platform) => {
  const found = shared(name);
  if (found) return context.resolveRequest(context, found, platform);
  // Shared files ask for packages from their own folder. They get the app's copy, so there is one React.
  const outside = !name.startsWith(".") && !path.isAbsolute(name) && !context.originModulePath.startsWith(__dirname + path.sep);
  return context.resolveRequest(outside ? { ...context, originModulePath: path.join(__dirname, "package.json") } : context, name, platform);
};

module.exports = config;
