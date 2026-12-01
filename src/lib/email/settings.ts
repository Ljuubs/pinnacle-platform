// Email settings, read from environment variables (see .env.example). Pure
// parsing, so it can be tested; the values themselves live in Netlify.

export interface EmailSettings {
  /** The email service's key. Without it, emails wait in the outbox and nothing is sent. */
  apiKey: string | null;
  from: string;
  siteUrl: string;
  /** Who may receive email during the build. See isAllowed. */
  allowed: string[];
}

export const DEFAULT_FROM = "Pinnacle <mike@pinnaclepsychedelicleaders.com>";
export const DEFAULT_SITE_URL = "https://pinnacle-assessment-hub.netlify.app";

export function readEmailSettings(env: Record<string, string | undefined>): EmailSettings {
  const apiKey = env.RESEND_API_KEY?.replace(/\s+/g, "") || null;
  const siteUrl = (env.SITE_URL?.trim() || DEFAULT_SITE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(siteUrl)) throw new Error("SITE_URL should be the site's address, such as https://example.com.");
  return {
    apiKey,
    from: env.EMAIL_FROM?.trim() || DEFAULT_FROM,
    siteUrl,
    allowed: (env.EMAIL_ALLOWED_RECIPIENTS ?? "")
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

/**
 * During the build only fake data exists, so email may go only to addresses
 * on the allowed list: whole addresses ("mike@example.com") or whole domains
 * ("@example.com"). "*" allows everyone; set it only once real clients are
 * approved. An empty list allows no one.
 */
export function isAllowed(email: string, allowed: string[]): boolean {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at < 1) return false;
  return allowed.some((rule) => rule === "*" || rule === address || (rule.startsWith("@") && address.endsWith(rule) && rule === address.slice(at)));
}
