# tegami-jsr

A [Tegami](https://tegami.fuma-nama.dev) plugin that versions packages and publishes them to [JSR](https://jsr.io).

It finds packages from `jsr.json` and `deno.json` the same way as the JSR CLI, bumps the packages that import a bumped package, rewrites `jsr:` import ranges that no longer match, and publishes with `jsr publish`.

## Usage

```sh
# npm
pnpm add -D tegami-jsr jsr

# jsr
pnpm add -D jsr:@mst-mkt/tegami-jsr jsr
```

```ts
import { tegami } from 'tegami'
import { jsr } from 'tegami-jsr' // or '@mst-mkt/tegami-jsr' (JSR)

const paper = tegami({
  plugins: [jsr()],
})
```

If the npm and JSR names differ, group them with `syncBump` and `syncChangelog` to share one `CHANGELOG.md` entry.

```ts
const paper = tegami({
  plugins: [jsr()],
  groups: {
    foo: {
      syncBump: true,
      syncChangelog: true,
    },
  },
  packages: {
    foo: { group: 'foo' },
    '@scope/foo': { group: 'foo' },
  },
})
```

## Options

| Option           | Default         | Description                                                                                                      |
| ---------------- | --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `updateLockFile` | `true`          | Update `deno.lock` with `deno install --lockfile-only` after rewriting `imports` in `deno.json` or `deno.jsonc`. |
| `bumpDep`        | `() => 'patch'` | Decide how to bump the packages that import a bumped package. Return `false` to leave them as they are.          |
| `publishArgs`    | `[]`            | Arguments to add to `jsr publish`, such as `--allow-slow-types`. Pass a function to set them for each package.   |

## Publishing from GitHub Actions

GitHub Actions can publish to JSR without a token once each package exists on JSR and is linked to the repository. `tegami jsr pretrust` does both.

1. Add the [GitHub plugin](https://tegami.fuma-nama.dev/plugins/github) with `repo`.
2. Run `tegami version` so every package has a version.
3. Run `tegami jsr pretrust` locally (add `--dry-run` to preview), then open the URL it shows and approve the request.
4. Set `id-token: write` in the workflow permissions.

## Notes

- Write dependencies on workspace packages in the `imports` of the package that uses them. `imports` in the workspace root, `catalog:` specifiers, and `jsr:` specifiers written in source files are not followed.
- Do not pass `--dry-run` in `publishArgs`, or Tegami treats the package as published.

## License

[MIT](./LICENSE)

Licenses of bundled third-party software are in [THIRD_PARTY_LICENSES](./THIRD_PARTY_LICENSES).
