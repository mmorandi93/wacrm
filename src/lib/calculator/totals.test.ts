import { describe, expect, it } from 'vitest';
import {
  computeTotals,
  lineTotal,
  quoteToText,
  servicePrice,
  type QuoteLine,
} from './totals';

const lines: QuoteLine[] = [
  { service_id: 'a', name: 'Limpeza', unit: 'un', price: 150, quantity: 2 },
  { service_id: 'b', name: 'Clareamento', unit: 'sessão', price: 99.9, quantity: 1 },
];

describe('calculator totals', () => {
  it('multiplies price by quantity', () => {
    expect(lineTotal(lines[0])).toBe(300);
  });

  it('applies a percent discount', () => {
    expect(computeTotals(lines, 'percent', 10)).toEqual({
      subtotal: 399.9,
      discountValue: 39.99,
      total: 359.91,
    });
  });

  it('caps a value discount at the subtotal', () => {
    expect(computeTotals(lines, 'value', 1000).total).toBe(0);
  });

  it('ignores negative numbers', () => {
    expect(
      computeTotals([{ ...lines[0], quantity: -3 }], 'percent', -5),
    ).toEqual({ subtotal: 0, discountValue: 0, total: 0 });
  });

  it('builds WhatsApp text', () => {
    const text = quoteToText({ clientName: 'Ana', lines, discountType: 'value', discount: 0 });
    expect(text).toContain('Cliente: Ana');
    expect(text).toContain('*Total:');
  });
});

describe('servicePrice', () => {
  it('builds the 10,38% card fee into the final price', () => {
    const r = servicePrice(200, 30);
    expect(r).toEqual({ base: 230, fee: 26.64, final: 256.64 });
    // After the machine takes its cut, part + motoboy remain.
    expect(Math.round((r.final * (1 - 0.1038)) * 100) / 100).toBe(230);
  });

  it('treats invalid values as zero', () => {
    expect(servicePrice(Number.NaN, -10)).toEqual({ base: 0, fee: 0, final: 0 });
  });
});
