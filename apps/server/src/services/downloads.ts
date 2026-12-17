// Download tokens for /dump/:token (API.md §2.3, D9): tied to a user, expiring.

export const DOWNLOAD_TOKEN_TTL_MS = 60 * 60 * 1000;

export class DownloadTokens {
  private readonly tokens = new Map<string, { userId: string; expires: number }>();

  constructor(private readonly ttlMs = DOWNLOAD_TOKEN_TTL_MS) {}

  add(token: string, userId: string, now = Date.now()): void {
    this.prune(now);
    this.tokens.set(token, { userId, expires: now + this.ttlMs });
  }

  /** True when `token` exists, is not expired and belongs to `userId`. */
  check(token: string, userId: string, now = Date.now()): boolean {
    const t = this.tokens.get(token);
    return !!t && t.expires > now && t.userId === userId;
  }

  /** Expired tokens (the caller deletes their files). */
  prune(now = Date.now()): string[] {
    const expired: string[] = [];
    for (const [token, t] of this.tokens) {
      if (t.expires <= now) {
        this.tokens.delete(token);
        expired.push(token);
      }
    }
    return expired;
  }
}
