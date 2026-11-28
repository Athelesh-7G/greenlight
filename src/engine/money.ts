// Money is integer paise; quantities are small positive integers. No floating point anywhere.

export type MoneyErrorCode = 'NOT_A_NUMBER' | 'NOT_INTEGER' | 'NEGATIVE' | 'UNSAFE_INTEGER';
export type QuantityErrorCode = 'NOT_A_NUMBER' | 'NOT_INTEGER' | 'LESS_THAN_ONE' | 'TOO_LARGE';

export class MoneyError extends Error {
  readonly code: MoneyErrorCode;
  constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
  }
}

export class QuantityError extends Error {
  readonly code: QuantityErrorCode;
  constructor(code: QuantityErrorCode, message: string) {
    super(message);
    this.name = 'QuantityError';
    this.code = code;
  }
}

export const MAX_QTY = 999;

/** Returns the value if it is a non-negative safe integer number of paise; throws MoneyError otherwise. */
export function assertPaise(value: unknown, field = 'amount'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new MoneyError('NOT_A_NUMBER', `${field} must be a finite number of paise`);
  }
  if (!Number.isInteger(value)) throw new MoneyError('NOT_INTEGER', `${field} must be whole paise (got ${value})`);
  if (value < 0) throw new MoneyError('NEGATIVE', `${field} must not be negative (got ${value})`);
  if (!Number.isSafeInteger(value)) throw new MoneyError('UNSAFE_INTEGER', `${field} is too large`);
  return value;
}

export function assertQty(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new QuantityError('NOT_A_NUMBER', 'qty must be a number');
  if (!Number.isInteger(value)) throw new QuantityError('NOT_INTEGER', `qty must be a whole number (got ${value})`);
  if (value < 1) throw new QuantityError('LESS_THAN_ONE', `qty must be at least 1 (got ${value})`);
  if (value > MAX_QTY) throw new QuantityError('TOO_LARGE', `qty must be at most ${MAX_QTY}`);
  return value;
}

export function lineTotal(qty: number, unitPaise: number): number {
  return assertPaise(assertQty(qty) * assertPaise(unitPaise, 'unit_price_paise'), 'line total');
}

export function sumPaise(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total = assertPaise(total + assertPaise(v), 'total');
  return total;
}
