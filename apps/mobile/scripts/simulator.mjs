// Prints the simulator to play on: the newest iOS that is installed, and the newest iPhone or 11-inch iPad it runs.
//   node scripts/simulator.mjs phone|ipad   ->   <device type> <runtime>
import { execFileSync } from "node:child_process";

const { runtimes } = JSON.parse(execFileSync("xcrun", ["simctl", "list", "runtimes", "-j"], { encoding: "utf8" }));
const newest = (a, b) => b.localeCompare(a, "en", { numeric: true });
const ios = runtimes.filter((runtime) => runtime.isAvailable && runtime.platform === "iOS").sort((a, b) => newest(a.version, b.version))[0];
const wanted = process.argv[2] === "ipad" ? [/^iPad Air 11-inch/, /^iPad/] : [/^iPhone \d+$/, /^iPhone/];
const kinds = wanted.map((name) => ios?.supportedDeviceTypes.filter((kind) => name.test(kind.name)).sort((a, b) => newest(a.name, b.name))[0]);
const kind = kinds.find(Boolean);
if (!kind) throw new Error(`No ${process.argv[2]} simulator here. ${JSON.stringify(runtimes.map((runtime) => runtime.name))}`);
console.error(`${process.argv[2]}: ${kind.name} on ${ios.name}`);
console.log(kind.identifier, ios.identifier);
