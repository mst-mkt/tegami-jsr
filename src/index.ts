import type { BumpType, TegamiPlugin } from 'tegami'
import { updateDenoLock } from './deno.ts'
import { type DependentRef, dependentsPolicy, updateImportRanges } from './dependency.ts'
import { warnVersionMismatches } from './npm.ts'
import { JsrPackage } from './package.ts'
import { pretrust } from './pretrust.ts'
import { JsrPublishTask } from './publish.ts'
import { discoverJsrPackages } from './workspace.ts'

export { JsrPackage }

export interface JsrPluginOptions {
  /**
   * Update `deno.lock` with `deno install --lockfile-only` after rewriting `imports` in `deno.json` or `deno.jsonc`.
   *
   * @default true
   */
  updateLockFile?: boolean

  /**
   * Decide how to bump the packages that import a bumped package. Return `false` to leave them as they are.
   *
   * @default () => 'patch'
   */
  bumpDep?: (ref: DependentRef) => BumpType | false

  /**
   * Arguments to add to `jsr publish`, such as `--allow-slow-types`. Pass a function to set them for each package.
   *
   * @default []
   */
  publishArgs?: readonly string[] | ((pkg: JsrPackage) => readonly string[])
}

/** Version JSR packages found in the workspace and publish them to JSR with Tegami. */
export const jsr = ({
  updateLockFile = true,
  bumpDep,
  publishArgs,
}: JsrPluginOptions = {}): TegamiPlugin => ({
  name: 'jsr',
  async resolve() {
    const packages = await discoverJsrPackages(this.cwd)
    for (const pkg of packages) {
      this.graph.add(pkg)
    }
  },
  initDraft(draft) {
    warnVersionMismatches(this.graph)
    draft.addPolicy(dependentsPolicy(this.graph, bumpDep))
  },
  async applyDraft(draft) {
    const packages = this.graph.getPackages().filter((pkg) => pkg instanceof JsrPackage)

    for (const pkg of packages) {
      const version = draft.getPackageDraft(pkg.id)?.bumpVersion(pkg)
      if (version === undefined || version === pkg.version) continue

      pkg.setVersion(version)
    }

    for (const pkg of packages) {
      updateImportRanges(pkg, this.graph)
    }

    const modified = packages.filter((pkg) => pkg.modified)
    await Promise.all(modified.map((pkg) => pkg.write()))
  },
  async applyCliDraft() {
    if (!updateLockFile) return

    const packages = this.graph.getPackages().filter((pkg) => pkg instanceof JsrPackage)
    await updateDenoLock(this.cwd, packages)
  },
  publishPreflight({ pkg }) {
    if (!(pkg instanceof JsrPackage)) return

    return {
      shouldPublish: pkg.publishable,
      wait: pkg.dependencies.map((name) => `jsr:${name}`),
    }
  },
  publishTasks({ plan }) {
    return plan
      .getPackagesToPublish()
      .map((pkg) => pkg instanceof JsrPackage && new JsrPublishTask(pkg, publishArgs))
  },
  initCli(cli) {
    cli
      .command('jsr pretrust', {
        description:
          'create JSR packages and link them to the GitHub repository to publish from GitHub Actions',
      })
      .option('dry-run', {
        type: 'boolean',
        description: 'show packages that would be configured without changing JSR',
      })
      .action(({ context, values }) => pretrust(context, values['dry-run'] ?? false))
  },
})
