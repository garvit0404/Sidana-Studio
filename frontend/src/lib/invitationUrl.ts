/**
 * Reusable, origin-safe invitation URL builder for Sidana Studios.
 *
 * - Admin-facing copy/share links dynamically use the current browser origin
 *   (supports localhost, Cloudflare Tunnel, staging, and production without hardcoding).
 * - Never trusts arbitrary Host headers or emits non-http(s) / credentialed URLs.
 * - Preserves exact invitation code and cryptographic token encoding.
 */

const INVITE_PATH_RE = /^\/invite\/[^/?#]+$/;

export function sanitizeOrigin(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

export function getBrowserOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return sanitizeOrigin(window.location.origin);
  }
  return sanitizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
}

/**
 * Safely extract `/invite/<code>` path + `?token=<token>` from a server-generated URL.
 */
function parseInvitePathAndToken(rawUrl?: string | null): { codePath: string; token: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim(), 'http://placeholder.invalid');
    if (!INVITE_PATH_RE.test(parsed.pathname)) return null;
    const token = parsed.searchParams.get('token') || '';
    if (!token) return null;
    return { codePath: parsed.pathname, token };
  } catch {
    return null;
  }
}

export function buildInvitationUrl({
  code,
  token,
  serverInviteUrl,
  originOverride,
}: {
  code?: string | null;
  token?: string | null;
  serverInviteUrl?: string | null;
  originOverride?: string | null;
}): string {
  const origin =
    sanitizeOrigin(originOverride) ||
    getBrowserOrigin() ||
    sanitizeOrigin(serverInviteUrl);

  if (!origin) return '';

  const cleanCode = typeof code === 'string' ? code.trim() : '';
  const cleanToken = typeof token === 'string' ? token.trim() : '';

  if (cleanCode && cleanToken) {
    return `${origin}/invite/${encodeURIComponent(cleanCode)}?token=${encodeURIComponent(cleanToken)}`;
  }

  const parsed = parseInvitePathAndToken(serverInviteUrl);
  if (parsed) {
    return `${origin}${parsed.codePath}?token=${encodeURIComponent(parsed.token)}`;
  }

  return '';
}

/**
 * Returns a distinct, validated server/public URL only if its origin differs from the current browser origin.
 * Helpful when an admin works from localhost while PUBLIC_APP_URL / FRONTEND_URL points to a tunnel or public domain.
 */
export function getAlternatePublicInviteUrl({
  code,
  token,
  serverInviteUrl,
}: {
  code?: string | null;
  token?: string | null;
  serverInviteUrl?: string | null;
}): string {
  const currentOrigin = getBrowserOrigin();
  const serverOrigin = sanitizeOrigin(serverInviteUrl);
  if (!serverOrigin || !currentOrigin || serverOrigin === currentOrigin) return '';
  return buildInvitationUrl({ code, token, serverInviteUrl, originOverride: serverOrigin });
}
