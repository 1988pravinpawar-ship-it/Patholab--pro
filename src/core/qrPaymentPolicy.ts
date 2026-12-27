/**
 * CORE FOUNDATION MODULE — LOCKED QR PAYMENT RULES
 * =================================================
 * Single immutable source of truth for Payment QR amount safety across
 * Print, PDF, Word, and Live Preview.
 *
 * PERMANENT RULES (DO NOT weaken or bypass during future feature updates):
 * 1. CANCELLED bills must NEVER generate a payment QR.
 * 2. ₹0 or negative bills must NEVER generate a payment QR.
 * 3. Any tally mismatch (items sum ≠ gross, expected net ≠ netPayable,
 *    or exact balance ≠ reported balanceDue) must ALWAYS block the QR.
 * 4. Default mode ('net_payable'):
 *    - Generates QR for the exact Net Payable (Bill Amount) on UNPAID and PAID
 *      bills (so bills can be printed before Cash/UPI collection for scanning).
 *    - When a bill has a PARTIAL BALANCE DUE (paid > 0 && balanceDue > 0),
 *      NO QR is generated.
 * 5. Optional mode ('balance_due'):
 *    - Generates QR strictly for exact remaining balanceDue on UNPAID / PARTIAL DUE.
 *    - Blocks QR on PAID bills (balanceDue === 0).
 * 6. Dynamic UPI QR amounts are always finite, positive, and rounded to 2 decimals.
 * 7. UPI QR generation stays 100% offline (no external network required).
 */

export type QrPaymentAmountBasis = 'net_payable' | 'balance_due';

export const QR_PAYMENT_CORE_RULES = Object.freeze({
  DEFAULT_AMOUNT_BASIS: 'net_payable' as QrPaymentAmountBasis,
  TOLERANCE_RUPEES: 0.5,
  NEVER_ALLOW_CANCELLED: true,
  NEVER_ALLOW_MISMATCH: true,
  NEVER_ALLOW_ZERO_OR_NEGATIVE: true,
  BLOCK_PARTIAL_BALANCE_IN_NET_PAYABLE_MODE: true,
  ALLOW_PAID_AND_UNPAID_IN_NET_PAYABLE_MODE: true,
  OFFLINE_UPI_GENERATION: true,
  SHOW_EXACT_AMOUNT_LABEL_ON_BILL: true,
  ROUND_UPI_AMOUNT_DECIMALS: 2,
});

export interface StrictBillQrPolicy {
  allowQr: boolean;
  amount: number;
  label: 'Balance Due' | 'Bill Amount' | 'Paid' | 'Blocked';
  blockedReason?: 'paid' | 'partial' | 'cancelled' | 'mismatch' | 'zero';
}

export interface QrPolicyInput {
  isCancelled?: boolean;
  grossTotal: number;
  lineItemsSum: number;
  discountVal?: number;
  concessionVal?: number;
  otherCharges?: number;
  gstVal?: number;
  netPayable: number;
  paidAmount: number;
  balanceDue: number;
  amountBasis?: QrPaymentAmountBasis;
}

function roundMoney2(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function sanitizeQrAmountForUpi(amount?: number): string {
  if (amount === undefined || amount === null) return '';
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return '';
  const rounded = roundMoney2(num);
  if (rounded <= 0) return '';
  return rounded.toFixed(QR_PAYMENT_CORE_RULES.ROUND_UPI_AMOUNT_DECIMALS);
}

export function evaluateCoreQrPaymentPolicy(params: QrPolicyInput): StrictBillQrPolicy {
  // Rule 1: Cancelled bills NEVER generate a payment QR
  if (QR_PAYMENT_CORE_RULES.NEVER_ALLOW_CANCELLED && params.isCancelled) {
    return Object.freeze({ allowQr: false, amount: 0, label: 'Blocked', blockedReason: 'cancelled' });
  }

  const gross = roundMoney2(params.grossTotal);
  const itemsSum = roundMoney2(params.lineItemsSum);
  const net = roundMoney2(params.netPayable);
  const paid = Math.max(0, roundMoney2(params.paidAmount));
  const disc = Math.max(0, roundMoney2(params.discountVal ?? 0));
  const conc = Math.max(0, roundMoney2(params.concessionVal ?? 0));
  const other = roundMoney2(params.otherCharges ?? 0);
  const gst = Math.max(0, roundMoney2(params.gstVal ?? 0));

  const expectedNet = Math.max(0, roundMoney2(gross - disc - conc + other + gst));
  const exactBalance = Math.max(0, roundMoney2(expectedNet - paid));
  const reportedBalance = Math.max(0, roundMoney2(params.balanceDue));
  const tol = QR_PAYMENT_CORE_RULES.TOLERANCE_RUPEES;

  // Rule 3: Any tally mismatch ALWAYS blocks the QR (Anti-Loss / Anti-Fraud)
  if (
    QR_PAYMENT_CORE_RULES.NEVER_ALLOW_MISMATCH &&
    (Math.abs(itemsSum - gross) > tol ||
      Math.abs(expectedNet - net) > tol ||
      Math.abs(exactBalance - reportedBalance) > tol)
  ) {
    return Object.freeze({ allowQr: false, amount: 0, label: 'Blocked', blockedReason: 'mismatch' });
  }

  // Rule 2: Zero / negative bill NEVER generates a payment QR
  if (QR_PAYMENT_CORE_RULES.NEVER_ALLOW_ZERO_OR_NEGATIVE && expectedNet <= 0) {
    return Object.freeze({ allowQr: false, amount: 0, label: 'Blocked', blockedReason: 'zero' });
  }

  const basis: QrPaymentAmountBasis =
    params.amountBasis === 'balance_due' ? 'balance_due' : QR_PAYMENT_CORE_RULES.DEFAULT_AMOUNT_BASIS;

  // Rule 5: Optional 'balance_due' mode
  if (basis === 'balance_due') {
    if (exactBalance <= 0) {
      return Object.freeze({ allowQr: false, amount: 0, label: 'Paid', blockedReason: 'paid' });
    }
    return Object.freeze({
      allowQr: true,
      amount: exactBalance,
      label: exactBalance < expectedNet ? 'Balance Due' : 'Bill Amount',
    });
  }

  // Rule 4: Default 'net_payable' mode
  if (
    QR_PAYMENT_CORE_RULES.BLOCK_PARTIAL_BALANCE_IN_NET_PAYABLE_MODE &&
    exactBalance > 0 &&
    paid > 0
  ) {
    return Object.freeze({ allowQr: false, amount: 0, label: 'Blocked', blockedReason: 'partial' });
  }

  return Object.freeze({
    allowQr: true,
    amount: expectedNet,
    label: 'Bill Amount',
  });
}

export const UPI_QR_CORE_SPEC = Object.freeze({
  SCHEME: 'upi://pay',
  CURRENCY: 'INR',
  ERROR_CORRECTION: 'M' as const,
  QUIET_ZONE_MARGIN: 3,
  INTEGER_SCALE_STANDARD: 8,
  INTEGER_SCALE_LARGE: 10,
  MIN_SCANNABLE_SIZE_MM: 16,
  ALLOW_PERCENT_ENCODED_AT_IN_VPA: false,
  MAX_PAYEE_NAME_LEN: 50,
  MAX_TXN_NOTE_LEN: 32,
  VPA_REGEX: /^[a-zA-Z0-9._\-]{2,64}@[a-zA-Z0-9.\-]{2,64}$/,
});

/**
 * Strictly cleans and validates an Indian UPI ID (VPA) per NPCI rules.
 * Strips invisible zero-width characters & spaces. Returns '' if invalid so a
 * broken QR that cannot receive payments is NEVER printed.
 */
export function validateAndSanitizeUpiVpa(raw?: string): string {
  const cleaned = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\s]+/g, '')
    .trim();
  if (!cleaned) return '';
  if (!UPI_QR_CORE_SPEC.VPA_REGEX.test(cleaned)) return '';
  const parts = cleaned.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1] || parts[1].startsWith('.') || parts[1].endsWith('.')) {
    return '';
  }
  return cleaned;
}

/**
 * Single locked NPCI-compliant UPI URI builder (100% offline).
 * - Never percent-encodes '@' in `pa=`
 * - Never emits invalid/zero amounts
 * - Always encodes spaces as %20 (never '+')
 * - Omits `am=` strictly when no amount is supplied (for static Report QR)
 */
export function buildCoreSafeUpiUri(params: {
  upiId: string;
  payeeName?: string;
  amount?: number;
  note?: string;
}): string {
  const validVpa = validateAndSanitizeUpiVpa(params.upiId);
  if (!validVpa) return '';

  const safeVpa = encodeURIComponent(validVpa).replace(/%40/g, '@');
  const queryParts: string[] = [`pa=${safeVpa}`];

  const cleanName = String(params.payeeName || '')
    .replace(/[^a-zA-Z0-9 .\-&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, UPI_QR_CORE_SPEC.MAX_PAYEE_NAME_LEN);
  if (cleanName) {
    queryParts.push(`pn=${encodeURIComponent(cleanName)}`);
  }

  const cleanAmount = sanitizeQrAmountForUpi(params.amount);
  if (cleanAmount) {
    queryParts.push(`am=${cleanAmount}`);
  }

  queryParts.push(`cu=${UPI_QR_CORE_SPEC.CURRENCY}`);

  const cleanNote = String(params.note || '')
    .replace(/[^a-zA-Z0-9 .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, UPI_QR_CORE_SPEC.MAX_TXN_NOTE_LEN);
  if (cleanNote) {
    queryParts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  return `${UPI_QR_CORE_SPEC.SCHEME}?${queryParts.join('&')}`;
}

export function verifyCoreQrPaymentInvariants(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const check = (name: string, cond: boolean) => {
    if (!cond) errors.push(name);
  };

  const paidNet = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 530, balanceDue: 0,
  });
  check('net_payable allows Paid bill with exact Net Payable', paidNet.allowQr && paidNet.amount === 530 && paidNet.label === 'Bill Amount');

  const unpaidNet = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 0, balanceDue: 530,
  });
  check('net_payable allows Unpaid bill with exact Net Payable', unpaidNet.allowQr && unpaidNet.amount === 530 && unpaidNet.label === 'Bill Amount');

  const partialNet = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 440, balanceDue: 90,
  });
  check('net_payable blocks Partial Balance Due bill', !partialNet.allowQr && partialNet.blockedReason === 'partial');

  const mismatchItems = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 440, netPayable: 530, paidAmount: 0, balanceDue: 530,
  });
  check('mismatch blocks QR in net_payable mode', !mismatchItems.allowQr && mismatchItems.blockedReason === 'mismatch');

  const mismatchBalMode = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 440, balanceDue: 0, amountBasis: 'balance_due',
  });
  check('mismatch blocks QR in balance_due mode', !mismatchBalMode.allowQr && mismatchBalMode.blockedReason === 'mismatch');

  const cancelled = evaluateCoreQrPaymentPolicy({
    isCancelled: true, grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 0, balanceDue: 530,
  });
  check('cancelled always blocks QR', !cancelled.allowQr && cancelled.blockedReason === 'cancelled');

  const zero = evaluateCoreQrPaymentPolicy({
    grossTotal: 0, lineItemsSum: 0, netPayable: 0, paidAmount: 0, balanceDue: 0,
  });
  check('zero bill always blocks QR', !zero.allowQr && zero.blockedReason === 'zero');

  const paidBalMode = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 530, balanceDue: 0, amountBasis: 'balance_due',
  });
  check('balance_due blocks Paid bill', !paidBalMode.allowQr && paidBalMode.blockedReason === 'paid');

  const partialBalMode = evaluateCoreQrPaymentPolicy({
    grossTotal: 530, lineItemsSum: 530, netPayable: 530, paidAmount: 440, balanceDue: 90, amountBasis: 'balance_due',
  });
  check('balance_due allows Partial bill for exact balance', partialBalMode.allowQr && partialBalMode.amount === 90 && partialBalMode.label === 'Balance Due');

  check('sanitizeQrAmountForUpi blocks invalid/negative/zero', sanitizeQrAmountForUpi(0) === '' && sanitizeQrAmountForUpi(-10) === '' && sanitizeQrAmountForUpi(Number.NaN) === '');
  check('sanitizeQrAmountForUpi formats 2 decimals', sanitizeQrAmountForUpi(530) === '530.00' && sanitizeQrAmountForUpi(90.1) === '90.10');

  // Core NPCI UPI QR encoding & validation locks
  check('UPI_QR_CORE_SPEC error correction must stay M', UPI_QR_CORE_SPEC.ERROR_CORRECTION === 'M');
  check('UPI_QR_CORE_SPEC quiet zone margin must be >= 3', UPI_QR_CORE_SPEC.QUIET_ZONE_MARGIN >= 3);
  check('UPI_QR_CORE_SPEC forbids %40 in pa=', UPI_QR_CORE_SPEC.ALLOW_PERCENT_ENCODED_AT_IN_VPA === false);
  check('validateAndSanitizeUpiVpa accepts valid VPAs', validateAndSanitizeUpiVpa('1988pravinpawar@okaxis') === '1988pravinpawar@okaxis' && validateAndSanitizeUpiVpa(' lab.name-1@ybl ') === 'lab.name-1@ybl');
  check('validateAndSanitizeUpiVpa rejects invalid VPAs', validateAndSanitizeUpiVpa('invalid') === '' && validateAndSanitizeUpiVpa('a@@okaxis') === '' && validateAndSanitizeUpiVpa('a@.okaxis') === '' && validateAndSanitizeUpiVpa('राम@okaxis') === '');
  const sampleBillUri = buildCoreSafeUpiUri({ upiId: '1988pravinpawar@okaxis', payeeName: 'Tuljlai Lab', amount: 350, note: 'Bill 1' });
  check('buildCoreSafeUpiUri keeps literal @ and cu=INR', sampleBillUri.startsWith('upi://pay?pa=1988pravinpawar@okaxis&') && !sampleBillUri.includes('%40') && sampleBillUri.includes('am=350.00') && sampleBillUri.includes('cu=INR'));
  const sampleStaticUri = buildCoreSafeUpiUri({ upiId: '1988pravinpawar@okaxis', payeeName: 'Tuljlai Lab' });
  check('buildCoreSafeUpiUri omits am= for static report QR', sampleStaticUri.includes('pa=1988pravinpawar@okaxis') && !sampleStaticUri.includes('am=') && sampleStaticUri.includes('cu=INR'));
  check('buildCoreSafeUpiUri returns empty for invalid VPA', buildCoreSafeUpiUri({ upiId: 'bad-vpa' }) === '');

  return { ok: errors.length === 0, errors };
}
