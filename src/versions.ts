import { readFile } from "node:fs/promises";
import path from "node:path";

export const releaseVersionPattern = /^0\.0\.\d{10}-g[0-9a-f]{6,40}$/;

export function exactVersion(value: string): string {
  const version = value.replace(/^v/, "");
  if (!releaseVersionPattern.test(version)) {
    throw new Error(
      `Expected an exact Amp release version; got ${JSON.stringify(value)}.`,
    );
  }
  return version;
}

export async function versionRequest(
  version: string,
  versionFile: string,
  directory: string,
): Promise<string> {
  if (version) return version;
  const filename = path.resolve(directory, versionFile || ".tool-versions");
  let contents: string;
  try {
    contents = await readFile(filename, "utf8");
  } catch (error) {
    if (!versionFile && (error as NodeJS.ErrnoException).code === "ENOENT")
      return "latest";
    throw error;
  }

  const lines = contents
    .split("\n")
    .map((line) => line.split("#", 1)[0]?.trim() ?? "")
    .filter(Boolean);
  if (path.basename(filename) === ".tool-versions") {
    const entries = lines
      .map((line) => line.split(/\s+/))
      .filter(([tool]) => tool === "amp");
    if (entries.length === 0 && !versionFile) return "latest";
    const entry = entries[0];
    if (entries.length !== 1 || entry?.length !== 2 || !entry[1]) {
      throw new Error(
        `${filename}: expected one amp entry with one exact release version.`,
      );
    }
    return exactVersion(entry[1]);
  }
  if (lines.length !== 1 || !lines[0])
    throw new Error(`${filename}: expected one version.`);
  return lines[0];
}
