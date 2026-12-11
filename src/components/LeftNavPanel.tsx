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
          symbolBg: 'bg-emerald-500/20',
          symbolColor: 'text-emerald-300',
        },
        {
          id: 'result-entry',
          name: isMr ? 'निकाल नोंदणी (Results)' : 'Result Entry',
          short: isMr ? 'निकाल' : 'Results',
          icon: Microscope,
          symbolBg: 'bg-teal-500/20',
          symbolColor: 'text-teal-300',
        },
        {
          id: 'pending-reports',
          name: isMr ? 'प्रलंबित अहवाल (Pending)' : 'Pending Reports',
          short: isMr ? 'बाकी' : 'Pending',
          icon: Clock,
          badge: pendingReportsCount > 0 ? pendingReportsCount : null,
          badgeColor: 'bg-amber-500 text-slate-950',
          symbolBg: 'bg-amber-500/20',
          symbolColor: 'text-amber-300',
        },
        {
          id: 'completed-reports',
          name: isMr ? 'पूर्ण अहवाल (Ready)' : 'Completed Reports',
          short: isMr ? 'पूर्ण' : 'Ready',
          icon: CheckCircle2,
          badge: completedReportsCount > 0 ? completedReportsCount : null,
          badgeColor: 'bg-emerald-500 text-white',
          symbolBg: 'bg-green-500/20',
          symbolColor: 'text-green-300',
        },
        {
          id: 'patient-history',
          name: isMr ? 'रुग्ण शोध व इतिहास' : 'Patient History',
          short: isMr ? 'इतिहास' : 'History',
          icon: Users,
          symbolBg: 'bg-sky-500/20',
          symbolColor: 'text-sky-300',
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
          symbolBg: 'bg-cyan-500/20',
          symbolColor: 'text-cyan-300',
        },
        {
          id: 'payments',
          name: isMr ? 'पेमेंट्स व पावत्या' : 'Payments & Receipts',
          short: isMr ? 'पावती' : 'Pay',
          icon: Wallet,
          symbolBg: 'bg-indigo-500/20',
          symbolColor: 'text-indigo-300',
        },
        {
          id: 'accounts',
          name: isMr ? 'दैनिक हिशोब व डे-बुक' : 'Daily Accounts',
          short: isMr ? 'हिशोब' : 'Ledger',
          icon: BookOpen,
          symbolBg: 'bg-emerald-500/20',
          symbolColor: 'text-emerald-300',
        },
        {
          id: 'doctor-commission',
          name: isMr ? 'डॉक्टर कमिशन / लेजर' : 'Doctor Commission',
          short: isMr ? 'कमिशन' : 'Comm.',
          icon: Award,
          symbolBg: 'bg-yellow-500/20',
          symbolColor: 'text-yellow-300',
        },
        {
          id: 'dashboard',
          name: isMr ? 'मुख्य डॅशबोर्ड' : 'Analytics Dashboard',
          short: isMr ? 'डॅशबोर्ड' : 'Stats',
          icon: BarChart3,
          symbolBg: 'bg-blue-500/20',
          symbolColor: 'text-blue-300',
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
          symbolBg: 'bg-rose-500/20',
          symbolColor: 'text-rose-300',
        },
        {
          id: 'profile-builder',
          name: isMr ? 'प्रोफाईल पॅकेज बिल्डर' : 'Profile Builder',
          short: isMr ? 'पॅनेल' : 'Panels',
          icon: Layers,
          symbolBg: 'bg-purple-500/20',
          symbolColor: 'text-purple-300',
        },
        {
          id: 'doctor-master',
          name: isMr ? 'डॉक्टर डिरेक्टरी' : 'Doctor Directory',
          short: isMr ? 'डॉक्टर' : 'Doctors',
          icon: Stethoscope,
          symbolBg: 'bg-pink-500/20',
          symbolColor: 'text-pink-300',
        },
        {
          id: 'inventory',
          name: isMr ? 'रिएजंट स्टॉक' : 'Reagent Stock',
          short: isMr ? 'स्टॉक' : 'Stock',
          icon: Package,
          badge: outOfStockCount > 0 ? outOfStockCount : null,
          badgeColor: 'bg-rose-600 text-white',
          symbolBg: 'bg-orange-500/20',
          symbolColor: 'text-orange-300',
        },
        {
          id: 'outsource-tests',
          name: isMr ? 'बाहेरील लॅब चाचण्या' : 'Outsource Tests',
          short: isMr ? 'आउटसोर्स' : 'Outlab',
          icon: Download,
          symbolBg: 'bg-cyan-500/20',
          symbolColor: 'text-cyan-300',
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
          symbolBg: 'bg-indigo-500/20',
          symbolColor: 'text-indigo-300',
        },
        {
          id: 'governance',
          name: isMr ? 'गव्हर्नन्स व रिसायकल' : 'Governance & Audit',
          short: isMr ? 'सुरक्षा' : 'Audit',
          icon: ShieldCheck,
          symbolBg: 'bg-emerald-500/20',
          symbolColor: 'text-emerald-300',
        },
        {
          id: 'ai-assistant',
          name: isMr ? 'ऑनलाइन / ऑफलाइन AI' : 'Clinical AI Helper',
          short: 'AI',
          icon: Sparkles,
          symbolBg: 'bg-amber-500/20',
          symbolColor: 'text-amber-300',
        },
        {
          id: 'settings',
          name: isMr ? 'लॅब सेटिंग्ज' : 'Lab Settings',
          short: isMr ? 'सेटिंग्ज' : 'Setup',
          icon: Settings,
          symbolBg: 'bg-slate-400/20',
          symbolColor: 'text-slate-200',
        },
      ],
    },
  ];

  return (
    <aside
      aria-label={isMr ? 'सिम्बॉल नेव्हिगेशन पॅनेल' : 'Symbol Navigation Panel'}
      className={`no-print select-none bg-[#17324D] border-r border-[#2B4C6F] text-white transition-all duration-200 flex flex-col shrink-0 z-30 ${
        isCollapsed ? 'w-14' : 'w-60'
      }`}
    >
      <div className="px-2 py-1.5 border-b border-[#2B4C6F] flex items-center justify-between gap-1 bg-[#102438] shrink-0">
        {!isCollapsed && (
          <span className="text-xs font-extrabold uppercase tracking-wider text-teal-300 px-1 truncate">
            {isMr ? 'लॅब विभाग' : 'Modules'}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className={`min-h-[30px] ${
            isCollapsed ? 'w-full' : 'px-2'
          } rounded-lg bg-[#1E3F60] hover:bg-[#264F77] text-white transition cursor-pointer flex items-center justify-center`}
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
            <ChevronRight className="w-4 h-4 text-teal-300" />
          ) : (
            <ChevronLeft className="w-4 h-4 text-teal-300" />
          )}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-1.5 py-2 space-y-2.5 scrollbar-thin">
        {sections.map((section, idx) => {
          const visibleItems = section.items.filter(
            (item) => item.id === 'settings' || !hiddenUiModules.includes(`nav-${item.id}`)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={section.title} className={idx > 0 ? 'pt-2 border-t border-[#2B4C6F]/70' : ''}>
              {!isCollapsed && (
                <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  {section.title}
                </div>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectModule(item.id)}
                      title={item.name}
                      className={`w-full relative group flex items-center ${
                        isCollapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2 py-1.5'
                      } rounded-xl text-sm font-bold transition cursor-pointer ${
                        active
                          ? 'bg-[#0F766E] text-white shadow-sm ring-1 ring-teal-300'
                          : 'text-slate-100 hover:bg-[#1E3F60]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                          active ? 'bg-white/20 text-white' : `${item.symbolBg} ${item.symbolColor}`
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      {isCollapsed && item.badge !== null && item.badge !== undefined && (
                        <span
                          className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono font-black flex items-center justify-center ${
                            item.badgeColor || 'bg-amber-400 text-black'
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
                              className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                item.badgeColor || 'bg-[#102438] text-white'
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
