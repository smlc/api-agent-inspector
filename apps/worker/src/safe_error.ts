export const getSafeErrorCode = (cause: unknown): string | null => {
  if (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    typeof cause.code === "string" &&
    /^[A-Za-z0-9_]{1,32}$/.test(cause.code)
  ) {
    return cause.code;
  }

  return null;
};

export const asSafeError = (message: string, cause: unknown) => {
  const code = getSafeErrorCode(cause);

  return new Error(message, {
    ...(code === null ? {} : { cause: { code } }),
  });
};