export function smokeEnvironment(headers: Record<string, string>, provider: 'github' | 'gitlab') {
  const env: Record<string, string> = { FORGE_SMOKE_HEADERS: Object.keys(headers).join(',') };
  env.FORGE_SMOKE_TRUSTED_ORIGIN =
    provider === 'github' ? '${{ secrets.SMOKE_TRUSTED_ORIGIN }}' : '$SMOKE_TRUSTED_ORIGIN';
  for (const [index, secret] of Object.values(headers).entries()) {
    env[`FORGE_SMOKE_SECRET_${index}`] = provider === 'github' ? `\${{ secrets.${secret} }}` : `$${secret}`;
  }
  return env;
}
