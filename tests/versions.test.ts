import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { versionRequest } from "../src/versions";

const pinned = "0.0.1796011237-g7f4fa4";
const alternate = "0.0.1796025637-g19dad7";

test("version requests honor input, explicit file, and discovery order", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amp-version-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, ".amp-version"), `${pinned}\n`);
  assert.equal(await versionRequest("", "", directory), "latest");
  await writeFile(
    path.join(directory, ".tool-versions"),
    `nodejs 24\namp ${alternate} # comment\r\n`,
  );
  assert.equal(await versionRequest("", "", directory), alternate);
  await writeFile(path.join(directory, "version.txt"), "latest-known\n");
  assert.equal(
    await versionRequest("", "version.txt", directory),
    "latest-known",
  );
  assert.equal(
    await versionRequest("latest", "missing.txt", directory),
    "latest",
  );
  await assert.rejects(versionRequest("", "missing.txt", directory), {
    code: "ENOENT",
  });
});

test("a discovered .tool-versions can omit Amp, but an explicit or malformed entry fails", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amp-version-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, ".tool-versions");
  await writeFile(file, "nodejs 24\n");
  assert.equal(await versionRequest("", "", directory), "latest");
  await assert.rejects(
    versionRequest("", ".tool-versions", directory),
    /one amp entry/,
  );
  await writeFile(file, `amp ${alternate} ${pinned}\n`);
  await assert.rejects(versionRequest("", "", directory), /one amp entry/);
  await writeFile(file, "amp path:./local\n");
  await assert.rejects(versionRequest("", "", directory), /exact Amp release/);
});
