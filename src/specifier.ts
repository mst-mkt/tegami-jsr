interface JsrSpecifier {
  prefix: string
  name: string
  range: string | undefined
  subpath: string
}

/**
 * Parse a `jsr:` specifier the same way as Deno:
 * https://github.com/denoland/deno_semver/blob/936f106cfeb6fa0c3793bbcd3fa4cc3063bd9e5a/src/package.rs#L325-L357
 */
export const parseJsrSpecifier = (specifier: string) => {
  if (!specifier.startsWith('jsr:')) return undefined

  const prefix = specifier.startsWith('jsr:/') ? 'jsr:/' : 'jsr:'
  const path = specifier.slice(prefix.length)
  const [scope, nameAndRange, ...subpaths] = path.split('/')
  const [name, range] = nameAndRange?.split('@') ?? []
  if (!scope?.startsWith('@') || !name) return undefined

  return {
    prefix,
    name: `${scope}/${name}`,
    range,
    subpath: subpaths.map((subpath) => `/${subpath}`).join(''),
  }
}

export const formatJsrSpecifier = ({ prefix, name, range, subpath }: JsrSpecifier) => {
  const version = range === undefined ? '' : `@${range}`

  return `${prefix}${name}${version}${subpath}`
}
