// Display helpers. Indian conventions: rupees with lakh/crore grouping (₹1,25,000.00).

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
const integer = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function formatMoney(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : rupees.format(value);
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined) return '—';
  return decimals === 0
    ? integer.format(value)
    : value.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** "28 Nov 2026, 13:38:36" in the browser's time zone. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

/** "2026-11-28" -> "28 Nov 2026". Parsed as a calendar date (no time zone shift). */
export function formatDate(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** "INSUFFICIENT_BALANCE" -> "Insufficient balance". */
export function formatCode(code: string | null | undefined): string {
  if (!code) return '—';
  const words = code.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** How each channel code is shown. formatCode would print "Atm" and "Upi". */
const CHANNEL_LABELS: Record<string, string> = {
  BRANCH: 'Branch',
  ATM: 'ATM',
  INTERNET: 'Internet banking',
  MOBILE: 'Mobile banking',
  UPI: 'UPI',
};

/** "INTERNET" -> "Internet banking". Unknown codes fall back to formatCode. */
export function formatChannel(code: string | null | undefined): string {
  if (!code) return '—';
  return CHANNEL_LABELS[code] ?? formatCode(code);
}

/** Today's date as yyyy-MM-dd in the browser's time zone (for date inputs). */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** A new, practically unique transaction id such as "TXN-20261128-134501-4821". */
export function newTransactionId(now = new Date(), random = Math.random()): string {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join('');
  const suffix = String(Math.floor(random * 10000)).padStart(4, '0');
  return `TXN-${isoDate(now).split('-').join('')}-${time}-${suffix}`;
}

/** "2026-11-28" for the date N days before today (0 = today). */
export function daysAgo(days: number, today = new Date()): string {
  return isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
}

/** "Asha Verma" -> "AV". */
export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven',
  'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

/** 0..999 in words. */
function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest >= 20) parts.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? ` ${ONES[rest % 10]}` : ''));
  else if (rest) parts.push(ONES[rest]);
  return parts.join(' ');
}

/**
 * Amount in words the Indian way, as printed on receipts and cheques:
 * 1250000.50 -> "Rupees Twelve Lakh Fifty Thousand and Fifty Paise Only".
 */
export function amountInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return '';
  const paiseTotal = Math.round(amount * 100);
  let rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;

  const parts: string[] = [];
  const units: [number, string][] = [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']];
  for (const [size, name] of units) {
    const count = Math.floor(rupees / size);
    if (count) {
      parts.push(`${count >= 1000 ? amountInWords(count).replace(/^Rupees | Only$/g, '') : belowThousand(count)} ${name}`);
      rupees %= size;
    }
  }
  if (rupees) parts.push(belowThousand(rupees));

  const rupeeText = parts.length ? parts.join(' ') : 'Zero';
  const paiseText = paise ? ` and ${belowThousand(paise)} Paise` : '';
  return `Rupees ${rupeeText}${paiseText} Only`;
}
