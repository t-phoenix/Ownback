import { randomBytes, randomUUID } from 'node:crypto';

/** UUID v7 when available; otherwise randomUUID with shortcut note. */
export function newId(): string {
  const c = randomUUID as unknown as { (opts?: { version?: number }): string };
  try {
    // Node 22+ supports version option for v7
    return c({ version: 7 });
  } catch {
    // shortcut: v4 until Node always exposes v7, migrate when engines pin Node 22+
    return randomUUID();
  }
}

export function sessionId(): string {
  return randomBytes(32).toString('base64url');
}

export function shareId(): string {
  return randomBytes(16).toString('base64url');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Four letters of the name plus six random ones: the column is UNIQUE, and two digits ran out after 100 people with the same start. */
export function referralCode(displayName: string): string {
  const base = displayName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'USER';
  return base + Array.from(randomBytes(6), (b) => CODE_CHARS[b % 32]).join('');
}
