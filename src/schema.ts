export interface JsrConfig {
  name: string | undefined
  version: string | undefined
  hasExports: boolean
  publish: boolean
  imports: Record<string, string>
  workspace: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isStringArray = (value: unknown): value is string[] => {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

const isStringRecord = (value: unknown): value is Record<string, string> => {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string')
}

const optionalString = (record: Record<string, unknown>, key: string, path: string) => {
  const value = record[key]
  if (value == null) return undefined
  if (typeof value === 'string') return value

  throw new Error(`Invalid "${key}" in ${path}: must be a string`)
}

const requiredString = (record: Record<string, unknown>, key: string, path: string) => {
  const value = record[key]
  if (typeof value === 'string') return value

  throw new Error(`Invalid "${key}" in ${path}: must be a string`)
}

const stringArray = (record: Record<string, unknown>, key: string, path: string) => {
  const value = record[key]
  if (value == null) return []
  if (isStringArray(value)) return value

  throw new Error(`Invalid "${key}" in ${path}: must be an array of strings`)
}

const stringRecord = (record: Record<string, unknown>, key: string, path: string) => {
  const value = record[key]
  if (value == null) return {}
  if (isStringRecord(value)) return value

  throw new Error(`Invalid "${key}" in ${path}: must be an object of strings`)
}

const workspaceMembers = (
  record: Record<string, unknown>,
  key: string,
  membersKey: string,
  path: string,
) => {
  const value = record[key]
  if (!isRecord(value)) return stringArray(record, key, path)

  const members = value[membersKey]
  if (isStringArray(members)) return members

  throw new Error(`Invalid "${key}.${membersKey}" in ${path}: must be an array of strings`)
}

export const assertJsrConfig = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid ${path}: must be an object`)

  return {
    name: optionalString(value, 'name', path),
    version: optionalString(value, 'version', path),
    hasExports: value.exports != null,
    // https://github.com/denoland/deno/blob/fe7ed012d92c642fd8e5607ac5a45d517538b5c5/libs/config/deno_json/mod.rs#L1985-L1987
    publish: value.publish !== false,
    imports: stringRecord(value, 'imports', path),
    // https://github.com/denoland/deno/blob/fe7ed012d92c642fd8e5607ac5a45d517538b5c5/libs/config/deno_json/mod.rs#L2457-L2476
    workspace: workspaceMembers(value, 'workspace', 'members', path),
  }
}

export const assertPackageJson = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid ${path}: must be an object`)

  return {
    workspaces: workspaceMembers(value, 'workspaces', 'packages', path),
  }
}

export const assertPnpmWorkspace = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid ${path}: must be an object`)

  return {
    packages: stringArray(value, 'packages', path),
  }
}

export const assertJsrPackageMeta = (value: unknown, url: string) => {
  if (!isRecord(value) || !isRecord(value.versions)) {
    throw new Error(`Invalid package metadata from ${url}: must have "versions"`)
  }

  return {
    versions: value.versions,
  }
}

export const assertJsrAuthorization = (value: unknown, path: string) => {
  if (!isRecord(value) || typeof value.pollInterval !== 'number') {
    throw new Error(`Invalid authorization from ${path}: must have "pollInterval"`)
  }

  return {
    verificationUrl: requiredString(value, 'verificationUrl', path),
    code: requiredString(value, 'code', path),
    exchangeToken: requiredString(value, 'exchangeToken', path),
    pollInterval: value.pollInterval,
  }
}

export const assertJsrToken = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid token from ${path}: must be an object`)

  return {
    token: requiredString(value, 'token', path),
  }
}

export const assertJsrPackage = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid package from ${path}: must be an object`)

  const repository = value.githubRepository
  if (repository == null) return { githubRepository: undefined }
  if (!isRecord(repository)) {
    throw new Error(`Invalid "githubRepository" in ${path}: must be an object`)
  }

  return {
    githubRepository: {
      owner: requiredString(repository, 'owner', path),
      name: requiredString(repository, 'name', path),
    },
  }
}

export const readJsrErrorCode = (value: unknown) => {
  if (!isRecord(value) || typeof value.code !== 'string') return undefined

  return value.code
}
