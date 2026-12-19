import type { PackageGraph } from 'tegami'
import { JsrPackage } from './package.ts'

export const warnVersionMismatches = (graph: PackageGraph) => {
  const packages = graph.getPackages()
  const npmPackages = packages.filter((pkg) => pkg.manager === 'npm')
  const npmPackagesByPath = new Map(npmPackages.map((pkg) => [pkg.path, pkg]))

  for (const pkg of packages) {
    if (!(pkg instanceof JsrPackage) || pkg.version === undefined) continue

    const npmPackage = npmPackagesByPath.get(pkg.path)
    if (npmPackage === undefined || npmPackage.version === pkg.version) continue

    console.warn(
      `[tegami-jsr] ${pkg.name}: npm version ${npmPackage.version} and JSR version ${pkg.version} differ.`,
      'Keep them in sync, or CHANGELOG.md entries may be lost.',
    )
  }
}
