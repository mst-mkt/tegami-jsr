import type { TegamiPlugin } from 'tegami'
import { dependentsPolicy } from './dependency.ts'
import { warnVersionMismatches } from './npm.ts'
import { JsrPackage } from './package.ts'
import { JsrPublishTask } from './publish.ts'
import { discoverJsrPackages } from './workspace.ts'

export { JsrPackage }

/** Version JSR packages found in the workspace and publish them to JSR with Tegami. */
export const jsr = (): TegamiPlugin => ({
  name: 'jsr',
  async resolve() {
    const packages = await discoverJsrPackages(this.cwd)
    for (const pkg of packages) {
      this.graph.add(pkg)
    }
  },
  initDraft(draft) {
    warnVersionMismatches(this.graph)
    draft.addPolicy(dependentsPolicy(this.graph))
  },
  async applyDraft(draft) {
    const writes = this.graph.getPackages().map(async (pkg) => {
      if (!(pkg instanceof JsrPackage)) return

      const version = draft.getPackageDraft(pkg.id)?.bumpVersion(pkg)
      if (version === undefined || version === pkg.version) return

      pkg.setVersion(version)
      await pkg.write()
    })

    await Promise.all(writes)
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
      .map((pkg) => pkg instanceof JsrPackage && new JsrPublishTask(pkg))
  },
})
