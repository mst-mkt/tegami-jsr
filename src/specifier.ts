/**
 * Name of the JSR package a `jsr:` specifier points to, parsed the same way as Deno:
 * https://github.com/denoland/deno_semver/blob/936f106cfeb6fa0c3793bbcd3fa4cc3063bd9e5a/src/package.rs#L325-L357
 */
export const jsrPackageName = (specifier: string) => {
  if (!specifier.startsWith('jsr:')) return undefined

  const parts = specifier.slice('jsr:'.length).replace(/^\//, '').split('/')
  const scope = parts.at(0)
  const name = parts.at(1)?.replace(/@[^@]*$/, '')
  if (!scope?.startsWith('@') || !name) return undefined

  return `${scope}/${name}`
}
