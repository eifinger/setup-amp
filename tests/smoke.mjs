import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const { AMP_PATH, AMP_VERSION, AMP_SKIP_UPDATE_CHECK, FIRST_AMP_PATH } =
  process.env;
assert.ok(AMP_PATH && AMP_VERSION);
assert.equal(AMP_SKIP_UPDATE_CHECK, "1");
if (FIRST_AMP_PATH !== undefined) assert.equal(AMP_PATH, FIRST_AMP_PATH);
const fromPath = execFileSync("amp", ["version"], { encoding: "utf8" }).trim();
const fromOutput = execFileSync(AMP_PATH, ["version"], {
  encoding: "utf8",
}).trim();
assert.equal(fromPath, fromOutput);
assert.ok(fromPath.split(/\s+/).includes(AMP_VERSION), fromPath);
const help = execFileSync("amp", ["--help"], { encoding: "utf8" });
assert.match(help, /Usage:/i);
console.log(`Verified Amp ${AMP_VERSION} on PATH.`);
