const TOKEN_KEY = 'admin_jwt';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export interface TokenPayload {
  role: 'platform_admin' | 'tenant_admin';
  tenant_id: string | null;
  tenant_slug: string | null;
  exp: number;
}

export function parseToken(token: string): TokenPayload | null {
  try {
    const [, payloadB64] = token.split('.');
    return JSON.parse(atob(payloadB64)) as TokenPayload;
  } catch {
    return null;
  }
}
