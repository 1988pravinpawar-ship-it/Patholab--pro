import React, { useMemo, useState } from 'react';
import { handleFormKeyboardNav } from '../utils/keyboardNav';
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
import { localizeExpenseName } from '../utils/englishText';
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
  Eye,
  EyeOff,
} from 'lucide-react';
import { WorkspaceCardControls } from './WorkspaceCardControls';
import {
  getCardStyleFromLayout,
  type WorkspaceCardConfig,
  type WorkspaceCardId,
  type WorkspaceCardsLayoutMap,
} from '../utils/workspaceCardLayout';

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
  compactLayout?: boolean;
  gstRate?: number;
  layoutEditMode?: boolean;
  cardsLayout?: WorkspaceCardsLayoutMap;
  onAdjustCard?: (cardId: WorkspaceCardId, patch: Partial<WorkspaceCardConfig>) => void;
  onMoveCardOrder?: (cardId: WorkspaceCardId, direction: 'up' | 'down') => void;
  onToggleCardEditMode?: () => void;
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
  compactLayout = false,
  gstRate = 0,
  layoutEditMode = false,
  cardsLayout,
  onAdjustCard,
  onMoveCardOrder,
  onToggleCardEditMode,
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
  const [showDoctorLabPercent, setShowDoctorLabPercent] = useState(false);
  const [showCbcDetailCard, setShowCbcDetailCard] = useState(false);

  // Identify CBC sub-tests
  const cbcIndices: number[] = [];
  const nonCbcIndices: number[] = [];

  results.forEach((r, idx) => {
    const isCbc =
      !r.sourcePackageId &&
      r.testId !== 'cbc-esr' &&
      (r.category === 'Complete Blood Count (CBC)' ||
        r.testId.startsWith('cbc-') ||
        r.testName.toLowerCase().includes('cbc'));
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
        effectiveOutsourceCost,
        gstRate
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
        effectiveOutsourceCost,
        gstRate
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
    <div
      onKeyDown={handleFormKeyboardNav}
      style={{
        ...getCardStyleFromLayout(cardsLayout?.billingPayment),
        order: cardsLayout?.billingPayment?.order ?? 3,
      }}
      className={`bg-[#EBF4F2] rounded-2xl shadow-sm border-2 ${layoutEditMode ? 'border-amber-500 border-dashed ring-2 ring-amber-200/70' : 'border-[#5D8E88]'} text-base text-[#152230] ${
        compactLayout ? 'p-2.5 space-y-2' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      {/* Top Header & Quick Financial Ribbon */}
      <div
        className={`flex flex-wrap items-center justify-between bg-[#D8EAE6] border-2 border-[#6C9E98] rounded-xl ${
          compactLayout ? 'px-2.5 py-1.5 gap-2' : 'px-3.5 py-2.5 gap-3'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className={`${compactLayout ? 'p-1.5' : 'p-2'} bg-white text-[#0F766E] rounded-lg border-2 border-[#0F766E]/40 shadow-2xs shrink-0`}>
            <Calculator className={compactLayout ? 'w-4 h-4' : 'w-5 h-5'} />
          </div>
          <div className="min-w-0">
            <h2 className={`font-black text-[#152230] leading-tight truncate ${compactLayout ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'}`}>
              {compactLayout
                ? isMr
                  ? 'बिलिंग आणि पेमेंट'
                  : 'Billing & Payment'
                : isMr
                  ? 'बिलिंग आणि अकाउंट (Billing & Accounts)'
                  : 'Billing & Accounts'}
            </h2>
            {!compactLayout && (
              <p className="text-xs sm:text-sm text-[#334155] font-semibold">
                {isMr
                  ? 'सवलत, जमा रक्कम आणि निव्वळ नफा झटपट हिशोब'
                  : 'Fast charges, discounts, payments & profit summary'}
              </p>
            )}
          </div>
          <WorkspaceCardControls
            cardId="billingPayment"
            config={cardsLayout?.billingPayment}
            editMode={layoutEditMode}
            language={language}
            allowMoveColumn={true}
            allowReorder={true}
            onAdjust={onAdjustCard}
            onMoveOrder={onMoveCardOrder}
            onToggleEditMode={onToggleCardEditMode}
          />
        </div>

        {/* High Contrast Financial Summary Boxes */}
        <div className={`flex flex-wrap items-center ${compactLayout ? 'gap-1.5' : 'gap-2'}`}>
          <div className={`${compactLayout ? 'px-2.5 py-1 text-xs rounded-lg' : 'px-3 py-1.5 text-sm rounded-xl'} bg-white border-2 border-[#64748B] text-[#152230] font-bold`}>
            <span className="text-[#475569] mr-1">
              {isMr ? 'एकूण:' : 'Gross:'}
            </span>
            <strong className="font-mono font-black text-[#152230] tabular-nums">
              {formatINR(billing.grossAmount)}
            </strong>
          </div>

          {!compactLayout && totalTestCostCalculated > 0 && (
            <div
              className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] border-2 border-[#B45309]/60 text-sm text-[#78350F] font-bold"
              title={
                isMr
                  ? 'टेस्ट रिएजंट खर्च एकूण बिलातून आपोआप वजा होतो'
                  : 'Reagent cost auto-deducted'
              }
            >
              <span className="mr-1">
                {isMr ? 'खर्च:' : 'Cost:'}
              </span>
              <strong className="font-mono font-black">
                -₹{totalTestCostCalculated}
              </strong>
            </div>
          )}

          {billing.discountAmount > 0 && (
            <div className={`${compactLayout ? 'px-2.5 py-1 text-xs rounded-lg' : 'px-3 py-1.5 text-sm rounded-xl'} bg-[#EFF6FF] border-2 border-[#1D4ED8]/60 text-[#1E3A8A] font-bold`}>
              <span className="mr-1">
                {isMr ? 'सवलत:' : 'Disc:'}
              </span>
              <strong className="font-mono font-black tabular-nums">
                -₹{billing.discountAmount}
              </strong>
            </div>
          )}

          {(billing.concessionAmount || 0) > 0 && (
            <div className={`${compactLayout ? 'px-2.5 py-1 text-xs rounded-lg' : 'px-3 py-1.5 text-sm rounded-xl'} bg-purple-100 border-2 border-purple-500 text-purple-950 font-bold`}>
              <span className="mr-1">
                {isMr ? 'माफ:' : 'Waived:'}
              </span>
              <strong className="font-mono font-black tabular-nums">
                -₹{billing.concessionAmount}
              </strong>
            </div>
          )}

          <div className={`${compactLayout ? 'px-3 py-1 text-xs rounded-lg' : 'px-3.5 py-1.5 text-sm sm:text-base rounded-xl'} bg-[#DCFCE7] border-2 border-[#15803D] text-[#14532D] font-extrabold shadow-2xs`}>
            <span className="mr-1">
              {isMr ? 'देय:' : 'Payable:'}
            </span>
            <span className={`font-mono font-black tabular-nums ${compactLayout ? 'text-sm' : 'text-base sm:text-lg'}`}>
              {formatINR(billing.netPatientPayable)}
            </span>
          </div>

          <div
            className={`${compactLayout ? 'px-2.5 py-1 text-xs rounded-lg' : 'px-3 py-1.5 text-sm rounded-xl'} font-extrabold border-2 tabular-nums ${
              billing.balanceAmount > 0
                ? 'bg-[#FEE2E2] border-[#B91C1C] text-[#7F1D1D]'
                : 'bg-white border-[#15803D] text-[#14532D]'
            }`}
          >
            <span className="mr-1">{isMr ? 'बाकी:' : 'Due:'}</span>
            <span className="font-mono font-black">{formatINR(billing.balanceAmount)}</span>
          </div>

          {!compactLayout && (
            <div
              className="px-3 py-1.5 rounded-xl bg-[#EFF6FF] border-2 border-[#1D4ED8]/60 text-sm text-[#1E3A8A] font-bold"
              title={
                isMr
                  ? 'सर्व कपातीनंतरचा Net Commission Base'
                  : 'Net Commission Base after all pre-percentage deductions'
              }
            >
              <span className="mr-1">
                {isMr ? 'कमिशन बेस:' : 'Comm. Base:'}
              </span>
              <span className="font-mono font-black text-base">
                {formatINR(doctorCommPreview.commissionBase)}
              </span>
            </div>
          )}

          {showDoctorLabPercent && (
            <div
              className={`${compactLayout ? 'px-2.5 py-1 text-xs rounded-lg' : 'px-3.5 py-1.5 text-sm rounded-xl'} bg-[#E6F4F1] border-2 border-[#0F766E] text-[#0F524C] font-bold`}
              title={
                isMr
                  ? 'सर्व खर्च वजा जाता लॅबचा निव्वळ हिस्सा'
                  : 'Net lab share after all deductions & doctor share'
              }
            >
              <span className="mr-1">
                {isMr ? 'लॅब:' : 'Lab:'}
              </span>
              <span className={`font-mono font-black tabular-nums ${compactLayout ? 'text-xs sm:text-sm' : 'text-base'}`}>
                {formatINR(doctorCommPreview.labShare)}
              </span>
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowDoctorLabPercent((prev) => !prev)}
            className={`pl-btn-tactile ${compactLayout ? 'min-h-[32px] px-2.5 py-1 text-xs rounded-lg gap-1' : 'min-h-[38px] px-3 py-1.5 text-sm rounded-xl gap-1.5'} flex items-center font-extrabold border cursor-pointer shrink-0 ${
              showDoctorLabPercent
                ? 'bg-[#17324D] text-white border-[#0F2235]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              isMr
                ? 'डॉक्टर व लॅब टक्केवारी पहा / लपवा'
                : 'Show or hide Doctor & Lab percentages'
            }
          >
            {showDoctorLabPercent ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showDoctorLabPercent ? (isMr ? 'डॉ./लॅब % लपवा' : 'Hide Dr/Lab %') : isMr ? 'डॉ./लॅब %' : 'Dr/Lab %'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={handleRecalculateGross}
            className={`pl-btn-tactile ${compactLayout ? 'min-h-[32px] px-2.5 py-1 text-xs rounded-lg gap-1' : 'min-h-[38px] px-3.5 py-1.5 text-sm rounded-xl gap-1.5'} flex items-center bg-[#0F766E] hover:bg-[#0D625B] text-white border border-[#0A4F49] font-extrabold cursor-pointer shrink-0`}
            title={
              isMr ? 'चाचण्यांनुसार बिल पुन्हा मोजा' : 'Recalculate from tests'
            }
          >
            <Zap className="w-3.5 h-3.5 text-teal-100" />
            <span>{compactLayout ? (isMr ? 'रि-कॅल्क' : 'Re-calc') : isMr ? 'रि-कॅल्क (Re-calc)' : 'Re-calc'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowAdvancedDrawer((prev) => !prev)}
            className={`pl-btn-tactile ${compactLayout ? 'min-h-[32px] px-2.5 py-1 text-xs rounded-lg gap-1' : 'min-h-[38px] px-3.5 py-1.5 text-sm rounded-xl gap-1.5'} flex items-center font-extrabold border cursor-pointer shrink-0 ${
              showAdvancedDrawer
                ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              isMr
                ? 'स्प्लिट पेमेंट, स्टाफ सवलत, ओव्हरपेमेंट व डॉक्टर समायोजन'
                : 'Split payment, concession, overpayment & doctor adjustments'
            }
          >
            <span>
              {compactLayout ? (isMr ? 'स्प्लिट / सूट' : 'Split / Disc') : isMr ? 'स्प्लिट / विशेष सवलत' : 'Split / Concession'}
            </span>
            {showAdvancedDrawer ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Row 1: Charges, Expense & Discount (3 clearly separated bordered cards) */}
      <div
        className={`grid grid-cols-1 ${
          compactLayout ? 'md:grid-cols-12 gap-2 p-2' : 'md:grid-cols-2 xl:grid-cols-12 gap-3 p-3'
        } bg-[#DFEFEA] rounded-xl border border-[#7BA8A2]`}
      >
        {/* 1. Gross Amount */}
        <div
          className={`${
            compactLayout
              ? (hasCbcPanel || isSingleCbc) && showCbcDetailCard
                ? 'md:col-span-3 p-2 gap-1.5 rounded-xl'
                : 'md:col-span-4 p-2 gap-1.5 rounded-xl'
              : 'xl:col-span-3 p-3 gap-2 rounded-xl'
          } flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}
        >
          <div className="flex items-center justify-between gap-1 flex-wrap">
            <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#263746] flex items-center gap-1`}>
              <Receipt className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>{compactLayout ? (isMr ? '१. एकूण:' : '1. Gross:') : isMr ? '१. एकूण शुल्क:' : '1. Gross:'}</span>
            </label>
            <div className="flex items-center gap-1">
              {(hasCbcPanel || isSingleCbc) && !showCbcDetailCard && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowCbcDetailCard(true)}
                  className="px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-300 text-[10px] font-bold text-[#B91C1C] transition cursor-pointer flex items-center gap-0.5"
                  title={isMr ? 'CBC शुल्क बदलण्यासाठी क्लिक करा' : 'Click to expand CBC fee'}
                >
                  <span>
                    CBC ₹{hasCbcPanel ? effectiveCbcFee : results[cbcIndices[0]]?.fee ?? 0}
                  </span>
                  <ChevronDown className="w-2.5 h-2.5" />
                </button>
              )}
              <span
                className={`${compactLayout ? 'text-[11px]' : 'text-sm'} text-[#4B5563] font-mono font-semibold tabular-nums`}
                title={isMr ? 'चाचण्यांनुसार बेरीज' : 'Calculated sum'}
              >
                (₹{effectiveGross})
              </span>
            </div>
          </div>
          <div className="relative flex items-center">
            <span className={`absolute left-2.5 font-bold text-[#4B5563] ${compactLayout ? 'text-xs' : 'text-base'}`}>
              ₹
            </span>
            <input
              type="number"
              min="0"
              value={billing.grossAmount}
              onChange={(e) =>
                updateField({ grossAmount: parseFloat(e.target.value) || 0 })
              }
              className={`w-full ${compactLayout ? 'min-h-[32px] pl-6 pr-2 py-0.5 text-sm rounded-lg' : 'min-h-[42px] pl-7 pr-3 py-1.5 text-base sm:text-lg rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
              title={
                isMr
                  ? 'एकूण शुल्क (बदलण्यासाठी व्हॅल्यू टाईप करा)'
                  : 'Gross fee'
              }
            />
          </div>
        </div>

        {/* CBC Profile Package (expanded on click) */}
        {(hasCbcPanel || isSingleCbc) && showCbcDetailCard && (
          <div className={`${compactLayout ? 'md:col-span-2 p-1.5 gap-1 rounded-lg' : 'xl:col-span-2 p-3 gap-1.5 rounded-xl'} flex flex-col justify-center bg-[#FEE2E2]/45 border border-[#B91C1C]/30`}>
            {hasCbcPanel ? (
              <>
                <div className="flex items-center justify-between gap-1">
                  <span className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#B91C1C]`}>
                    CBC:
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-[#92400E] font-bold font-mono">
                      ₹{cbcCost}
                    </span>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowCbcDetailCard(false)}
                      className="p-0.5 rounded hover:bg-rose-200/60 text-[#B91C1C] cursor-pointer"
                      title={isMr ? 'लहान करा' : 'Minimize CBC fee'}
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="relative flex items-center">
                  <span className={`absolute left-2 font-bold text-[#B91C1C] ${compactLayout ? 'text-xs' : 'text-base'}`}>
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
                    className={`w-full ${compactLayout ? 'min-h-[32px] pl-5 pr-1.5 py-0.5 text-sm rounded-lg' : 'min-h-[42px] pl-7 pr-3 py-1.5 text-base rounded-xl'} bg-white border border-[#B91C1C]/40 font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
                    title={isMr ? 'सीबीसी पॅकेज शुल्क' : 'CBC package fee'}
                  />
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-1">
                <div className={`${compactLayout ? 'text-xs' : 'text-base'} text-[#92400E] font-bold truncate`}>
                  {getDisplayTestName(
                    results[cbcIndices[0]].testId,
                    results[cbcIndices[0]].testName,
                    useShortTestNames
                  )}
                  : <span className="font-mono font-black">₹{results[cbcIndices[0]].fee}</span>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowCbcDetailCard(false)}
                  className="p-0.5 rounded hover:bg-rose-200/60 text-[#B91C1C] cursor-pointer shrink-0"
                  title={isMr ? 'लहान करा' : 'Minimize CBC fee'}
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. Expense / Deduction */}
        <div
          className={`${
            compactLayout
              ? (hasCbcPanel || isSingleCbc) && showCbcDetailCard
                ? 'md:col-span-4 p-2 gap-1.5 rounded-xl'
                : 'md:col-span-4 p-2 gap-1.5 rounded-xl'
              : (hasCbcPanel || isSingleCbc) && showCbcDetailCard
                ? 'xl:col-span-4 p-3 gap-2 rounded-xl'
                : 'xl:col-span-6 p-3 gap-2 rounded-xl'
          } flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}
        >
          <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#92400E] flex items-center gap-1`}>
            <Edit3 className="w-3.5 h-3.5 text-[#92400E]" />
            <span>
              {compactLayout ? (isMr ? '२. खर्च / कपात:' : '2. Expense:') : isMr ? '२. प्रक्रिया खर्च / कपात:' : '2. Expense / Deduction:'}
            </span>
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={localizeExpenseName(billing.expenseName, language)}
              onChange={(e) => updateField({ expenseName: e.target.value })}
              placeholder={isMr ? 'कमिशन / खर्च' : 'Expense'}
              className={`flex-1 min-w-0 ${compactLayout ? 'min-h-[32px] px-2 py-0.5 text-xs rounded-lg' : 'min-h-[42px] px-3 py-1.5 text-base rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] font-medium text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
            />
            <div className={`relative shrink-0 flex items-center ${compactLayout ? 'w-20' : 'w-28 sm:w-32'}`}>
              <span className={`absolute left-2 font-bold text-[#92400E] ${compactLayout ? 'text-xs' : 'text-base'}`}>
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
                className={`w-full ${compactLayout ? 'min-h-[32px] pl-5 pr-1.5 py-0.5 text-sm rounded-lg' : 'min-h-[42px] pl-7 pr-2.5 py-1.5 text-base rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
              />
            </div>
          </div>
        </div>

        {/* 3. Patient Discount */}
        <div
          className={`${
            compactLayout
              ? hasCbcPanel || isSingleCbc
                ? 'md:col-span-3 p-2 gap-1.5 rounded-xl'
                : 'md:col-span-4 p-2 gap-1.5 rounded-xl'
              : 'xl:col-span-3 p-3 gap-2 rounded-xl'
          } flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}
        >
          <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#1D4ED8] flex items-center gap-1`}>
            <Tag className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>
              {compactLayout ? (isMr ? '३. सवलत:' : '3. Discount:') : isMr ? '३. रुग्ण सवलत (Discount):' : '3. Discount:'}
            </span>
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={billing.discountType || 'fixed'}
              onChange={(e) =>
                updateField({
                  discountType: e.target.value as 'fixed' | 'percentage',
                })
              }
              className={`${compactLayout ? 'w-12 min-h-[32px] px-1.5 py-0.5 text-xs rounded-lg' : 'w-16 min-h-[40px] px-2.5 py-1.5 text-base rounded-xl'} shrink-0 bg-[#F8FAFC] border border-[#CBD5E1] font-bold text-[#263746] cursor-pointer`}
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
              className={`flex-1 min-w-0 ${compactLayout ? 'min-h-[32px] px-2 py-0.5 text-sm rounded-lg' : 'w-24 sm:w-28 min-h-[40px] px-3 py-1.5 text-base rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] font-bold font-mono text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
              title={
                isMr
                  ? 'सवलत (कोणतीही कठोर मर्यादा नाही)'
                  : 'Discount (no rigid cap)'
              }
            />
          </div>
        </div>
      </div>

      {/* Row 2: Payment Details, Due, Mode & Remarks (3 clearly separated bordered cards) */}
      <div
        className={`grid grid-cols-1 ${
          compactLayout ? 'md:grid-cols-12 gap-2 p-2' : 'md:grid-cols-2 xl:grid-cols-12 gap-3 p-3'
        } bg-[#DFEFEA] rounded-xl border border-[#7BA8A2]`}
      >
        {/* Paid Amount */}
        <div className={`${compactLayout ? 'md:col-span-4 p-2 gap-1.5 rounded-xl' : 'xl:col-span-4 p-3 gap-2 rounded-xl'} flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}>
          <div className="flex items-center justify-between gap-1">
            <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#263746]`}>
              {compactLayout ? (isMr ? 'जमा (Paid):' : 'Paid:') : isMr ? 'जमा रक्कम (Paid):' : 'Paid Amount:'}
            </label>
            {(billing.overpaymentAmount || 0) > 0 ? (
              <span className="text-[11px] font-bold text-purple-900 bg-purple-100 px-1.5 py-0.5 rounded tabular-nums">
                {isMr ? 'जादा:' : 'Extra:'} ₹{billing.overpaymentAmount}
              </span>
            ) : (
              <span
                className={`${compactLayout ? 'text-[11px] px-1.5 py-0.5' : 'text-sm px-2 py-0.5'} font-bold rounded-md border tabular-nums ${
                  billing.balanceAmount > 0
                    ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#B91C1C]/30'
                    : 'bg-[#DCFCE7] text-[#166534] border-[#166534]/30'
                }`}
              >
                {isMr ? 'बाकी:' : 'Due:'} ₹{billing.balanceAmount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <div className="relative flex-1 min-w-0 flex items-center">
              <span className={`absolute left-2 font-bold text-[#4B5563] ${compactLayout ? 'text-xs' : 'text-base'}`}>
                ₹
              </span>
              <input
                id="billing-paid-amount-input"
                type="number"
                min="0"
                value={billing.paidAmount}
                onChange={(e) =>
                  updateField({ paidAmount: parseFloat(e.target.value) || 0 })
                }
                className={`w-full ${compactLayout ? 'min-h-[32px] pl-5 pr-1.5 py-0.5 text-sm rounded-lg' : 'min-h-[40px] pl-7 pr-2.5 py-1.5 text-base sm:text-lg rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] font-bold font-mono tabular-nums text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
              />
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => updateField({ paidAmount: billing.netPatientPayable })}
              className={`pl-btn-tactile ${compactLayout ? 'min-h-[34px] px-2.5 py-0.5 text-xs rounded-lg' : 'min-h-[40px] px-3 py-1.5 text-xs sm:text-sm rounded-xl'} bg-[#0F766E] hover:bg-[#0D625B] text-white border border-[#0A4F49] font-extrabold cursor-pointer shrink-0 whitespace-nowrap`}
            >
              {compactLayout ? (isMr ? 'पूर्ण' : 'Full') : isMr ? 'पूर्ण जमा' : 'Full'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() =>
                updateField({ paidAmount: 0, paymentMode: 'Due / Pending' })
              }
              className={`pl-btn-tactile ${compactLayout ? 'min-h-[34px] px-2 py-0.5 text-xs rounded-lg' : 'min-h-[40px] px-2.5 py-1.5 text-xs sm:text-sm rounded-xl'} bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B] font-extrabold cursor-pointer shrink-0 whitespace-nowrap`}
            >
              {isMr ? 'उधारी' : 'Due'}
            </button>
          </div>
        </div>

        {/* Payment Mode */}
        <div className={`${compactLayout ? 'md:col-span-4 p-2 gap-1.5 rounded-xl' : 'xl:col-span-4 p-3 gap-2 rounded-xl'} flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}>
          <div className="flex items-center justify-between gap-1">
            <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#263746]`}>
              {compactLayout ? (isMr ? 'पद्धत (Mode):' : 'Mode:') : isMr ? 'पेमेंट पद्धत (Mode):' : 'Payment Mode:'}
            </label>
            <span
              className={`${compactLayout ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs sm:text-sm'} rounded-md font-bold border shrink-0 ${
                billing.paymentStatus === 'Paid'
                  ? 'bg-[#DCFCE7] text-[#166534] border-[#166534]/40'
                  : billing.paymentStatus === 'Partial'
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#92400E]/40'
                  : 'bg-[#FEE2E2] text-[#B91C1C] border-[#B91C1C]/40'
              }`}
            >
              {billing.paymentStatus === 'Paid'
                ? isMr
                  ? '✓ जमा'
                  : '✓ Paid'
                : billing.paymentStatus === 'Partial'
                ? isMr
                  ? '⚠ अंशतः'
                  : '⚠ Partial'
                : isMr
                ? '✕ बाकी'
                : '✕ Unpaid'}
            </span>
          </div>
          <div className="flex items-center gap-1">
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
              className={`flex-1 min-w-0 ${compactLayout ? 'min-h-[32px] px-1.5 py-0.5 text-xs rounded-lg' : 'min-h-[40px] px-2.5 py-1.5 text-sm sm:text-base rounded-xl'} bg-[#F8FAFC] border border-[#CBD5E1] font-bold text-[#263746] focus:bg-white focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer`}
            >
              <option value="Cash">{isMr ? 'रोख (Cash)' : 'Cash'}</option>
              <option value="Google Pay">Google Pay</option>
              <option value="PhonePe">PhonePe</option>
              <option value="Paytm">Paytm</option>
              <option value="UPI ID / QR">
                {isMr ? 'UPI ID / UPI QR' : 'UPI ID / QR'}
              </option>
              <option value="Split Payment">
                {isMr ? 'स्प्लिट (Cash + UPI)' : 'Split Payment (Mixed)'}
              </option>
              <option value="Due / Pending">
                {isMr ? 'उधारी / बाकी (Due)' : 'Due / Pending'}
              </option>
            </select>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => updateField({ paymentMode: 'Cash' })}
              className={`pl-btn-tactile ${compactLayout ? 'min-h-[34px] px-2.5 text-xs rounded-lg' : 'min-h-[40px] px-3 text-xs rounded-xl'} font-extrabold border cursor-pointer shrink-0 ${
                billing.paymentMode === 'Cash'
                  ? 'bg-[#17324D] text-white border-[#0F2235]'
                  : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
              }`}
              title="Cash"
            >
              Cash
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => updateField({ paymentMode: 'Google Pay' })}
              className={`pl-btn-tactile ${compactLayout ? 'min-h-[34px] px-2.5 text-xs rounded-lg' : 'min-h-[40px] px-3 text-xs rounded-xl'} font-extrabold border cursor-pointer shrink-0 ${
                billing.paymentMode === 'Google Pay' || billing.paymentMode === 'PhonePe'
                  ? 'bg-[#17324D] text-white border-[#0F2235]'
                  : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
              }`}
              title="Google Pay / UPI"
            >
              UPI
            </button>
          </div>
        </div>

        {/* Billing Note */}
        <div className={`${compactLayout ? 'md:col-span-4 p-2 gap-1.5 rounded-xl' : 'xl:col-span-4 p-3 gap-2 rounded-xl'} flex flex-col bg-white border-2 border-[#8B99AB] shadow-2xs`}>
          <label className={`${compactLayout ? 'text-xs' : 'text-[15px]'} font-bold text-[#263746] flex items-center gap-1`}>
            <FileText className="w-3.5 h-3.5 text-[#4B5563]" />
            <span>
              {compactLayout ? (isMr ? 'टीप (Note):' : 'Note:') : isMr ? 'बिल शेरा / टीप (Note):' : 'Billing Note / Remarks:'}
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
                ? 'सवलत कारण / टीप...'
                : 'Discount / follow-up note...'
            }
            className={`w-full ${compactLayout ? 'min-h-[32px] px-2 py-0.5 text-xs rounded-lg' : 'min-h-[42px] px-3 py-1.5 text-base rounded-xl'} bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] text-[#263746] placeholder:text-[#64748B] focus:ring-2 focus:ring-[#1D4ED8]`}
          />
        </div>
      </div>

      {/* Live Financial Breakdown & Doctor Share Strip */}
      <div className={`${compactLayout ? 'p-1.5 space-y-1.5' : 'p-3.5 space-y-2.5'} bg-[#F4FAF8] border border-[#92B8B3] rounded-xl`}>
        {!compactLayout && (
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
        )}

        <div
          className={`grid grid-cols-1 ${
            showDoctorLabPercent ? 'sm:grid-cols-3' : 'sm:grid-cols-1'
          } ${compactLayout ? 'gap-1.5' : 'gap-2.5 pt-1'}`}
        >
          {showDoctorLabPercent && (
            <>
              <div className={`bg-white rounded-lg border border-[#CBD5E1] flex items-center justify-between ${compactLayout ? 'px-2 py-1' : 'px-3 py-2 rounded-xl'}`}>
                <span className={`${compactLayout ? 'text-xs' : 'text-sm'} font-bold text-[#4B5563]`}>
                  {doctorCommPreview.isSelf
                    ? isMr
                      ? 'डॉक्टर (Self 0%):'
                      : 'Dr (Self 0%):'
                    : isMr
                    ? `डॉक्टर (${doctorCommPreview.commissionPercentage}%):`
                    : `Dr (${doctorCommPreview.commissionPercentage}%):`}
                </span>
                <strong className={`font-mono font-black text-[#1D4ED8] tabular-nums ${compactLayout ? 'text-xs' : 'text-base'}`}>
                  ₹{doctorCommPreview.commissionAmount}
                </strong>
              </div>
              <div className={`bg-white rounded-lg border border-[#CBD5E1] flex items-center justify-between ${compactLayout ? 'px-2 py-1' : 'px-3 py-2 rounded-xl'}`}>
                <span className={`${compactLayout ? 'text-xs' : 'text-sm'} font-bold text-[#4B5563]`}>
                  {isMr
                    ? `लॅब (${doctorCommPreview.labPercentage}%):`
                    : `Lab (${doctorCommPreview.labPercentage}%):`}
                </span>
                <strong className={`font-mono font-black text-[#0F766E] tabular-nums ${compactLayout ? 'text-xs' : 'text-base'}`}>
                  ₹{doctorCommPreview.labShare}
                </strong>
              </div>
            </>
          )}
          <div className={`bg-white rounded-lg border border-[#CBD5E1] flex items-center justify-between ${compactLayout ? 'px-2 py-1' : 'px-3 py-2 rounded-xl'}`}>
            <span className={`${compactLayout ? 'text-xs' : 'text-sm'} font-bold text-[#4B5563]`}>
              {isMr ? 'जमा / बाकी:' : 'Paid / Due:'}
            </span>
            <strong className={`font-mono font-black text-[#263746] tabular-nums ${compactLayout ? 'text-xs' : 'text-sm sm:text-base'}`}>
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
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[14px] font-bold text-[#263746] block">
                  {isMr ? 'डॉक्टर अकाउंट प्रकार (फ्री / स्टाफ / ठोक):' : 'Doctor Account Mode (Free / Staff / Lump-Sum):'}
                </label>
                <select
                  value={billing.doctorAccountMode || 'normal'}
                  onChange={(e) =>
                    updateField({
                      doctorAccountMode: e.target.value as BillingDetails['doctorAccountMode'],
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-sm font-semibold text-[#263746]"
                >
                  <option value="normal">{isMr ? 'सामान्य (खर्च व डिस्काउंट काढून % कमिशन)' : 'Normal (Commission % after costs & discount)'}</option>
                  <option value="free-no-charge">{isMr ? 'पूर्ण फ्री (कोणाकडूनही वजा नाही)' : 'Full Free (No deduction anywhere)'}</option>
                  <option value="free-deduct-doctor">{isMr ? 'फ्री (डॉक्टर कमिशनमधून वजा)' : 'Free (Deduct from Doctor Commission)'}</option>
                  <option value="lump-sum-lab">{isMr ? 'ठोक रक्कम लॅबकडे (0% डॉक्टर कट)' : 'Lump-Sum Paid to Lab (0% Doctor Cut)'}</option>
                  <option value="lump-sum-doctor">{isMr ? 'ठोक रक्कम डॉक्टरांकडे (पूर्ण वजा)' : 'Lump-Sum Paid to Doctor (100% Deduct)'}</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
