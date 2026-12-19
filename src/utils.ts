export const errorCode = (error: unknown) => {
  if (!(error instanceof Error) || !('code' in error)) return undefined

  return String(error.code)
}
