import { LabInvoice, PatientLabReport, PrintPageSettings } from '../types/pathology';

/**
 * Formats an ISO (YYYY-MM-DD) or DD/MM/YYYY date string as DD-MM-YYYY for clean filenames.
 */
export function formatDateForFilename(dateStr?: string): string {
  const raw = String(dateStr || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[3]}`;
  }
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

/**
 * Cleans patient name for Windows/browser-safe filenames while keeping natural spaces
 * (no ugly "PathoLab_Report_PID3_" prefixes or trailing underscores).
 */
export function cleanPatientNameForFilename(patientName?: string): string {
  const cleaned = String(patientName || 'Patient')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70)
    .trim();
  return cleaned || 'Patient';
}

/**
 * Builds clean short filenames containing ONLY Patient Name and Date
 * (e.g. "Mirabai Chavan 19-12-2026.docx" or "Mirabai Chavan Bill 19-12-2026.pdf").
 */
export function buildPatientDocumentFilename(params: {
  patientName?: string;
  dateStr?: string;
  ext: 'docx' | 'pdf';
  isBill?: boolean;
}): string {
  const name = cleanPatientNameForFilename(params.patientName);
  const datePart = formatDateForFilename(params.dateStr);
  const middle = params.isBill ? ' Bill ' : ' ';
  return `${name}${middle}${datePart}.${params.ext}`;
}

function stableHash32(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

/**
 * Deterministic logical signature for a Pathology Report (independent of ZIP/PDF timestamp bytes)
 * so repeated prints/saves of the exact same report never download duplicate "(1)" / "-1" files.
 */
export function computeReportLogicalSignature(params: {
  report: PatientLabReport;
  pageConfig?: Partial<PrintPageSettings>;
  reportStatus?: string;
  isDuplicateCopy?: boolean;
  kind: 'docx' | 'pdf';
}): string {
  const { report, pageConfig, reportStatus, isDuplicateCopy, kind } = params;
  const p = report.patient || ({} as PatientLabReport['patient']);
  const resultsPart = (report.results || [])
    .filter((r) => r.printIncluded !== false)
    .map((r) => `${r.testId}:${(r.result || '').trim()}:${r.unit || ''}:${r.normalRange || ''}`)
    .join('|');
  const payload = JSON.stringify({
    k: kind,
    id: report.id || p.patientId || '',
    n: (p.fullName || '').trim().toLowerCase(),
    d: p.reportDate || p.sampleCollectionDate || '',
    doc: p.referringDoctor || '',
    age: `${p.age || ''}${p.ageUnit || ''}/${p.gender || ''}`,
    st: reportStatus || report.reportStatus || report.status || '',
    dup: Boolean(isDuplicateCopy ?? report.isDuplicateCopy),
    sz: `${pageConfig?.pageSize || 'A4'}_${pageConfig?.orientation || 'Portrait'}_${pageConfig?.fontSizePt || ''}`,
    hdr: pageConfig?.showLabHeader !== false,
    note: report.overallInterpretation || '',
    clin: p.clinicalHistory || '',
    r: resultsPart,
  });
  return `rpt-${kind}-${stableHash32(payload)}`;
}

/**
 * Deterministic logical signature for a Bill / Invoice (independent of ZIP/PDF timestamp bytes).
 */
export function computeBillLogicalSignature(params: {
  invoice: LabInvoice;
  rows: Array<{ srNo: number; name: string; amount: number }>;
  kind: 'docx' | 'pdf';
  paperSize?: string;
  signatory?: string;
}): string {
  const { invoice, rows, kind, paperSize, signatory } = params;
  const payload = JSON.stringify({
    k: kind,
    bill: invoice.billNumber || invoice.id || '',
    p: (invoice.patientName || '').trim().toLowerCase(),
    d: invoice.billDate || '',
    g: invoice.totalAmount || 0,
    disc: invoice.discountAmount || 0,
    net: invoice.netPayable || 0,
    paid: invoice.paidAmount || 0,
    bal: invoice.balanceAmount || 0,
    sz: paperSize || 'A5',
    sig: signatory || '',
    rows: rows.map((r) => `${r.srNo}:${r.name}:${r.amount}`).join('|'),
  });
  return `bill-${kind}-${stableHash32(payload)}`;
}
