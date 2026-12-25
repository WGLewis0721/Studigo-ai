// Turns the round that was written down into taps for Maestro, which plays it in the real app on a simulator.
//   node scripts/flow.mjs flow.json phone > flow.yaml
import { readFileSync } from "node:fs";

const steps = JSON.parse(readFileSync(process.argv[2], "utf8")), device = process.argv[3];
const say = (value) => JSON.stringify(value), exact = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wait = (text, ms = 60_000) => `- extendedWaitUntil:\n    visible: ${say(text)}\n    timeout: ${ms}`;
const tap = (text) => `- tapOn: ${say(text)}`, shot = (name) => `- takeScreenshot: ${device}-${name}`;
/** He comes to life a moment after the screen does. */
const settle = "- waitForAnimationToEnd:\n    timeout: 6000";
/** The keyboard belongs to the last box until the next one has taken it. */
const fill = (box, words) => [tap(box), "- waitForAnimationToEnd:\n    timeout: 2500", `- inputText: ${say(words)}`];
/**
 * Apple's own box about saving the password is drawn by another program, so it can only be tapped by where it is, and nothing behind it can be found.
 * It turns up when it likes, on one run at once and on another a minute later, so the first few screens each look out for it. A tap beside it does nothing.
 */
const NOT_NOW = device === "ipad" ? ["41%,58%"] : ["32%,61%", "32%,58%", "32%,64%", "32%,90%"];
const despite = (text) => [`- extendedWaitUntil:\n    visible: ${say(text)}\n    timeout: 15000\n    optional: true`, ...NOT_NOW.map((place) => `- runFlow:\n    when:\n      notVisible: ${say(text)}\n    commands:\n      - takeScreenshot: ${device}-0-apple-asks\n      - tapOn:\n          point: "${place}"\n      - waitForAnimationToEnd:\n          timeout: 2500`), wait(text)];

const WORDS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };

const lines = [
  "appId: com.graymatterwebstudio.studigo", "---",
  "- launchApp:\n    clearState: true\n    clearKeychain: true", wait("Email", 90_000), settle, shot("1-sign-in"),
  // the answers were written down beforehand, so any sign-in is let in
  ...fill("Email", "student.one@studigo.test"), shot("1-typing"), ...fill("Password", "not-a-real-password"), "- pressKey: Enter",
  ...despite("Algebra"), settle, shot("2-home"),
  tap("Algebra"), ...despite("Adding fractions.*"), settle, shot("3-map"),
  tap("Adding fractions.*"), ...despite("Show me how"), tap("Show me how"), ...despite("From .*"), settle, shot("4-lesson"), tap("Back to the map"),
  tap("Adding fractions.*"), ...despite("Try it myself"), shot("4-topic"), tap("Try it myself"),
  ...steps.flatMap((step, i) => [
    ...(step.type !== undefined ? [wait("Your answer"), ...fill("Your answer", step.type), ...(i === 0 ? [shot("5-typing")] : [])] : [wait(exact(step.name)), settle, ...(i === 0 ? [shot("5-question")] : []), tap(exact(step.name))]),
    ...(i === 0 ? [shot("6-ready")] : []), wait("I'm sure.*"), tap("I'm sure.*"), wait("Next"), ...(i === 0 ? [settle, shot("7-answer")] : []), tap("Next")
  ]),
  wait("Keep going"), settle, shot("8-results"), tap("Keep going"), wait("Adding fractions.*"), settle, shot("9-map-after"),
  tap("Ask Studigo"), wait("Stuck on something.*"), settle, shot("10-talk"), ...fill("Ask Studigo", "Help me solve 3x + 4 = 19"), shot("11-talk-typing"), tap("Send"),
  wait("Your next line of work"), settle, shot("12-talk-problem"), tap("Back to the map"),
  tap("Test day.*"), wait("Leave.*"), settle, shot("13-test"), tap("Leave.*"),
  tap("Back to your islands"), wait("Algebra"), settle, shot("14-home-after"),
  tap("Your finds"), wait("Dark alcove.*"), settle, shot("15-finds"), tap("Back to your island"),
  tap("Closet"), wait("Goggles.*|.* goggles.*"), settle, shot("16-closet"), tap("Back to your island"),
  tap("About me"), wait("What should I call you.*"), settle, shot("17-about-me"), tap("Back to your island"),
  // the grown-ups' question is a different one each time
  tap("For grown-ups"), wait("Type the answer.*"), shot("18-door"), "- copyTextFrom:\n    text: \"Type the answer.*\"\n    index: 0",
  `- evalScript: '\${output.sum = maestro.copiedText.match(/: (\\w+) times (\\w+)/).slice(1).map((word) => (${JSON.stringify(WORDS)})[word]).reduce((a, b) => a * b)}'`,
  "- waitForAnimationToEnd:\n    timeout: 2500", "- inputText: ${output.sum}", tap("Open"),
  wait("Tonight"), settle, shot("19-progress"), tap("Plan"), wait("Save.* offline"), settle, shot("20-plan"), tap("Save.* offline"), wait("Saved.*"),
  "- scrollUntilVisible:\n    element: \"Open the saved pack\"", tap("Open the saved pack"), wait("Unpack this one"), settle, shot("21-pack"), tap("Back"),
  tap("Account"), wait("Sign out"), shot("22-account"), tap("Sign out"), wait("Email")
];
console.log(lines.join("\n"));
