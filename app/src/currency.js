// Currency symbol shown against purchase prices and spend stats throughout
// the app. This only changes the displayed symbol — it does not convert
// amounts, since prices are entered and stored as plain numbers.
export const CURRENCY_OPTIONS = [
  { key: 'GBP', label: 'British Pound (£)', symbol: '£' },
  { key: 'USD', label: 'US Dollar ($)', symbol: '$' },
  { key: 'EUR', label: 'Euro (€)', symbol: '€' },
  { key: 'AUD', label: 'Australian Dollar (A$)', symbol: 'A$' },
  { key: 'CAD', label: 'Canadian Dollar (C$)', symbol: 'C$' },
];

const STORAGE_KEY = 'currency';
const DEFAULT_CURRENCY = 'GBP';

export function getCurrency() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return CURRENCY_OPTIONS.some((o) => o.key === stored) ? stored : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

export function setCurrency(key) {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // e.g. private browsing with storage disabled — falls back to GBP
    // next render, but the current one already reflects the choice.
  }
}

export function getCurrencySymbol() {
  return CURRENCY_OPTIONS.find((o) => o.key === getCurrency())?.symbol ?? '£';
}
