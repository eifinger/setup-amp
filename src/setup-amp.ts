import path from "node:path";
import * as core from "@actions/core";
import { install } from "./install";
import { versionRequest } from "./versions";

async function run(): Promise<void> {
  const directory = path.resolve(
    process.env.GITHUB_WORKSPACE || process.cwd(),
    core.getInput("working-directory"),
  );
  const request = await versionRequest(
    core.getInput("version"),
    core.getInput("version-file"),
    directory,
  );
  const { version, binary, cacheHit } = await install({
    request,
    platform: process.platform,
    architecture: process.arch,
    checksum: core.getInput("checksum"),
    requireChecksums: core.getBooleanInput("require-checksums"),
  });
  core.addPath(path.dirname(binary));
  core.exportVariable("AMP_SKIP_UPDATE_CHECK", "1");
  core.setOutput("amp-version", version);
  core.setOutput("amp-path", binary);
  core.info(`Amp ${version} ready${cacheHit ? " (runner tool cache)" : ""}`);
}

run().catch((error: unknown) =>
  core.setFailed(error instanceof Error ? error.message : String(error)),
);
