// Replaces the decimal.js-light dependency for the tick-arithmetic pipeline
// (arithmetic.ts + getNiceTickValues.ts). Exact decimal arithmetic on a BigInt
// mantissa + base-10 exponent, covering precisely the API surface those two
// files use: construct from number/Decimal, add/sub/mul/div/mod/pow/abs,
// lt/isint/toNumber, and log(10).
//
// Parity notes vs decimal.js-light (the byte-exact tick spec matrix guards this):
//  - add/sub/mul/div round to 20 significant digits, ROUND_HALF_UP —
//    decimal.js-light's defaults. `rangeStep` relies on it: a step that is too
//    small to change the number at this precision must leave it as it was.
//  - mod is EXACT here. Its operands stay well under 20 digits.
//  - log(10) is only ever consumed as `Math.floor(…toNumber()) + 1` (digit
//    count), so it returns the EXACT integer `floor(log10(|x|))` computed from
//    the decimal representation. Any return value with the same floor is
//    behavior-identical, and the exact floor avoids transcendental rounding.

const PRECISION = 20;
const PRECISION_LIMIT = 10n ** BigInt(PRECISION);

const parseRe = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i;

export default class Decimal {
  /** Normalized mantissa (no trailing zero digits; carries the sign). */
  private readonly m: bigint;
  /** Base-10 exponent: value = m * 10^e. Zero is (0n, 0). */
  private readonly e: number;

  constructor(value: number | string | Decimal) {
    if (value instanceof Decimal) {
      this.m = value.m;
      this.e = value.e;
      return;
    }
    const str = typeof value === "number" ? String(value) : value;
    const match = parseRe.exec(str);
    if (match == null) {
      throw new Error(`[DecimalLite] Invalid argument: ${str}`);
    }
    const [, sign, intPart, fracPart = "", expPart] = match;
    const digits = `${intPart ?? ""}${fracPart}`;
    let m = BigInt(digits);
    let e = (expPart ? Number(expPart) : 0) - fracPart.length;
    while (m !== 0n && m % 10n === 0n) {
      m /= 10n;
      e += 1;
    }
    if (m === 0n) {
      e = 0;
    }
    this.m = sign === "-" ? -m : m;
    this.e = e;
  }

  private static of(m: bigint, e: number): Decimal {
    let nm = m;
    let ne = e;
    while (nm !== 0n && nm % 10n === 0n) {
      nm /= 10n;
      ne += 1;
    }
    const d = new Decimal(0);
    // Reconstruct through the string form to keep the constructor the single
    // normalization point (cheap: numbers here are small).
    return nm === 0n ? d : new Decimal(`${nm}e${ne}`);
  }

  /** Keeps PRECISION significant digits, half-up. */
  private static rounded(m: bigint, e: number): Decimal {
    const negative = m < 0n;
    const abs = negative ? -m : m;
    if (abs < PRECISION_LIMIT) {
      return Decimal.of(m, e);
    }
    const extra = abs.toString().length - PRECISION;
    const scale = 10n ** BigInt(extra);
    const kept = abs / scale + ((abs % scale) * 2n >= scale ? 1n : 0n);
    return Decimal.of(negative ? -kept : kept, e + extra);
  }

  /** Both operands scaled to the smaller exponent: [am, bm, exp]. */
  private static aligned(a: Decimal, b: Decimal): [bigint, bigint, number] {
    const e = Math.min(a.e, b.e);
    return [a.m * 10n ** BigInt(a.e - e), b.m * 10n ** BigInt(b.e - e), e];
  }

  add(other: number | Decimal): Decimal {
    const o = other instanceof Decimal ? other : new Decimal(other);
    const [am, bm, e] = Decimal.aligned(this, o);
    return Decimal.rounded(am + bm, e);
  }

  sub(other: number | Decimal): Decimal {
    const o = other instanceof Decimal ? other : new Decimal(other);
    const [am, bm, e] = Decimal.aligned(this, o);
    return Decimal.rounded(am - bm, e);
  }

  mul(other: number | Decimal): Decimal {
    const o = other instanceof Decimal ? other : new Decimal(other);
    return Decimal.rounded(this.m * o.m, this.e + o.e);
  }

  div(other: number | Decimal): Decimal {
    const o = other instanceof Decimal ? other : new Decimal(other);
    if (o.m === 0n) {
      throw new Error("[DecimalLite] Division by zero");
    }
    if (this.m === 0n) {
      return new Decimal(0);
    }
    // Compute at least PRECISION+1 quotient digits.
    const digitsA = (this.m < 0n ? -this.m : this.m).toString().length;
    const digitsB = (o.m < 0n ? -o.m : o.m).toString().length;
    const shift = PRECISION + 1 + Math.max(0, digitsB - digitsA);
    const num = this.m * 10n ** BigInt(shift);
    // The digits after these can not change the half-up rounding, so truncating them is safe.
    return Decimal.rounded(num / o.m, this.e - o.e - shift);
  }

  /** Truncated-division remainder (sign follows the dividend), exact. */
  mod(other: number | Decimal): Decimal {
    const o = other instanceof Decimal ? other : new Decimal(other);
    if (o.m === 0n) {
      throw new Error("[DecimalLite] Modulo by zero");
    }
    const [am, bm, e] = Decimal.aligned(this, o);
    return Decimal.of(am % bm, e);
  }

  /** Integer exponents only (the tick pipeline raises 10 to digit counts). */
  pow(n: number): Decimal {
    if (!Number.isInteger(n)) {
      throw new Error("[DecimalLite] pow supports integer exponents only");
    }
    if (n === 0) {
      return new Decimal(1);
    }
    const positive = Math.abs(n);
    let result = new Decimal(1);
    for (let i = 0; i < positive; i++) {
      result = result.mul(this);
    }
    return n > 0 ? result : new Decimal(1).div(result);
  }

  abs(): Decimal {
    return this.m < 0n ? Decimal.of(-this.m, this.e) : this;
  }

  /**
   * Base-10 logarithm, exact at floor precision: returns the integer
   * `floor(log10(|x|))` (see file header — that floor is all consumers use).
   */
  log(base: number): Decimal {
    if (base !== 10) {
      throw new Error("[DecimalLite] log supports base 10 only");
    }
    if (this.m === 0n) {
      throw new Error("[DecimalLite] log of zero");
    }
    const digits = (this.m < 0n ? -this.m : this.m).toString().length;
    return new Decimal(digits - 1 + this.e);
  }

  lt(other: number | Decimal): boolean {
    const o = other instanceof Decimal ? other : new Decimal(other);
    const [am, bm] = Decimal.aligned(this, o);
    return am < bm;
  }

  lte(other: number | Decimal): boolean {
    const o = other instanceof Decimal ? other : new Decimal(other);
    const [am, bm] = Decimal.aligned(this, o);
    return am <= bm;
  }

  isint(): boolean {
    return this.e >= 0;
  }

  toNumber(): number {
    return Number(`${this.m}e${this.e}`);
  }

  toString(): string {
    return String(this.toNumber());
  }
}
