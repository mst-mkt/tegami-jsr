import * as semver from 'semver'
import type { BumpType, DraftPolicy, PackageGraph } from 'tegami'
import { JsrPackage } from './package.ts'
import { formatJsrSpecifier, parseJsrSpecifier } from './specifier.ts'

export interface DependentRef {
  /** The package that imports `linked`. */
  dependent: JsrPackage
  /** The bumped package. */
  linked: JsrPackage
  /** The `jsr:` specifier in `imports` of `dependent`. */
  specifier: string
}

const findImportRefs = (dependent: JsrPackage, graph: PackageGraph) => {
  return Object.values(dependent.imports).flatMap((specifier) => {
    const parsed = parseJsrSpecifier(specifier)
    if (parsed === undefined) return []

    const linked = graph.get(`jsr:${parsed.name}`)
    if (!(linked instanceof JsrPackage) || linked === dependent) return []

    return [{ dependent, linked, specifier }]
  })
}

export const dependentsPolicy = (
  graph: PackageGraph,
  getBumpType: (ref: DependentRef) => BumpType | false = () => 'patch',
): DraftPolicy => {
  const packages = graph.getPackages().filter((pkg) => pkg instanceof JsrPackage)
  const refs = packages.flatMap((dependent) => findImportRefs(dependent, graph))
  const refsById = Map.groupBy(refs, (ref) => ref.linked.id)

  return {
    id: 'jsr:dependents',
    onUpdate({ pkg }) {
      const dependents = refsById.get(pkg.id) ?? []
      const reason = `update dependency "${pkg.name}"`

      for (const ref of dependents) {
        if (pkg.group?.options.syncBump && ref.dependent.group === pkg.group) continue

        const type = getBumpType(ref)
        if (type === false) continue

        this.bumpPackage(ref.dependent, { type, reason })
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
