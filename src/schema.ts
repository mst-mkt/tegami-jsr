export interface JsrConfig {
  name: string | undefined
  version: string | undefined
  hasExports: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const optionalString = (record: Record<string, unknown>, key: string, path: string) => {
  const value = record[key] ?? undefined
  if (value === undefined || typeof value === 'string') return value

  throw new Error(`Invalid "${key}" in ${path}: must be a string`)
}

export const assertJsrConfig = (value: unknown, path: string) => {
  if (!isRecord(value)) throw new Error(`Invalid config in ${path}: must be an object`)

  return {
    name: optionalString(value, 'name', path),
    version: optionalString(value, 'version', path),
    hasExports: value.exports != null,
  }
}
