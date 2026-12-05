// Email settings, read from environment variables (see .env.example). Pure
// parsing, so it can be tested; the values themselves live in Netlify.

export interface EmailSettings {
  /** The email service's key. Without it, emails wait in the outbox and nothing is sent. */
  apiKey: string | null;
  from: string;
  siteUrl: string;
}

export const DEFAULT_FROM = "Pinnacle <mike@pinnaclepsychedelicleaders.com>";
export const DEFAULT_SITE_URL = "https://pinnacle-assessment-hub.netlify.app";

export function readEmailSettings(env: Record<string, string | undefined>): EmailSettings {
  const apiKey = env.RESEND_API_KEY?.replace(/\s+/g, "") || null;
  const siteUrl = (env.SITE_URL?.trim() || DEFAULT_SITE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(siteUrl))
    throw new Error("SITE_URL should be the site's address, such as https://example.com.");
  return {
    apiKey,
    from: env.EMAIL_FROM?.trim() || DEFAULT_FROM,
    siteUrl,
  };
}

/**
 * Addresses that can never receive email: the domains set aside for
 * examples and tests (example.com, example.org, example.net and anything
 * ending .test, .example, .invalid or .localhost). The fake test data uses
 * them. Emails to them are recorded as held and never handed to Resend, so
 * they cannot bounce or count against the daily limit.
 */
export function isTestAddress(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return /(^|\.)example\.(com|org|net)$/.test(domain) || /\.(test|example|invalid|localhost)$/.test(domain);
}

export const TEST_ADDRESS_NOTE = "Not sent: a test address (such as example.com) that cannot receive email.";
