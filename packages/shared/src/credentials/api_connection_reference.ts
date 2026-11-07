export interface ApiConnectionReference {
  credentialRef: string;
  version: number;
}

const apiConnectionCredentialRefPattern = /^apiconn:([A-Za-z0-9_-]+):v([1-9][0-9]*)$/;

export function apiConnectionCredentialRef(
  apiPublicId: string,
  version: number,
): string {
  return `apiconn:${apiPublicId}:v${version}`;
}

export function isApiConnectionReference(
  value: unknown,
): value is ApiConnectionReference {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { credentialRef, version } = value as Record<string, unknown>;
  if (typeof credentialRef !== "string" || typeof version !== "number") {
    return false;
  }
  const match = apiConnectionCredentialRefPattern.exec(credentialRef);
  return match !== null && Number(match[2]) === version;
}
