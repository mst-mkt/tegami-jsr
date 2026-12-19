import type { DraftPolicy, PackageGraph } from 'tegami'
import { JsrPackage } from './package.ts'

const findDependents = (graph: PackageGraph) => {
  const dependentsById = new Map<string, JsrPackage[]>()

  for (const pkg of graph.getPackages()) {
    if (!(pkg instanceof JsrPackage)) continue

    for (const name of pkg.dependencies) {
      const id = `jsr:${name}`
      const dependents = dependentsById.get(id) ?? []
      dependentsById.set(id, [...dependents, pkg])
    }
  }

  return dependentsById
}

export const dependentsPolicy = (graph: PackageGraph): DraftPolicy => {
  const dependentsById = findDependents(graph)

  return {
    id: 'jsr:dependents',
    onUpdate({ pkg }) {
      const dependents = dependentsById.get(pkg.id) ?? []
      const reason = `update dependency "${pkg.name}"`

      for (const dependent of dependents) {
        if (pkg.group?.options.syncBump && dependent.group === pkg.group) continue

        this.bumpPackage(dependent, { type: 'patch', reason })
      }
    },
  }
}
