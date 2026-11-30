// Checks on the Supabase secret key setting. Pure functions, so they can be
// tested without the key itself.

/** A Supabase secret key is sb_secret_ followed by letters, digits, - and _. */
const SHAPE = /^sb_secret_[A-Za-z0-9_-]+$/;

export interface CleanedKey {
  key: string;
  /** True when spaces or line breaks had to be taken out (a copy-and-paste slip). */
  hadWhitespace: boolean;
}

/** Removes any spaces or line breaks, which a real key never contains. */
export function cleanSecretKey(raw: string): CleanedKey {
  const key = raw.replace(/\s+/g, "");
  return { key, hadWhitespace: key !== raw.trim() };
}

export function looksLikeSecretKey(key: string): boolean {
  return SHAPE.test(key);
}

/**
 * A description that is safe to write to the server log: the length and the
 * first 15 characters, which Supabase itself shows openly on its API Keys
 * page. Never the rest of the key.
 */
export function describeSecretKey({ key, hadWhitespace }: CleanedKey): string {
  const odd = key.replace(/[A-Za-z0-9_-]/g, "").length;
  return [
    `${key.length} characters`,
    `starts ${key.slice(0, 15)}`,
    `spaces or line breaks removed: ${hadWhitespace ? "yes" : "no"}`,
    `unexpected characters: ${odd}`,
  ].join(", ");
}

/**
 * A Supabase publishable key is sb_publishable_ followed by letters, digits,
 * - and _. It is not secret: it only lets a browser ask Supabase to sign
 * someone in, and every request it makes is held to the database's rules.
 */
export function looksLikePublishableKey(key: string): boolean {
  return /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
}
