import React from 'react';
import {
  UserPlus,
  Microscope,
  Clock,
  CheckCircle2,
  Users,
  ReceiptIndianRupee,
  Wallet,
  BookOpen,
  Award,
  BarChart3,
  TestTube2,
  Layers,
  Stethoscope,
  Package,
  Download,
  Save,
  ShieldCheck,
  Sparkles,
  Settings,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';

export type NavModuleId = string;

interface LeftNavPanelProps {
  activeModule: string;
  onSelectModule: (moduleId: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  language: 'mr' | 'en';
  pendingReportsCount: number;
  completedReportsCount: number;
  outOfStockCount?: number;
  hiddenUiModules?: string[];
}

export const LeftNavPanel: React.FC<LeftNavPanelProps> = ({
  activeModule,
  onSelectModule,
  isCollapsed,
  onToggleCollapse,
  language,
  pendingReportsCount,
  completedReportsCount,
  outOfStockCount = 0,
  hiddenUiModules = [],
}) => {
  const isMr = language === 'mr';

  const sections = [
    {
      title: isMr ? 'रुग्ण व रिपोर्ट्स' : 'Patient & Reports',
      items: [
        {
          id: 'new-report',
          name: isMr ? 'नवीन रुग्ण नोंदणी (F3)' : 'New Registration (F3)',
          short: isMr ? 'नोंदणी' : 'New',
          icon: UserPlus,
          symbolBg: 'bg-emerald-100',
          symbolColor: 'text-emerald-800',
        },
        {
          id: 'result-entry',
          name: isMr ? 'निकाल नोंदणी (Results)' : 'Result Entry',
          short: isMr ? 'निकाल' : 'Results',
          icon: Microscope,
          symbolBg: 'bg-teal-100',
          symbolColor: 'text-teal-800',
        },
        {
          id: 'pending-reports',
          name: isMr ? 'प्रलंबित अहवाल (Pending)' : 'Pending Reports',
          short: isMr ? 'बाकी' : 'Pending',
          icon: Clock,
          badge: pendingReportsCount > 0 ? pendingReportsCount : null,
          badgeColor: 'bg-amber-400 text-[#152230] border border-amber-600/40',
          symbolBg: 'bg-amber-100',
          symbolColor: 'text-amber-800',
        },
        {
          id: 'completed-reports',
          name: isMr ? 'पूर्ण अहवाल (Ready)' : 'Completed Reports',
          short: isMr ? 'पूर्ण' : 'Ready',
          icon: CheckCircle2,
          badge: completedReportsCount > 0 ? completedReportsCount : null,
          badgeColor: 'bg-emerald-700 text-white',
          symbolBg: 'bg-green-100',
          symbolColor: 'text-green-800',
        },
        {
          id: 'patient-history',
          name: isMr ? 'रुग्ण शोध व इतिहास' : 'Patient History',
          short: isMr ? 'इतिहास' : 'History',
          icon: Users,
          symbolBg: 'bg-sky-100',
          symbolColor: 'text-sky-800',
        },
      ],
    },
    {
      title: isMr ? 'बिलिंग व हिशोब' : 'Billing & Accounts',
      items: [
        {
          id: 'billing',
          name: isMr ? 'बिलिंग व आकारणी' : 'Billing & Charges',
          short: isMr ? 'बिलिंग' : 'Billing',
          icon: ReceiptIndianRupee,
          symbolBg: 'bg-cyan-100',
          symbolColor: 'text-cyan-800',
        },
        {
          id: 'payments',
          name: isMr ? 'पेमेंट्स व पावत्या' : 'Payments & Receipts',
          short: isMr ? 'पावती' : 'Pay',
          icon: Wallet,
          symbolBg: 'bg-indigo-100',
          symbolColor: 'text-indigo-800',
        },
        {
          id: 'accounts',
          name: isMr ? 'दैनिक हिशोब व डे-बुक' : 'Daily Accounts',
          short: isMr ? 'हिशोब' : 'Ledger',
          icon: BookOpen,
          symbolBg: 'bg-emerald-100',
          symbolColor: 'text-emerald-800',
        },
        {
          id: 'doctor-commission',
          name: isMr ? 'डॉक्टर कमिशन / लेजर' : 'Doctor Commission',
          short: isMr ? 'कमिशन' : 'Comm.',
          icon: Award,
          symbolBg: 'bg-yellow-100',
          symbolColor: 'text-amber-800',
        },
        {
          id: 'dashboard',
          name: isMr ? 'मुख्य डॅशबोर्ड' : 'Analytics Dashboard',
          short: isMr ? 'डॅशबोर्ड' : 'Stats',
          icon: BarChart3,
          symbolBg: 'bg-blue-100',
          symbolColor: 'text-blue-800',
        },
      ],
    },
    {
      title: isMr ? 'मास्टर व स्टॉक' : 'Masters & Stock',
      items: [
        {
          id: 'test-master',
          name: isMr ? 'चाचणी मास्टर व रेंज' : 'Test Master & Ranges',
          short: isMr ? 'चाचण्या' : 'Tests',
          icon: TestTube2,
          symbolBg: 'bg-rose-100',
          symbolColor: 'text-rose-800',
        },
        {
          id: 'profile-builder',
          name: isMr ? 'प्रोफाईल पॅकेज बिल्डर' : 'Profile Builder',
          short: isMr ? 'पॅनेल' : 'Panels',
          icon: Layers,
          symbolBg: 'bg-purple-100',
          symbolColor: 'text-purple-800',
        },
        {
          id: 'doctor-master',
          name: isMr ? 'डॉक्टर डिरेक्टरी' : 'Doctor Directory',
          short: isMr ? 'डॉक्टर' : 'Doctors',
          icon: Stethoscope,
          symbolBg: 'bg-pink-100',
          symbolColor: 'text-pink-800',
        },
        {
          id: 'inventory',
          name: isMr ? 'रिएजंट स्टॉक' : 'Reagent Stock',
          short: isMr ? 'स्टॉक' : 'Stock',
          icon: Package,
          badge: outOfStockCount > 0 ? outOfStockCount : null,
          badgeColor: 'bg-rose-700 text-white',
          symbolBg: 'bg-orange-100',
          symbolColor: 'text-orange-800',
        },
        {
          id: 'outsource-tests',
          name: isMr ? 'बाहेरील लॅब चाचण्या' : 'Outsource Tests',
          short: isMr ? 'आउटसोर्स' : 'Outlab',
          icon: Download,
          symbolBg: 'bg-cyan-100',
          symbolColor: 'text-cyan-800',
        },
      ],
    },
    {
      title: isMr ? 'सिस्टम व सुरक्षा' : 'System & AI',
      items: [
        {
          id: 'backup',
          name: isMr ? 'बॅकअप व रिस्टोअर' : 'Backup & Restore',
          short: isMr ? 'बॅकअप' : 'Backup',
          icon: Save,
          symbolBg: 'bg-indigo-100',
          symbolColor: 'text-indigo-800',
        },
        {
          id: 'governance',
          name: isMr ? 'गव्हर्नन्स व रिसायकल' : 'Governance & Audit',
          short: isMr ? 'सुरक्षा' : 'Audit',
          icon: ShieldCheck,
          symbolBg: 'bg-emerald-100',
          symbolColor: 'text-emerald-800',
        },
        {
          id: 'ai-assistant',
          name: isMr ? 'ऑनलाइन / ऑफलाइन AI' : 'Clinical AI Helper',
          short: 'AI',
          icon: Sparkles,
          symbolBg: 'bg-amber-100',
          symbolColor: 'text-amber-800',
        },
        {
          id: 'settings',
          name: isMr ? 'लॅब सेटिंग्ज' : 'Lab Settings',
          short: isMr ? 'सेटिंग्ज' : 'Setup',
          icon: Settings,
          symbolBg: 'bg-slate-200',
          symbolColor: 'text-slate-800',
        },
      ],
    },
  ];

  return (
    <aside
      aria-label={isMr ? 'सिम्बॉल नेव्हिगेशन पॅनेल' : 'Symbol Navigation Panel'}
      className={`no-print select-none pl-chrome-bar border-r-2 transition-all duration-200 flex flex-col shrink-0 z-30 ${
        isCollapsed ? 'w-[60px]' : 'w-64'
      }`}
    >
      <div className="px-2 py-1.5 border-b-2 pl-chrome-bar-deep flex items-center justify-between gap-1.5 shrink-0">
        {!isCollapsed && (
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#152230] px-1 truncate">
            {isMr ? 'लॅब विभाग' : 'Modules'}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className={`pl-btn-tactile min-h-[32px] ${
            isCollapsed ? 'w-full' : 'px-2.5'
          } rounded-lg bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B] cursor-pointer flex items-center justify-center`}
          title={
            isCollapsed
              ? isMr
                ? 'मेनू नावे दाखवा'
                : 'Expand Labels'
              : isMr
              ? 'फक्त सिम्बॉल आयकॉन ठेवा'
              : 'Compact Symbols Only'
          }
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4 text-[#0F766E]" />
          ) : (
            <ChevronLeft className="w-4 h-4 text-[#0F766E]" />
          )}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3 scrollbar-thin">
        {sections.map((section, idx) => {
          const visibleItems = section.items.filter(
            (item) => item.id === 'settings' || !hiddenUiModules.includes(`nav-${item.id}`)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={section.title} className={idx > 0 ? 'pt-2.5 border-t border-[#94A3B8]' : ''}>
              {!isCollapsed && (
                <div className="px-1.5 pb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#334155]">
                  {section.title}
                </div>
              )}
              <div className="space-y-1.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectModule(item.id)}
                      title={item.name}
                      className={`pl-btn-tactile w-full relative group flex items-center ${
                        isCollapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-1.5'
                      } rounded-xl text-sm font-extrabold cursor-pointer border ${
                        active
                          ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                          : 'bg-white text-[#152230] border-[#7C8B9E] hover:bg-[#F1F5F9] hover:border-[#475569]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                          active ? 'bg-white/20 text-white' : `${item.symbolBg} ${item.symbolColor} border border-black/10`
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      {isCollapsed && item.badge !== null && item.badge !== undefined && (
                        <span
                          className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-black flex items-center justify-center shadow-xs ${
                            item.badgeColor || 'bg-amber-400 text-[#152230]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {!isCollapsed && (
                        <div className="flex-1 flex items-center justify-between gap-1.5 overflow-hidden text-left">
                          <span className="truncate text-xs sm:text-sm">{item.name}</span>
                          {item.badge !== null && item.badge !== undefined && (
                            <span
                              className={`text-[11px] font-mono font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${
                                item.badgeColor || 'bg-[#E2E8F0] text-[#152230]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
};
