import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { HttpClient, HttpClientError } from "@actions/http-client";
import { exactVersion } from "./versions";

export const baseUrl = "https://static.ampcode.com/cli";
export const targets = [
  "linux-x64",
  "linux-arm64",
  "darwin-x64",
  "darwin-arm64",
  "windows-x64",
] as const;
export type Target = (typeof targets)[number];
export type Checksums = Record<string, Partial<Record<Target, string>>>;

export function getTarget(platform: string, architecture: string): Target {
  if (architecture === "x64" || architecture === "arm64") {
    if (platform === "win32") return "windows-x64";
    if (platform === "linux" || platform === "darwin")
      return `${platform}-${architecture}`;
  }
  throw new Error(`Amp CLI does not support ${platform}/${architecture}.`);
}

const http = new HttpClient("setup-amp", [], {
  allowRetries: true,
  maxRetries: 2,
  socketTimeout: 30_000,
});

async function releaseMetadata(url: string): Promise<string> {
  const response = await http.get(url);
  const value = (await response.readBody()).trim();
  const status = response.message.statusCode ?? 0;
  if (status !== 200)
    throw new HttpClientError(
      `Amp release metadata returned HTTP ${status}: ${url}`,
      status,
    );
  return value;
}

export async function latestVersion(): Promise<string> {
  return exactVersion(await releaseMetadata(`${baseUrl}/cli-version.txt`));
}

export function parseChecksum(value: string): string {
  const digest = value.replace(/^sha256:/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(digest))
    throw new Error("Expected a SHA-256 checksum (64 hexadecimal characters).");
  return digest;
}

export async function releaseChecksum(
  version: string,
  target: Target,
): Promise<string> {
  return parseChecksum(
    await releaseMetadata(`${baseUrl}/${version}/${target}-amp.sha256`),
  );
}

export async function verifyChecksum(
  binary: string,
  expected: string,
): Promise<void> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(binary)) hash.update(chunk);
  const actual = hash.digest("hex");
  if (actual !== expected) {
    throw new Error(
      `SHA-256 mismatch for ${binary}: expected ${expected}, received ${actual}. Refusing to use this Amp executable.`,
    );
  }
}
