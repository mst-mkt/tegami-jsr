import * as semver from 'semver'
import type { DraftPolicy, PackageGraph } from 'tegami'
import { JsrPackage } from './package.ts'
import { formatJsrSpecifier, parseJsrSpecifier } from './specifier.ts'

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

/**
 * Prereleases match a range only when it names a prerelease of the same version, as in Deno:
 * https://github.com/denoland/deno_semver/blob/936f106cfeb6fa0c3793bbcd3fa4cc3063bd9e5a/src/range.rs#L352-L361
 */
const satisfiesRange = (version: string, range: string) => {
  if (semver.validRange(range, { loose: true }) === null) return false

  return semver.satisfies(version, range, { loose: true })
}

const updateRange = (range: string, version: string) => {
  if (range.startsWith('^')) return `^${version}`
  if (range.startsWith('~')) return `~${version}`
  if (semver.valid(range, { loose: true }) !== null) return version

  return `^${version}`
}

export const updateImportRanges = (pkg: JsrPackage, graph: PackageGraph) => {
  for (const [key, specifier] of Object.entries(pkg.imports)) {
    const parsed = parseJsrSpecifier(specifier)
    if (parsed?.range === undefined) continue

    const dependency = graph.get(`jsr:${parsed.name}`)
    if (!(dependency instanceof JsrPackage) || dependency.version === undefined) continue
    if (satisfiesRange(dependency.version, parsed.range)) continue

    const range = updateRange(parsed.range, dependency.version)
    pkg.setImport(key, formatJsrSpecifier({ ...parsed, range }))
  }
}
