import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';
import { amountInWords, formatChannel, formatCode, formatDate, formatMoney, initials, isoDate, newTransactionId } from './format';

describe('formatMoney', () => {
  it('uses rupees with Indian digit grouping', () => {
    expect(formatMoney(1250000.5)).toBe('₹12,50,000.50');
  });

  it('shows a dash for missing values', () => {
    expect(formatMoney(null)).toBe('—');
  });
});

describe('formatCode', () => {
  it('turns enum codes into words', () => {
    expect(formatCode('INSUFFICIENT_BALANCE')).toBe('Insufficient balance');
    expect(formatCode(null)).toBe('—');
  });
});

describe('formatChannel', () => {
  it('keeps acronyms and names the banking channels', () => {
    expect(formatChannel('ATM')).toBe('ATM');
    expect(formatChannel('UPI')).toBe('UPI');
    expect(formatChannel('INTERNET')).toBe('Internet banking');
    expect(formatChannel(null)).toBe('—');
  });
});

describe('dates', () => {
  it('formats a calendar day without a time-zone shift', () => {
    expect(formatDate('2026-11-28')).toBe('28 Nov 2026');
  });

  it('builds yyyy-MM-dd for date inputs', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('newTransactionId', () => {
  it('contains the date, time and a 4-digit random part', () => {
    expect(newTransactionId(new Date(2026, 10, 28, 9, 5, 7), 0.0421)).toBe('TXN-20261128-090507-0421');
  });
});

describe('csv', () => {
  it('quotes only cells that need it', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('');
  });

  it('joins rows with CRLF', () => {
    expect(toCsv(['A', 'B'], [[1, 'x']])).toBe('A,B\r\n1,x');
  });
});

describe('amountInWords', () => {
  it('uses the Indian lakh / crore system', () => {
    expect(amountInWords(12500)).toBe('Rupees Twelve Thousand Five Hundred Only');
    expect(amountInWords(1250000.5)).toBe('Rupees Twelve Lakh Fifty Thousand and Fifty Paise Only');
    expect(amountInWords(30000000)).toBe('Rupees Three Crore Only');
    expect(amountInWords(0)).toBe('Rupees Zero Only');
  });
});

describe('initials', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Asha Verma')).toBe('AV');
    expect(initials('rahul')).toBe('R');
  });
});
