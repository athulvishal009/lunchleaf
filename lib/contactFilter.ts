/**
 * Privacy filter preventing contact-info sharing (phone numbers & emails)
 * inside Lunch Leaf Host–Guest chat messages.
 */

export const CONTACT_SHARE_WARNING =
  'For your safety, please do not share phone numbers or emails. Use this chat to communicate.';

// Email pattern (e.g. user@example.com)
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i;

// Explicit Indian +91 / 0091 phone formats with optional spaces, dots, or hyphens
const INDIA_PHONE_REGEX = /(?:\+91|0091|91)[\s.\-()]*[6-9](?:[\s.\-()]*\d){9}\b/;

// Any 10+ consecutive or separator-spaced digit sequence resembling a phone number
const GENERAL_PHONE_REGEX = /(?<!\d)(?:\d[\s.\-()]*){10,13}(?!\d)/;

// Obfuscated "at" / "dot" emails (lightweight safeguard)
const OBFUSCATED_EMAIL_REGEX =
  /\b[a-zA-Z0-9._%+-]+\s*(?:\[at\]|\(at\)|\bat\b)\s*[a-zA-Z0-9.-]+\s*(?:\[dot\]|\(dot\)|\bdot\b)\s*(?:com|in|net|org|online|co)\b/i;

export interface ContactCheckResult {
  hasRestrictedContact: boolean;
  reason: 'phone' | 'email' | null;
  warning: string | null;
  maskedText: string;
}

export function checkMessageForContactInfo(input: string): ContactCheckResult {
  const text = input.trim();
  if (!text) {
    return {
      hasRestrictedContact: false,
      reason: null,
      warning: null,
      maskedText: '',
    };
  }

  const hasEmail = EMAIL_REGEX.test(text) || OBFUSCATED_EMAIL_REGEX.test(text);
  const hasPhone = INDIA_PHONE_REGEX.test(text) || GENERAL_PHONE_REGEX.test(text);

  if (!hasEmail && !hasPhone) {
    return {
      hasRestrictedContact: false,
      reason: null,
      warning: null,
      maskedText: text,
    };
  }

  let masked = text
    .replace(new RegExp(EMAIL_REGEX.source, 'gi'), '[email hidden]')
    .replace(new RegExp(OBFUSCATED_EMAIL_REGEX.source, 'gi'), '[email hidden]')
    .replace(new RegExp(INDIA_PHONE_REGEX.source, 'g'), '[number hidden]')
    .replace(new RegExp(GENERAL_PHONE_REGEX.source, 'g'), '[number hidden]');

  return {
    hasRestrictedContact: true,
    reason: hasPhone ? 'phone' : 'email',
    warning: CONTACT_SHARE_WARNING,
    maskedText: masked,
  };
}
