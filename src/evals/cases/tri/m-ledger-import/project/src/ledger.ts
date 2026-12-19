// A household ledger. Money is counted in whole agorot.

export type Transaction = {
  date: string; // YYYY-MM-DD
  description: string;
  category: string;
  amountAgorot: number; // negative = money out
};

export function formatAgorot(agorot: number): string {
  const sign = agorot < 0 ? '-' : '';
  const abs = Math.abs(agorot);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function balance(txs: Transaction[]): number {
  return txs.reduce((sum, t) => sum + t.amountAgorot, 0);
}
