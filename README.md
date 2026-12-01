# setup-amp

Install the [Amp CLI](https://ampcode.com/docs/cli) on GitHub Actions and add `amp` to `PATH` for later steps.

```yaml
steps:
  - uses: eifinger/setup-amp@caf4bec5fe5187e782b3dd77b53777def2f68503 # v0.1.0
    with:
      version: latest-known
  - run: amp version
```

## Version selection

The action uses the first applicable source:

1. `version`: an exact release such as `0.0.1796025637-g19dad7`, `latest`, or `latest-known`.
2. `version-file`: a plain file with one version or a `.tool-versions` file.
3. An `amp` entry in `.tool-versions` such as `amp 0.0.1796025637-g19dad7`.
4. `latest`, as reported by Amp's release server.

Files are read from `working-directory`, which defaults to the GitHub workspace. Check out your repository before this action if you use version files. `.tool-versions` must specify one exact Amp release; ranges are not supported.

## Checksums and caching

The action verifies the SHA-256 of the uncompressed executable. It uses `checksum` if supplied, otherwise the bundled checksum if present, otherwise the checksum published by Amp. Set `require-checksums: true` to forbid the last fallback. `latest-known` picks the newest bundled release for the runner without fetching release metadata. For a reproducible install, pin the action ref and the exact Amp version.

The runner tool cache is keyed by release, platform, and checksum. Cache hits are verified again before use. This is local to the runner, not an `actions/cache` upload shared across hosted jobs. The action sets `AMP_SKIP_UPDATE_CHECK=1` so the CLI does not replace the selected version automatically.

Supports Linux and macOS on x64 and ARM64, and Windows x64 (also used on Windows ARM64 through emulation).

Outputs: `amp-version` and `amp-path`.
