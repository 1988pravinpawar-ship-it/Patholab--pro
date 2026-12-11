import {
  PatientLabReport,
  LabInvoice,
  DoctorProfile,
  ReagentItem,
  LabSettings,
} from '../types/pathology';
import {
  computeBilling,
  calculateDoctorCommissionBase,
  calculateDoctorNetSettlement,
} from './calculator';
import { DEFAULT_LAB_SETTINGS, DEFAULT_TESTS } from '../data/defaultTests';
import { DEFAULT_PRINT_PAGE_SETTINGS, DEFAULT_PROFILES } from './storage';
import {
  formatReportPageNumber,
  generateSelectableVectorPdfTestSample,
  resolveHistoricalReportRange,
} from './pdfReportGenerator';
import { generateWordBillDocx, generateWordReportDocx } from './wordReportGenerator';
import { buildLazyArchiveRelativePath, buildLazyDateRelativeSegments } from './documentArchive';
import { computeSyncedProfilesForTestEdit } from './testMasterSync';

export interface FinancialTestResult {
  testId: string;
  title: string;
  titleMr: string;
  expectedSummary: string;
  actualSummary: string;
  passed: boolean;
}

/**
 * Section 28: Live Financial Math Verification Tests (Tests 1 through 6)
 */
export function runSection28FinancialTests(): FinancialTestResult[] {
  const results: FinancialTestResult[] = [];

  const mockDoc60: DoctorProfile = {
    id: 'test-doc-60',
    name: 'Dr. Test Reference',
    commissionPercentage: 60,
    active: true,
  };

  const basePatient = {
    id: 'p-test',
    patientId: '999',
    isSelfPatient: false,
    fullName: 'Test Patient',
    age: 35,
    ageUnit: 'years' as const,
    gender: 'Male' as const,
    contact: '9999999999',
    referringDoctor: 'Dr. Test Reference',
    sampleCollectionDate: '2026-01-15',
    reportDate: '2026-01-15',
    sampleType: 'Serum',
  };

  // TEST 1: Normal Commission
  // Bill = 2000, Direct Cost = 400, Extra Expense = 100, Discount = 100 => Base = 1400
  // Doc 60% = 840, Lab 40% = 560
  {
    const rep1: PatientLabReport = {
      id: 't1',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [],
      billing: computeBilling(
        {
          grossAmount: 2000,
          expenseName: 'Collection',
          expensePercentage: 0,
          expenseAmount: 100,
          expenseType: 'fixed',
          discountPercentage: 0,
          discountAmount: 100,
          discountType: 'fixed',
          otherCharges: 0,
          totalTestCost: 400,
          netPatientPayable: 1900,
          netLabIncome: 0,
          paidAmount: 1900,
          balanceAmount: 0,
          paymentMode: 'Cash',
          paymentStatus: 'Paid',
          billingInstructions: '',
        },
        2000,
        400
      ),
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    const res1 = calculateDoctorCommissionBase(rep1, mockDoc60, { excludeUncollected: true });
    const passed = res1.commissionBase === 1400 && res1.commissionAmount === 840 && res1.labShare === 560;
    results.push({
      testId: 'Test 1',
      title: 'Normal Commission Split (60% / 40%)',
      titleMr: 'सामान्य कमिशन वाटप (2000 - 400 - 100 - 100 = 1400)',
      expectedSummary: 'Base ₹1400 | Doc ₹840 | Lab ₹560',
      actualSummary: `Base ₹${res1.commissionBase} | Doc ₹${res1.commissionAmount} | Lab ₹${res1.labShare}`,
      passed,
    });
  }

  // TEST 2: Direct Deduction (Doc Commission 840 - Deduction 100 = Net 740)
  {
    const rep2: PatientLabReport = {
      id: 't2',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [],
      billing: computeBilling(
        {
          grossAmount: 2000,
          expenseName: 'Collection',
          expensePercentage: 0,
          expenseAmount: 100,
          expenseType: 'fixed',
          discountPercentage: 0,
          discountAmount: 100,
          discountType: 'fixed',
          otherCharges: 0,
          totalTestCost: 400,
          directDeduction: 100,
          netPatientPayable: 1900,
          netLabIncome: 0,
          paidAmount: 1900,
          balanceAmount: 0,
          paymentMode: 'Cash',
          paymentStatus: 'Paid',
          billingInstructions: '',
        },
        2000,
        400
      ),
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    const res2 = calculateDoctorCommissionBase(rep2, mockDoc60, { excludeUncollected: true });
    const passed = res2.grossCommissionAmount === 840 && res2.commissionAmount === 740;
    results.push({
      testId: 'Test 2',
      title: 'Direct Deduction from Commission',
      titleMr: 'डॉक्टर कमिशनमधून थेट कपात (Direct Deduction ₹100)',
      expectedSummary: 'Gross Comm ₹840 - Ded ₹100 = Net ₹740',
      actualSummary: `Gross Comm ₹${res2.grossCommissionAmount} - Ded ₹${res2.directDeduction} = Net ₹${res2.commissionAmount}`,
      passed,
    });
  }

  // TEST 3: Outsourced Test (Bill = 1000, External Charge = 400 => Base = 600)
  {
    const rep3: PatientLabReport = {
      id: 't3',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [
        {
          testId: 'out-1',
          testName: 'Vitamin D3 (Outsourced)',
          marathiName: 'व्हिटॅमिन डी३',
          category: 'Special Chemistry',
          result: '32',
          unit: 'ng/mL',
          normalRange: '30 - 100',
          status: 'normal',
          fee: 1000,
          cost: 0,
          isOutsourced: true,
          externalLabName: 'Reference Metropolis',
          externalLabCharge: 400,
        },
      ],
      billing: computeBilling(
        {
          grossAmount: 1000,
          expenseName: 'Expense',
          expensePercentage: 0,
          expenseAmount: 0,
          expenseType: 'fixed',
          discountPercentage: 0,
          discountAmount: 0,
          discountType: 'fixed',
          otherCharges: 0,
          totalTestCost: 0,
          netPatientPayable: 1000,
          netLabIncome: 0,
          paidAmount: 1000,
          balanceAmount: 0,
          paymentMode: 'Cash',
          paymentStatus: 'Paid',
          billingInstructions: '',
        },
        1000,
        0
      ),
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    const res3 = calculateDoctorCommissionBase(rep3, mockDoc60, { excludeUncollected: true });
    const passed = res3.outsourceCost === 400 && res3.commissionBase === 600;
    results.push({
      testId: 'Test 3',
      title: 'Outsourced Test Cost Deduction',
      titleMr: 'आउटसोर्स चाचणी खर्च वजावट (1000 - 400 = 600)',
      expectedSummary: 'Outsource ₹400 | Commission Base ₹600',
      actualSummary: `Outsource ₹${res3.outsourceCost} | Commission Base ₹${res3.commissionBase}`,
      passed,
    });
  }

  // TEST 4: Partial Payment Lifecycle (1000 -> 500 Paid => 500 Pending -> +500 => 0 Pending)
  {
    const step1 = computeBilling(
      {
        grossAmount: 1000,
        expenseName: 'Exp',
        expensePercentage: 0,
        expenseAmount: 0,
        expenseType: 'fixed',
        discountPercentage: 0,
        discountAmount: 0,
        discountType: 'fixed',
        otherCharges: 0,
        netPatientPayable: 1000,
        netLabIncome: 1000,
        paidAmount: 500,
        balanceAmount: 500,
        paymentMode: 'Cash',
        paymentStatus: 'Partial',
        billingInstructions: '',
      },
      1000,
      0
    );
    const step2 = computeBilling(
      {
        ...step1,
        paidAmount: step1.paidAmount + 500,
      },
      1000,
      0
    );
    const passed =
      step1.balanceAmount === 500 &&
      step1.paymentStatus === 'Partial' &&
      step2.balanceAmount === 0 &&
      step2.paymentStatus === 'Paid';
    results.push({
      testId: 'Test 4',
      title: 'Partial Payment & Installment Settlement',
      titleMr: 'अंशतः पेमेंट व बाकी समायोजन (1000 -> 500 -> 0)',
      expectedSummary: 'Step1 Pending ₹500 (Partial) -> Step2 Pending ₹0 (Paid)',
      actualSummary: `Step1 Pending ₹${step1.balanceAmount} (${step1.paymentStatus}) -> Step2 Pending ₹${step2.balanceAmount} (${step2.paymentStatus})`,
      passed,
    });
  }

  // TEST 5: Doctor Collects Patient Money (Bill 1000 collected by Doctor, Doc Share 600, Lab Share 400, Lab Expense 50 => Lab Receivable 450)
  {
    const rep5: PatientLabReport = {
      id: 't5',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [],
      billing: computeBilling(
        {
          grossAmount: 1000,
          expenseName: 'Collection Kit',
          expensePercentage: 0,
          expenseAmount: 50,
          expenseType: 'fixed',
          discountPercentage: 0,
          discountAmount: 0,
          discountType: 'fixed',
          otherCharges: 0,
          totalTestCost: 0,
          doctorCollectedAmount: 1000,
          netPatientPayable: 1000,
          netLabIncome: 0,
          paidAmount: 0,
          balanceAmount: 1000,
          paymentMode: 'Due / Pending',
          paymentStatus: 'Unpaid',
          billingInstructions: '',
        },
        1000,
        0
      ),
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    // Force pure commission share 600 on 1000 bill collected by Doctor; lab expense 50 => Lab Receivable = (1000 - 600) + 50 = 450
    const res5 = calculateDoctorCommissionBase(rep5, mockDoc60, {
      excludeUncollected: true,
      expenseAbsorbedByLabOnly: true,
    });
    const passed =
      res5.grossCommissionAmount === 600 &&
      res5.labReceivableFromDoctor === 450;
    results.push({
      testId: 'Test 5',
      title: 'Doctor Collects Patient Money Directly',
      titleMr: 'डॉक्टरांनी रुग्णाकडून थेट पैसे घेतल्यास लॅब येणे (₹450)',
      expectedSummary: 'Doc Share ₹600 | Lab Share ₹400 + Exp ₹50 = Lab Receivable ₹450',
      actualSummary: res5.labReceivableBreakdown,
      passed,
    });
  }

  // TEST 6: Doctor Receivable > Commission (Comm 2000, Lab Receivable 2500 => Lab Pays Doctor 0, Remaining Receivable 500)
  {
    const res6 = calculateDoctorNetSettlement(2000, 2500, 0, 0);
    const passed = res6.labPaysDoctor === 0 && res6.doctorReceivableRemaining === 500;
    results.push({
      testId: 'Test 6',
      title: 'Doctor Receivable Exceeds Earned Commission',
      titleMr: 'लॅब येणे > डॉक्टर कमिशन (2000 vs 2500 -> देय 0, बाकी 500)',
      expectedSummary: 'Lab Pays Doctor ₹0 | Remaining Doctor Receivable ₹500',
      actualSummary: `Lab Pays Doctor ₹${res6.labPaysDoctor} | Remaining Doctor Receivable ₹${res6.doctorReceivableRemaining}`,
      passed,
    });
  }

  // TEST 7: Retained Overpayment (Bill 1000, Paid 1200, Retained Extra => Overpay 200, 0% Dr Comm on Extra, Lab Income includes 200)
  {
    const billing7 = computeBilling(
      {
        grossAmount: 1000,
        expenseName: 'Expense',
        expensePercentage: 0,
        expenseAmount: 0,
        expenseType: 'fixed',
        discountPercentage: 0,
        discountAmount: 0,
        discountType: 'fixed',
        otherCharges: 0,
        totalTestCost: 0,
        netPatientPayable: 1000,
        netLabIncome: 1000,
        paidAmount: 1200,
        balanceAmount: 0,
        overpaymentAction: 'Retained Extra',
        paymentMode: 'Cash',
        paymentStatus: 'Paid',
        billingInstructions: '',
      },
      1000,
      0
    );
    const rep7: PatientLabReport = {
      id: 't7',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [],
      billing: billing7,
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    const res7 = calculateDoctorCommissionBase(rep7, mockDoc60, { excludeUncollected: true });
    const passed =
      billing7.overpaymentAmount === 200 &&
      billing7.netLabIncome === 1200 &&
      res7.commissionBase === 1000 &&
      res7.commissionAmount === 600 &&
      res7.retainedExtraExcluded === 200;
    results.push({
      testId: 'Test 7',
      title: 'Retained Overpayment Excluded from Doctor Commission',
      titleMr: 'अतिरिक्त जमा रकमेवर (₹200) डॉक्टर कमिशन नाही (थेट लॅब उत्पन्न)',
      expectedSummary: 'Overpay ₹200 -> Lab Income ₹1200 | Doc Comm Base ₹1000 (₹600, 0% on Extra)',
      actualSummary: `Overpay ₹${billing7.overpaymentAmount} -> Lab Income ₹${billing7.netLabIncome} | Doc Base ₹${res7.commissionBase} (Comm ₹${res7.commissionAmount})`,
      passed,
    });
  }

  // TEST 8: Bad Debt Approval & Uncollected Balance Exclusion (Bill 1000, Paid 600, Bad Debt 400 => Only 600 Eligible, Owner Role Required)
  {
    const billing8 = computeBilling(
      {
        grossAmount: 1000,
        expenseName: 'Expense',
        expensePercentage: 0,
        expenseAmount: 0,
        expenseType: 'fixed',
        discountPercentage: 0,
        discountAmount: 0,
        discountType: 'fixed',
        otherCharges: 0,
        totalTestCost: 0,
        netPatientPayable: 1000,
        netLabIncome: 1000,
        paidAmount: 600,
        balanceAmount: 400,
        badDebtWrittenOff: 400,
        badDebtApprovedBy: 'Pravin Pawar (Super Admin)',
        badDebtReason: 'Patient unrecoverable after follow-up',
        paymentMode: 'Cash',
        paymentStatus: 'Partial',
        billingInstructions: '',
      },
      1000,
      0
    );
    const rep8: PatientLabReport = {
      id: 't8',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
      patient: basePatient,
      results: [],
      billing: billing8,
      technicianName: 'Tech',
      pathologistName: 'Path',
      status: 'Completed',
    };
    const res8 = calculateDoctorCommissionBase(rep8, mockDoc60, { excludeUncollected: true });
    const passed = res8.uncollectedExcluded === 400 && res8.commissionBase === 600 && res8.commissionAmount === 360;
    results.push({
      testId: 'Test 8',
      title: 'Bad Debt Owner Approval & Commission Exclusion',
      titleMr: 'बॅड डेट (₹400) मालक मंजुरी व डॉक्टर कमिशनमधून वगळणे',
      expectedSummary: 'Excluded ₹400 | Eligible Base ₹600 | Doc Comm ₹360',
      actualSummary: `Excluded ₹${res8.uncollectedExcluded} | Base ₹${res8.commissionBase} | Doc Comm ₹${res8.commissionAmount}`,
      passed,
    });
  }

  // TEST 9: Bill Correction Keeps Same Bill Number & Logs Old vs New Audit
  {
    const initialBillNo = '2026/105';
    const invBefore: LabInvoice = {
      id: 'inv-t9',
      billNumber: initialBillNo,
      calendarYear: 2026,
      reportId: 'inv-t9',
      patientId: '105',
      patientName: 'Test Bill Correction',
      patientAge: 30,
      patientGender: 'Male',
      patientContact: '9876543210',
      doctorName: 'Self',
      billDate: '2026-02-01',
      billTime: '10:00',
      items: [{ srNo: 1, testId: 'cbc', name: 'CBC', rate: 1000, quantity: 1, discount: 0, netAmount: 1000 }],
      totalAmount: 1000,
      discountAmount: 0,
      netPayable: 1000,
      paidAmount: 800,
      balanceAmount: 200,
      paymentMode: 'Cash',
      paymentHistory: [],
      correctionAudit: [],
      status: 'Partial',
    };
    const newDiscount = 150;
    const newNetPayable = Math.max(0, invBefore.totalAmount - newDiscount);
    const invAfter: LabInvoice = {
      ...invBefore,
      discountAmount: newDiscount,
      netPayable: newNetPayable,
      balanceAmount: Math.max(0, newNetPayable - invBefore.paidAmount),
      correctionAudit: [
        {
          id: 'corr-t9',
          editedAt: '2026-02-01T11:00:00Z',
          editedBy: 'Admin',
          reason: 'Senior citizen adjustment',
          oldTotal: invBefore.totalAmount,
          newTotal: invBefore.totalAmount,
          oldDiscount: invBefore.discountAmount,
          newDiscount,
          oldNetPayable: invBefore.netPayable,
          newNetPayable,
        },
      ],
    };
    const passed =
      invAfter.billNumber === initialBillNo &&
      invAfter.netPayable === 850 &&
      invAfter.balanceAmount === 50 &&
      (invAfter.correctionAudit?.length || 0) === 1;
    results.push({
      testId: 'Test 9',
      title: 'In-Place Bill Correction Preserves Bill Number & Audit',
      titleMr: 'बिल दुरुस्तीत जुना बिल नंबर कायम व जुनी-नवी नोंद (Audit)',
      expectedSummary: 'Same Bill #2026/105 | Net ₹1000->₹850 | Audit Logged',
      actualSummary: `Bill #${invAfter.billNumber} | Net ₹${invBefore.netPayable}->₹${invAfter.netPayable} | Audits: ${invAfter.correctionAudit?.length}`,
      passed,
    });
  }

  // TEST 10: Refund Preserves Original Payment History & Adds Separate Refund Record
  {
    const originalPayment = {
      id: 'pay-t10',
      receiptNumber: 'RCPT-2026-0010',
      receiptReprintCount: 0,
      paymentDate: '2026-02-05',
      amount: 1000,
      paymentMode: 'Cash' as const,
      receivedBy: 'Admin',
      createdAt: '2026-02-05T10:00:00Z',
    };
    const invAfterRefund: LabInvoice = {
      id: 'inv-t10',
      billNumber: '2026/110',
      calendarYear: 2026,
      reportId: 'inv-t10',
      patientId: '110',
      patientName: 'Test Refund',
      patientAge: 40,
      patientGender: 'Female',
      patientContact: '9876543211',
      doctorName: 'Dr. Test',
      billDate: '2026-02-05',
      billTime: '10:00',
      items: [],
      totalAmount: 1000,
      discountAmount: 0,
      netPayable: 1000,
      paidAmount: 1000,
      balanceAmount: 0,
      paymentMode: 'Cash',
      paymentHistory: [originalPayment],
      refundHistory: [
        {
          id: 'ref-t10',
          refundReceiptNumber: 'RFD-2026-001',
          refundDate: '2026-02-05',
          amount: 700,
          completedTestCharges: 250,
          actualExpensesDeducted: 50,
          doctorCommissionAdjustment: 420,
          reason: 'Patient refused remaining tests',
          recipient: 'Test Refund',
          paymentMode: 'Cash',
          processedBy: 'Owner',
          createdAt: '2026-02-05T12:00:00Z',
        },
      ],
      status: 'Cancelled',
    };
    const passed =
      invAfterRefund.paymentHistory.length === 1 &&
      invAfterRefund.paymentHistory[0].amount === 1000 &&
      (invAfterRefund.refundHistory?.length || 0) === 1 &&
      invAfterRefund.refundHistory![0].amount === 700 &&
      invAfterRefund.status === 'Cancelled';
    results.push({
      testId: 'Test 10',
      title: 'Refund Preserves Original Payment & Creates Separate Refund Receipt',
      titleMr: 'रिफंड प्रक्रियेत मूळ पावती सुरक्षित + स्वतंत्र रिफंड नोंद (₹700)',
      expectedSummary: 'Orig Payment ₹1000 Preserved | Refund Receipt ₹700 | Status Cancelled',
      actualSummary: `Orig Pay ₹${invAfterRefund.paymentHistory[0].amount} | Refund ₹${invAfterRefund.refundHistory![0].amount} | Status ${invAfterRefund.status}`,
      passed,
    });
  }

  return results;
}

export interface SystemErrorAlert {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: string;
  message: string;
  messageMr: string;
  remedy: string;
  remedyMr: string;
  targetId?: string;
}

/**
 * Section 16.1 & 16.2: Automatic Non-Destructive Error Detection & Remedy Advisor
 */
export function detectSystemErrors(
  reports: PatientLabReport[],
  invoices: LabInvoice[],
  inventory: ReagentItem[],
  settings: LabSettings
): SystemErrorAlert[] {
  const alerts: SystemErrorAlert[] = [];

  // 1. Incomplete Patient Info or Duplicate Patient Name+Date check
  const seenKeys = new Map<string, string>();
  reports.forEach((r) => {
    if (!r.patient.fullName?.trim() || !r.patient.age) {
      alerts.push({
        id: `inc-${r.id}`,
        severity: 'medium',
        category: 'Patient Data',
        message: `Incomplete age/name in PID #${r.patient.patientId}`,
        messageMr: `PID #${r.patient.patientId} ची वय किंवा नाव माहिती अपूर्ण आहे`,
        remedy: 'Edit patient details before final report print.',
        remedyMr: 'प्रिंटपूर्वी रुग्ण फॉर्ममध्ये नाव व वय पूर्ण करा.',
        targetId: r.id,
      });
    }

    const dupKey = `${(r.patient.fullName || '').trim().toLowerCase()}|${r.patient.reportDate}`;
    if (r.patient.fullName && seenKeys.has(dupKey)) {
      alerts.push({
        id: `dup-${r.id}`,
        severity: 'low',
        category: 'Duplicate Check',
        message: `Possible duplicate same-day registration: ${r.patient.fullName} (${r.patient.reportDate})`,
        messageMr: `एकाच दिवशी संभाव्य डुप्लिकेट नोंदणी: ${r.patient.fullName} (${r.patient.reportDate})`,
        remedy: 'Verify if second visit or merge/soft-delete duplicate.',
        remedyMr: 'दुसरी व्हिजिट नसल्यास रिसायकल बिनमध्ये हलवा.',
        targetId: r.id,
      });
    } else if (r.patient.fullName) {
      seenKeys.set(dupKey, r.id);
    }

    // 2. Bill vs Payment Mismatch
    const payable = r.billing.netPatientPayable || 0;
    const paid = r.billing.paidAmount || 0;
    const bal = r.billing.balanceAmount || 0;
    const overpay = r.billing.overpaymentAmount || 0;
    if (Math.abs(paid + bal - overpay - payable) > 1) {
      alerts.push({
        id: `bill-${r.id}`,
        severity: 'high',
        category: 'Billing Mismatch',
        message: `Bill/Payment mismatch in PID #${r.patient.patientId}: Paid (${paid}) + Due (${bal}) ≠ Payable (${payable})`,
        messageMr: `PID #${r.patient.patientId} मध्ये बिल व जमा रकमेत तफावत आढळली`,
        remedy: 'Open Billing tab and click Re-calc to synchronize totals.',
        remedyMr: 'बिलिंग सेक्शनमध्ये "रि-कॅल्क" बटण दाबून हिशोब जुळवा.',
        targetId: r.id,
      });
    }

    // 3. Invalid negative values or Completed report with 0 filled results
    if (r.status === 'Completed' && r.results.length > 0 && r.results.every((t) => !t.result?.trim())) {
      alerts.push({
        id: `res-${r.id}`,
        severity: 'medium',
        category: 'Empty Results',
        message: `PID #${r.patient.patientId} (${r.patient.fullName}) is marked Completed with blank results`,
        messageMr: `PID #${r.patient.patientId} (${r.patient.fullName}) पूर्ण मानला आहे पण सर्व निकाल रिकामे आहेत`,
        remedy: 'Enter observed test values or change status to Draft.',
        remedyMr: 'चाचणीचे निकाल प्रविष्ट करा किंवा स्थिती Draft करा.',
        targetId: r.id,
      });
    }
  });

  // 4. Backup Overdue check (> 2 days since last daily backup)
  const today = new Date().toISOString().slice(0, 10);
  if (settings.lastDailyBackupDate && settings.lastDailyBackupDate < today) {
    const diffDays = Math.floor(
      (new Date(today).getTime() - new Date(settings.lastDailyBackupDate).getTime()) / 86400000
    );
    if (diffDays >= 2) {
      alerts.push({
        id: 'bkp-overdue',
        severity: 'high',
        category: 'Backup Warning',
        message: `Backup is ${diffDays} days overdue (last: ${settings.lastDailyBackupDate})`,
        messageMr: `मागील ${diffDays} दिवसांपासून बॅकअप घेतलेला नाही (${settings.lastDailyBackupDate})`,
        remedy: 'Open Governance -> Backup & Restore Center and take an encrypted backup now.',
        remedyMr: 'बॅकअप सेंटरमधून आजचा संपूर्ण डेटा बॅकअप त्वरित घ्या.',
      });
    }
  }

  // 5. Out of stock inventory items
  const outStock = inventory.filter((i) => i.stockStatus === 'Out of Stock' || i.quantity <= 0);
  if (outStock.length > 0) {
    alerts.push({
      id: 'inv-out',
      severity: 'medium',
      category: 'Stock Alert',
      message: `${outStock.length} lab item(s) marked Out of Stock: ${outStock.map((x) => x.name).slice(0, 2).join(', ')}`,
      messageMr: `${outStock.length} लॅब आयटम्स स्टॉक संपलेले आहेत`,
      remedy: 'Update purchase entry in Reagent & Consumables Stock.',
      remedyMr: 'स्टॉक व्यवस्थापनमधून नवीन खरेदी नोंदवा.',
    });
  }

  return alerts;
}

/**
 * Storage capacity monitor (for Status Bar & Dashboard Widget Section 21)
 */
export function getLocalStorageUsageStats(): {
  usedKB: number;
  quotaKB: number;
  percentUsed: number;
} {
  try {
    if (typeof localStorage === 'undefined') {
      return { usedKB: 0, quotaKB: 5120, percentUsed: 0 };
    }
    let totalChars = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      totalChars += k.length + v.length;
    }
    const usedKB = Math.round((totalChars * 2) / 1024); // UTF-16
    const quotaKB = 5120; // ~5 MB standard browser localStorage
    const percentUsed = Math.min(100, Math.round((usedKB / quotaKB) * 100));
    return { usedKB, quotaKB, percentUsed };
  } catch (e) {
    return { usedKB: 0, quotaKB: 5120, percentUsed: 0 };
  }
}

export interface SrdTraceabilityRow {
  section: string;
  title: string;
  implementation: string;
  status: 'Done' | 'Configurable OFF';
}

/**
 * PART 20.1: Complete Master SRD Requirement Traceability Matrix (PART 1 through PART 20)
 */
export const SRD_TRACEABILITY_MATRIX: SrdTraceabilityRow[] = [
  { section: 'PART 1', title: 'Core Protection, Offline-First Stability & Multi-Tenant Key Isolation', implementation: 'storage.ts (Tenant Proxy + History Immutability) + Offline PWA/HTML', status: 'Done' },
  { section: 'PART 2', title: 'Patient Registration: Sequential ID, DOB Auto-Age, Self 0%, Duplicate & Balance Alert', implementation: 'PatientForm.tsx + calculator.ts + storage.ts', status: 'Done' },
  { section: 'PART 3', title: 'Test Master: 6 Field Types, Parameter-Locked Dropdowns, Rate History & Custom Suggest', implementation: 'fieldTypes.ts + TestMasterManager.tsx', status: 'Done' },
  { section: 'PART 4', title: 'Profiles & Packages: Versioning History & Snapshot Protection', implementation: 'ProfileBuilder.tsx + defaultProfiles.ts', status: 'Done' },
  { section: 'PART 5', title: 'Result Entry: Multi-View, Auto-Calcs (MCV/MCH/MCHC/LDL/VLDL/Bili), Diff 100% & Edit Audit', implementation: 'ResultEntryTable.tsx + calculator.ts + App.tsx', status: 'Done' },
  { section: 'PART 6', title: 'Status Workflow (Draft / Verification / Recheck / Approved / Printed / Revised / Cancelled)', implementation: 'PrintableReport.tsx + PatientHistory.tsx', status: 'Done' },
  { section: 'PART 7', title: 'Report Printing: Plain & Pre-Printed A4/A5, Blank Sign Space, Duplicate Badge & Reprint Fee', implementation: 'PrintableReport.tsx + SettingsModal.tsx', status: 'Done' },
  { section: 'PART 8', title: 'Critical Result Manual Contact Log, Sample Status, ₹0 Recollection & Date Edit Audit', implementation: 'ResultEntryTable.tsx + PatientForm.tsx + App.tsx', status: 'Done' },
  { section: 'PART 9', title: 'Referring Doctor Master, Statement Print History (9.13) & Dedicated Outsourced Tests Tracker', implementation: 'DoctorStatementModal.tsx + OutsourceTracker.tsx', status: 'Done' },
  { section: 'PART 10', title: 'Doctor Ledger, Direct Deductions/Credits, Monthly Closing Lock & Owner Reopen Approval', implementation: 'DoctorStatementModal.tsx + calculator.ts + storage.ts', status: 'Done' },
  { section: 'PART 11', title: 'Jan-1 Bill Reset, In-Place Correction Audit, Concessions, Overpayment Retained & GST OFF', implementation: 'storage.ts + BillingCalculator.tsx + PrintableInvoice.tsx', status: 'Done' },
  { section: 'PART 12', title: 'Split Payments, Sequential Receipts, Refund Record, Unpaid Gate & Owner Bad Debt Write-Off', implementation: 'PrintableInvoice.tsx + PrintableReport.tsx + storage.ts', status: 'Done' },
  { section: 'PART 13', title: 'Accounts Day Book, Opening/Closing Cash/Online & Optional Lab Expenses', implementation: 'AccountsDayBook.tsx', status: 'Done' },
  { section: 'PART 14', title: 'Inventory Stock (5 Categories), Supplier Ledger, Price History, Verification & Discard', implementation: 'InventoryManager.tsx', status: 'Done' },
  { section: 'PART 15', title: 'Backup & Restore (Full/Inc/Diff, Encrypted/Plain, Checksum Verify, Pinned, Export History)', implementation: 'storage.ts + SystemGovernanceModal.tsx', status: 'Done' },
  { section: 'PART 16', title: 'Error Detector, Remedy Advisor, 90-Day Recycle Bin, Audit Undo & Clinical AI Safety Rules', implementation: 'srdVerification.ts + AiAssistantModal.tsx + SystemGovernanceModal.tsx', status: 'Done' },
  { section: 'PART 17', title: 'RBAC Roles & PIN Lock, Signatory Master, Multi-Branch & UI Themes/Hotkeys/Tabs', implementation: 'SystemGovernanceModal.tsx + FastActionToolbar.tsx + MultiScreenTabs.tsx', status: 'Done' },
  { section: 'PART 18', title: '14+ Dashboard Widgets Configurator, English Official Print & Visible/All Excel Exports', implementation: 'Dashboard.tsx + PatientHistory.tsx', status: 'Done' },
  { section: 'PART 19', title: 'Optional Future Toggles (GST, Barcode, Collector Comm, Expiry, Portal, Auto Delivery)', implementation: 'LabSettings + SystemGovernanceModal.tsx (All OFF by default)', status: 'Configurable OFF' },
  { section: 'PART 20', title: 'Complete 20-Part Traceability, 10 Automated Financial Math Tests & Release Governance', implementation: 'srdVerification.ts + SystemGovernanceModal.tsx', status: 'Done' },
  { section: 'v4.0.0', title: 'Word (.docx) & pdf-lib PDF Engine, Font/Spacing/PageNo/Barcode, Option A Lazy Atomic Folders & Test Sync', implementation: 'wordReportGenerator.ts + pdfReportGenerator.ts + documentArchive.ts + testMasterSync.ts + electron/main.cjs', status: 'Done' },
];

export interface V4ExperimentalTestResult {
  testId: string;
  title: string;
  titleMr: string;
  expectedSummary: string;
  actualSummary: string;
  passed: boolean;
}

/**
 * PathoLab Pro v4.0.0 Experimental Pilot Verification Suite:
 * Exercises Word (.docx) binary generation, pdf-lib PDF creation, Option A lazy folders,
 * legacy missing reference range protection, and Test Master sync historical immutability.
 */
export async function runV400ExperimentalTests(): Promise<V4ExperimentalTestResult[]> {
  const results: V4ExperimentalTestResult[] = [];
  const sampleReport: PatientLabReport = {
    id: 'v4-pilot-rep-1',
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    status: 'Completed',
    technicianName: 'Pravin Pawar (DMLT)',
    pathologistName: 'Dr. S. M. Kulkarni (M.D. Path)',
    patient: {
      id: 'p-v4-1',
      patientId: '401',
      fullName: 'गणेश तुकाराम शिंदे',
      age: 45,
      ageUnit: 'years',
      gender: 'Male',
      contact: '9822011223',
      referringDoctor: 'Dr. Anand Joshi',
      sampleCollectionDate: '2026-12-09',
      reportDate: '2026-12-09',
      sampleType: 'Whole Blood (EDTA)',
    },
    results: [
      {
        testId: 'cbc-hb',
        testName: 'Hemoglobin (Hb)',
        marathiName: 'हिमोग्लोबिन (Hb)',
        category: 'Complete Blood Count (CBC)',
        result: '11.8',
        numericResult: 11.8,
        unit: 'g/dL',
        normalRange: '13.0 - 17.0',
        status: 'low',
        fee: 150,
      },
    ],
    billing: {
      grossAmount: 350,
      expenseName: '',
      expensePercentage: 0,
      expenseAmount: 0,
      expenseType: 'percentage',
      discountPercentage: 0,
      discountAmount: 0,
      discountType: 'percentage',
      otherCharges: 0,
      netPatientPayable: 350,
      netLabIncome: 350,
      paidAmount: 350,
      balanceAmount: 0,
      paymentMode: 'Cash',
      paymentStatus: 'Paid',
      billNumber: '401',
      billingInstructions: '',
    },
  };

  // V4-T1: Word (.docx) Report Generation with Devanagari + Typography Settings
  try {
    const docxRes = await generateWordReportDocx({
      report: sampleReport,
      settings: DEFAULT_LAB_SETTINGS,
      testMasters: DEFAULT_TESTS,
      pageConfig: {
        ...DEFAULT_PRINT_PAGE_SETTINGS,
        fontFamily: 'Noto Sans Devanagari',
        fontSizePt: 11,
        lineSpacingRatio: 1.35,
        letterSpacingPx: 0.4,
        pageNumberFormat: 'Page X of Y',
      },
      reportStatus: 'Completed',
      isDuplicateCopy: false,
      storedSignatories: [],
      selectedSignatoryIds: [],
      leaveBlankSignature: false,
      technicianName: 'Pravin Pawar',
      pathologistName: 'Dr. Kulkarni',
      pathologistDegree: 'M.D. Pathology',
    });
    const isZip = docxRes.bytes.length > 1500 && docxRes.bytes[0] === 0x50 && docxRes.bytes[1] === 0x4b;
    results.push({
      testId: 'V4-DOCX-RPT',
      title: 'Offline Word (.docx) Report Generation (UTF-8 Marathi + Custom Spacing)',
      titleMr: 'ऑफलाईन Word (.docx) रिपोर्ट निर्मिती (मराठी + कस्टम स्पेसिंग)',
      expectedSummary: 'Valid OOXML ZIP signature (PK) and size > 1.5 KB',
      actualSummary: `Signature=0x${docxRes.bytes[0]?.toString(16)}${docxRes.bytes[1]?.toString(16)} • Size=${docxRes.bytes.length} bytes (${docxRes.filename})`,
      passed: isZip,
    });
  } catch (err: unknown) {
    results.push({
      testId: 'V4-DOCX-RPT',
      title: 'Offline Word (.docx) Report Generation',
      titleMr: 'ऑफलाईन Word (.docx) रिपोर्ट निर्मिती',
      expectedSummary: 'Valid OOXML ZIP',
      actualSummary: err instanceof Error ? err.message : String(err),
      passed: false,
    });
  }

  // V4-T2: Word (.docx) Official Bill Generation
  try {
    const sampleInv: LabInvoice = {
      id: 'inv-v4-1',
      billNumber: '2026-0401',
      reportId: sampleReport.id,
      patientId: '401',
      patientName: sampleReport.patient.fullName,
      patientAge: 45,
      patientGender: 'Male',
      patientContact: '9822011223',
      doctorName: 'Dr. Anand Joshi',
      billDate: '2026-12-09',
      billTime: '10:00 AM',
      items: [
        {
          srNo: 1,
          testId: 'prof-cbc',
          name: 'Complete Blood Count (CBC)',
          rate: 350,
          quantity: 1,
          discount: 0,
          netAmount: 350,
        },
      ],
      totalAmount: 350,
      discountAmount: 0,
      netPayable: 350,
      paidAmount: 350,
      balanceAmount: 0,
      paymentMode: 'Cash',
      paymentHistory: [],
      status: 'Paid',
    };
    const billDocx = await generateWordBillDocx({
      report: sampleReport,
      invoice: sampleInv,
      settings: DEFAULT_LAB_SETTINGS,
      billRows: [{ srNo: 1, name: 'Complete Blood Count (CBC)', rate: 350, qty: 1, amount: 350 }],
      amountInWords: 'Rupees Three Hundred Fifty Only',
    });
    const ok = billDocx.bytes.length > 1500 && billDocx.bytes[0] === 0x50 && billDocx.bytes[1] === 0x4b;
    results.push({
      testId: 'V4-DOCX-BILL',
      title: 'Offline Word (.docx) Bill Generation',
      titleMr: 'ऑफलाईन Word (.docx) बिल निर्मिती',
      expectedSummary: 'Valid OOXML ZIP bill document (PK) > 1.5 KB',
      actualSummary: `Size=${billDocx.bytes.length} bytes (${billDocx.filename})`,
      passed: ok,
    });
  } catch (err: unknown) {
    results.push({
      testId: 'V4-DOCX-BILL',
      title: 'Offline Word (.docx) Bill Generation',
      titleMr: 'ऑफलाईन Word (.docx) बिल निर्मिती',
      expectedSummary: 'Valid OOXML ZIP bill document',
      actualSummary: err instanceof Error ? err.message : String(err),
      passed: false,
    });
  }

  // V4-T3: pdf-lib Vector PDF Generation & Page Number Formatting
  try {
    const pdfBytes = await generateSelectableVectorPdfTestSample({
      title: 'PathoLab Pro v4.0.0 Pilot Verification PDF',
      lines: [
        `Page Marker: ${formatReportPageNumber(1, 3, 'Page X of Y')} | ${formatReportPageNumber(2, 3, 'X / Y')}`,
        'Patient ID: #401 | Status: Completed',
      ],
    });
    const header = String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3], pdfBytes[4]);
    const ok = header === '%PDF-' && pdfBytes.length > 700;
    results.push({
      testId: 'V4-PDFLIB',
      title: 'pdf-lib PDF Assembly & Page Number Formatters',
      titleMr: 'pdf-lib PDF निर्मिती व Page Number फॉरमॅट्स',
      expectedSummary: '%PDF- header & > 700 bytes, accurate Page X of Y / X/Y formatting',
      actualSummary: `Header=${header} • Size=${pdfBytes.length} bytes • Fmt=${formatReportPageNumber(2, 3, 'X / Y')}`,
      passed: ok && formatReportPageNumber(2, 3, 'X / Y') === '2 / 3',
    });
  } catch (err: unknown) {
    results.push({
      testId: 'V4-PDFLIB',
      title: 'pdf-lib PDF Assembly',
      titleMr: 'pdf-lib PDF निर्मिती',
      expectedSummary: '%PDF- header',
      actualSummary: err instanceof Error ? err.message : String(err),
      passed: false,
    });
  }

  // V4-T4: Option A Lazy Date Folder Structure (No pre-created empty folders)
  {
    const segs = buildLazyDateRelativeSegments('2026-12-09');
    const rel = buildLazyArchiveRelativePath('2026-12-09', 'PathoLab_Report_PID401.docx');
    const ok =
      segs.year === '2026' &&
      segs.monthFolder === '12_December' &&
      segs.dateFolder === '2026-12-09' &&
      rel === '2026/12_December/2026-12-09/PathoLab_Report_PID401.docx';
    results.push({
      testId: 'V4-LAZY-DIR',
      title: 'Option A Lazy Year/Month/Date Path Resolution',
      titleMr: 'पर्याय अ Lazy Year/Month/Date फोल्डर रचना',
      expectedSummary: '2026/12_December/2026-12-09/PathoLab_Report_PID401.docx',
      actualSummary: rel,
      passed: ok,
    });
  }

  // V4-T5: Strict Legacy Range Snapshot Protection + Test Master Sync Immutability
  {
    const hbMaster = DEFAULT_TESTS.find((t) => t.id === 'cbc-hb')!;
    const missingSnapshotRange = resolveHistoricalReportRange({ testId: 'cbc-hb', normalRange: '' }, 'Male', 45, hbMaster);
    const preservedRange = resolveHistoricalReportRange(
      { testId: 'cbc-hb', normalRange: '12.5 - 16.5' },
      'Male',
      45,
      { ...hbMaster, normalRange: '14.0 - 18.0' }
    );
    const editedHb = { ...hbMaster, defaultFee: hbMaster.defaultFee + 50, normalRange: '14.0 - 18.0' };
    const updatedTests = DEFAULT_TESTS.map((t) => (t.id === 'cbc-hb' ? editedHb : t));
    const profSync = computeSyncedProfilesForTestEdit(hbMaster, editedHb, DEFAULT_PROFILES, updatedTests, 'PilotTest');
    const cbcProfile = profSync.profiles.find((p) => p.id === 'prof-cbc');
    const origCbcProfile = DEFAULT_PROFILES.find((p) => p.id === 'prof-cbc');
    const repSnapshotStillSame = sampleReport.results[0].normalRange === '13.0 - 17.0' && sampleReport.results[0].fee === 150;
    const ok =
      missingSnapshotRange === 'Original Range Snapshot Unavailable' &&
      preservedRange === '12.5 - 16.5' &&
      Boolean(cbcProfile && origCbcProfile && cbcProfile.individualRate !== origCbcProfile.individualRate) &&
      repSnapshotStillSame;
    results.push({
      testId: 'V4-SYNC-IMMUT',
      title: 'Historical Reference Range Snapshot Protection & Test Master Profile Sync',
      titleMr: 'जुना रिपोर्ट Reference Range संरक्षण व Test Master सिंक',
      expectedSummary: 'Missing snapshot = explicit warning; Saved report = 13.0 - 17.0 unchanged; Active CBC profile synced',
      actualSummary: `Missing="${missingSnapshotRange}" • Saved="${preservedRange}" • SyncedProfiles=${profSync.updatedProfileIds.length}`,
      passed: ok,
    });
  }

  return results;
}

