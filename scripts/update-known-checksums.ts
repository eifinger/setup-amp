import { readFile, writeFile } from "node:fs/promises";
import { HttpClient, HttpClientError } from "@actions/http-client";
import {
  type Checksums,
  latestVersion,
  releaseChecksum,
  targets,
} from "../src/releases";
import { exactVersion, releaseVersionPattern } from "../src/versions";

const file = new URL("../src/known-checksums.json", import.meta.url);
const checksums: Checksums = JSON.parse(await readFile(file, "utf8"));
const args = process.argv.slice(2);
const latest = args.length ? undefined : await latestVersion();
const versions = new Set(args.map(exactVersion));
if (latest) {
  versions.add(latest);
  // npm provides version discovery, not executable checksums. Scan from the
  // oldest bundled release so holes below the newest entry can also be filled.
  const first = Object.keys(checksums).sort()[0] ?? "";
  const http = new HttpClient("setup-amp", [], {
    allowRetries: true,
    socketTimeout: 30_000,
  });
  try {
    for (const pkg of ["@sourcegraph/amp", "@ampcode/cli"]) {
      const url = `https://registry.npmjs.org/${encodeURIComponent(pkg)}`;
      const { result } = await http.getJson<{
        versions: Record<string, unknown>;
      }>(url, {
        accept: "application/vnd.npm.install-v1+json",
      });
      if (!result?.versions) throw new Error(`No version list from ${url}.`);
      for (const version of Object.keys(result.versions)) {
        if (
          version >= first &&
          releaseVersionPattern.test(version) &&
          targets.some((target) => !checksums[version]?.[target])
        ) {
          versions.add(version);
        }
      }
    }
  } finally {
    http.dispose();
  }
}

for (const version of versions) {
  const required = args.length > 0 || version === latest;
  const published = await Promise.all(
    targets.map(async (target) => {
      try {
        return [target, await releaseChecksum(version, target)] as const;
      } catch (error) {
        if (
          !required &&
          error instanceof HttpClientError &&
          error.statusCode === 404
        )
          return undefined;
        throw error;
      }
    }),
  );
  const entries = { ...checksums[version] };
  for (const entry of published) {
    if (!entry) continue;
    const [target, digest] = entry;
    if (entries[target] && entries[target] !== digest) {
      throw new Error(
        `Refusing to replace the known checksum for ${version} (${target}).`,
      );
    }
    entries[target] = digest;
  }
  if (Object.keys(entries).length) {
    checksums[version] = Object.fromEntries(
      targets.flatMap((target) =>
        entries[target] ? [[target, entries[target]]] : [],
      ),
    );
  }
}
const sorted = Object.fromEntries(
  Object.entries(checksums).sort(([a], [b]) => a.localeCompare(b)),
);
await writeFile(file, `${JSON.stringify(sorted, null, 2)}\n`);
