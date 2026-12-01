import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { gzipSync } from "node:zlib";
import nock from "nock";
import { install } from "../src/install";

const origin = "https://static.ampcode.com";
const request = "0.0.1796123456-g123abc";
const options = {
  request,
  platform: "linux",
  architecture: "arm64",
  checksum: "",
  requireChecksums: false,
};
const binary = Buffer.from("fake Amp executable\n");
const digest = createHash("sha256").update(binary).digest("hex");
const asset = `/cli/${request}/amp-linux-arm64.gz`;
let temp: string;

before(() => nock.disableNetConnect());
after(() => nock.enableNetConnect());
beforeEach(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), "setup-amp-test-"));
  process.env.RUNNER_TEMP = temp;
  process.env.RUNNER_TOOL_CACHE = path.join(temp, "cache");
});
afterEach(async () => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  await rm(temp, { recursive: true, force: true });
  assert.deepEqual(pending, []);
});

test("latest verifies decompressed bytes and an exact pin reuses the verified tool", async () => {
  nock(origin)
    .get("/cli/cli-version.txt")
    .reply(200, `${request}\n`)
    .get(`/cli/${request}/linux-arm64-amp.sha256`)
    .reply(200, `${digest}\n`)
    .get(asset)
    .reply(200, gzipSync(binary));
  const installed = await install({ ...options, request: "latest" });
  assert.equal(installed.version, request);
  assert.equal(installed.cacheHit, false);
  assert.deepEqual(await readFile(installed.binary), binary);
  if (process.platform !== "win32")
    assert.equal((await stat(installed.binary)).mode & 0o777, 0o755);
  assert.deepEqual(
    await install({
      ...options,
      request: `v${request}`,
      checksum: digest,
      requireChecksums: true,
    }),
    { ...installed, cacheHit: true },
  );
  assert.deepEqual(await readdir(temp), ["cache"]);
  await writeFile(installed.binary, "tampered");
  await assert.rejects(
    install({ ...options, checksum: digest }),
    /SHA-256 mismatch/,
  );
});

test("a different checksum cannot hit a warm cache or publish a failed download", async () => {
  nock(origin).get(asset).twice().reply(200, gzipSync(binary));
  const installed = await install({ ...options, checksum: digest });
  await assert.rejects(
    install({ ...options, checksum: "0".repeat(64) }),
    /SHA-256 mismatch/,
  );
  assert.deepEqual(await readdir(path.join(temp, "cache")), [
    `setup-amp-${digest}`,
  ]);
  assert.deepEqual(await readdir(temp), ["cache"]);
  assert.deepEqual(await install({ ...options, checksum: digest }), {
    ...installed,
    cacheHit: true,
  });
});

test("strict mode refuses an unknown checksum; invalid publisher metadata also fails closed", async () => {
  await assert.rejects(
    install({ ...options, requireChecksums: true }),
    /No bundled SHA-256/,
  );
  nock(origin)
    .get(`/cli/${request}/linux-arm64-amp.sha256`)
    .reply(200, "invalid");
  await assert.rejects(install(options), /Expected a SHA-256 checksum/);
  assert.deepEqual(await readdir(temp), []);
});

test("older releases fall back to the raw binary and still verify it", async () => {
  nock(origin)
    .get(asset)
    .twice()
    .reply(404)
    .get(asset.slice(0, -3))
    .twice()
    .reply(200, binary);
  const installed = await install({ ...options, checksum: digest });
  assert.deepEqual(await readFile(installed.binary), binary);
  await assert.rejects(
    install({ ...options, checksum: "0".repeat(64) }),
    /SHA-256 mismatch/,
  );
});

test("Windows ARM64 selects the official x64 executable and a platform-specific cache entry", async () => {
  nock(origin).get(asset).reply(200, gzipSync(binary));
  nock(origin).get(`/cli/${request}/amp-windows-x64.exe`).reply(200, binary);
  const linux = await install({ ...options, checksum: digest });
  const windows = await install({
    ...options,
    platform: "win32",
    checksum: digest,
  });
  assert.equal(windows.cacheHit, false);
  assert.notEqual(path.dirname(windows.binary), path.dirname(linux.binary));
  assert.equal(path.basename(windows.binary), "amp.exe");
  assert.deepEqual(await readFile(windows.binary), binary);
});
