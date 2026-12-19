import type { TegamiPlugin } from 'tegami'
import { JsrPackage } from './package.ts'
import { discoverJsrPackages } from './workspace.ts'

export { JsrPackage }

/** Version JSR packages found in the workspace with Tegami. */
export const jsr = (): TegamiPlugin => ({
  name: 'jsr',
  async resolve() {
    const packages = await discoverJsrPackages(this.cwd)
    for (const pkg of packages) {
      this.graph.add(pkg)
    }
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
})
