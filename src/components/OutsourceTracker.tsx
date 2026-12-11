import React, { useMemo, useState } from 'react';
import { PatientLabReport, TestResultValue } from '../types/pathology';
import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  Truck,
} from 'lucide-react';

interface OutsourceTrackerProps {
  reports: PatientLabReport[];
  language: 'mr' | 'en';
  onUpdateOutsourceStatus: (
    reportId: string,
    testId: string,
    newStatus: 'Sent / Expected' | 'Received',
    note?: string
  ) => void;
  onOpenReport: (report: PatientLabReport) => void;
}

interface OutsourcedRow {
  report: PatientLabReport;
  test: TestResultValue;
  effectiveStatus: 'Sent / Expected' | 'Received';
}

export const OutsourceTracker: React.FC<OutsourceTrackerProps> = ({
  reports,
  language,
  onUpdateOutsourceStatus,
  onOpenReport,
}) => {
  const isMr = language === 'mr';
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'received'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const rows: OutsourcedRow[] = useMemo(() => {
    const list: OutsourcedRow[] = [];
    for (const rep of reports) {
      if (rep.reportStatus === 'Cancelled') continue;
      for (const t of rep.results) {
        if (!t.isOutsourced) continue;
        const effectiveStatus: 'Sent / Expected' | 'Received' =
          t.outsourceStatus || (t.result && t.result.trim() !== '' ? 'Received' : 'Sent / Expected');
        list.push({ report: rep, test: t, effectiveStatus });
      }
    }
    return list.sort((a, b) =>
      (b.report.patient.sampleCollectionDate || '').localeCompare(
        a.report.patient.sampleCollectionDate || ''
      )
    );
  }, [reports]);

  const stats = useMemo(() => {
    const total = rows.length;
    const received = rows.filter((r) => r.effectiveStatus === 'Received').length;
    const pending = total - received;
    const totalCost = rows.reduce((sum, r) => sum + (Number(r.test.externalLabCharge || r.test.cost) || 0), 0);
    return { total, received, pending, totalCost };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (filterStatus === 'pending' && row.effectiveStatus === 'Received') return false;
      if (filterStatus === 'received' && row.effectiveStatus !== 'Received') return false;
      if (!q) return true;
      return (
        row.report.patient.fullName.toLowerCase().includes(q) ||
        row.report.patient.patientId.toLowerCase().includes(q) ||
        row.test.testName.toLowerCase().includes(q) ||
        (row.test.externalLabName || '').toLowerCase().includes(q)
      );
    });
  }, [rows, filterStatus, searchQuery]);

  return (
    <div className="space-y-3">
      {/* Header Banner */}
      <div className="bg-white p-3 rounded-xl shadow-xs border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-violet-600 text-white rounded-lg shadow-2xs">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900">
              {isMr
                ? 'आउटसोर्स चाचणी ट्रॅकर (External Lab Tracking • 9.2)'
                : 'Outsourced Tests Tracker (External Lab Management • 9.2)'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isMr
                ? 'बाहेर पाठवलेल्या नमुन्यांची स्थिती, अपेक्षित तारीख व बाह्य लॅब खर्च नियंत्रण.'
                : 'Track external lab samples, expected result dates, received confirmations & cost log.'}
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isMr ? 'रुग्ण, चाचणी किंवा लॅब शोधा...' : 'Search patient, test, lab...'}
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:bg-white focus:ring-1 focus:ring-violet-500 outline-none"
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">
            {isMr ? 'एकूण आउटसोर्स' : 'Total Outsourced'}
          </div>
          <div className="text-xl font-black text-slate-900 font-mono mt-0.5">{stats.total}</div>
        </div>
        <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-amber-700">
            {isMr ? 'प्रलंबित / अपेक्षित' : 'Sent / Expected'}
          </div>
          <div className="text-xl font-black text-amber-800 font-mono mt-0.5">{stats.pending}</div>
        </div>
        <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-emerald-700">
            {isMr ? 'प्राप्त (Received)' : 'Received Results'}
          </div>
          <div className="text-xl font-black text-emerald-800 font-mono mt-0.5">{stats.received}</div>
        </div>
        <div className="bg-violet-50 p-3 rounded-xl border border-violet-200 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-violet-700">
            {isMr ? 'एकूण बाह्य लॅब खर्च' : 'Total External Cost'}
          </div>
          <div className="text-xl font-black text-violet-900 font-mono mt-0.5">₹{stats.totalCost}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', labelMr: `सर्व (${stats.total})`, labelEn: `All (${stats.total})` },
            { id: 'pending', labelMr: `प्रलंबित (${stats.pending})`, labelEn: `Sent / Expected (${stats.pending})` },
            { id: 'received', labelMr: `प्राप्त (${stats.received})`, labelEn: `Received (${stats.received})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterStatus(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              filterStatus === tab.id
                ? 'bg-violet-600 text-white shadow-xs'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isMr ? tab.labelMr : tab.labelEn}
          </button>
        ))}
      </div>

      {/* Outsourced Table */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-bold">
              {isMr
                ? 'कोणत्याही आउटसोर्स चाचण्या आढळल्या नाहीत.'
                : 'No outsourced tests found matching your filter.'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {isMr
                ? 'रिपोर्ट एन्ट्री टेबलमध्ये "Outsource" टिक करून बाह्य लॅबचे नाव टाकल्यावर नोंदी येथे आपोआप दिसतील.'
                : 'Mark any test as "Outsource" inside Result Entry to track it here automatically.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2 px-3">{isMr ? 'तारीख' : 'Date'}</th>
                  <th className="py-2 px-3">{isMr ? 'रुग्ण (PID)' : 'Patient (PID)'}</th>
                  <th className="py-2 px-3">{isMr ? 'चाचणी' : 'Test Name'}</th>
                  <th className="py-2 px-3">{isMr ? 'बाह्य लॅब' : 'External Lab'}</th>
                  <th className="py-2 px-3 text-right">{isMr ? 'दर / खर्च' : 'Fee / Cost'}</th>
                  <th className="py-2 px-3">{isMr ? 'अपेक्षित तारीख व टीप' : 'Expected / Ref Note'}</th>
                  <th className="py-2 px-3">{isMr ? 'स्थिती' : 'Status'}</th>
                  <th className="py-2 px-3 text-right">{isMr ? 'कृती' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map(({ report, test, effectiveStatus }) => (
                  <tr key={`${report.id}_${test.testId}`} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {report.patient.sampleCollectionDate}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900">{report.patient.fullName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">PID #{report.patient.patientId}</div>
                    </td>
                    <td className="py-2 px-3 font-bold text-slate-800">
                      {test.testName}
                      {test.result && (
                        <div className="text-[10px] text-emerald-700 font-mono">
                          Result: {test.result} {test.unit}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-violet-800 font-semibold">
                      {test.externalLabName || (isMr ? 'बाह्य लॅब निर्दिष्ट नाही' : 'External Lab')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono whitespace-nowrap">
                      <div className="font-bold text-slate-900">₹{test.fee}</div>
                      <div className="text-[10px] text-slate-500">Cost ₹{test.externalLabCharge || test.cost || 0}</div>
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-600">
                      {test.outsourceExpectedDate && (
                        <div className="font-mono text-amber-700">Exp: {test.outsourceExpectedDate}</div>
                      )}
                      {test.outsourceAttachmentNote && (
                        <div className="text-[10px] text-slate-500 truncate max-w-[160px]" title={test.outsourceAttachmentNote}>
                          {test.outsourceAttachmentNote}
                        </div>
                      )}
                      {!test.outsourceExpectedDate && !test.outsourceAttachmentNote && '—'}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                          effectiveStatus === 'Received'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {effectiveStatus === 'Received' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {effectiveStatus}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {effectiveStatus !== 'Received' && (
                          <button
                            type="button"
                            onClick={() => onUpdateOutsourceStatus(report.id, test.testId, 'Received')}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-[10px] cursor-pointer"
                          >
                            {isMr ? 'प्राप्त ✓' : 'Mark Received'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenReport(report)}
                          className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-300 cursor-pointer"
                          title={isMr ? 'रुग्ण फॉर्म उघडा' : 'Open Patient'}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
