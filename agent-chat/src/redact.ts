const TOKENISH = /(bearer\s+)[a-z0-9._\-]+/gi;
const HEX_TOKEN = /\b[a-f0-9]{32,}\b/gi;

export function redactSecrets(value: string, extra: string[] = []): string {
  let out = value.replace(TOKENISH, '$1[redacted]').replace(HEX_TOKEN, '[redacted]');
  for (const secret of extra) {
    if (secret && secret.length >= 8) out = out.split(secret).join('[redacted]');
  }
  return out;
}

export function containsSecret(haystack: string, secrets: string[]): boolean {
  return secrets.some((secret) => secret.length >= 8 && haystack.includes(secret));
}
