import React from 'react';
import {
  UserCheck,
  TestTube2,
  ReceiptIndianRupee,
  LayoutTemplate,
  FileText,
  Eye,
  Printer,
  Check,
  ChevronRight,
} from 'lucide-react';
import { PatientDetails, BillingDetails, TestResult } from '../types/pathology';

interface GuidedWorkflowStepperProps {
  currentStep: number;
  onStepClick: (step: number) => void;
  patient: PatientDetails;
  results: TestResult[];
  billing: BillingDetails;
  language: 'mr' | 'en';
}

export const GuidedWorkflowStepper: React.FC<GuidedWorkflowStepperProps> = ({
  currentStep,
  onStepClick,
  patient,
  results,
  billing,
  language,
}) => {
  const isMr = language === 'mr';
  const isStep1Done = !!(patient.fullName.trim() && patient.age);
  const isStep2Done = results.length > 0;
  const isStep3Done = results.length > 0 && billing.netPatientPayable >= 0;
  const isStep4Done = results.length > 0;
  const filledResultsCount = results.filter((r) => r.result && r.result.trim() !== '').length;
  const isStep5Done = results.length > 0 && filledResultsCount > 0;

  const steps = [
    { id: 1, name: isMr ? '१. रुग्ण नोंदणी' : '1. Patient Info', short: isMr ? 'रुग्ण' : 'Patient', icon: UserCheck, isDone: isStep1Done },
    { id: 2, name: isMr ? '२. चाचण्या निवड' : '2. Tests Select', short: isMr ? 'चाचण्या' : 'Tests', icon: TestTube2, isDone: isStep2Done },
    { id: 3, name: isMr ? '३. बिलिंग व रक्कम' : '3. Billing & Pay', short: isMr ? 'बिलिंग' : 'Billing', icon: ReceiptIndianRupee, isDone: isStep3Done },
    { id: 4, name: isMr ? '४. पेज मांडणी' : '4. Page Setup', short: isMr ? 'पेज' : 'Page', icon: LayoutTemplate, isDone: isStep4Done },
    { id: 5, name: isMr ? '५. निकाल नोंदणी' : '5. Result Entry', short: isMr ? 'निकाल' : 'Results', icon: FileText, isDone: isStep5Done },
    { id: 6, name: isMr ? '६. अहवाल पूर्वदृश्य' : '6. Preview', short: isMr ? 'तपासणी' : 'Preview', icon: Eye, isDone: isStep5Done },
    { id: 7, name: isMr ? '७. प्रिंट व वितरण' : '7. Print & Deliver', short: isMr ? 'प्रिंट' : 'Print', icon: Printer, isDone: false },
  ];

  return (
    <div className="bg-white rounded-xl shadow-2xs border border-[#D4DEE6] p-1">
      <div className="flex items-center justify-between overflow-x-auto scrollbar-none gap-1">
        {steps.map((step, idx) => {
          const isActive = currentStep === step.id;
          const isDone = step.isDone;
          const Icon = step.icon;
          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onStepClick(step.id)}
                className={`min-h-[30px] flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#0F766E] text-white shadow-2xs'
                    : isDone
                    ? 'bg-[#DCFCE7] text-[#166534] border border-[#166534]/30 hover:bg-[#BBF7D0]'
                    : 'bg-[#F8FAFC] text-[#263746] border border-[#CBD5E1] hover:bg-[#E2E8F0]'
                }`}
                title={step.name}
              >
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    isActive
                      ? 'bg-white text-[#0F766E]'
                      : isDone
                      ? 'bg-[#166534] text-white'
                      : 'bg-[#E2E8F0] text-[#263746]'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : <Icon className="w-3 h-3" />}
                </div>
                <span className="hidden md:inline">{step.name}</span>
                <span className="md:hidden">{step.short}</span>
              </button>
              {idx < steps.length - 1 && (
                <ChevronRight className="w-3.5 h-3.5 text-[#4B5563] shrink-0 hidden lg:block" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
