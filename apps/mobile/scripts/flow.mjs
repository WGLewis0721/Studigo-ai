// Turns the round that was written down into taps for Maestro, which plays it in the real app on a simulator.
//   node scripts/flow.mjs flow.json phone > flow.yaml
import { readFileSync } from "node:fs";

const steps = JSON.parse(readFileSync(process.argv[2], "utf8")), device = process.argv[3];
const say = (value) => JSON.stringify(value), exact = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wait = (text, ms = 60_000) => `- extendedWaitUntil:\n    visible: ${say(text)}\n    timeout: ${ms}`;
const tap = (text) => `- tapOn: ${say(text)}`, shot = (name) => `- takeScreenshot: ${device}-${name}`;
/** He comes to life a moment after the screen does. */
const settle = "- waitForAnimationToEnd:\n    timeout: 6000";

const lines = [
  "appId: com.graymatterwebstudio.studigo", "---",
  "- launchApp:\n    clearState: true\n    clearKeychain: true", wait("Email", 90_000), settle, shot("1-sign-in"),
  // the answers were written down beforehand, so any sign-in is let in
  tap("Email"), '- inputText: "student.one@studigo.test"', tap("Password"), '- inputText: "not-a-real-password"', "- pressKey: Enter",
  "- tapOn:\n    text: \"Not Now\"\n    optional: true",
  wait("Algebra"), settle, shot("2-home"),
  tap("Algebra"), wait("Adding fractions.*"), settle, shot("3-map"),
  tap("Adding fractions.*"), wait("Show me how"), tap("Show me how"), wait("From .*"), settle, shot("4-lesson"), tap("Back to the map"),
  tap("Adding fractions.*"), wait("Try it myself"), shot("4-topic"), tap("Try it myself"),
  ...steps.flatMap((step, i) => [
    ...(step.type !== undefined ? [wait("Your answer"), tap("Your answer"), `- inputText: ${say(step.type)}`, ...(i === 0 ? [shot("5-typing")] : [])] : [wait(exact(step.name)), settle, ...(i === 0 ? [shot("5-question")] : []), tap(exact(step.name))]),
    ...(i === 0 ? [shot("6-ready")] : []), wait("I'm sure.*"), tap("I'm sure.*"), wait("Next"), ...(i === 0 ? [settle, shot("7-answer")] : []), tap("Next")
  ]),
  wait("Keep going"), settle, shot("8-results"), tap("Keep going"), wait("Adding fractions.*"), settle, shot("9-map-after"),
  tap("Back to your islands"), wait("Algebra"), settle, shot("10-home-after"),
  tap("For grown-ups"), wait("Sign out"), shot("11-grown-ups"), tap("Sign out"), wait("Email")
];
console.log(lines.join("\n"));
