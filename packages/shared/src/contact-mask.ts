/**
 * Masks contact information in chat messages before a paid booking exists
 * (anti-disintermediation, PRODUCT.md §4.6). Intentionally aggressive: false
 * positives are acceptable, leaking a phone number is not.
 */
export const CONTACT_MASK = '•••';

/** A "digit" may be typed or spelled out in Portuguese ("nove nove oito..."). */
const DIGIT = String.raw`(?:\d|zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|meia|sete|oito|nove)`;
const SEP = String.raw`[\s().,/-]*`;

const rules: Array<[RegExp, string]> = [
  // e-mails (also "fulano arroba gmail ponto com")
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi, CONTACT_MASK],
  [/\b[\w.+-]+\s+arroba\s+\w+(?:\s+ponto\s+\w+)+/gi, CONTACT_MASK],
  // URLs and bare domains
  [/\b(?:https?:\/\/|www\.)\S+/gi, CONTACT_MASK],
  [/\b[\w-]+\.(?:com|net|org|br|me|io|app|link|ly)(?:\.br)?\b\S*/gi, CONTACT_MASK],
  // social handles (@user)
  [/(^|\s)@[\w.]{3,}/g, `$1${CONTACT_MASK}`],
  // phone numbers: 8+ digits possibly separated, optionally with +55
  [new RegExp(String.raw`\+?(?:${DIGIT}${SEP}){7,}${DIGIT}`, 'gi'), CONTACT_MASK],
];

export interface MaskResult {
  text: string;
  masked: boolean;
}

export function maskContactInfo(input: string): MaskResult {
  let text = input;
  for (const [re, replacement] of rules) text = text.replace(re, replacement);
  return { text, masked: text !== input };
}
