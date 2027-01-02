export type ParameterFieldType = 
  | 'Numeric'
  | 'Dropdown'
  | 'Positive/Negative'
  | 'Text'
  | 'TextArea'
  | 'Calculated'
  | 'DateTime'
  | 'MultiSelect';

export interface TestParameter {
  id: string;
  name: string;
  marathiName: string;
  category: string;
  marathiCategory: string;
  unit: string;
  normalRange: string;
  normalRangeBlank?: boolean;
  minNormal?: number;
  maxNormal?: number;
  criticalLow?: number;
  criticalHigh?: number;
  genderSpecific?: {
    male: { range: string; min?: number; max?: number };
    female: { range: string; min?: number; max?: number };
    children?: { range: string; min?: number; max?: number };
  };
  indicationsHigh?: string;
  indicationsHighMarathi?: string;
  indicationsLow?: string;
  indicationsLowMarathi?: string;
  clinicalNotes?: string;
  clinicalNotesMarathi?: string;
  defaultFee: number;
  defaultCost?: number; // चाचणीचा मूळ रिएजंट/लॅब खर्च (Reagent/Lab cost)
  shortName?: string;
  testCode?: string;
  department?: string;
  sampleType?: string;
  sampleContainer?: string;
  testMethod?: string;
  decimalPlaces?: number;
  
  // Master Field Types & Autofill Configurations (Module Specification)
  fieldType?: ParameterFieldType;
  dropdownOptions?: string[]; // Parameter-specific options (no cross-contamination!)
  dropdownOptionsCustomized?: boolean;
  quickOptions?: string[];
  templateKey?: string;
  formula?: string; // Formula description e.g. "Total Bilirubin - Direct Bilirubin"
  calculatedInputs?: string[]; // Dependent test IDs
  templates?: Array<{ name: string; text: string }>; // Fast microscopy / observation templates
  defaultAutofillValue?: string; // Only when safe/explicitly set (blank by default)
  defaultResult?: string; // Auto-filled when a brand-new report adds this test (editable per patient)
  previousResultEnabled?: boolean;
  allowNegativeValue?: boolean;
  minAllowedValue?: number;
  maxAllowedValue?: number;
  required?: boolean;
  
  resultType?: 'Numeric' | 'Text' | 'Positive/Negative' | 'Dropdown' | 'Calculated';
  printSequence?: number;
  active?: boolean;
  ageSpecific?: Array<{
    label: string;
    minAgeYears: number;
    maxAgeYears: number;
    range: string;
    min?: number;
    max?: number;
  }>;
  cbcDiffMode?: '3-part' | '5-part';
  rateHistory?: Array<{
    changedAt: string;
    changedBy: string;
    oldFee: number;
    newFee: number;
    oldCost?: number;
    newCost?: number;
    reason?: string;
  }>;
}

export interface ProfilePackage {
  id: string;
  name: string;
  marathiName: string;
  code?: string;
  department?: string;
  testIds: string[];
  packageRate: number;
  packageCost?: number; // Independent total package cost (isolated from standalone test costs)
  individualRate?: number;
  testPriceOverrides?: Record<string, number>; // Per-test price distribution inside this package ONLY
  testCostOverrides?: Record<string, number>; // Per-test cost distribution inside this package ONLY
  sampleType?: string;
  description?: string;
  discount?: number;
  active?: boolean;
  pageLayout?: 'keep-together' | 'allow-split' | 'start-new-page';
  reportTemplate?: 'haematology' | 'biochemistry' | 'urine' | 'serology' | 'microscopy' | 'general';
  version?: number;
  updatedAt?: string;
  versionHistory?: Array<{
    version: number;
    updatedAt: string;
    updatedBy: string;
    packageRate: number;
    testIds: string[];
    note?: string;
  }>;
}

export interface DoctorProfile {
  id: string;
  name: string;
  qualification?: string;
  clinicName?: string;
  mobile?: string;
  address?: string;
  notes?: string;
  commissionPercentage?: number; // डॉक्टर कमिशन टक्केवारी (उदा. 0%, 15%, 25%)
  doctorCode?: string;
  specialty?: string;
  active: boolean;
}

export interface ExpenseEntry {
  id: string;
  date: string;
  expenseName?: string;
  category:
    | 'Reagent / Kits'
    | 'Rent'
    | 'Electricity / Power'
    | 'Staff Salary'
    | 'Consumables'
    | 'Maintenance'
    | 'Direct Patient / Test Expense'
    | 'Outsourced Test Expense'
    | 'Other';
  deductionMode?: 'lab_accounting_only' | 'commission_base_deduction';
  reportId?: string;
  patientId?: string;
  patientName?: string;
  testName?: string;
  description: string;
  remarks?: string;
  enteredBy?: string;
  syncedToReportBilling?: boolean;
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Bank' | 'Card';
  createdAt: string;
}

export interface ReagentItem {
  id: string;
  name: string;
  category?: 'Reagents' | 'Tubes' | 'Syringes' | 'Slides' | 'Other Lab Items';
  stockStatus?: 'In Stock' | 'Out of Stock';
  supplier: string;
  supplierMobile?: string;
  billNumber?: string;
  purchaseDate?: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  unit: string;
  minThreshold: number;
  purchasePrice: number;
  paymentMethod?: 'Cash' | 'UPI' | 'Credit / Pending' | 'Card';
  amountPaid?: number;
  pendingSupplierBalance?: number;
  priceHistory?: Array<{
    date: string;
    supplier: string;
    billNumber?: string;
    quantity: number;
    packPrice: number;
  }>;
  lastVerifiedDate?: string;
  countedQuantity?: number;
  verificationDiscrepancy?: string;
  discardHistory?: Array<{
    id: string;
    date: string;
    quantity?: number;
    reason: string;
  }>;
  updatedAt: string;
}

export interface PatientInfo {
  id: string;
  patientId: string; // e.g. 1, 2, 3...
  uhid?: string; // युनिक हेल्थ आयडी / मागील नोंदणी लिंक (UHID)
  isSelfPatient?: boolean; // स्वतः आलेला रुग्ण (0% कमिशन)
  skipDoctorCommission?: boolean; // डॉक्टरचे नाव ठेवूनही 0% कमिशन व खात्यात नोंद नाही
  fullName: string;
  age: number | string;
  ageUnit: 'years' | 'months' | 'days';
  dob?: string;
  gender: 'Male' | 'Female' | 'Other';
  contact: string;
  address?: string;
  referringDoctor: string;
  sampleCollectionDate: string;
  sampleReceivedDate?: string;
  registrationTime?: string;
  reportDate: string;
  sampleType: string;
  sampleSource?: 'Lab Collection' | 'Home / Outside Collection' | 'Patient Brought Sample'; // सॅम्पल स्त्रोत
  sampleStatus?: 'Pending' | 'Collected' | 'Processing' | 'Completed' | 'Rejected';
  sampleRejectionReason?: string;
  recollectionRequested?: boolean;
  recollectionNote?: string;
  collectionCharge?: number; // होम / बाहेरून कलेक्शन शुल्क
  clinicalHistory?: string; // क्लिनिकल इतिहास / पूर्व लक्षणे
  patientCategory?: 'General' | 'Senior Citizen' | 'VIP' | 'Emergency' | 'BPL';
  remarks?: string;
}

export type PatientDetails = PatientInfo;

export interface TestResultValue {
  testId: string;
  testName: string;
  marathiName: string;
  category: string;
  result: string;
  numericResult?: number | null;
  unit: string;
  normalRange: string;
  normalRangeBlank?: boolean;
  status: 'normal' | 'high' | 'low' | 'critical' | 'pending';
  fee: number; // पेशंटकडून आकारायचे शुल्क (Fee)
  cost?: number; // चाचणीचा मूळ खर्च (Reagent/Lab Cost)
  customNote?: string;
  indicationsNotes?: string;
  pageNo?: number; // Manual page allocation
  
  // Outsourced test fields (बाहेरील लॅबकडे पाठवलेल्या चाचण्या)
  isOutsourced?: boolean;
  externalLabName?: string;
  externalLabCharge?: number; // बाहेरील लॅबचा खर्च (Doctor commission आधी वजा)
  outsourceStatus?: 'Sent / Expected' | 'Received';
  outsourceSentDate?: string;
  outsourceExpectedDate?: string;
  outsourceAttachmentNote?: string;
  
  // Field type & autofill metadata
  fieldType?: ParameterFieldType;
  dropdownOptions?: string[];
  formula?: string;
  isCalculated?: boolean;
  calculationWarning?: string;
  decimalPlaces?: number;
  copiedFromPrevious?: boolean;
  previousValue?: string;
  previousDate?: string;
  addedInsideProfile?: boolean;
  sourcePackageId?: string; // Set when added from a package (keeps pricing isolated from standalone test fee)
  sourcePackageName?: string;
  printIncluded?: boolean; // Optional print/PDF inclusion toggle (default true for filled values; unchecked rows omitted)
}

export type TestResult = TestResultValue;

export interface BillingDetails {
  grossAmount: number;
  
  // Customizable expense field (ज्याला नंतर नाव दिले जाईल खर्च)
  expenseName: string;
  expensePercentage: number;
  expenseAmount: number;
  expenseType: 'percentage' | 'fixed';
  
  // Discount
  discountPercentage: number;
  discountAmount: number;
  discountType: 'percentage' | 'fixed';
  
  // Additional charges or adjustments if any
  otherCharges: number;
  otherChargesName?: string;
  
  // Test cost deduction fields (प्रत्येक टेस्टचा खर्च वजावट)
  totalTestCost?: number; // सर्व टेस्टचा एकूण खर्च (Sum of all test costs)
  autoDeductTestCost?: boolean; // एकूण टेस्ट खर्च आपोआप वजा करणे
  otherDirectExpenses?: number;
  otherDirectExpensesName?: string;
  outsourceCost?: number;
  
  // CBC & Profile grouping in billing (सीबीसी एकच बंद शो करणे)
  groupCbcInBilling?: boolean; // Default true: सीबीसी एकच बंद दाखवणे
  cbcPackageFee?: number; // सीबीसी पॅकेज रक्कम
  
  // Net amounts
  netPatientPayable: number;
  netLabIncome: number;
  
  // Payment status
  paidAmount: number;
  balanceAmount: number;
  paymentMode: 'Cash' | 'Google Pay' | 'PhonePe' | 'Paytm' | 'UPI ID / QR' | 'Split Payment' | 'Due / Pending';
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
  splitPayments?: Array<{
    mode: 'Cash' | 'Google Pay' | 'PhonePe' | 'Paytm' | 'UPI ID' | 'UPI QR';
    amount: number;
    reference?: string;
  }>;

  // Section 10.5 Discount Metadata
  discountReasonType?: 'Owner / Staff Discretion' | 'Doctor Request' | 'Selected Patient / Package' | 'Concession';
  discountReason?: string;
  discountAuthorizedBy?: string;
  discountTimestamp?: string;

  // Section 10.6 Staff / Doctor Concessions (Free / Waived Amount excluded from Doctor Commission)
  concessionAmount?: number;
  concessionBeneficiary?: 'None' | 'Staff' | 'Doctor' | 'Special Patient';
  concessionReason?: string;

  // Section 10.7 Overpayment handling
  overpaymentAmount?: number;
  overpaymentAction?: 'None' | 'Refund' | 'Retained Extra';

  // Section 12.2 Old Outstanding & Bad Debt
  recoveredPreviousDue?: number;
  badDebtWrittenOff?: number;
  badDebtReason?: string;
  badDebtApprovedBy?: string;
  badDebtDate?: string;

  // Section 28 Direct Deduction / Credit & Doctor Collects Money
  doctorCollectedAmount?: number;
  directDeduction?: number;
  directCredit?: number;

  // Confirmed Doctor Account Rules (Free / Staff / Lump-Sum handling)
  doctorAccountMode?: 'normal' | 'free-no-charge' | 'free-deduct-doctor' | 'lump-sum-lab' | 'lump-sum-doctor';
  doctorBalanceDeduction?: number;
  gstAmount?: number;

  // Instructions & remarks
  billNumber?: string;
  refundHistory?: RefundRecord[];
  billingInstructions: string;
}

export interface PrintPageSettings {
  pageSize: 'A4' | 'A5' | 'Custom';
  orientation: 'Portrait' | 'Landscape';
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  headerHeightMm: number;
  footerHeightMm: number;
  footerOffsetYmm?: number;
  headerFontScale?: 'compact' | 'normal' | 'large';
  showHeaderDivider?: boolean;
  showFooterDivider?: boolean;
  showPageNumbers?: boolean;
  pageNumberPosition?: 'bottom-center' | 'bottom-right' | 'top-right';
  pageNumberFormat?: 'Page X of Y' | 'X / Y' | 'Page X';
  fontSize: 'small' | 'medium' | 'large' | 'compact';
  fontSizePt?: number;
  fontFamily?: 'Arial' | 'Noto Sans Devanagari' | 'Georgia' | 'Calibri' | 'Times New Roman';
  lineSpacing: 'tight' | 'normal' | 'relaxed';
  lineSpacingRatio?: number;
  letterSpacingPx?: number;
  textAlignment?: 'left' | 'justify';
  reportBarcodeScale?: 'standard' | 'large';
  billBarcodeScale?: 'standard' | 'large';
  barcodeValueSource?: 'pid' | 'bill' | 'sample';
  showBarcodeLabel?: boolean;
  testNameColWidthPct: number;
  resultColWidthPct: number;
  unitColWidthPct: number;
  rangeColWidthPct: number;
  flagColWidthPct: number;
  patientDetailsOn: 'first-page' | 'every-page';
  profileLayoutMode: 'keep-together' | 'allow-split' | 'start-new-page' | 'multiple-per-page' | 'manual';
  showLabHeader: boolean;
  showPathologist: boolean;
  showTechnician: boolean;
  showQRCode: boolean;
  showDisclaimer: boolean;
  disclaimerText: string;
  signatoryPosition: 'right' | 'left' | 'both';
  testsPerPage?: number;
  showTestNotes?: boolean;
  showCalculatedBadge?: boolean;
  subGroupHematology?: boolean;
  markAddedProfileTests?: boolean;
  showDuplicateBadge?: boolean; // Duplicate copy watermark / header
  showRevisedBadge?: boolean; // Revised report banner

  // Independent Static / Regular Payment QR Code for Reports (NO amount lock — user-controlled)
  reportPaymentQrEnabled?: boolean;
  reportPaymentQrMode?: 'auto' | 'image' | 'upi';
  reportPaymentQrImageDataUrl?: string;
  reportPaymentQrUpiId?: string;
  reportPaymentQrPayeeName?: string;
  reportPaymentQrPages?: 'last-page' | 'every-page';
  reportPaymentQrPosition?: 'left' | 'center' | 'right';
  reportPaymentQrSizeMm?: number;
  reportPaymentQrOffsetXmm?: number;
  reportPaymentQrOffsetYmm?: number;
  reportPaymentQrTitle?: string;
  reportPaymentQrSubtext?: string;
  reportPaymentQrShowPayeeName?: boolean;
  reportPaymentQrShowUpiText?: boolean;
  reportPaymentQrShowBorder?: boolean;
  reportPaymentQrHighContrast?: boolean;
  reportPaymentQrAutoShrink?: boolean; // shrinks gracefully when space is tight; never pushes to next page
  reportPaymentQrAnchor?: 'above-footer' | 'below-tests'; // 'above-footer' pins QR above footer/machine strip instead of floating under last test
  footerAnchorPosition?: 'bottom' | 'below-tests'; // pushes disclaimer/footer/QR cleanly toward bottom of sheet
  disclaimerOffsetYmm?: number; // fine vertical nudge (-40..+40mm) for disclaimer line
  printColorMode?: 'bw' | 'color'; // 'bw' (default, pure laser B&W) or 'color' (highlights headers, H/L flags, QR border)
}

export interface ReportRevision {
  revisionNo: number;
  revisedAt: string;
  revisedBy: string;
  reason: string;
  previousResults: TestResultValue[];
}

export interface PaymentRecord {
  id: string;
  receiptNumber?: string; // Sequential receipt number
  receiptReprintCount?: number; // For DUPLICATE COPY label on reprint
  paymentDate: string;
  amount: number;
  paymentMode: 'Cash' | 'Google Pay' | 'PhonePe' | 'Paytm' | 'UPI ID' | 'UPI QR' | 'Other';
  transactionId?: string;
  receivedBy?: string;
  notes?: string;
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  refundReceiptNumber?: string;
  refundDate: string;
  amount: number;
  completedTestCharges?: number;
  actualExpensesDeducted?: number;
  doctorCommissionAdjustment?: number;
  reason: string;
  recipient?: string;
  paymentMode: 'Cash' | 'Online';
  transactionRef?: string;
  processedBy: string;
  createdAt: string;
}

export interface BillItem {
  srNo: number;
  testId: string;
  name: string;
  rate: number;
  quantity: number;
  discount: number;
  netAmount: number;
  cancelled?: boolean;
  cancellationReason?: string;
}

export interface BillCorrectionAudit {
  id: string;
  editedAt: string;
  editedBy: string;
  reason: string;
  oldTotal: number;
  newTotal: number;
  oldDiscount: number;
  newDiscount: number;
  oldNetPayable: number;
  newNetPayable: number;
}

export interface DeliveryRecord {
  id: string;
  sentAt: string;
  channel: 'WhatsApp' | 'Print' | 'Email';
  recipientMobile?: string;
  recipientName?: string;
  confirmed: boolean;
  sentBy: string;
  notes?: string;
}

export interface LabInvoice {
  id: string;
  billNumber: string; // Calendar-year sequential number resetting Jan 1
  calendarYear?: number;
  reportId?: string;
  patientId: string;
  patientName: string;
  patientAge: number | string;
  patientGender: string;
  patientContact: string;
  doctorName: string;
  hideDoctorOnBill?: boolean; // Admin toggle (10.1)
  billDate: string;
  billTime: string;
  items: BillItem[];
  totalAmount: number;
  discountAmount: number;
  concessionAmount?: number;
  concessionBeneficiary?: string;
  concessionReason?: string;
  overpaymentRetained?: number;
  gstAmount?: number;
  netPayable: number;
  paidAmount: number;
  balanceAmount: number;
  paymentMode: string;
  paymentHistory: PaymentRecord[];
  refundHistory?: RefundRecord[];
  correctionAudit?: BillCorrectionAudit[];
  deliveryHistory?: DeliveryRecord[];
  badDebtAmount?: number;
  badDebtReason?: string;
  badDebtApprovedBy?: string;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled';
  cancellationReason?: string;
  cancelledAt?: string;
  notes?: string;
  customItemsEdited?: boolean;
  signatoryName?: string;
  termsText?: string;
  ageSexDisplay?: string;
  amountInWordsOverride?: string;
  billGroupOverrides?: Record<string, boolean>;
}

export type BillPageFormat = 'A5' | 'A4' | 'A6' | 'B5' | 'Letter' | '80mm' | '58mm' | 'Custom';

export interface BillPageSetup {
  format: BillPageFormat;
  orientation?: 'Portrait' | 'Landscape';
  widthMm: number;
  heightMm: number;
  autoHeight?: boolean;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  fontSizePt: number;
  autoSaveWordOnPrint: boolean;

  // Typography, spacing & unified auto-scaling (applies to ALL bills)
  fontFamily?: 'Arial' | 'Noto Sans Devanagari' | 'Georgia' | 'Calibri' | 'Times New Roman';
  lineSpacingRatio?: number;
  cellPaddingScale?: number;
  borderStyle?: 'solid' | 'minimal' | 'none';
  autoScaleToFit?: boolean;

  // Global bill visibility & letterhead controls (applies to ALL bills, like Report Settings)
  showLabHeader?: boolean;
  headerHeightMm?: number;
  footerHeightMm?: number;
  showLabTagline?: boolean;
  showLabAddress?: boolean;
  showLabContact?: boolean;
  showLabEmail?: boolean;
  showRegGstin?: boolean;
  showBillBox?: boolean;
  showBarcode?: boolean;
  showDoctorName?: boolean;
  showPatientId?: boolean;
  showAgeSex?: boolean;
  showAmountInWords?: boolean;
  showPaymentMode?: boolean;
  showPaymentStatusBadge?: boolean;
  showTerms?: boolean;
  globalTermsText?: string;
  showThankYou?: boolean;
  thankYouText?: string;
  showSignature?: boolean;
  leaveBlankSignatureSpace?: boolean;
  signatureSpaceMm?: number;
  signatoryPosition?: 'right' | 'center' | 'left';
  signatoryLabel?: string;
  globalSignatoryName?: string;
  showGlobalSignatoryName?: boolean;
  showSignatureImage?: boolean;
  signatureImageDataUrl?: string;
  signatureImageHeightMm?: number;
  groupSubtestsOnBill?: boolean;

  // Future-proof Payment QR Code settings (Bottom of Bill — GPay / PhonePe / Paytm / UPI)
  showPaymentQr?: boolean;
  paymentQrMode?: 'auto' | 'image' | 'upi';
  paymentQrImageDataUrl?: string;
  paymentQrUpiId?: string;
  paymentQrPayeeName?: string;
  paymentQrShowPayeeName?: boolean;
  paymentQrIncludeAmount?: boolean;
  paymentQrAmountBasis?: 'net_payable' | 'balance_due';
  paymentQrSizeMm?: number;
  paymentQrPosition?: 'bottom-left' | 'bottom-center' | 'bottom-right';
  paymentQrTitle?: string;
  paymentQrSubtext?: string;
  paymentQrShowUpiText?: boolean;
  paymentQrShowAmountText?: boolean;
  paymentQrShowBorder?: boolean;
  paymentQrHighContrast?: boolean;
}

export interface BillPrintOverrideSnapshot {
  invoiceId: string;
  reportId?: string;
  updatedAt: string;
  billNumber: string;
  billDate: string;
  patientId: string;
  patientName: string;
  ageSexText: string;
  doctorName: string;
  hideDoctorOnBill?: boolean;
  rows: Array<{ srNo: number; name: string; rate: number; qty: number; amount: number }>;
  grossAmount: number;
  discountAmount: number;
  concessionAmount: number;
  gstAmount: number;
  netPayable: number;
  paidAmount: number;
  balanceAmount: number;
  paymentMode: string;
  amountInWords: string;
  signatoryName: string;
  termsText?: string;
  reason?: string;
}

export interface DoctorLedgerEntry {
  id: string;
  doctorId: string;
  doctorName: string;
  date: string;
  referenceType: 'Patient Bill' | 'Consultation' | 'Service Charge' | 'Doctor Payment' | 'Direct Deduction' | 'Direct Credit' | 'Adjustment';
  referenceNo: string;
  patientName?: string;
  billAmount?: number;
  validChargeAmount: number;
  paidAmount: number;
  adjustmentAmount: number;
  notes?: string;
  createdAt: string;
}

export interface DoctorPayment {
  id: string;
  doctorId: string;
  doctorName: string;
  paymentDate: string;
  amount: number;
  entryType?: 'Payment' | 'Direct Deduction' | 'Direct Credit';
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Adjustment';
  transactionId?: string;
  reference?: string;
  remarks?: string;
  createdAt: string;
}

// Section 9.13 Statement Print History
export interface DoctorStatementPrintRecord {
  id: string;
  statementNumber: string;
  doctorId: string;
  doctorName: string;
  month: string;
  printedAt: string;
  printedBy: string;
  versionType: 'Original' | 'Revised';
  openingBalance: number;
  totalValidCharges: number;
  totalPaymentsMade: number;
  closingBalance: number;
  reprintCount: number;
  reprintHistory: Array<{ reprintedAt: string; reprintedBy: string }>;
  previousComparison?: {
    previousStatementNumber: string;
    previousValidCharges: number;
    previousPaymentsMade: number;
    previousClosingBalance: number;
  };
}

export interface SignatoryMasterItem {
  id: string;
  name: string;
  role: 'Pathologist' | 'Lab Technician' | 'Director' | 'Consultant';
  designation: string;
  qualification: string;
  signatureText?: string;
  signatureImageBase64?: string;
  active: boolean;
  defaultSelected?: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: 'User' | 'Admin' | 'Super Admin' | 'Developer';
  pin?: string; // Legacy plaintext field kept strictly for automatic 1st-login migration to salted PBKDF2
  pinHash?: string;
  pinSalt?: string;
  failedAttempts?: number;
  lockedUntil?: string;
  mustChangePin?: boolean;
  active: boolean;
  permissions: {
    canEditBilling: boolean;
    canApproveBadDebt: boolean;
    canReleaseUnpaidReport: boolean;
    canRestoreBackup: boolean;
    canPermanentDelete: boolean;
    canEditMasterSettings: boolean;
  };
}

export interface DeletedRecordItem {
  id: string;
  recordType: 'PatientReport' | 'Invoice' | 'TestMaster' | 'InventoryItem';
  title: string;
  summary: string;
  deletedBy: string;
  deletedAt: string;
  retentionDays: number;
  payload: any;
}

export interface AuditEditHistoryItem {
  id: string;
  entityType: 'PatientReport' | 'Invoice' | 'Settings' | 'Inventory' | 'Doctor' | 'Signatory';
  entityId: string;
  field: string;
  oldValue: string;
  newValue: string;
  editedBy: string;
  editedAt: string;
  reason?: string;
  restored?: boolean;
  sequenceNo?: number;
  prevHash?: string;
  entryHash?: string;
}

export interface BackupHistoryRecord {
  id: string;
  timestamp: string;
  user: string;
  backupType: 'Full' | 'Incremental' | 'Differential';
  location: 'Computer' | 'Pen Drive' | 'External HDD' | 'Google Drive / Cloud' | 'Local Snapshot';
  sizeBytes: number;
  durationMs: number;
  result: 'Success' | 'Failed';
  checksum: string;
  securityMode: 'Plain' | 'Password Protected' | 'Encrypted';
  pinned?: boolean;
  verified?: boolean;
  failureReason?: string;
}

export interface AiActivityLogItem {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  request: string;
  module: string;
  actionType: 'User Query' | 'Patient Explanation' | 'Developer Suggestion' | 'Update Request' | 'Health Audit';
  status: 'Answered' | 'Pending Developer Approval' | 'Approved' | 'Rejected';
  summary: string;
  actionEngine?: string;
  restorePointId?: string;
  aiReportText?: string;
}

export interface SoftwareVersionRecord {
  versionId: string;
  label: string;
  releasedAt: string;
  approvedBy: string;
  notes: string;
  snapshotCreated: boolean;
  status: 'Stable' | 'Active' | 'Pilot' | 'Rolled Back';
}

export interface ProfileInterpretationOverride {
  enabled: boolean;
  text: string;
  method?: string;
  title?: string;
  updatedAt?: string;
}

export interface PatientLabReport {
  id: string;
  createdAt: string;
  updatedAt: string;
  patient: PatientInfo;
  results: TestResultValue[];
  billing: BillingDetails;
  overallInterpretation?: string;
  profileInterpretationOverrides?: Record<string, ProfileInterpretationOverride>;
  technicianName: string;
  pathologistName: string;
  showPathologist?: boolean;
  selectedSignatoryIds?: string[];
  leaveBlankSignatureSpace?: boolean;
  unpaidReleaseOverride?: {
    releasedBy: string;
    reason: string;
    releasedAt: string;
  };
  branchId?: string;
  branchName?: string;
  status: 'Draft' | 'Completed' | 'Delivered';
  reportStatus?: 'Result Pending' | 'Draft' | 'Verification Pending' | 'Recheck Required' | 'Approved' | 'Printed' | 'Delivered' | 'Revised' | 'Cancelled';
  cancellationReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  verificationStatus?: 'Draft' | 'Verified' | 'Approved';
  verifiedBy?: string;
  approvedBy?: string;
  sampleBarcode?: string;
  customBarcode?: string; // User-edited override when a barcode needs manual correction
  barcodeScanHistory?: Array<{
    scannedAt: string;
    code: string;
    status: string;
    action?: string;
  }>;
  sampleStatus?: 'Pending' | 'Collected' | 'Processing' | 'Completed' | 'Received' | 'Rejected' | 'Recollection';
  criticalContactLogs?: Array<{
    id: string;
    testName: string;
    value: string;
    contactedPerson: string;
    contactMethod: 'Phone Call' | 'WhatsApp' | 'In-Person';
    remarks: string;
    contactedAt: string;
    loggedBy: string;
  }>;
  resultEditHistory?: Array<{
    id: string;
    testId: string;
    testName: string;
    oldValue: string;
    newValue: string;
    editedBy: string;
    editedAt: string;
    reason: string;
  }>;
  printCount?: number;
  isDuplicateCopy?: boolean;
  revisions?: ReportRevision[];
  deliveryHistory?: DeliveryRecord[];
  pageSettings?: Partial<PrintPageSettings>;
  pageShifts?: Record<string, number>;
}

export type ScreenLayoutMode = 'compact' | 'dual' | 'guided';
export type RegistrationLayoutMode = 'compact' | 'single-column' | 'two-column' | 'wizard';
export type TestSelectionLayoutMode = 'dual' | 'quick-grid' | 'grouped' | 'table';
export type ResultEntryLayoutMode = 'compact' | 'simple' | 'grouped' | 'excel' | 'adaptive';

export interface ScreenLayoutPreferences {
  registration: ScreenLayoutMode;
  testSelection: ScreenLayoutMode;
  resultEntry: ScreenLayoutMode;
}

export type UiFontSizeMode = 'compact-pc' | 'normal' | 'large' | 'xlarge';

export interface DashboardWidgetConfig {
  id: string;
  label: string;
  visible: boolean;
  order: number;
}

export interface LabSettings {
  labName: string;
  labNameMarathi: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  regNumber: string;
  gstin?: string;
  pathologistName: string;
  pathologistDegree: string;
  technicianName: string;
  showPathologistOnPrint?: boolean;
  hideDoctorOnBill?: boolean; // 10.1 Admin toggle
  
  // Default billing settings
  defaultExpenseName: string;
  defaultExpensePercentage: number;
  defaultDiscountPercentage: number;
  currencySymbol: string;

  // Section 10.8 & 24 Future Configurable Features (OFF by default)
  enableGst?: boolean;
  gstRate?: number;
  reprintFeeAmount?: number; // PART 7.4 configurable reprint charge (default 0 / Free)
  enableBarcodeLabels?: boolean;
  enableCollectorCommission?: boolean;
  enableExpiryTracking?: boolean;
  enablePatientPortal?: boolean;
  enableAutoReportDelivery?: boolean;
  requirePaymentBeforePrint?: boolean; // 11.8 Hold report if unpaid (default true)

  // Section 19 Signatories & Blank Signature Space
  leaveBlankSignatureSpace?: boolean;

  // Section 20 Multi-Branch & Multi-Tenant Readiness
  tenantId?: string;
  branchId?: string;
  branchName?: string;
  enableMultiBranch?: boolean;

  // PART 10.10 Monthly Account Closing Lock
  closedAccountMonths?: Array<{
    month: string; // YYYY-MM
    closedAt: string;
    closedBy: string;
    reopenLog?: Array<{
      reopenedAt: string;
      approvedBy: string;
      reason: string;
    }>;
  }>;

  // Section 18 Security & Multi-User
  enableLoginLock?: boolean;
  autoLockMinutes?: number;
  currentUser?: string;
  currentRole?: 'User' | 'Admin' | 'Super Admin' | 'Developer';

  // Section 16.3 Recycle Bin retention
  recycleBinRetentionDays?: number;

  // Section 21 Dashboard widget config
  dashboardWidgets?: DashboardWidgetConfig[];
  
  // Report styling
  showIndicationsOnPrint: boolean;
  headerColor: string;
  letterheadMarginTopMm?: number; // Pre-printed letterhead spacing (mm)
  stationeryType?: 'plain' | 'preprinted'; // साधे कागद vs आधीच छापलेले लेटरहेड

  // Visual Theme & Layout Presets (Master UI/UX Specification)
  theme?: 'light' | 'dark' | 'colorful';
  allowUserThemeOverride?: boolean;
  uiFontSize?: UiFontSizeMode;
  uiFontSizePx?: number;
  uiLineHeight?: number;
  uiZoomPct?: number;
  useShortTestNames?: boolean;
  dashboardLayout?: 'standard' | 'financial' | 'operations' | 'compact';
  resultEntryLayout?: 'simple' | 'grouped' | 'excel' | 'adaptive';
  screenLayouts?: ScreenLayoutPreferences;
  previousScreenLayouts?: ScreenLayoutPreferences;
  allowUserLayoutOverride?: boolean;
  layoutUpdatedBy?: string;
  layoutUpdatedAt?: string;
  onlineServerUrl?: string;
  hiddenUiModules?: string[];
  patientIdStartFrom?: number;
  patientIdYearlyReset?: boolean;
  uhidStartFrom?: number;
  billNumberStartFrom?: number;
  financialYearMode?: 'calendar' | 'fy-apr-mar';
  dateFormat?: 'DD-MM-YYYY' | 'DD/MM/YYYY' | 'DD MMM YYYY' | 'YYYY-MM-DD';
  autoCheckUpdates?: boolean;
  corruptStorageQuarantineNotice?: string;

  // Daily auto-backup settings
  autoBackupDaily: boolean;
  autoDownloadDailyFile: boolean;
  lastDailyBackupDate?: string;
  autoPdfBackupDaily?: boolean;
  autoDownloadDailyPdfFile?: boolean;
  lastDailyPdfBackupDate?: string;
  backupSchedule?: 'Daily' | 'Weekly' | 'Monthly' | 'Custom';
  backupScheduleTime?: string;
  backupSecurityMode?: 'Plain' | 'Password Protected' | 'Encrypted';

  // PathoLab Pro v4.0.0 Pilot & Document Archive Settings
  v4PilotConfig?: V4PilotConfig;

  // Permanent per-profile clinical interpretation overrides (user-edited)
  profileInterpretationOverrides?: Record<string, ProfileInterpretationOverride>;

  // Single centralized Print, Margin, Safe-Edge & Color/B&W control hub
  unifiedPrintControl?: import('../utils/unifiedDocumentLayout').UnifiedPrintControlSettings;
}

export interface V4PilotConfig {
  experimentalModeEnabled: boolean;
  autoSaveWordReport: boolean;
  autoSavePdfReport: boolean;
  autoSaveBillDocument: boolean;
  autoDownloadPdfToPc?: boolean;
  autoSaveFormat: 'docx' | 'pdf' | 'both';
  archiveFolderPath?: string;
  archiveFolderLabel?: string;
  separateReportBillFolders?: boolean;
  reportArchiveFolderPath?: string;
  reportArchiveFolderLabel?: string;
  billArchiveFolderPath?: string;
  billArchiveFolderLabel?: string;
  archiveDriveLetter?: string;
  pilotActivatedAt?: string;
  fullActivationVerified?: boolean;
}

export interface DailyBackupSnapshot {
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO timestamp
  patientCount: number;
  testsCount: number;
  checksum?: string;
  pinned?: boolean;
  data: {
    settings: LabSettings;
    tests: TestParameter[];
    reports: PatientLabReport[];
  };
}
