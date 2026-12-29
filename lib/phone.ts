/** Phone numbers as digits with the country code, the way WhatsApp writes them. */

/** Null when it cannot be a number. Without a "+", ten digits are a number in the US or Canada. */
export function phoneFrom(text: string) {
  if (!/^[\d\s()+./-]+$/.test(text) || text.trim().lastIndexOf("+") > 0) return null;
  const digits = text.replace(/\D/g, "");
  if (text.trim().startsWith("+")) return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
  if (/^[2-9]\d{9}$/.test(digits)) return `1${digits}`;
  return /^1[2-9]\d{9}$/.test(digits) ? digits : null;
}

/** "+1 415 555 0123". Other countries group their digits in other ways, so those stay together. */
export const phoneText = (phone: string) =>
  phone.replace(/^1(\d{3})(\d{3})(\d{4})$/, "1 $1 $2 $3").replace(/^/, "+");
