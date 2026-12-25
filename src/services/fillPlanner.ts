/**
 * Works out how to buy `want` of a coin by filling other people's orders, whatever
 * coins those orders ask for. Orders are compared by what they cost in dollars, and
 * each can be filled in part. Pure functions: no engine calls, so they can be tested.
 */

export interface FillOrder {
  uuid: string;
  /** Coin the seller wants. */
  payCoin: string;
  /** `payCoin` per 1 unit bought. */
  price: number;
  /** Smallest and largest fill, in units of the coin being bought. */
  min: number;
  max: number;
}

export interface FillLeg {
  order: FillOrder;
  /** Units bought. */
  amount: number;
  /** `payCoin` spent, before network and trading fees. */
  pay: number;
  usd: number;
}

export interface FillPlan {
  legs: FillLeg[];
  filled: number;
  usd: number;
  spend: Record<string, number>;
  /** Orders left out, and why. */
  skipped: { order: FillOrder; reason: string }[];
}

/** Round down to 8 decimals, so a plan never asks for more than is available. */
export const floor8 = (n: number): number => {
  const down = Math.floor(n * 1e8) / 1e8;
  // The multiplication can land just under a whole step (0.29 * 1e8), so step back up if it did.
  const up = (Math.floor(n * 1e8) + 1) / 1e8;
  return up <= n ? up : down;
};

/** Plain decimal text: the engine rejects exponents such as 1e-7. */
export const toDecimal = (n: number, places = 8): string =>
  n.toFixed(places).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

export function planFill(
  orders: FillOrder[],
  want: number,
  /** What can be spent of each coin, after fees. */
  spendable: Record<string, number>,
  /** Dollar value of one unit of each pay coin. */
  usd: Record<string, number>,
  /** Most to pay per unit bought, in dollars. */
  maxUsd?: number
): FillPlan {
  const plan: FillPlan = { legs: [], filled: 0, usd: 0, spend: {}, skipped: [] };
  const left = { ...spendable };
  const priced: { order: FillOrder; unitUsd: number }[] = [];
  for (const order of orders) {
    const value = usd[order.payCoin];
    if (!(order.price > 0) || !(order.max > 0)) continue;
    if (!(value > 0)) plan.skipped.push({ order, reason: `no dollar value for ${order.payCoin}` });
    else priced.push({ order, unitUsd: order.price * value });
  }
  priced.sort((a, b) => a.unitUsd - b.unitUsd);

  let remaining = floor8(want);
  for (const { order, unitUsd } of priced) {
    if (remaining <= 0) break;
    if (maxUsd !== undefined && unitUsd > maxUsd) {
      plan.skipped.push({ order, reason: 'above your price limit' });
      continue;
    }
    const canPay = left[order.payCoin] ?? 0;
    if (!(canPay > 0)) {
      plan.skipped.push({ order, reason: `you have no ${order.payCoin} to spend` });
      continue;
    }
    const amount = floor8(Math.min(remaining, order.max, canPay / order.price));
    if (amount <= 0 || amount < order.min) {
      const short = canPay / order.price < order.min;
      plan.skipped.push({ order, reason: short ? `not enough ${order.payCoin} for its minimum` : 'its minimum is more than you still need' });
      continue;
    }
    const pay = amount * order.price;
    left[order.payCoin] = canPay - pay;
    plan.legs.push({ order, amount, pay, usd: amount * unitUsd });
    plan.spend[order.payCoin] = (plan.spend[order.payCoin] ?? 0) + pay;
    plan.filled = floor8(plan.filled + amount + 5e-9);
    plan.usd += amount * unitUsd;
    remaining = floor8(remaining - amount + 5e-9);
  }
  return plan;
}

/** The price to ask in `payUsd`-valued coins for something worth `baseUsd`. */
export const crossPrice = (baseUsd: number, payUsd: number): number => baseUsd / payUsd;

/**
 * One dollar price from two sources, or null when they disagree by more than
 * `tolerance`. Offers priced from a single bad quote could be drained.
 */
export function agreedPrice(a: number | undefined, b: number | undefined, tolerance = 0.03): number | null {
  if (!(a! > 0) || !(b! > 0)) return null;
  return Math.abs(a! - b!) / Math.min(a!, b!) <= tolerance ? (a! + b!) / 2 : null;
}
