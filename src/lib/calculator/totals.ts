export type DiscountType = 'percent' | 'value';

export interface QuoteLine {
  service_id: string | null;
  name: string;
  unit: string;
  price: number;
  quantity: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function lineTotal(line: QuoteLine): number {
  const price = Number.isFinite(line.price) ? line.price : 0;
  const qty = Number.isFinite(line.quantity) ? line.quantity : 0;
  return round2(Math.max(0, price) * Math.max(0, qty));
}

export function computeTotals(
  lines: QuoteLine[],
  discountType: DiscountType,
  discount: number,
) {
  const subtotal = round2(lines.reduce((sum, l) => sum + lineTotal(l), 0));
  const d = Number.isFinite(discount) ? Math.max(0, discount) : 0;
  const discountValue = round2(
    discountType === 'percent' ? (subtotal * Math.min(d, 100)) / 100 : Math.min(d, subtotal),
  );
  return { subtotal, discountValue, total: round2(subtotal - discountValue) };
}

export function formatBRL(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Plain-text quote, ready to paste into a WhatsApp chat. */
export function quoteToText(opts: {
  clientName?: string | null;
  lines: QuoteLine[];
  discountType: DiscountType;
  discount: number;
  notes?: string | null;
}): string {
  const { subtotal, discountValue, total } = computeTotals(
    opts.lines,
    opts.discountType,
    opts.discount,
  );
  const out: string[] = ['*Orçamento*'];
  if (opts.clientName) out.push(`Cliente: ${opts.clientName}`);
  out.push('');
  for (const l of opts.lines) {
    out.push(`• ${l.quantity} ${l.unit} × ${l.name} — ${formatBRL(lineTotal(l))}`);
  }
  out.push('');
  out.push(`Subtotal: ${formatBRL(subtotal)}`);
  if (discountValue > 0) out.push(`Desconto: -${formatBRL(discountValue)}`);
  out.push(`*Total: ${formatBRL(total)}*`);
  if (opts.notes) out.push('', opts.notes);
  return out.join('\n');
}

/** Card machine fee charged on every service, in percent. */
export const CARD_FEE_PERCENT = 10.38;

/**
 * Final service price with the card fee built in: the customer pays
 * `final`, the machine keeps `fee` (= final × percent / 100), and what
 * is left is exactly part + motoboy (`base`).
 */
export function servicePrice(
  partCost: number,
  deliveryCost: number,
  feePercent: number = CARD_FEE_PERCENT,
) {
  const safe = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
  const base = round2(safe(partCost) + safe(deliveryCost));
  const pct = Math.min(safe(feePercent), 99);
  const final = round2(base / (1 - pct / 100));
  return { base, fee: round2(final - base), final };
}
