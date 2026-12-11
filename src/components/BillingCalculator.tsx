import React, { useMemo, useState } from 'react';
import {
  BillingDetails,
  DoctorProfile,
  PatientDetails,
  TestResultValue,
} from '../types/pathology';
import {
  calculateDoctorCommissionBase,
  computeBilling,
  formatINR,
} from '../utils/calculator';
import { getDisplayTestName } from '../utils/testDisplay';
import {
  Calculator,
  Receipt,
  Edit3,
  Tag,
  Zap,
  FileText,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  ShieldCheck,
} from 'lucide-react';

interface BillingCalculatorProps {
  billing: BillingDetails;
  setBilling: React.Dispatch<React.SetStateAction<BillingDetails>>;
  grossCalculated: number;
  totalTestCostCalculated?: number;
  outsourceCostCalculated?: number;
  results?: TestResultValue[];
  patient?: PatientDetails;
  doctorProfile?: DoctorProfile;
  onUpdateResult?: (index: number, updated: Partial<TestResultValue>) => void;
  language: 'mr' | 'en';
  useShortTestNames?: boolean;
}

export const BillingCalculator: React.FC<BillingCalculatorProps> = ({
  billing,
  setBilling,
  grossCalculated,
  totalTestCostCalculated = 0,
  outsourceCostCalculated,
  results = [],
  patient,
  doctorProfile,
  language,
  useShortTestNames = true,
}) => {
  const isMr = language === 'mr';
  const [showAdvancedDrawer, setShowAdvancedDrawer] = useState(
    Boolean(
      billing.paymentMode === 'Split Payment' ||
        (billing.concessionAmount && billing.concessionAmount > 0) ||
        (billing.overpaymentAmount && billing.overpaymentAmount > 0) ||
        (billing.doctorCollectedAmount && billing.doctorCollectedAmount > 0) ||
        (billing.directDeduction && billing.directDeduction > 0) ||
        (billing.directCredit && billing.directCredit > 0)
    )
  );

  // Identify CBC sub-tests
  const cbcIndices: number[] = [];
  const nonCbcIndices: number[] = [];

  results.forEach((r, idx) => {
    const isCbc =
      r.category === 'Complete Blood Count (CBC)' ||
      r.testId.startsWith('cbc-') ||
      r.testName.toLowerCase().includes('cbc');
    if (isCbc) {
      cbcIndices.push(idx);
    } else {
      nonCbcIndices.push(idx);
    }
  });

  const hasCbcPanel = cbcIndices.length > 1; // Full CBC profile punch
  const isSingleCbc = cbcIndices.length === 1; // Explicit individual CBC test

  // CBC package fee: defaults to 350
  const defaultCbcPackageFee = 350;
  const effectiveCbcFee =
    billing.cbcPackageFee !== undefined
      ? billing.cbcPackageFee
      : defaultCbcPackageFee;

  const nonCbcGross = nonCbcIndices.reduce(
    (sum, i) => sum + (results[i].fee || 0),
    0
  );

  // When CBC panel is present, CBC is consolidated as 1 single package amount (₹350)
  const effectiveGross = hasCbcPanel
    ? effectiveCbcFee + nonCbcGross
    : grossCalculated;

  const effectiveOutsourceCost = useMemo(() => {
    if (outsourceCostCalculated !== undefined) return outsourceCostCalculated;
    return results.reduce((sum, r) => {
      if (!r.isOutsourced) return sum;
      return sum + Math.max(0, Number(r.externalLabCharge ?? r.cost ?? 0));
    }, 0);
  }, [outsourceCostCalculated, results]);

  // Update calculation immediately when values change
  const updateField = (changes: Partial<BillingDetails>) => {
    setBilling((prev) => {
      const merged = { ...prev, ...changes };
      return computeBilling(
        merged,
        effectiveGross,
        totalTestCostCalculated,
        effectiveOutsourceCost
      );
    });
  };

  // Re-sync with calculated gross fees and costs
  const handleRecalculateGross = () => {
    setBilling((prev) =>
      computeBilling(
        prev,
        effectiveGross,
        totalTestCostCalculated,
        effectiveOutsourceCost
      )
    );
  };

  const doctorCommPreview = useMemo(
    () =>
      calculateDoctorCommissionBase(
        {
          id: 'preview-report',
          createdAt: '',
          updatedAt: '',
          patient: patient || {
            id: 'preview',
            patientId: '1',
            isSelfPatient: true,
            fullName: '',
            age: '',
            ageUnit: 'years',
            gender: 'Male',
            contact: '',
            referringDoctor: 'Self',
            sampleCollectionDate: '',
            reportDate: '',
            sampleType: 'Whole Blood (EDTA)',
          },
          results,
          billing: {
            ...billing,
            totalTestCost: totalTestCostCalculated,
            outsourceCost: effectiveOutsourceCost,
          },
          technicianName: '',
          pathologistName: '',
          status: 'Draft',
        },
        doctorProfile,
        { excludeUncollected: false }
      ),
    [
      patient,
      results,
      billing,
      totalTestCostCalculated,
      effectiveOutsourceCost,
      doctorProfile,
    ]
  );

  const cbcCost =
    cbcIndices.reduce(
      (sum, i) => sum + (results[i].isOutsourced ? 0 : results[i].cost || 0),
      0
    ) || 50;

  // Split Payment helpers (11.2)
  const splitRows = billing.splitPayments || [
    {
      mode: 'Cash' as const,
      amount: Math.floor(billing.netPatientPayable / 2),
    },
    {
      mode: 'Google Pay' as const,
      amount: Math.ceil(billing.netPatientPayable / 2),
    },
  ];

  const handleUpdateSplitRows = (
    rows: NonNullable<BillingDetails['splitPayments']>
  ) => {
    const sumPaid = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    updateField({
      paymentMode: 'Split Payment',
      splitPayments: rows,
      paidAmount: sumPaid,
    });
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#D4DEE6] p-4 sm:p-5 space-y-4 text-base text-[#263746]">
      {/* Top Header & Quick Financial Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E9EEF2]">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="p-2 bg-[#E6F4F1] text-[#0F766E] rounded-xl border border-[#0F766E]/25">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-extrabold text-[#17324D] text-lg sm:text-xl leading-tight">
              {isMr
                ? 'बिलिंग आणि अकाउंट (Billing & Accounts)'
                : 'Billing & Accounts'}
            </h2>
            <p className="text-sm text-[#4B5563] font-medium">
              {isMr
                ? 'सवलत, जमा रक्कम आणि निव्वळ नफा झटपट हिशोब'
                : 'Fast charges, discounts, payments & profit summary'}
            </p>
          </div>
        </div>

        {/* High Contrast Financial Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-sm sm:text-base text-[#263746]">
            <span className="text-[#4B5563] font-semibold mr-1.5">
              {isMr ? 'एकूण:' : 'Gross:'}
            </span>
            <strong className="font-mono font-extrabold text-[#17324D]">
              {formatINR(billing.grossAmount)}
            </strong>
          </div>

          {totalTestCostCalculated > 0 && (
            <div
              className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#92400E]/30 text-sm sm:text-base text-[#92400E]"
              title={
                isMr
                  ? 'टेस्ट रिएजंट खर्च एकूण बिलातून आपोआप वजा होतो'
                  : 'Reagent cost auto-deducted'
              }
            >
              <span className="font-semibold mr-1.5">
                {isMr ? 'खर्च:' : 'Cost:'}
              </span>
              <strong className="font-mono font-extrabold">
                -₹{totalTestCostCalculated}
              </strong>
            </div>
          )}

          {billing.discountAmount > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-[#EFF6FF] border border-[#1D4ED8]/30 text-sm sm:text-base text-[#1D4ED8]">
              <span className="font-semibold mr-1.5">
                {isMr ? 'सवलत:' : 'Discount:'}
              </span>
              <strong className="font-mono font-extrabold">
                -₹{billing.discountAmount}
              </strong>
            </div>
          )}

          {(billing.concessionAmount || 0) > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-purple-100 border border-purple-400 text-sm sm:text-base text-purple-950">
              <span className="font-semibold mr-1.5">
                {isMr ? 'माफ/सुट:' : 'Waived:'}
              </span>
              <strong className="font-mono font-extrabold">
                -₹{billing.concessionAmount}
              </strong>
            </div>
          )}

          <div className="px-3.5 py-1.5 rounded-xl bg-[#DCFCE7] border border-[#166534]/40 text-sm sm:text-base text-[#166534] font-bold shadow-2xs">
            <span className="mr-1.5">
              {isMr ? 'रुग्ण देय:' : 'Payable:'}
            </span>
            <span className="font-mono font-black text-base sm:text-lg">
              {formatINR(billing.netPatientPayable)}
            </span>
          </div>

          <div
            className="px-3.5 py-1.5 rounded-xl bg-[#EFF6FF] border border-[#1D4ED8]/35 text-sm sm:text-base text-[#1D4ED8] font-bold"
            title={
              isMr
                ? 'सर्व कपातीनंतरचा Net Commission Base'
                : 'Net Commission Base after all pre-percentage deductions'
            }
          >
            <span className="mr-1.5">
              {isMr ? 'कमिशन बेस:' : 'Comm. Base:'}
            </span>
            <span className="font-mono font-black text-base sm:text-lg">
              {formatINR(doctorCommPreview.commissionBase)}
            </span>
          </div>

          <div
            className="px-3.5 py-1.5 rounded-xl bg-[#E6F4F1] border border-[#0F766E]/40 text-sm sm:text-base text-[#0F766E] font-bold"
            title={
              isMr
                ? 'सर्व खर्च वजा जाता लॅबचा निव्वळ हिस्सा'
                : 'Net lab share after all deductions & doctor share'
            }
          >
            <span className="mr-1.5">
              {isMr ? 'लॅब हिस्सा:' : 'Lab Share:'}
            </span>
            <span className="font-mono font-black text-base sm:text-lg">
              {formatINR(doctorCommPreview.labShare)}
            </span>
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={handleRecalculateGross}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold transition cursor-pointer shadow-xs shrink-0"
            title={
              isMr ? 'चाचण्यांनुसार बिल पुन्हा मोजा' : 'Recalculate from tests'
            }
          >
            <Zap className="w-4 h-4 text-teal-100" />
            <span>{isMr ? 'रि-कॅल्क (Re-calc)' : 'Re-calc'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowAdvancedDrawer((prev) => !prev)}
            className={`min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold border transition cursor-pointer shrink-0 ${
              showAdvancedDrawer
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                : 'bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#263746] border-[#CBD5E1]'
            }`}
            title={
              isMr
                ? 'स्प्लिट पेमेंट, स्टाफ सवलत, ओव्हरपेमेंट व डॉक्टर समायोजन'
                : 'Split payment, concession, overpayment & doctor adjustments'
            }
          >
            <span>
              {isMr ? 'स्प्लिट / विशेष सवलत' : 'Split / Concession'}
            </span>
            {showAdvancedDrawer ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Row 1: Charges, Expense & Discount */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 p-3.5 bg-[#F8FAFC] rounded-xl border border-[#D4DEE6]">
        {/* 1. Gross Amount */}
        <div className="xl:col-span-3 flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[15px] font-bold text-[#263746] flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[#0F766E]" />
              <span>{isMr ? '१. एकूण शुल्क:' : '1. Gross:'}</span>
            </label>
            <span
              className="text-sm text-[#4B5563] font-mono font-semibold"
              title={isMr ? 'चाचण्यांनुसार बेरीज' : 'Calculated sum'}
            >
              ({isMr ? 'मूळ' : 'Base'} ₹{effectiveGross})
            </span>
          </div>
          <div className="relative flex items-center">
            <span className="absolute left-3 text-base font-bold text-[#4B5563]">
              ₹
            </span>
            <input
              type="number"
              min="0"
              value={billing.grossAmount}
              onChange={(e) =>
                updateField({ grossAmount: parseFloat(e.target.value) || 0 })
              }
              className="w-full min-h-[42px] pl-7 pr-3 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base sm:text-lg font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              title={
                isMr
                  ? 'एकूण शुल्क (बदलण्यासाठी व्हॅल्यू टाईप करा)'
                  : 'Gross fee'
              }
            />
          </div>
        </div>

        {/* CBC Profile Package (if present) */}
        {(hasCbcPanel || isSingleCbc) && (
          <div className="xl:col-span-2 flex flex-col justify-center gap-1.5 bg-[#FEE2E2]/45 p-3 rounded-xl border border-[#B91C1C]/30">
            {hasCbcPanel ? (
              <>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[15px] font-bold text-[#B91C1C]">
                    🩸 {isMr ? 'सीबीसी पॅकेज:' : 'CBC Pack:'}
                  </span>
                  <span className="text-sm text-[#92400E] font-bold font-mono">
                    ({isMr ? 'खर्च' : 'cost'} ₹{cbcCost})
                  </span>
                </div>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-base font-bold text-[#B91C1C]">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={effectiveCbcFee}
                    onChange={(e) =>
                      updateField({
                        cbcPackageFee: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[42px] pl-7 pr-3 py-1.5 bg-white border border-[#B91C1C]/40 rounded-xl text-base font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                    title={isMr ? 'सीबीसी पॅकेज शुल्क' : 'CBC package fee'}
                  />
                </div>
              </>
            ) : (
              <div className="text-base text-[#92400E] font-bold">
                🩸{' '}
                {getDisplayTestName(
                  results[cbcIndices[0]].testId,
                  results[cbcIndices[0]].testName,
                  useShortTestNames
                )}
                : <span className="font-mono font-black">₹{results[cbcIndices[0]].fee}</span>
              </div>
            )}
          </div>
        )}

        {/* 2. Expense / Deduction */}
        <div
          className={`${
            hasCbcPanel || isSingleCbc ? 'xl:col-span-4' : 'xl:col-span-6'
          } flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]`}
        >
          <label className="text-[15px] font-bold text-[#92400E] flex items-center gap-1.5">
            <Edit3 className="w-4 h-4 text-[#92400E]" />
            <span>
              {isMr ? '२. प्रक्रिया खर्च / कपात:' : '2. Expense / Deduction:'}
            </span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={billing.expenseName}
              onChange={(e) => updateField({ expenseName: e.target.value })}
              placeholder={isMr ? 'उदा. कमिशन / खर्च' : 'Expense Name'}
              className="flex-1 min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base font-medium text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
            />
            <div className="relative w-28 sm:w-32 shrink-0 flex items-center">
              <span className="absolute left-3 text-base font-bold text-[#92400E]">
                ₹
              </span>
              <input
                type="number"
                min="0"
                value={billing.expenseAmount}
                onChange={(e) =>
                  updateField({
                    expenseAmount: parseFloat(e.target.value) || 0,
                    expenseType: 'fixed',
                  })
                }
                placeholder="0"
                className="w-full min-h-[42px] pl-7 pr-2.5 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>
        </div>

        {/* 3. Patient Discount */}
        <div className="xl:col-span-3 flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]">
          <label className="text-[15px] font-bold text-[#1D4ED8] flex items-center gap-1.5">
            <Tag className="w-4 h-4 text-[#1D4ED8]" />
            <span>
              {isMr ? '३. रुग्ण सवलत (Discount):' : '3. Discount:'}
            </span>
          </label>
          <div className="flex items-center gap-2">
            <select
              value={billing.discountType || 'fixed'}
              onChange={(e) =>
                updateField({
                  discountType: e.target.value as 'fixed' | 'percentage',
                })
              }
              className="w-16 shrink-0 min-h-[40px] px-2.5 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746] cursor-pointer"
            >
              <option value="fixed">₹</option>
              <option value="percentage">%</option>
            </select>
            <input
              type="number"
              min="0"
              value={
                billing.discountType === 'percentage'
                  ? billing.discountPercentage
                  : billing.discountAmount
              }
              onChange={(e) => {
                const v = parseFloat(e.target.value) || 0;
                if (billing.discountType === 'percentage') {
                  updateField({
                    discountPercentage: v,
                    discountType: 'percentage',
                    discountTimestamp: new Date().toISOString(),
                  });
                } else {
                  updateField({
                    discountAmount: v,
                    discountType: 'fixed',
                    discountTimestamp: new Date().toISOString(),
                  });
                }
              }}
              placeholder="0"
              className="w-24 sm:w-28 min-h-[40px] px-3 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              title={
                isMr
                  ? 'सवलत (कोणतीही कठोर मर्यादा नाही)'
                  : 'Discount (no rigid cap)'
              }
            />
          </div>
        </div>
      </div>

      {/* Row 2: Payment Details, Due, Mode & Remarks */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 p-3.5 bg-[#F8FAFC] rounded-xl border border-[#D4DEE6]">
        {/* Paid Amount */}
        <div className="xl:col-span-4 flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]">
          <div className="flex items-center justify-between">
            <label className="text-[15px] font-bold text-[#263746]">
              {isMr ? 'जमा रक्कम (Paid):' : 'Paid Amount:'}
            </label>
            {(billing.overpaymentAmount || 0) > 0 ? (
              <span className="text-sm font-bold text-purple-900 bg-purple-100 px-2 py-0.5 rounded-lg">
                {isMr ? 'जादा:' : 'Extra:'} ₹{billing.overpaymentAmount}
              </span>
            ) : (
              <span
                className={`text-sm font-bold px-2 py-0.5 rounded-lg border ${
                  billing.balanceAmount > 0
                    ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#B91C1C]/30'
                    : 'bg-[#DCFCE7] text-[#166534] border-[#166534]/30'
                }`}
              >
                {isMr ? 'बाकी:' : 'Due:'} ₹{billing.balanceAmount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <span className="absolute left-3 text-base font-bold text-[#4B5563]">
                ₹
              </span>
              <input
                type="number"
                min="0"
                value={billing.paidAmount}
                onChange={(e) =>
                  updateField({ paidAmount: parseFloat(e.target.value) || 0 })
                }
                className="w-full min-h-[42px] pl-7 pr-3 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base sm:text-lg font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => updateField({ paidAmount: billing.netPatientPayable })}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm sm:text-base transition cursor-pointer shrink-0"
            >
              {isMr ? 'पूर्ण जमा' : 'Full'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() =>
                updateField({ paidAmount: 0, paymentMode: 'Due / Pending' })
              }
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] font-bold text-sm sm:text-base transition cursor-pointer shrink-0"
            >
              {isMr ? 'उधारी' : 'Due'}
            </button>
          </div>
        </div>

        {/* Payment Mode */}
        <div className="xl:col-span-4 flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[15px] font-bold text-[#263746]">
              {isMr ? 'पेमेंट पद्धत (Mode):' : 'Payment Mode:'}
            </label>
            <span
              className={`px-2.5 py-0.5 rounded-lg font-bold text-sm border shrink-0 ${
                billing.paymentStatus === 'Paid'
                  ? 'bg-[#DCFCE7] text-[#166534] border-[#166534]/40'
                  : billing.paymentStatus === 'Partial'
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#92400E]/40'
                  : 'bg-[#FEE2E2] text-[#B91C1C] border-[#B91C1C]/40'
              }`}
            >
              {billing.paymentStatus === 'Paid'
                ? isMr
                  ? '✓ पूर्ण जमा'
                  : '✓ Paid'
                : billing.paymentStatus === 'Partial'
                ? isMr
                  ? '⚠ अंशतः जमा'
                  : '⚠ Partial'
                : isMr
                ? '✕ बाकी'
                : '✕ Unpaid'}
            </span>
          </div>
          <select
            value={billing.paymentMode}
            onChange={(e) => {
              const mode = e.target.value as BillingDetails['paymentMode'];
              if (mode === 'Split Payment') {
                setShowAdvancedDrawer(true);
                if (!billing.splitPayments || billing.splitPayments.length === 0) {
                  handleUpdateSplitRows([
                    {
                      mode: 'Cash',
                      amount: Math.floor(billing.netPatientPayable / 2),
                    },
                    {
                      mode: 'Google Pay',
                      amount: Math.ceil(billing.netPatientPayable / 2),
                    },
                  ]);
                  return;
                }
              }
              updateField({ paymentMode: mode });
            }}
            className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746] focus:bg-white focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer"
          >
            <option value="Cash">{isMr ? 'रोख (Cash)' : 'Cash'}</option>
            <option value="Google Pay">Google Pay</option>
            <option value="PhonePe">PhonePe</option>
            <option value="Paytm">Paytm</option>
            <option value="UPI ID / QR">
              {isMr ? 'UPI ID / UPI QR' : 'UPI ID / QR'}
            </option>
            <option value="Split Payment">
              {isMr ? 'स्प्लिट पेमेंट (Cash + UPI)' : 'Split Payment (Mixed)'}
            </option>
            <option value="Due / Pending">
              {isMr ? 'उधारी / बाकी (Due)' : 'Due / Pending'}
            </option>
          </select>
        </div>

        {/* Billing Note */}
        <div className="xl:col-span-4 flex flex-col gap-1.5 bg-white p-3 rounded-xl border border-[#CBD5E1]">
          <label className="text-[15px] font-bold text-[#263746] flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-[#4B5563]" />
            <span>
              {isMr ? 'बिल शेरा / टीप (Note):' : 'Billing Note / Remarks:'}
            </span>
          </label>
          <input
            type="text"
            value={billing.billingInstructions}
            onChange={(e) =>
              updateField({ billingInstructions: e.target.value })
            }
            placeholder={
              isMr
                ? "उदा. 'सवलत कारण', 'बाकी वसुली टीप'..."
                : 'e.g. Discount reason, follow-up note...'
            }
            className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] placeholder:text-[#64748B] focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>
      </div>

      {/* Live Financial Breakdown & Doctor Share Strip */}
      <div className="p-3.5 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="px-2.5 py-1 bg-white rounded-lg border border-[#CBD5E1] text-[#17324D] font-bold">
            {isMr ? 'मूळ बिल:' : 'Bill:'} ₹{doctorCommPreview.gross}
          </span>
          {doctorCommPreview.discount > 0 && (
            <span className="px-2.5 py-1 bg-[#EFF6FF] rounded-lg border border-[#1D4ED8]/30 text-[#1D4ED8] font-bold">
              - {isMr ? 'सवलत:' : 'Disc:'} ₹{doctorCommPreview.discount}
            </span>
          )}
          {doctorCommPreview.concession > 0 && (
            <span className="px-2.5 py-1 bg-purple-100 rounded-lg border border-purple-300 text-purple-900 font-bold">
              - {isMr ? 'माफ:' : 'Waived:'} ₹{doctorCommPreview.concession}
            </span>
          )}
          {doctorCommPreview.extraExpense > 0 && (
            <span className="px-2.5 py-1 bg-[#FEF3C7] rounded-lg border border-[#92400E]/30 text-[#92400E] font-bold">
              - {billing.expenseName || (isMr ? 'खर्च' : 'Extra Exp')}: ₹
              {doctorCommPreview.extraExpense}
            </span>
          )}
          {doctorCommPreview.directCost > 0 && (
            <span className="px-2.5 py-1 bg-[#FEF3C7] rounded-lg border border-[#92400E]/30 text-[#92400E] font-bold">
              - {isMr ? 'टेस्ट खर्च:' : 'Test Cost:'} ₹
              {doctorCommPreview.directCost}
            </span>
          )}
          {doctorCommPreview.otherDirectExpenses > 0 && (
            <span className="px-2.5 py-1 bg-[#FEF3C7] rounded-lg border border-[#92400E]/30 text-[#92400E] font-bold">
              - {isMr ? 'इतर थेट खर्च:' : 'Other Direct:'} ₹
              {doctorCommPreview.otherDirectExpenses}
            </span>
          )}
          {doctorCommPreview.outsourceCost > 0 && (
            <span className="px-2.5 py-1 bg-violet-100 rounded-lg border border-violet-300 text-violet-900 font-bold">
              - {isMr ? 'आउटसोर्स खर्च:' : 'Outsource:'} ₹
              {doctorCommPreview.outsourceCost}
            </span>
          )}
          <span className="px-3 py-1 bg-[#17324D] text-white rounded-lg font-black">
            = {isMr ? 'कमिशन बेस:' : 'Net Comm. Base:'} ₹
            {doctorCommPreview.isSelf
              ? Math.max(
                  0,
                  doctorCommPreview.gross -
                    doctorCommPreview.discount -
                    doctorCommPreview.concession -
                    doctorCommPreview.extraExpense -
                    doctorCommPreview.directCost -
                    doctorCommPreview.otherDirectExpenses -
                    doctorCommPreview.outsourceCost
                )
              : doctorCommPreview.commissionBase}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div className="bg-white px-3 py-2 rounded-xl border border-[#CBD5E1] flex items-center justify-between">
            <span className="text-sm font-bold text-[#4B5563]">
              {doctorCommPreview.isSelf
                ? isMr
                  ? 'डॉक्टर हिस्सा (Self 0%):'
                  : 'Doctor Share (Self 0%):'
                : isMr
                ? `डॉक्टर हिस्सा (${doctorCommPreview.commissionPercentage}%):`
                : `Doctor Share (${doctorCommPreview.commissionPercentage}%):`}
            </span>
            <strong className="font-mono text-base font-black text-[#1D4ED8]">
              ₹{doctorCommPreview.commissionAmount}
            </strong>
          </div>
          <div className="bg-white px-3 py-2 rounded-xl border border-[#CBD5E1] flex items-center justify-between">
            <span className="text-sm font-bold text-[#4B5563]">
              {isMr
                ? `लॅब हिस्सा (${doctorCommPreview.labPercentage}%):`
                : `Lab Share (${doctorCommPreview.labPercentage}%):`}
            </span>
            <strong className="font-mono text-base font-black text-[#0F766E]">
              ₹{doctorCommPreview.labShare}
            </strong>
          </div>
          <div className="bg-white px-3 py-2 rounded-xl border border-[#CBD5E1] flex items-center justify-between">
            <span className="text-sm font-bold text-[#4B5563]">
              {isMr ? 'जमा / शिल्लक बाकी:' : 'Paid / Outstanding:'}
            </span>
            <strong className="font-mono text-sm sm:text-base font-black text-[#263746]">
              ₹{billing.paidAmount} /{' '}
              <span
                className={
                  billing.balanceAmount > 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#166534]'
                }
              >
                ₹{billing.balanceAmount}
              </span>
            </strong>
          </div>
        </div>
      </div>

      {/* Overpayment Warning Banner */}
      {(billing.overpaymentAmount || 0) > 0 && (
        <div className="p-3.5 bg-purple-50 border-2 border-purple-400 rounded-xl flex flex-wrap items-center justify-between gap-3 text-base text-purple-950">
          <div className="font-bold">
            💡{' '}
            {isMr
              ? `सूचना: रुग्णाने ₹${billing.overpaymentAmount} जादा जमा केले आहेत (Overpayment):`
              : `Notice: Patient overpaid by ₹${billing.overpaymentAmount}:`}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer font-bold">
              <input
                type="radio"
                name="overpayAction"
                checked={(billing.overpaymentAction || 'Refund') === 'Refund'}
                onChange={() => updateField({ overpaymentAction: 'Refund' })}
              />
              <span>
                {isMr ? 'रुग्णाला परत द्या (Refund)' : 'Refund to Patient'}
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-bold text-[#166534]">
              <input
                type="radio"
                name="overpayAction"
                checked={billing.overpaymentAction === 'Retained Extra'}
                onChange={() =>
                  updateField({ overpaymentAction: 'Retained Extra' })
                }
              />
              <span>
                {isMr
                  ? 'लॅब खात्यात जमा ठेवा (0% कमिशन)'
                  : 'Retain in Lab Account (0% Comm)'}
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Collapsible Advanced Drawer */}
      {showAdvancedDrawer && (
        <div className="p-4 bg-[#EFF6FF]/60 border border-[#1D4ED8]/30 rounded-xl space-y-4 animate-in fade-in">
          {/* 1. Split Payment Builder */}
          <div className="bg-white p-3.5 rounded-xl border border-[#CBD5E1] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-base text-[#17324D]">
                💳{' '}
                {isMr
                  ? 'स्प्लिट पेमेंट विभागणी (उदा. ₹500 रोख + ₹500 Google Pay)'
                  : 'Split Payment Breakdown (11.2)'}
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() =>
                  handleUpdateSplitRows([
                    ...splitRows,
                    { mode: 'PhonePe', amount: 0 },
                  ])
                }
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isMr ? '+ पद्धत जोडा' : '+ Add Split'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {splitRows.map((sp, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 bg-[#F8FAFC] p-2 rounded-xl border border-[#CBD5E1]"
                >
                  <select
                    value={sp.mode}
                    onChange={(e) => {
                      const next = [...splitRows];
                      next[i] = { ...next[i], mode: e.target.value as any };
                      handleUpdateSplitRows(next);
                    }}
                    className="min-h-[42px] px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-base font-semibold text-[#263746]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Google Pay">Google Pay</option>
                    <option value="PhonePe">PhonePe</option>
                    <option value="Paytm">Paytm</option>
                    <option value="UPI ID">UPI ID</option>
                    <option value="UPI QR">UPI QR</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={sp.amount}
                    onChange={(e) => {
                      const next = [...splitRows];
                      next[i] = {
                        ...next[i],
                        amount: parseFloat(e.target.value) || 0,
                      };
                      handleUpdateSplitRows(next);
                    }}
                    className="w-24 min-h-[42px] px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-base font-mono font-bold text-[#263746]"
                    placeholder="₹"
                  />
                  <input
                    type="text"
                    value={sp.reference || ''}
                    onChange={(e) => {
                      const next = [...splitRows];
                      next[i] = { ...next[i], reference: e.target.value };
                      handleUpdateSplitRows(next);
                    }}
                    className="flex-1 min-h-[42px] px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-base text-[#263746]"
                    placeholder="Txn Ref"
                  />
                  {splitRows.length > 1 && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() =>
                        handleUpdateSplitRows(
                          splitRows.filter((_, idx) => idx !== i)
                        )
                      }
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center text-[#B91C1C] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 2. Discount Reason & Staff/Dr Concession */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-[#CBD5E1] space-y-2">
              <div className="font-bold text-base text-[#17324D]">
                🏷️{' '}
                {isMr
                  ? 'सवलत प्रकार व कारण (Discount Audit 10.5)'
                  : 'Discount Type & Reason (10.5)'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={billing.discountReasonType || 'Owner / Staff Discretion'}
                  onChange={(e) =>
                    updateField({ discountReasonType: e.target.value as any })
                  }
                  className="min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                >
                  <option value="Owner / Staff Discretion">
                    Owner / Staff Discretion
                  </option>
                  <option value="Doctor Request">Doctor Request</option>
                  <option value="Selected Patient / Package">
                    Selected Patient / Package
                  </option>
                </select>
                <input
                  type="text"
                  value={billing.discountReason || ''}
                  onChange={(e) =>
                    updateField({ discountReason: e.target.value })
                  }
                  placeholder={
                    isMr ? 'सवलतीचे कारण (ऐच्छिक)...' : 'Reason (Optional)'
                  }
                  className="min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-[#CBD5E1] space-y-2">
              <div className="font-bold text-base text-[#17324D] flex items-center justify-between">
                <span>
                  🎁{' '}
                  {isMr
                    ? 'स्टाफ / डॉक्टर सवलत (Concession 10.6)'
                    : 'Staff / Doctor Concession (10.6)'}
                </span>
                <span className="text-sm bg-purple-100 text-purple-950 px-2 py-0.5 rounded-lg font-bold">
                  0% Doc Comm
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  value={billing.concessionAmount || ''}
                  onChange={(e) =>
                    updateField({
                      concessionAmount: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder={isMr ? 'माफ ₹' : 'Waived ₹'}
                  className="min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746]"
                />
                <select
                  value={billing.concessionBeneficiary || 'None'}
                  onChange={(e) =>
                    updateField({
                      concessionBeneficiary: e.target.value as any,
                    })
                  }
                  className="min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                >
                  <option value="None">Beneficiary...</option>
                  <option value="Staff">Staff</option>
                  <option value="Doctor">Doctor</option>
                  <option value="Special Patient">Special Patient</option>
                </select>
                <input
                  type="text"
                  value={billing.concessionReason || ''}
                  onChange={(e) =>
                    updateField({ concessionReason: e.target.value })
                  }
                  placeholder={isMr ? 'सवलत कारण' : 'Reason'}
                  className="min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
            </div>
          </div>

          {/* 3. Doctor Financial Adjustments */}
          <div className="bg-white p-3.5 rounded-xl border border-[#CBD5E1] space-y-2.5">
            <div className="font-bold text-base text-[#17324D] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1D4ED8]" />
              <span>
                {isMr
                  ? 'डॉक्टर लेजर विशेष नोंदी (थेट कपात / क्रेडिट / डॉक्टरांनी घेतलेली रक्कम)'
                  : 'Doctor Financial Adjustments (Direct Deduction / Credit / Collected)'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[15px] font-bold text-[#92400E] block">
                  {isMr ? 'इतर थेट खर्च (₹):' : 'Other Direct Exp (₹):'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={billing.otherDirectExpenses || ''}
                  onChange={(e) =>
                    updateField({
                      otherDirectExpenses: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="₹0"
                  className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#92400E]/35 rounded-xl text-base font-mono font-bold text-[#263746]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[15px] font-bold text-[#263746] block">
                  {isMr ? 'डॉक्टरांनी घेतले:' : 'Dr Collected:'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={billing.doctorCollectedAmount || ''}
                  onChange={(e) =>
                    updateField({
                      doctorCollectedAmount: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="₹0"
                  className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[15px] font-bold text-[#B91C1C] block">
                  {isMr ? 'थेट कपात:' : 'Direct Deduction:'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={billing.directDeduction || ''}
                  onChange={(e) =>
                    updateField({
                      directDeduction: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="₹0"
                  className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#B91C1C]/35 rounded-xl text-base font-mono font-bold text-[#263746]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[15px] font-bold text-[#166534] block">
                  {isMr ? 'थेट क्रेडिट:' : 'Direct Credit:'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={billing.directCredit || ''}
                  onChange={(e) =>
                    updateField({
                      directCredit: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="₹0"
                  className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#166534]/35 rounded-xl text-base font-mono font-bold text-[#263746]"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
