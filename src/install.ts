import { createReadStream, createWriteStream } from "node:fs";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import * as core from "@actions/core";
import * as tc from "@actions/tool-cache";
import manifest from "./known-checksums.json";
import {
  baseUrl,
  type Checksums,
  getTarget,
  latestVersion,
  parseChecksum,
  releaseChecksum,
  verifyChecksum,
} from "./releases";
import { exactVersion } from "./versions";

const knownChecksums: Checksums = manifest;

interface InstallOptions {
  request: string;
  platform: string;
  architecture: string;
  checksum: string;
  requireChecksums: boolean;
}

export async function install(options: InstallOptions) {
  const target = getTarget(options.platform, options.architecture);
  const supplied = options.checksum
    ? parseChecksum(options.checksum)
    : undefined;
  let version: string;
  if (options.request === "latest-known") {
    const known = Object.keys(knownChecksums)
      .sort()
      .reverse()
      .find((version) => knownChecksums[version]?.[target]);
    if (!known) throw new Error(`No bundled Amp release for ${target}.`);
    version = known;
  } else {
    version =
      options.request === "latest"
        ? await latestVersion()
        : exactVersion(options.request);
  }

  let expected = supplied ?? knownChecksums[version]?.[target];
  if (!expected) {
    if (options.requireChecksums) {
      throw new Error(
        `No bundled SHA-256 for Amp ${version} (${target}). Use latest-known, update setup-amp, or provide a checksum.`,
      );
    }
    expected = await releaseChecksum(version, target);
  }
  expected = parseChecksum(expected);

  // A different expected checksum must not reuse the same cache entry.
  const tool = `setup-amp-${expected}`;
  const name = target === "windows-x64" ? "amp.exe" : "amp";
  const cached = tc.find(tool, version, target);
  if (cached) {
    const binary = path.join(cached, name);
    await verifyChecksum(binary, expected);
    return { version, binary, cacheHit: true };
  }

  const runnerTemp = process.env.RUNNER_TEMP;
  if (!runnerTemp) throw new Error("RUNNER_TEMP is not set.");
  const temporary = await mkdtemp(path.join(runnerTemp, "setup-amp-"));
  try {
    const binary = path.join(temporary, name);
    const url = `${baseUrl}/${version}/amp-${target}`;
    core.info(`Downloading Amp ${version} (${target})`);
    if (target === "windows-x64") {
      await tc.downloadTool(`${url}.exe`, binary);
    } else {
      try {
        const archive = await tc.downloadTool(`${url}.gz`, `${binary}.gz`);
        await pipeline(
          createReadStream(archive),
          createGunzip(),
          createWriteStream(binary),
        );
      } catch (error) {
        if (!(error instanceof tc.HTTPError) || error.httpStatusCode !== 404)
          throw error;
        // Older releases only publish an uncompressed executable.
        await tc.downloadTool(url, binary);
      }
    }
    await verifyChecksum(binary, expected);
    if (target !== "windows-x64") await chmod(binary, 0o755);
    const installed = await tc.cacheFile(binary, name, tool, version, target);
    return { version, binary: path.join(installed, name), cacheHit: false };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
