/**
 * Flags common job-scam patterns in messages. A flagged message is still
 * delivered, with a warning to the recipient, and queued on the admin page.
 * Keep patterns specific: every false alarm teaches people to ignore warnings.
 */

export type ScamSignal =
  | "asks_for_money"
  | "gift_cards"
  | "payment_apps"
  | "check_scam"
  | "personal_info"
  | "off_platform";

export const SCAM_SIGNAL_LABELS: Record<ScamSignal, string> = {
  asks_for_money: "Asks you to pay a fee or send money",
  gift_cards: "Mentions gift cards",
  payment_apps: "Mentions wire transfers, crypto, or payment apps",
  check_scam: "Asks you to deposit a check or send money back",
  personal_info: "Asks for bank, card, Social Security, or login details",
  off_platform: "Asks to move the conversation to another app",
};

const PATTERNS: Record<ScamSignal, RegExp[]> = {
  asks_for_money: [
    // "you need to pay/send ... $50 / a fee" (not "pay is $17/hour")
    /\b(you('ll| will)?|must|need to|needs to|have to|please|required to|asked to)\s+(first\s+)?(pay|send|wire|transfer)\b[^.!?\n]{0,40}(\bfees?\b|\bdeposit\b|\bmoney\b|\bpayment\b|\$\s?\d+)/i,
    /\b(pay|send|wire|transfer)\s+(us|me|him|her|them)\b[^.!?\n]{0,30}(\bfee|\bmoney|\$\s?\d+)/i,
    /\b(application|training|registration|processing|background[- ]check|equipment|uniform|starter[- ]kit|onboarding)\s+(fee|fees|cost)\b/i,
    /\b(buy|purchase)\b[^.!?\n]{0,30}\b(equipment|laptop|kit|software|supplies)\b[^.!?\n]{0,40}\b(reimburs|refund)/i,
  ],
  gift_cards: [/\bgift\s?cards?\b/i, /\b(itunes|google play|steam|apple|amazon|ebay)\s+cards?\b/i],
  payment_apps: [
    /\b(western union|moneygram|money ?order|wire transfer|bitcoin|btc|crypto(currency)?|usdt|tether|coinbase)\b/i,
    /\b(cash ?app|zelle|venmo|paypal)\b[^.!?\n]{0,40}\b(send|pay|transfer|me|fee)\b/i,
    /\b(send|pay|transfer)\b[^.!?\n]{0,40}\b(cash ?app|zelle|venmo|paypal)\b/i,
  ],
  check_scam: [
    /\b(deposit|cash|mobile[- ]deposit)\b[^.!?\n]{0,25}\bchecks?\b/i,
    /\bsend\b[^.!?\n]{0,20}\b(back|the rest|the difference|remaining (balance|amount))\b/i,
  ],
  personal_info: [
    /\b(social security( number)?|ssn|ss#)\b/i,
    /\b(bank|checking|savings)\s+(account|login|password|details|info)/i,
    /\b(routing|account|card|debit|credit card)\s+(number|#|no\.?)/i,
    /\b(online banking|bank) (username|password|login)\b/i,
    /\b(pin|cvv|security code|one[- ]time (code|passcode)|verification code)\b/i,
    /\bmother'?s maiden name\b/i,
  ],
  off_platform: [
    /\b(telegram|whats ?app|signal app|wickr|kik|google hangouts|wechat)\b/i,
    /\bt\.me\//i,
    /\b(text|message|contact|reach) me (on|at|via)\b/i,
  ],
};

export function detectScamSignals(text: string): ScamSignal[] {
  const normalized = text.normalize("NFKC");
  return (Object.keys(PATTERNS) as ScamSignal[]).filter((signal) =>
    PATTERNS[signal].some((pattern) => pattern.test(normalized))
  );
}
