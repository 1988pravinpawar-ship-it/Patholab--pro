import React, { useCallback, useEffect, useState } from 'react';
import { Calculator, FlaskConical, Copy, Check, Delete, RotateCcw } from 'lucide-react';

interface CalculatorPanelProps {
  language: 'mr' | 'en';
}

type CalcMode = 'regular' | 'lab';
type LabCategory = 'cbc' | 'elec' | 'abg' | 'coag' | 'gluc' | 'lipid' | 'lft' | 'kft' | 'misc';
type Op = '+' | '-' | '*' | '/' | null;

interface HistoryEntry {
  expr: string;
  result: string;
}

function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  if (Math.abs(num) === 0) return '0';
  if (Math.abs(num) >= 1e12 || (Math.abs(num) < 1e-8 && num !== 0)) {
    return num.toPrecision(8).replace(/\.?0+$/, '');
  }
  const rounded = Math.round(num * 1e10) / 1e10;
  return String(rounded);
}

function applyBinaryOp(left: number, right: number, op: Exclude<Op, null>): number {
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? NaN : left / right;
  }
}

function opSymbol(op: Op): string {
  if (op === '*') return '×';
  if (op === '/') return '÷';
  if (op === '-') return '−';
  return op || '';
}

function parsePosNum(raw: string): number | null {
  const n = parseFloat(raw);
  return raw.trim() !== '' && Number.isFinite(n) ? n : null;
}

export const CalculatorPanel: React.FC<CalculatorPanelProps> = ({ language }) => {
  const isMr = language === 'mr';
  const [mode, setMode] = useState<CalcMode>('regular');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // ================= 1. REGULAR (CASIO-STYLE) STATE =================
  const [display, setDisplay] = useState<string>('0');
  const [accumulator, setAccumulator] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<Op>(null);
  const [waitingForOperand, setWaitingForOperand] = useState<boolean>(true);
  const [expression, setExpression] = useState<string>('');
  const [memory, setMemory] = useState<number>(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  const inputDigit = useCallback((digit: string) => {
    setDisplay((prev) => {
      if (waitingForOperand || prev === 'Error') {
        setWaitingForOperand(false);
        return digit;
      }
      if (prev === '0') return digit;
      if (prev.replace('-', '').replace('.', '').length >= 14) return prev;
      return prev + digit;
    });
  }, [waitingForOperand]);

  const inputDot = useCallback(() => {
    if (waitingForOperand || display === 'Error') {
      setDisplay('0.');
      setWaitingForOperand(false);
      return;
    }
    if (!display.includes('.')) {
      setDisplay((prev) => prev + '.');
    }
  }, [display, waitingForOperand]);

  const clearEntry = useCallback(() => {
    setDisplay('0');
    setWaitingForOperand(true);
  }, []);

  const allClear = useCallback(() => {
    setDisplay('0');
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(true);
    setExpression('');
  }, []);

  const backspace = useCallback(() => {
    if (waitingForOperand || display === 'Error') return;
    setDisplay((prev) => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) {
        setWaitingForOperand(true);
        return '0';
      }
      return prev.slice(0, -1);
    });
  }, [display, waitingForOperand]);

  const toggleSign = useCallback(() => {
    if (display === '0' || display === 'Error') return;
    setDisplay((prev) => (prev.startsWith('-') ? prev.slice(1) : '-' + prev));
  }, [display]);

  const applyOperator = useCallback((nextOp: Exclude<Op, null>) => {
    const inputVal = parseFloat(display);
    if (!Number.isFinite(inputVal)) return;

    if (accumulator === null) {
      setAccumulator(inputVal);
      setExpression(`${formatCalcNumber(inputVal)} ${opSymbol(nextOp)}`);
    } else if (pendingOp && !waitingForOperand) {
      const res = applyBinaryOp(accumulator, inputVal, pendingOp);
      const formatted = formatCalcNumber(res);
      setDisplay(formatted);
      setAccumulator(Number.isFinite(res) ? res : null);
      setExpression(Number.isFinite(res) ? `${formatted} ${opSymbol(nextOp)}` : '');
    } else {
      setExpression(`${formatCalcNumber(accumulator)} ${opSymbol(nextOp)}`);
    }
    setPendingOp(nextOp);
    setWaitingForOperand(true);
  }, [accumulator, display, pendingOp, waitingForOperand]);

  const calculateEquals = useCallback(() => {
    const inputVal = parseFloat(display);
    if (!Number.isFinite(inputVal) || accumulator === null || !pendingOp) return;
    const exprText = `${formatCalcNumber(accumulator)} ${opSymbol(pendingOp)} ${formatCalcNumber(inputVal)}`;
    const res = applyBinaryOp(accumulator, inputVal, pendingOp);
    const formatted = formatCalcNumber(res);
    setDisplay(formatted);
    setExpression(`${exprText} =`);
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(true);
    setHistory((prev) => [{ expr: exprText, result: formatted }, ...prev].slice(0, 15));
  }, [accumulator, display, pendingOp]);

  const applyPercent = useCallback(() => {
    const current = parseFloat(display);
    if (!Number.isFinite(current)) return;
    const pctVal =
      accumulator !== null && (pendingOp === '+' || pendingOp === '-')
        ? (accumulator * current) / 100
        : current / 100;
    setDisplay(formatCalcNumber(pctVal));
    setWaitingForOperand(false);
  }, [accumulator, display, pendingOp]);

  const applySqrt = useCallback(() => {
    const current = parseFloat(display);
    if (!Number.isFinite(current) || current < 0) {
      setDisplay('Error');
      setWaitingForOperand(true);
      return;
    }
    const res = formatCalcNumber(Math.sqrt(current));
    setExpression(`√(${formatCalcNumber(current)})`);
    setDisplay(res);
    setWaitingForOperand(true);
    setHistory((prev) => [{ expr: `√(${formatCalcNumber(current)})`, result: res }, ...prev].slice(0, 15));
  }, [display]);

  const memClear = () => setMemory(0);
  const memRecall = () => {
    setDisplay(formatCalcNumber(memory));
    setWaitingForOperand(false);
  };
  const memAdd = () => {
    const n = parseFloat(display);
    if (Number.isFinite(n)) setMemory((m) => m + n);
  };
  const memSub = () => {
    const n = parseFloat(display);
    if (Number.isFinite(n)) setMemory((m) => m - n);
  };

  useEffect(() => {
    if (mode !== 'regular') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        inputDot();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        applyOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        applyPercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        calculateEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        clearEntry();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyOperator, applyPercent, backspace, calculateEquals, clearEntry, inputDigit, inputDot, mode]);

  const copyValue = (key: string, value: string) => {
    try {
      navigator.clipboard?.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1200);
    } catch {
      // clipboard optional offline
    }
  };

  // ================= 2. LAB ANALYZER CALCULATED PARAMETERS STATE =================
  const [labCat, setLabCat] = useState<LabCategory>('cbc');

  // 1. CBC Cell Counter (3/5/6/7-Part)
  const [hb, setHb] = useState('');
  const [rbc, setRbc] = useState('');
  const [pcv, setPcv] = useState('');
  const [mcvIn, setMcvIn] = useState('');
  const [rdw, setRdw] = useState('');
  const [rdwSd, setRdwSd] = useState('');
  const [wbc, setWbc] = useState('');
  const [nrbcPer100, setNrbcPer100] = useState('');
  const [igPct, setIgPct] = useState('');
  const [plt, setPlt] = useState('');
  const [mpv, setMpv] = useState('');
  const [pLcc, setPLcc] = useState('');
  const [pLcrIn, setPLcrIn] = useState('');
  const [neut, setNeut] = useState('');
  const [lymph, setLymph] = useState('');
  const [mono, setMono] = useState('');
  const [eos, setEos] = useState('');
  const [baso, setBaso] = useState('');
  const [retic, setRetic] = useState('');

  // 2. Electrolyte Analyzer
  const [na, setNa] = useState('');
  const [kVal, setKVal] = useState('');
  const [cl, setCl] = useState('');
  const [hco3, setHco3] = useState('');
  const [elAlb, setElAlb] = useState('4.0');
  const [elGluc, setElGluc] = useState('');
  const [elBun, setElBun] = useState('');
  const [elUrea, setElUrea] = useState('');
  const [ca, setCa] = useState('');
  const [measIca, setMeasIca] = useState('');
  const [elPh, setElPh] = useState('7.40');
  const [phos, setPhos] = useState('');
  const [measOsmo, setMeasOsmo] = useState('');
  const [elWt, setElWt] = useState('70');
  const [elGender, setElGender] = useState<'Male' | 'Female'>('Male');
  const [targetNa, setTargetNa] = useState('135');
  const [elUNa, setElUNa] = useState('');
  const [elUK, setElUK] = useState('');
  const [elUCl, setElUCl] = useState('');
  const [elUOsmo, setElUOsmo] = useState('');
  const [elSCr, setElSCr] = useState('');
  const [elUCr, setElUCr] = useState('');

  // 3. ABG Gas Analyzer
  const [abgPh, setAbgPh] = useState('');
  const [abgPaco2, setAbgPaco2] = useState('');
  const [abgPao2, setAbgPao2] = useState('');
  const [abgHco3In, setAbgHco3In] = useState('');
  const [abgFio2, setAbgFio2] = useState('21');
  const [abgSao2, setAbgSao2] = useState('98');
  const [abgHb, setAbgHb] = useState('13');
  const [abgAge, setAbgAge] = useState('45');
  const [abgMap, setAbgMap] = useState('');
  const [abgTemp, setAbgTemp] = useState('37.0');

  // 4. Coagulation Analyzer (PT/INR, APTT, Mix, Fibrinogen, D-Dimer, DIC)
  const [ptPatient, setPtPatient] = useState('');
  const [ptControl, setPtControl] = useState('12.5');
  const [isi, setIsi] = useState('1.0');
  const [mnptList, setMnptList] = useState('');
  const [apttPatient, setApttPatient] = useState('');
  const [apttControl, setApttControl] = useState('30.0');
  const [apttMix, setApttMix] = useState('');
  const [fibGl, setFibGl] = useState('');
  const [fibMg, setFibMg] = useState('');
  const [ddFeuNg, setDdFeuNg] = useState('');
  const [ddFeuUg, setDdFeuUg] = useState('');
  const [ddDduNg, setDdDduNg] = useState('');
  const [coagAge, setCoagAge] = useState('');
  const [dicPlt, setDicPlt] = useState('');

  // 5. Glucose & HbA1c Analyzer
  const [hba1c, setHba1c] = useState('');
  const [ifccIn, setIfccIn] = useState('');
  const [meanGluc, setMeanGluc] = useState('');
  const [glucSd, setGlucSd] = useState('');
  const [glucMg, setGlucMg] = useState('100');
  const [glucMmol, setGlucMmol] = useState('5.55');
  const [glucGl, setGlucGl] = useState('1.00');
  const [wbGluc, setWbGluc] = useState('');
  const [ogttF, setOgttF] = useState('');
  const [ogtt1h, setOgtt1h] = useState('');
  const [ogtt2h, setOgtt2h] = useState('');
  const [csfGluc, setCsfGluc] = useState('');
  const [serumGlucCsf, setSerumGlucCsf] = useState('');
  const [fastInsulin, setFastInsulin] = useState('');
  const [fastGluc, setFastGluc] = useState('');

  // 6. Lipid Profile
  const [chol, setChol] = useState('');
  const [trig, setTrig] = useState('');
  const [hdl, setHdl] = useState('');

  // 7. LFT, Fibrosis & Body Fluids (SAAG / Light's)
  const [tbili, setTbili] = useState('');
  const [dbili, setDbili] = useState('');
  const [tp, setTp] = useState('');
  const [alb, setAlb] = useState('');
  const [ast, setAst] = useState('');
  const [alt, setAlt] = useState('');
  const [astUln, setAstUln] = useState('40');
  const [lftAge, setLftAge] = useState('45');
  const [lftPlt, setLftPlt] = useState('');
  const [meldInr, setMeldInr] = useState('');
  const [meldCr, setMeldCr] = useState('');
  const [ascAlb, setAscAlb] = useState('');
  const [flProt, setFlProt] = useState('');
  const [flLdh, setFlLdh] = useState('');
  const [srLdh, setSrLdh] = useState('');
  const [srLdhUln, setSrLdhUln] = useState('250');

  // 8. KFT & Urine
  const [urea, setUrea] = useState('');
  const [bun, setBun] = useState('');
  const [creat, setCreat] = useState('');
  const [kftAge, setKftAge] = useState('45');
  const [kftWt, setKftWt] = useState('70');
  const [kftHt, setKftHt] = useState('120');
  const [kftGender, setKftGender] = useState<'Male' | 'Female'>('Male');
  const [microAlb, setMicroAlb] = useState('');
  const [uProt, setUProt] = useState('');
  const [uCreat, setUCreat] = useState('');
  const [uVol24, setUVol24] = useState('');

  // 9. Iron, PSA, BMI/BSA
  const [serumIron, setSerumIron] = useState('');
  const [tibc, setTibc] = useState('');
  const [uibc, setUibc] = useState('');
  const [totalPsa, setTotalPsa] = useState('');
  const [freePsa, setFreePsa] = useState('');
  const [prosVol, setProsVol] = useState('');
  const [wtKg, setWtKg] = useState('70');
  const [htCm, setHtCm] = useState('170');

  const renderResultRow = (key: string, label: string, valText: string, unit: string, note?: string, warn?: boolean) => (
    <div
      key={key}
      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
        warn
          ? 'bg-rose-50 border-rose-300 text-[#991B1B]'
          : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#152230]'
      }`}
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold truncate">{label}</div>
        {note && <div className="text-[10px] font-semibold opacity-85">{note}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono font-black text-sm tabular-nums">{valText}</span>
        {unit && <span className="text-[10px] font-semibold text-[#475569]">{unit}</span>}
        {valText !== '—' && !warn && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => copyValue(key, valText)}
            className="pl-btn-tactile p-1 bg-white hover:bg-[#E2E8F0] border border-[#94A3B8] rounded text-[#152230] cursor-pointer"
            title={isMr ? 'व्हॅल्यू कॉपी करा' : 'Copy value'}
          >
            {copiedKey === key ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
          </button>
        )}
      </div>
    </div>
  );

  // ==================== 1. DERIVED CBC / 7-PART ====================
  const hbN = parsePosNum(hb);
  const rbcN = parsePosNum(rbc);
  const pcvN = parsePosNum(pcv);
  const rdwN = parsePosNum(rdw);
  const rdwSdN = parsePosNum(rdwSd);
  const calcMcv = pcvN !== null && rbcN !== null && rbcN > 0 ? (pcvN * 10) / rbcN : null;
  const effMcv = parsePosNum(mcvIn) ?? calcMcv;
  const calcMch = hbN !== null && rbcN !== null && rbcN > 0 ? (hbN * 10) / rbcN : null;
  const mchc = hbN !== null && pcvN !== null && pcvN > 0 ? ((hbN * 100) / pcvN).toFixed(1) : '—';

  // Rule of 3 estimators / sanity check
  const estPcv = hbN !== null ? hbN * 3 : null;
  const estRbc = hbN !== null ? hbN / 3 : null;
  const estHb = pcvN !== null ? pcvN / 3 : null;
  const rule3Diff = estPcv !== null && pcvN !== null ? Math.abs(pcvN - estPcv) : null;

  const estRdwSd = effMcv !== null && rdwN !== null ? ((rdwN * effMcv) / 100).toFixed(1) : '—';
  const estRdwCv = effMcv !== null && effMcv > 0 && rdwSdN !== null ? ((rdwSdN / effMcv) * 100).toFixed(1) : '—';

  const rawWbcN = parsePosNum(wbc);
  const nrbcN = parsePosNum(nrbcPer100);
  const corrWbcNum = rawWbcN !== null && nrbcN !== null && nrbcN >= 0 ? (rawWbcN * 100) / (nrbcN + 100) : null;
  const effWbc = corrWbcNum ?? rawWbcN;
  const igPctN = parsePosNum(igPct);
  const absIg = effWbc !== null && igPctN !== null ? Math.round((effWbc * igPctN) / 100) : null;
  const absNrbc = effWbc !== null && nrbcN !== null ? Math.round((effWbc * nrbcN) / 100) : null;

  const pltN = parsePosNum(plt);
  const mpvN = parsePosNum(mpv);
  const pLccN = parsePosNum(pLcc);
  const pLcrInN = parsePosNum(pLcrIn);
  const neutN = parsePosNum(neut);
  const lymphN = parsePosNum(lymph);
  const monoN = parsePosNum(mono);
  const eosN = parsePosNum(eos);
  const basoN = parsePosNum(baso);
  const reticN = parsePosNum(retic);

  const diffParts = [neutN, lymphN, monoN, eosN, basoN].filter((x): x is number => x !== null);
  const diffSum = diffParts.length > 0 ? diffParts.reduce((a, b) => a + b, 0) + (igPctN ?? 0) : null;

  const ancNum = effWbc !== null && neutN !== null ? (effWbc * neutN) / 100 : null;
  const alcNum = effWbc !== null && lymphN !== null ? (effWbc * lymphN) / 100 : null;
  const amcNum = effWbc !== null && monoN !== null ? (effWbc * monoN) / 100 : null;
  const aecNum = effWbc !== null && eosN !== null ? (effWbc * eosN) / 100 : null;
  const abcNum = effWbc !== null && basoN !== null ? (effWbc * basoN) / 100 : null;
  const fmtAbsNote = (n: number | null) => (n !== null ? `${(n / 1000).toFixed(2)} ×10³/µL` : undefined);

  const nlr = neutN !== null && lymphN !== null && lymphN > 0 ? (neutN / lymphN).toFixed(2) : '—';
  const dnlr = effWbc !== null && ancNum !== null && effWbc - ancNum > 0 ? (ancNum / (effWbc - ancNum)).toFixed(2) : '—';
  const lmr = lymphN !== null && monoN !== null && monoN > 0 ? (lymphN / monoN).toFixed(2) : '—';
  const elr = eosN !== null && lymphN !== null && lymphN > 0 ? (eosN / lymphN).toFixed(3) : '—';
  const blr = basoN !== null && lymphN !== null && lymphN > 0 ? (basoN / lymphN).toFixed(3) : '—';
  const plr = pltN !== null && alcNum !== null && alcNum > 0 ? (pltN / alcNum).toFixed(1) : '—';
  const pltK = pltN !== null ? (pltN > 2000 ? pltN / 1000 : pltN) : null;
  const sii = pltK !== null && ancNum !== null && alcNum !== null && alcNum > 0 ? Math.round((pltK * ancNum) / alcNum).toString() : '—';
  const siri = ancNum !== null && amcNum !== null && alcNum !== null && alcNum > 0 ? (((ancNum / 1000) * (amcNum / 1000)) / (alcNum / 1000)).toFixed(2) : '—';
  const aisi = pltK !== null && ancNum !== null && amcNum !== null && alcNum !== null && alcNum > 0
    ? Math.round(((ancNum / 1000) * (amcNum / 1000) * pltK) / (alcNum / 1000)).toString()
    : '—';

  const mentzer = effMcv !== null && rbcN !== null && rbcN > 0 ? effMcv / rbcN : null;
  const mentzerNote = mentzer === null ? undefined : mentzer < 13 ? (isMr ? '<13: Thalassemia शक्यता' : '<13: Favors Thalassemia trait') : (isMr ? '>13: लोह कमतरता शक्यता' : '>13: Favors Iron deficiency');
  const shineLal = effMcv !== null && calcMch !== null ? ((effMcv * effMcv * calcMch) / 100).toFixed(0) : '—';
  const engFraser = effMcv !== null && hbN !== null && rbcN !== null ? (effMcv - 5 * hbN - rbcN - 3.4).toFixed(1) : '—';
  const greenKing = effMcv !== null && rdwN !== null && hbN !== null && hbN > 0 ? ((effMcv * effMcv * rdwN) / (hbN * 100)).toFixed(1) : '—';
  const srivastava = calcMch !== null && rbcN !== null && rbcN > 0 ? calcMch / rbcN : null;
  const ehsani = effMcv !== null && rbcN !== null ? effMcv - 10 * rbcN : null;
  const ricerca = rdwN !== null && rbcN !== null && rbcN > 0 ? rdwN / rbcN : null;
  const sirdah = effMcv !== null && rbcN !== null && hbN !== null ? effMcv - rbcN - 3 * hbN : null;

  const pctVal = pltK !== null && mpvN !== null ? ((pltK * mpvN) / 10000).toFixed(3) : '—';
  const pLcrVal = pLccN !== null && pltK !== null && pltK > 0 ? ((pLccN / pltK) * 100).toFixed(1) : '—';
  const estPLcc = pLcrInN !== null && pltK !== null ? ((pLcrInN / 100) * pltK).toFixed(1) : '—';

  const arcVal = reticN !== null && rbcN !== null ? (reticN * rbcN * 10).toFixed(1) : '—';
  const corrRetic = reticN !== null && pcvN !== null && pcvN > 0 ? reticN * (pcvN / 45) : null;
  const rpiMat = pcvN !== null ? (pcvN >= 35 ? 1.0 : pcvN >= 25 ? 1.5 : pcvN >= 15 ? 2.0 : 2.5) : 1.0;
  const rpi = corrRetic !== null ? (corrRetic / rpiMat).toFixed(2) : '—';

  // ==================== 2. DERIVED ELECTROLYTE ANALYZER ====================
  const naN = parsePosNum(na);
  const kN = parsePosNum(kVal);
  const clN = parsePosNum(cl);
  const hco3N = parsePosNum(hco3);
  const elAlbN = parsePosNum(elAlb);
  const elGlucN = parsePosNum(elGluc);
  const elBunN = parsePosNum(elBun);
  const elUreaN = parsePosNum(elUrea);
  const elEffBun = elBunN !== null ? elBunN : elUreaN !== null ? elUreaN / 2.1428 : null;
  const caN = parsePosNum(ca);
  const measIcaN = parsePosNum(measIca);
  const elPhN = parsePosNum(elPh);
  const phosN = parsePosNum(phos);
  const measOsmoN = parsePosNum(measOsmo);
  const elWtN = parsePosNum(elWt);
  const targetNaN = parsePosNum(targetNa);
  const elUNaN = parsePosNum(elUNa);
  const elUKN = parsePosNum(elUK);
  const elUClN = parsePosNum(elUCl);
  const elUOsmoN = parsePosNum(elUOsmo);
  const elSCrN = parsePosNum(elSCr);
  const elUCrN = parsePosNum(elUCr);

  const agNum = naN !== null && clN !== null && hco3N !== null ? naN - (clN + hco3N) : null;
  const agKNum = naN !== null && kN !== null && clN !== null && hco3N !== null ? naN + kN - (clN + hco3N) : null;
  const corrAgNum = agNum !== null && elAlbN !== null ? agNum + 2.5 * (4.0 - elAlbN) : null;
  const effAgForDelta = corrAgNum ?? agNum;
  const deltaGap = effAgForDelta !== null ? effAgForDelta - 12 : null;
  const deltaRatio =
    deltaGap !== null && hco3N !== null && 24 - hco3N !== 0 ? deltaGap / (24 - hco3N) : null;
  const deltaNote =
    deltaRatio === null || (hco3N !== null && hco3N >= 24)
      ? undefined
      : deltaRatio < 1
      ? '<1: HAGMA + Non-AG acidosis'
      : deltaRatio <= 2
      ? '1–2: Pure HAGMA'
      : '>2: HAGMA + Metabolic Alkalosis';

  const naKRatio = naN !== null && kN !== null && kN > 0 ? (naN / kN).toFixed(1) : '—';
  const naClRatio = naN !== null && clN !== null && clN > 0 ? (naN / clN).toFixed(2) : '—';
  const clNaRatio = clN !== null && naN !== null && naN > 0 ? (clN / naN).toFixed(2) : '—';
  const corrCl = clN !== null && naN !== null && naN > 0 ? (clN * (140 / naN)).toFixed(1) : '—';
  const corrNaKatz = naN !== null && elGlucN !== null ? (naN + 0.016 * (elGlucN - 100)).toFixed(1) : '—';
  const corrNaHillier = naN !== null && elGlucN !== null ? (naN + 0.024 * (elGlucN - 100)).toFixed(1) : '—';
  const calcOsmoNum =
    naN !== null && elGlucN !== null && elEffBun !== null ? 2 * naN + elGlucN / 18 + elEffBun / 2.8 : null;
  const osmoGap = measOsmoN !== null && calcOsmoNum !== null ? (measOsmoN - calcOsmoNum).toFixed(1) : '—';

  const tbw = elWtN !== null ? elWtN * (elGender === 'Male' ? 0.6 : 0.5) : null;
  const fwd = tbw !== null && naN !== null && naN > 140 ? (tbw * (naN / 140 - 1)).toFixed(2) : '—';
  const naDeficit = tbw !== null && naN !== null && targetNaN !== null && targetNaN > naN
    ? Math.round(tbw * (targetNaN - naN)).toString()
    : '—';

  const corrCaNum = caN !== null && elAlbN !== null ? caN + 0.8 * (4.0 - elAlbN) : null;
  const estIcaMg = corrCaNum !== null ? corrCaNum * 0.5 : null;
  const estIcaMmol = estIcaMg !== null ? estIcaMg * 0.25 : null;
  const icaAt74 =
    measIcaN !== null && elPhN !== null ? (measIcaN * Math.pow(10, -0.24 * (7.4 - elPhN))).toFixed(2) : '—';
  const caPhosProd = caN !== null && phosN !== null ? (caN * phosN).toFixed(1) : '—';

  const uagNum = elUNaN !== null && elUKN !== null && elUClN !== null ? elUNaN + elUKN - elUClN : null;
  const effSOsmo = measOsmoN ?? calcOsmoNum;
  const ttkg =
    elUKN !== null && kN !== null && kN > 0 && effSOsmo !== null && elUOsmoN !== null && elUOsmoN > 0
      ? ((elUKN * effSOsmo) / (kN * elUOsmoN)).toFixed(1)
      : '—';
  const fenaNum =
    elUNaN !== null && elSCrN !== null && naN !== null && elUCrN !== null && naN > 0 && elUCrN > 0
      ? ((elUNaN * elSCrN) / (naN * elUCrN)) * 100
      : null;

  // ==================== 3. DERIVED ABG GAS ANALYZER ====================
  const abgPhN = parsePosNum(abgPh);
  const abgPaco2N = parsePosNum(abgPaco2);
  const abgPao2N = parsePosNum(abgPao2);
  const abgHco3InN = parsePosNum(abgHco3In);
  const abgFio2N = parsePosNum(abgFio2);
  const abgSao2N = parsePosNum(abgSao2);
  const abgHbN = parsePosNum(abgHb);
  const abgAgeN = parsePosNum(abgAge);
  const abgMapN = parsePosNum(abgMap);
  const abgTempN = parsePosNum(abgTemp);

  const calcHco3Hh =
    abgPhN !== null && abgPaco2N !== null && abgPaco2N > 0
      ? 0.03 * abgPaco2N * Math.pow(10, abgPhN - 6.1)
      : null;
  const effAbgHco3 = abgHco3InN ?? calcHco3Hh;
  const hIon = abgPhN !== null ? Math.pow(10, 9 - abgPhN) : null;
  const tco2 = effAbgHco3 !== null && abgPaco2N !== null ? (effAbgHco3 + 0.03 * abgPaco2N).toFixed(1) : '—';
  const beEcf =
    effAbgHco3 !== null && abgPhN !== null
      ? (0.9287 * (effAbgHco3 - 24.4 + 14.83 * (abgPhN - 7.4))).toFixed(1)
      : '—';
  const beBlood =
    effAbgHco3 !== null && abgPhN !== null && abgHbN !== null
      ? ((1 - 0.014 * abgHbN) * (effAbgHco3 - 24.8 + (7.7 + 1.43 * abgHbN) * (abgPhN - 7.4))).toFixed(1)
      : '—';
  const estSbc = effAbgHco3 !== null && abgPaco2N !== null ? (effAbgHco3 + 0.08 * (40 - abgPaco2N)).toFixed(1) : '—';

  let acidBaseLabel = '—';
  let acidBaseWarn = false;
  if (abgPhN !== null && (abgPaco2N !== null || effAbgHco3 !== null)) {
    const pLow = abgPhN < 7.35;
    const pHigh = abgPhN > 7.45;
    const co2High = abgPaco2N !== null && abgPaco2N > 45;
    const co2Low = abgPaco2N !== null && abgPaco2N < 35;
    const hco3Low = effAbgHco3 !== null && effAbgHco3 < 22;
    const hco3High = effAbgHco3 !== null && effAbgHco3 > 26;
    if (pLow) {
      acidBaseWarn = true;
      if (co2High && hco3Low) acidBaseLabel = 'Mixed Acidosis (Resp + Met)';
      else if (co2High) acidBaseLabel = 'Respiratory Acidosis';
      else if (hco3Low) acidBaseLabel = 'Metabolic Acidosis';
      else acidBaseLabel = 'Acidemia';
    } else if (pHigh) {
      acidBaseWarn = true;
      if (co2Low && hco3High) acidBaseLabel = 'Mixed Alkalosis (Resp + Met)';
      else if (co2Low) acidBaseLabel = 'Respiratory Alkalosis';
      else if (hco3High) acidBaseLabel = 'Metabolic Alkalosis';
      else acidBaseLabel = 'Alkalemia';
    } else {
      acidBaseLabel =
        co2High || co2Low || hco3Low || hco3High
          ? 'Normal pH (Compensated / Mixed)'
          : 'Normal Acid-Base';
    }
  }

  const wintersMid = effAbgHco3 !== null ? 1.5 * effAbgHco3 + 8 : null;
  const metAlkPaco2 = effAbgHco3 !== null ? 0.7 * effAbgHco3 + 20 : null;
  const respAcAcute = abgPaco2N !== null && abgPaco2N > 40 ? (24 + 0.1 * (abgPaco2N - 40)).toFixed(1) : '—';
  const respAcChronic = abgPaco2N !== null && abgPaco2N > 40 ? (24 + 0.35 * (abgPaco2N - 40)).toFixed(1) : '—';
  const respAlkAcute = abgPaco2N !== null && abgPaco2N < 40 ? (24 - 0.2 * (40 - abgPaco2N)).toFixed(1) : '—';
  const respAlkChronic = abgPaco2N !== null && abgPaco2N < 40 ? (24 - 0.4 * (40 - abgPaco2N)).toFixed(1) : '—';

  const fio2Frac = abgFio2N !== null && abgFio2N > 0 ? abgFio2N / 100 : null;
  const pao2Alv = fio2Frac !== null && abgPaco2N !== null ? fio2Frac * 713 - abgPaco2N / 0.8 : null;
  const aaGradNum = pao2Alv !== null && abgPao2N !== null ? pao2Alv - abgPao2N : null;
  const expAa = abgAgeN !== null ? (abgAgeN / 4 + 4).toFixed(1) : '—';
  const pfRatioNum = abgPao2N !== null && fio2Frac !== null && fio2Frac > 0 ? abgPao2N / fio2Frac : null;
  const pfNote =
    pfRatioNum === null
      ? undefined
      : pfRatioNum > 400
      ? 'Normal (>400)'
      : pfRatioNum > 300
      ? 'Mild Hypoxemia'
      : pfRatioNum > 200
      ? 'Mild ARDS (201–300)'
      : pfRatioNum > 100
      ? 'Moderate ARDS (101–200)'
      : 'Severe ARDS (≤100)';
  const sfRatio = abgSao2N !== null && fio2Frac !== null && fio2Frac > 0 ? Math.round(abgSao2N / fio2Frac).toString() : '—';
  const aARatio = abgPao2N !== null && pao2Alv !== null && pao2Alv > 0 ? (abgPao2N / pao2Alv).toFixed(2) : '—';
  const oiVal = abgFio2N !== null && abgMapN !== null && abgPao2N !== null && abgPao2N > 0
    ? ((abgFio2N * abgMapN) / abgPao2N).toFixed(1)
    : '—';
  const cao2 =
    abgHbN !== null && abgSao2N !== null && abgPao2N !== null
      ? (1.34 * abgHbN * (abgSao2N / 100) + 0.003 * abgPao2N).toFixed(1)
      : '—';
  const phTempCorr =
    abgPhN !== null && abgTempN !== null ? (abgPhN - 0.0147 * (abgTempN - 37)).toFixed(3) : '—';
  const paco2TempCorr =
    abgPaco2N !== null && abgTempN !== null
      ? (abgPaco2N * Math.pow(10, 0.019 * (abgTempN - 37))).toFixed(1)
      : '—';

  // ==================== 4. DERIVED COAGULATION ANALYZER ====================
  const ptPatN = parsePosNum(ptPatient);
  const ptCtlN = parsePosNum(ptControl);
  const isiN = parsePosNum(isi);
  const mnptNums = mnptList
    .split(/[\s,;]+/)
    .map((s) => parseFloat(s))
    .filter((n) => Number.isFinite(n) && n > 0);
  const geoMnpt =
    mnptNums.length > 0
      ? Math.pow(mnptNums.reduce((acc, v) => acc * v, 1), 1 / mnptNums.length).toFixed(2)
      : '—';

  const ptRatioNum = ptPatN !== null && ptCtlN !== null && ptCtlN > 0 ? ptPatN / ptCtlN : null;
  const inrNum = ptRatioNum !== null && isiN !== null && isiN > 0 ? Math.pow(ptRatioNum, isiN) : null;
  const ptActivityPct = ptRatioNum !== null && ptRatioNum > 0 ? Math.min(150, Math.round(100 / ptRatioNum)) : null;

  const apttPatN = parsePosNum(apttPatient);
  const apttCtlN = parsePosNum(apttControl);
  const apttMixN = parsePosNum(apttMix);
  const apttRatio = apttPatN !== null && apttCtlN !== null && apttCtlN > 0 ? (apttPatN / apttCtlN).toFixed(2) : '—';
  const rosnerNum =
    apttMixN !== null && apttCtlN !== null && apttPatN !== null && apttPatN > 0
      ? ((apttMixN - apttCtlN) / apttPatN) * 100
      : null;
  const rosnerNote =
    rosnerNum === null
      ? undefined
      : rosnerNum < 12
      ? '<12%: Factor Deficiency'
      : rosnerNum <= 15
      ? '12–15%: Borderline'
      : '>15%: Inhibitor (Lupus AC / Factor VIII Ab)';

  const coagAgeN = parsePosNum(coagAge);
  const ageAdjDdimer = coagAgeN !== null ? (coagAgeN > 50 ? Math.round(coagAgeN * 10) : 500).toString() : '—';

  const ddFeuNgN = parsePosNum(ddFeuNg);
  const fibGlN = parsePosNum(fibGl);
  const dicPltN = parsePosNum(dicPlt);
  let dicScore: number | null = null;
  if (dicPltN !== null && ddFeuNgN !== null && ptPatN !== null && ptCtlN !== null && fibGlN !== null) {
    const pltK2 = dicPltN > 2000 ? dicPltN / 1000 : dicPltN;
    const pPts = pltK2 < 50 ? 2 : pltK2 < 100 ? 1 : 0;
    const dPts = ddFeuNgN >= 4000 ? 3 : ddFeuNgN >= 1000 ? 2 : 0;
    const ptDiff = ptPatN - ptCtlN;
    const ptPts = ptDiff >= 6 ? 2 : ptDiff >= 3 ? 1 : 0;
    const fPts = fibGlN < 1.0 ? 1 : 0;
    dicScore = pPts + dPts + ptPts + fPts;
  }

  // ==================== 5. DERIVED GLUCOSE & HbA1c ANALYZER ====================
  const a1cN = parsePosNum(hba1c);
  const eagMgNum = a1cN !== null && a1cN > 3 ? 28.7 * a1cN - 46.7 : null;
  const eagMmolNum = a1cN !== null && a1cN > 3 ? 1.5944 * a1cN - 2.594 : null;
  const a1cBand =
    a1cN === null
      ? undefined
      : a1cN < 5.7
      ? 'Normal (<5.7%)'
      : a1cN <= 6.4
      ? 'Prediabetes (5.7–6.4%)'
      : 'Diabetes (≥6.5%)';
  const meanGlucN = parsePosNum(meanGluc);
  const glucSdN = parsePosNum(glucSd);
  const estA1cFromMean = meanGlucN !== null ? ((meanGlucN + 46.7) / 28.7).toFixed(1) : '—';
  const gmiVal = meanGlucN !== null ? (3.31 + 0.02392 * meanGlucN).toFixed(1) : '—';
  const glucCv =
    glucSdN !== null && meanGlucN !== null && meanGlucN > 0 ? ((glucSdN / meanGlucN) * 100) : null;

  const wbGlucN = parsePosNum(wbGluc);
  const estPlasmaGluc = wbGlucN !== null ? (wbGlucN * 1.12).toFixed(0) : '—';
  const ogttFN = parsePosNum(ogttF);
  const ogtt1N = parsePosNum(ogtt1h);
  const ogtt2N = parsePosNum(ogtt2h);
  let ogttInterp = '—';
  if (ogttFN !== null || ogtt1N !== null || ogtt2N !== null) {
    if ((ogttFN !== null && ogttFN >= 126) || (ogtt2N !== null && ogtt2N >= 200)) ogttInterp = 'Diabetes Mellitus Range';
    else if ((ogttFN !== null && ogttFN >= 100) || (ogtt2N !== null && ogtt2N >= 140)) ogttInterp = 'Prediabetes (IFG / IGT)';
    else ogttInterp = 'Normal Glucose Tolerance';
  }
  const gdmFlag =
    (ogttFN !== null && ogttFN >= 92) ||
    (ogtt1N !== null && ogtt1N >= 180) ||
    (ogtt2N !== null && ogtt2N >= 153);

  const csfGlucN = parsePosNum(csfGluc);
  const srGlucCsfN = parsePosNum(serumGlucCsf);
  const csfRatioNum = csfGlucN !== null && srGlucCsfN !== null && srGlucCsfN > 0 ? csfGlucN / srGlucCsfN : null;

  const fInsN = parsePosNum(fastInsulin);
  const fGlucN = parsePosNum(fastGluc);
  const homaIr = fInsN !== null && fGlucN !== null ? ((fInsN * fGlucN) / 405).toFixed(2) : '—';
  const fGlucMmol = fGlucN !== null ? fGlucN / 18.0182 : null;
  const homaB = fInsN !== null && fGlucMmol !== null && fGlucMmol > 3.5 ? ((20 * fInsN) / (fGlucMmol - 3.5)).toFixed(1) : '—';
  const quicki = fInsN !== null && fGlucN !== null && fInsN > 0 && fGlucN > 0 ? (1 / (Math.log10(fInsN) + Math.log10(fGlucN))).toFixed(3) : '—';
  const giRatio = fInsN !== null && fInsN > 0 && fGlucN !== null ? (fGlucN / fInsN).toFixed(1) : '—';

  // ==================== 6. DERIVED LIPID ====================
  const cholN = parsePosNum(chol);
  const trigN = parsePosNum(trig);
  const hdlN = parsePosNum(hdl);
  const tgInvalid = trigN !== null && trigN >= 400;
  const vldlNum = trigN !== null && !tgInvalid ? trigN / 5 : null;
  const ldlNum = cholN !== null && hdlN !== null && vldlNum !== null ? cholN - hdlN - vldlNum : null;
  const tgHdlRatio = trigN !== null && hdlN !== null && hdlN > 0 ? (trigN / hdlN).toFixed(2) : '—';
  const aip = trigN !== null && hdlN !== null && trigN > 0 && hdlN > 0 ? Math.log10((trigN / 88.57) / (hdlN / 38.67)).toFixed(2) : '—';

  // ==================== 7. DERIVED LFT, MELD, SAAG & LIGHT'S ====================
  const tbN = parsePosNum(tbili);
  const dbN = parsePosNum(dbili);
  const tpN = parsePosNum(tp);
  const albN = parsePosNum(alb);
  const astN = parsePosNum(ast);
  const altN = parsePosNum(alt);
  const astUlnN = parsePosNum(astUln);
  const lftAgeN = parsePosNum(lftAge);
  const lftPltN = parsePosNum(lftPlt);
  const ibVal = tbN !== null && dbN !== null && tbN >= dbN ? (tbN - dbN).toFixed(2) : '—';
  const globNum = tpN !== null && albN !== null && tpN >= albN ? tpN - albN : null;
  const agVal = globNum !== null && globNum > 0 && albN !== null ? (albN / globNum).toFixed(2) : '—';
  const deRitis = astN !== null && altN !== null && altN > 0 ? (astN / altN).toFixed(2) : '—';
  const pltThou = lftPltN !== null ? (lftPltN > 2000 ? lftPltN / 1000 : lftPltN) : null;
  const apri = astN !== null && astUlnN !== null && astUlnN > 0 && pltThou !== null && pltThou > 0
    ? (((astN / astUlnN) / pltThou) * 100).toFixed(2)
    : '—';
  const fib4 = lftAgeN !== null && astN !== null && altN !== null && altN > 0 && pltThou !== null && pltThou > 0
    ? ((lftAgeN * astN) / (pltThou * Math.sqrt(altN))).toFixed(2)
    : '—';
  const meldInrN = parsePosNum(meldInr);
  const meldCrN = parsePosNum(meldCr);
  const meldScore =
    tbN !== null && meldInrN !== null && meldCrN !== null
      ? Math.round(
          3.78 * Math.log(Math.max(1, tbN)) +
            11.2 * Math.log(Math.max(1, meldInrN)) +
            9.57 * Math.log(Math.min(4, Math.max(1, meldCrN))) +
            6.43
        ).toString()
      : '—';
  const ascAlbN = parsePosNum(ascAlb);
  const saagNum = albN !== null && ascAlbN !== null ? albN - ascAlbN : null;
  const flProtN = parsePosNum(flProt);
  const flLdhN = parsePosNum(flLdh);
  const srLdhN = parsePosNum(srLdh);
  const srLdhUlnN = parsePosNum(srLdhUln);
  const lProtRatio = flProtN !== null && tpN !== null && tpN > 0 ? flProtN / tpN : null;
  const lLdhRatio = flLdhN !== null && srLdhN !== null && srLdhN > 0 ? flLdhN / srLdhN : null;
  const lightsExudate =
    (lProtRatio !== null && lProtRatio > 0.5) ||
    (lLdhRatio !== null && lLdhRatio > 0.6) ||
    (flLdhN !== null && srLdhUlnN !== null && flLdhN > (2 / 3) * srLdhUlnN);

  // ==================== 8. DERIVED KFT & URINE ====================
  const ureaN = parsePosNum(urea);
  const bunN = parsePosNum(bun);
  const creatN = parsePosNum(creat);
  const ageN = parsePosNum(kftAge);
  const kftWtN = parsePosNum(kftWt);
  const kftHtN = parsePosNum(kftHt);
  const effBun = bunN !== null ? bunN : ureaN !== null ? ureaN / 2.1428 : null;
  const effUrea = ureaN !== null ? ureaN : bunN !== null ? bunN * 2.1428 : null;
  const ucRatio = effUrea !== null && creatN !== null && creatN > 0 ? (effUrea / creatN).toFixed(1) : '—';
  const bcRatio = effBun !== null && creatN !== null && creatN > 0 ? (effBun / creatN).toFixed(1) : '—';

  let egfrCkd = '—';
  let egfrStage = '';
  let egfrMdrd = '—';
  if (creatN !== null && creatN > 0 && ageN !== null && ageN >= 18) {
    const isF = kftGender === 'Female';
    const kappa = isF ? 0.7 : 0.9;
    const alpha = isF ? -0.241 : -0.302;
    const mult = isF ? 1.012 : 1.0;
    const ratio = creatN / kappa;
    const val = Math.round(
      142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, ageN) * mult
    );
    egfrCkd = String(val);
    egfrStage = val >= 90 ? 'G1 (Normal)' : val >= 60 ? 'G2 (Mild)' : val >= 45 ? 'G3a' : val >= 30 ? 'G3b' : val >= 15 ? 'G4' : 'G5 (Failure)';
    egfrMdrd = String(Math.round(175 * Math.pow(creatN, -1.154) * Math.pow(ageN, -0.203) * (isF ? 0.742 : 1)));
  }
  const cgCrCl = creatN !== null && creatN > 0 && ageN !== null && ageN < 140 && kftWtN !== null && kftWtN > 0
    ? Math.round((((140 - ageN) * kftWtN) / (72 * creatN)) * (kftGender === 'Female' ? 0.85 : 1)).toString()
    : '—';
  const schwartzEgfr = creatN !== null && creatN > 0 && kftHtN !== null && kftHtN > 0
    ? Math.round((0.413 * kftHtN) / creatN).toString()
    : '—';

  const mAlbN = parsePosNum(microAlb);
  const uProtN = parsePosNum(uProt);
  const uCreatN = parsePosNum(uCreat);
  const uVolN = parsePosNum(uVol24);
  const uacrNum = mAlbN !== null && uCreatN !== null && uCreatN > 0 ? (mAlbN / uCreatN) * 100 : null;
  const uacrStage = uacrNum === null ? '' : uacrNum < 30 ? 'A1 (Normal)' : uacrNum <= 300 ? 'A2 (Micro)' : 'A3 (Macro)';
  const upcrVal = uProtN !== null && uCreatN !== null && uCreatN > 0 ? (uProtN / uCreatN).toFixed(2) : '—';
  const crClVal = uCreatN !== null && uVolN !== null && uVolN > 0 && creatN !== null && creatN > 0
    ? ((uCreatN * uVolN) / (creatN * 1440)).toFixed(1)
    : '—';

  // ==================== 9. DERIVED IRON, PSA, BMI/BSA ====================
  const ironN = parsePosNum(serumIron);
  const tibcN = parsePosNum(tibc);
  const uibcN = parsePosNum(uibc);
  const effTibc = tibcN ?? (ironN !== null && uibcN !== null ? ironN + uibcN : null);
  const effUibc = uibcN ?? (tibcN !== null && ironN !== null ? Math.max(0, tibcN - ironN) : null);
  const tsat = ironN !== null && effTibc !== null && effTibc > 0 ? ((ironN / effTibc) * 100).toFixed(1) : '—';
  const estTransferrin = effTibc !== null ? (0.7 * effTibc).toFixed(1) : '—';

  const tPsaN = parsePosNum(totalPsa);
  const fPsaN = parsePosNum(freePsa);
  const pVolN = parsePosNum(prosVol);
  const freePsaPct = fPsaN !== null && tPsaN !== null && tPsaN > 0 ? ((fPsaN / tPsaN) * 100).toFixed(1) : '—';
  const psaDensity = tPsaN !== null && pVolN !== null && pVolN > 0 ? (tPsaN / pVolN).toFixed(3) : '—';

  const wtN = parsePosNum(wtKg);
  const htN = parsePosNum(htCm);
  const bmiNum = wtN !== null && htN !== null && htN > 0 ? wtN / Math.pow(htN / 100, 2) : null;
  const bmiStatus = bmiNum === null ? '' : bmiNum < 18.5 ? (isMr ? 'कमी वजन' : 'Underweight') : bmiNum < 25 ? (isMr ? 'सामान्य' : 'Normal') : bmiNum < 30 ? (isMr ? 'जास्त वजन' : 'Overweight') : (isMr ? 'लठ्ठपणा' : 'Obese');
  const bsa = wtN !== null && htN !== null && wtN > 0 && htN > 0 ? Math.sqrt((htN * wtN) / 3600).toFixed(2) : '—';

  const inputCls =
    'w-full min-h-[34px] px-2 py-1 bg-white border border-[#94A3B8] focus:border-[#0F766E] rounded-lg text-xs font-mono font-bold text-[#152230] focus:outline-hidden focus:ring-2 focus:ring-[#0F766E]/30';
  const labelCls = 'block text-[11px] font-bold text-[#334155] mb-0.5 truncate';
  const sectionHdrCls = 'text-[10px] font-black uppercase tracking-wide text-[#475569] pt-1.5';

  return (
    <div className="space-y-2.5 text-[#152230]">
      {/* 1-CLICK GIANT MODE SWITCHER */}
      <div
        className="grid grid-cols-2 gap-2 p-1 bg-[#DCE2E9] rounded-xl border-2 border-[#7C8B9E]"
        role="tablist"
        aria-label={isMr ? 'कॅल्क्युलेटर प्रकार निवडा' : 'Switch Calculator Mode'}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'regular'}
          onClick={() => setMode('regular')}
          className={`pl-btn-tactile min-h-[42px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
            mode === 'regular'
              ? 'bg-[#0F766E] text-white border-[#0A4F49]'
              : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">{isMr ? 'साधे (Casio)' : 'Regular (Casio)'}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === 'lab'}
          onClick={() => setMode('lab')}
          className={`pl-btn-tactile min-h-[42px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
            mode === 'lab'
              ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
              : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
          }`}
        >
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span className="truncate">{isMr ? 'लॅब कॅल्क्युलेशन' : 'Lab Formulas'}</span>
        </button>
      </div>

      {/* ==================== MODE 1: REGULAR CASIO CALCULATOR ==================== */}
      {mode === 'regular' && (
        <div className="space-y-2">
          <div className="p-3 bg-[#E9F0EA] border-2 border-[#64748B] rounded-xl shadow-inner text-right">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#334155] min-h-[16px]">
              <div className="flex items-center gap-1.5">
                {memory !== 0 && (
                  <span className="px-1.5 py-0.2 bg-[#152230] text-white rounded text-[10px] font-mono">
                    M={formatCalcNumber(memory)}
                  </span>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowHistory((s) => !s)}
                  className="px-1.5 py-0.5 rounded bg-white/80 hover:bg-white border border-[#94A3B8] text-[10px] font-extrabold text-[#152230] cursor-pointer"
                >
                  {showHistory ? (isMr ? 'हिस्ट्री लपवा' : 'Hide Tape') : `${isMr ? 'हिस्ट्री' : 'Tape'} (${history.length})`}
                </button>
              </div>
              <span className="font-mono text-[#475569] truncate max-w-[60%]">{expression || '\u00A0'}</span>
            </div>

            <div className="flex items-end justify-end gap-2 mt-1">
              <div className="font-mono font-black text-2xl sm:text-3xl text-[#0F172A] tracking-tight tabular-nums break-all leading-tight" aria-live="polite">
                {display}
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => copyValue('calc-main', display)}
                className="pl-btn-tactile p-1.5 bg-white hover:bg-[#F1F5F9] border border-[#64748B] rounded-lg text-[#152230] cursor-pointer shrink-0"
                title={isMr ? 'उत्तर कॉपी करा' : 'Copy result'}
              >
                {copiedKey === 'calc-main' ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {showHistory && (
            <div className="max-h-28 overflow-y-auto bg-white border border-[#94A3B8] rounded-lg p-1.5 space-y-1">
              {history.length === 0 ? (
                <div className="text-center text-[11px] text-[#64748B] py-1.5">
                  {isMr ? 'अजून कोणताही हिशोब नाही.' : 'No calculations yet.'}
                </div>
              ) : (
                history.map((h, i) => (
                  <button
                    key={`${h.expr}-${i}`}
                    type="button"
                    onClick={() => {
                      setDisplay(h.result);
                      setWaitingForOperand(false);
                    }}
                    className="w-full px-2 py-1 rounded hover:bg-[#EFF6FF] flex items-center justify-between text-xs font-mono cursor-pointer text-left"
                  >
                    <span className="text-[#475569] truncate mr-2">{h.expr} =</span>
                    <span className="font-black text-[#0F766E] shrink-0">{h.result}</span>
                  </button>
                ))
              )}
            </div>
          )}

          <div className="grid grid-cols-5 gap-1.5">
            {[
              { lbl: 'MC', fn: memClear },
              { lbl: 'MR', fn: memRecall },
              { lbl: 'M+', fn: memAdd },
              { lbl: 'M−', fn: memSub },
              { lbl: '√', fn: applySqrt },
            ].map((b) => (
              <button
                key={b.lbl}
                type="button"
                tabIndex={-1}
                onClick={b.fn}
                className="pl-btn-tactile min-h-[34px] rounded-lg bg-[#E7ECF2] hover:bg-[#D7E0EA] border border-[#7C8B9E] text-xs font-extrabold text-[#152230] cursor-pointer"
              >
                {b.lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button type="button" tabIndex={-1} onClick={allClear} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#DC2626] text-sm font-black text-[#991B1B] cursor-pointer">AC</button>
            <button type="button" tabIndex={-1} onClick={clearEntry} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#B45309] text-sm font-black text-[#78350F] cursor-pointer">C</button>
            <button type="button" tabIndex={-1} onClick={backspace} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#E7ECF2] hover:bg-[#D7E0EA] border border-[#64748B] text-[#152230] flex items-center justify-center cursor-pointer" title="Backspace"><Delete className="w-4 h-4" /></button>
            <button type="button" tabIndex={-1} onClick={() => applyOperator('/')} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">÷</button>

            {['7', '8', '9'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('*')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">×</button>

            {['4', '5', '6'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('-')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">−</button>

            {['1', '2', '3'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('+')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">+</button>

            <button type="button" tabIndex={-1} onClick={toggleSign} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#64748B] text-sm font-black text-[#152230] cursor-pointer">+/−</button>
            <button type="button" tabIndex={-1} onClick={() => inputDigit('0')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">0</button>
            <button type="button" tabIndex={-1} onClick={inputDot} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-xl font-black text-[#152230] cursor-pointer">.</button>
            <button type="button" tabIndex={-1} onClick={applyPercent} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#B45309] text-base font-black text-[#78350F] cursor-pointer">%</button>

            <button type="button" tabIndex={-1} onClick={calculateEquals} className="col-span-4 pl-btn-tactile min-h-[46px] rounded-xl bg-[#0F766E] hover:bg-[#0D625B] border border-[#0A4F49] text-xl font-black text-white cursor-pointer">=</button>
          </div>

          <div className="text-[11px] font-semibold text-[#475569] text-center">
            {isMr ? 'कीबोर्ड NumPad ने थेट आकडे व +, −, *, /, Enter वापरता येतात.' : 'Use keyboard NumPad directly for 0-9, +, −, *, /, %, Enter.'}
          </div>
        </div>
      )}

      {/* ==================== MODE 2: ALL 6 ANALYZERS + BIOCHEMISTRY LAB FORMULAS ==================== */}
      {mode === 'lab' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'cbc', lbl: 'CBC / 7-Part' },
                { id: 'elec', lbl: 'Electrolyte' },
                { id: 'abg', lbl: 'ABG' },
                { id: 'coag', lbl: 'Coagulation' },
                { id: 'gluc', lbl: 'Glucose / HbA1c' },
                { id: 'lipid', lbl: 'Lipid' },
                { id: 'lft', lbl: 'LFT / Fluid' },
                { id: 'kft', lbl: 'KFT / Urine' },
                { id: 'misc', lbl: 'Iron / PSA / BMI' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                tabIndex={-1}
                onClick={() => setLabCat(c.id)}
                className={`pl-btn-tactile min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                  labCat === c.id
                    ? 'bg-[#17324D] text-white border-[#0F2235]'
                    : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
                }`}
              >
                {c.lbl}
              </button>
            ))}
          </div>

          {/* ---- 1. CBC CELL COUNTER (3/5/6/7-PART) ---- */}
          {labCat === 'cbc' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-[#17324D]">
                  {isMr ? 'CBC सेल काऊंटर (3/5/6/7-Part)' : 'CBC Cell Counter (3/5/6/7-Part)'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setHb(''); setRbc(''); setPcv(''); setMcvIn(''); setRdw(''); setRdwSd('');
                    setWbc(''); setNrbcPer100(''); setIgPct(''); setPlt(''); setMpv('');
                    setPLcc(''); setPLcrIn(''); setNeut(''); setLymph(''); setMono('');
                    setEos(''); setBaso(''); setRetic('');
                  }}
                  className="text-[11px] font-bold text-[#475569] hover:text-[#991B1B] flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> {isMr ? 'साफ' : 'Clear'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Hb (g/dL)</label><input type="number" step="0.1" value={hb} onChange={(e) => setHb(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>RBC (mill)</label><input type="number" step="0.01" value={rbc} onChange={(e) => setRbc(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>PCV (%)</label><input type="number" step="0.1" value={pcv} onChange={(e) => setPcv(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>MCV (opt)</label><input type="number" step="0.1" value={mcvIn} onChange={(e) => setMcvIn(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>RDW-CV (%)</label><input type="number" step="0.1" value={rdw} onChange={(e) => setRdw(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>RDW-SD (fL)</label><input type="number" step="0.1" value={rdwSd} onChange={(e) => setRdwSd(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>WBC (/cumm)</label><input type="number" value={wbc} onChange={(e) => setWbc(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>NRBC /100WBC</label><input type="number" step="0.1" value={nrbcPer100} onChange={(e) => setNrbcPer100(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>IG (%)</label><input type="number" step="0.1" value={igPct} onChange={(e) => setIgPct(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Platelet</label><input type="number" value={plt} onChange={(e) => setPlt(e.target.value)} className={inputCls} placeholder="/cumm or K" /></div>
                <div><label className={labelCls}>MPV (fL)</label><input type="number" step="0.1" value={mpv} onChange={(e) => setMpv(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>P-LCC (10⁹/L)</label><input type="number" step="1" value={pLcc} onChange={(e) => setPLcc(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>P-LCR (% opt)</label><input type="number" step="0.1" value={pLcrIn} onChange={(e) => setPLcrIn(e.target.value)} className={inputCls} /></div>
                <div className="col-span-2"><label className={labelCls}>Reticulocyte (%)</label><input type="number" step="0.1" value={retic} onChange={(e) => setRetic(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-5 gap-1">
                <div><label className={labelCls}>Neut%</label><input type="number" value={neut} onChange={(e) => setNeut(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Lym%</label><input type="number" value={lymph} onChange={(e) => setLymph(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Mono%</label><input type="number" value={mono} onChange={(e) => setMono(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Eos%</label><input type="number" value={eos} onChange={(e) => setEos(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Baso%</label><input type="number" value={baso} onChange={(e) => setBaso(e.target.value)} className={inputCls} /></div>
              </div>

              <div className="space-y-1">
                <div className={sectionHdrCls}>Rule of 3 Check & Quick Estimators</div>
                <div className="grid grid-cols-3 gap-1">
                  {renderResultRow('est-pcv', 'Est. PCV', estPcv !== null ? estPcv.toFixed(1) : '—', '%', rule3Diff !== null && rule3Diff > 3 ? 'Check mismatch!' : undefined, rule3Diff !== null && rule3Diff > 3)}
                  {renderResultRow('est-rbc', 'Est. RBC', estRbc !== null ? estRbc.toFixed(2) : '—', 'mill')}
                  {renderResultRow('est-hb', 'Est. Hb', estHb !== null ? estHb.toFixed(1) : '—', 'g/dL')}
                </div>

                <div className={sectionHdrCls}>RBC Indices, RDW Est. & Anemia Discriminants</div>
                <div className="grid grid-cols-3 gap-1">
                  {renderResultRow('mcv', 'MCV', calcMcv !== null ? calcMcv.toFixed(1) : '—', 'fL')}
                  {renderResultRow('mch', 'MCH', calcMch !== null ? calcMch.toFixed(1) : '—', 'pg')}
                  {renderResultRow('mchc', 'MCHC', mchc, 'g/dL')}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {renderResultRow('rdw-sd-est', 'Est. RDW-SD', estRdwSd, 'fL')}
                  {renderResultRow('rdw-cv-est', 'Est. RDW-CV', estRdwCv, '%')}
                </div>
                {renderResultRow('mentzer', 'Mentzer (MCV/RBC)', mentzer !== null ? mentzer.toFixed(1) : '—', '', mentzerNote)}
                {renderResultRow('sriv', 'Srivastava (MCH/RBC)', srivastava !== null ? srivastava.toFixed(2) : '—', '', srivastava !== null ? (srivastava < 3.8 ? '<3.8: Thalassemia' : '>3.8: IDA') : undefined)}
                {renderResultRow('ehsani', 'Ehsani (MCV−10×RBC)', ehsani !== null ? ehsani.toFixed(1) : '—', '', ehsani !== null ? (ehsani < 15 ? '<15: Thalassemia' : '>15: IDA') : undefined)}
                {renderResultRow('ricerca', 'Ricerca (RDW/RBC)', ricerca !== null ? ricerca.toFixed(2) : '—', '', ricerca !== null ? (ricerca < 4.4 ? '<4.4: Thalassemia' : '>4.4: IDA') : undefined)}
                {renderResultRow('sirdah', 'Sirdah (MCV−RBC−3Hb)', sirdah !== null ? sirdah.toFixed(1) : '—', '', sirdah !== null ? (sirdah < 27 ? '<27: Thalassemia' : '>27: IDA') : undefined)}
                {renderResultRow('shine', 'Shine-Lal Index', shineLal, '')}
                {renderResultRow('eng', 'England-Fraser Index', engFraser, '')}
                {renderResultRow('gk', 'Green-King Index', greenKing, '')}
                {renderResultRow('arc', 'Absolute Retic (ARC)', arcVal, '×10³/µL', 'Normal: 25–100')}
                {renderResultRow('cretic', 'Corrected Retic Count', corrRetic !== null ? corrRetic.toFixed(2) : '—', '%')}
                {renderResultRow('rpi', 'RPI (Retic Prod. Index)', rpi, 'Idx', `MF: ${rpiMat.toFixed(1)}`)}

                <div className={sectionHdrCls}>7-Part Absolute Counts & Corrected WBC</div>
                {diffSum !== null && renderResultRow('diffsum', 'Differential Sum Check', diffSum.toFixed(1), '%', Math.abs(diffSum - 100) > 1 ? 'Should total 100%' : 'OK', Math.abs(diffSum - 100) > 1)}
                {renderResultRow('cwbc', 'Corrected WBC (NRBC)', corrWbcNum !== null ? Math.round(corrWbcNum).toString() : '—', '/cumm', fmtAbsNote(corrWbcNum))}
                {renderResultRow('anc', 'Absolute Neutrophil (ANC)', ancNum !== null ? Math.round(ancNum).toString() : '—', '/cumm', fmtAbsNote(ancNum))}
                {renderResultRow('alc', 'Absolute Lymphocyte (ALC)', alcNum !== null ? Math.round(alcNum).toString() : '—', '/cumm', fmtAbsNote(alcNum))}
                {renderResultRow('amc', 'Absolute Monocyte (AMC)', amcNum !== null ? Math.round(amcNum).toString() : '—', '/cumm', fmtAbsNote(amcNum))}
                {renderResultRow('aec', 'Absolute Eosinophil (AEC)', aecNum !== null ? Math.round(aecNum).toString() : '—', '/cumm', fmtAbsNote(aecNum))}
                {renderResultRow('abc', 'Absolute Basophil (ABC)', abcNum !== null ? Math.round(abcNum).toString() : '—', '/cumm', fmtAbsNote(abcNum))}
                {renderResultRow('aig', 'Absolute Imm. Gran. (IG#)', absIg !== null ? String(absIg) : '—', '/cumm', fmtAbsNote(absIg))}
                {renderResultRow('anrbc', 'Absolute NRBC (NRBC#)', absNrbc !== null ? String(absNrbc) : '—', '/cumm', fmtAbsNote(absNrbc))}

                <div className={sectionHdrCls}>Inflammatory & Platelet Indices</div>
                {renderResultRow('nlr', 'NLR (Neut / Lymph)', nlr, 'Ratio')}
                {renderResultRow('dnlr', 'dNLR (ANC / [WBC−ANC])', dnlr, 'Ratio')}
                {renderResultRow('lmr', 'LMR (Lymph / Mono)', lmr, 'Ratio')}
                {renderResultRow('elr', 'ELR (Eos / Lymph)', elr, 'Ratio')}
                {renderResultRow('blr', 'BLR (Baso / Lymph)', blr, 'Ratio')}
                {renderResultRow('plr', 'PLR (Platelet / ALC)', plr, 'Ratio')}
                {renderResultRow('sii', 'SII (Plt × ANC / ALC)', sii, 'Idx')}
                {renderResultRow('siri', 'SIRI (ANC × AMC / ALC)', siri, 'Idx')}
                {renderResultRow('aisi', 'AISI / PIV (ANC×AMC×Plt/ALC)', aisi, 'Idx')}
                {renderResultRow('pct', 'PCT (Plateletcrit)', pctVal, '%')}
                {renderResultRow('plcr', 'P-LCR (from P-LCC / Plt)', pLcrVal, '%')}
                {renderResultRow('plcc-est', 'Est. P-LCC (from P-LCR%)', estPLcc, '10⁹/L')}
              </div>
            </div>
          )}

          {/* ---- 2. ELECTROLYTE ANALYZER ---- */}
          {labCat === 'elec' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-[#17324D]">
                  {isMr ? 'इलेक्ट्रोलाईट अ‍ॅनालायझर (Na, K, Cl, iCa, Osmo)' : 'Electrolyte Analyzer (Na, K, Cl, iCa, Osmo)'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNa(''); setKVal(''); setCl(''); setHco3(''); setElGluc(''); setElBun(''); setElUrea('');
                    setCa(''); setMeasIca(''); setPhos(''); setMeasOsmo(''); setElUNa(''); setElUK('');
                    setElUCl(''); setElUOsmo(''); setElSCr(''); setElUCr('');
                  }}
                  className="text-[11px] font-bold text-[#475569] hover:text-[#991B1B] flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> {isMr ? 'साफ' : 'Clear'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Na+ (mmol/L)</label><input type="number" step="0.1" value={na} onChange={(e) => setNa(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>K+ (mmol/L)</label><input type="number" step="0.1" value={kVal} onChange={(e) => setKVal(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Cl− (mmol/L)</label><input type="number" step="0.1" value={cl} onChange={(e) => setCl(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>HCO₃− (mmol/L)</label><input type="number" step="0.1" value={hco3} onChange={(e) => setHco3(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Albumin (g/dL)</label><input type="number" step="0.1" value={elAlb} onChange={(e) => setElAlb(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Glucose (mg/dL)</label><input type="number" value={elGluc} onChange={(e) => setElGluc(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>BUN (mg/dL)</label><input type="number" step="0.1" value={elBun} onChange={(e) => setElBun(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urea (opt)</label><input type="number" step="0.1" value={elUrea} onChange={(e) => setElUrea(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Meas. Osmo</label><input type="number" value={measOsmo} onChange={(e) => setMeasOsmo(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Total Ca (mg/dL)</label><input type="number" step="0.1" value={ca} onChange={(e) => setCa(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Meas iCa (mmol)</label><input type="number" step="0.01" value={measIca} onChange={(e) => setMeasIca(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>pH (for iCa)</label><input type="number" step="0.01" value={elPh} onChange={(e) => setElPh(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Phosphorus</label><input type="number" step="0.1" value={phos} onChange={(e) => setPhos(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Weight (kg)</label><input type="number" value={elWt} onChange={(e) => setElWt(e.target.value)} className={inputCls} /></div>
                <div>
                  <label className={labelCls}>Sex (TBW)</label>
                  <select value={elGender} onChange={(e) => setElGender(e.target.value as 'Male' | 'Female')} className={inputCls}>
                    <option value="Male">Male (0.6)</option>
                    <option value="Female">Female (0.5)</option>
                  </select>
                </div>
                <div className="col-span-3"><label className={labelCls}>Target Na+ (for Na Deficit)</label><input type="number" value={targetNa} onChange={(e) => setTargetNa(e.target.value)} className={inputCls} /></div>
              </div>

              <div className="space-y-1">
                <div className={sectionHdrCls}>Anion Gap, Delta Gap & Electrolyte Ratios</div>
                {renderResultRow('agap', 'Anion Gap (Na−[Cl+HCO3])', agNum !== null ? agNum.toFixed(1) : '—', 'mmol/L', 'Normal: 8–12')}
                {renderResultRow('agapk', 'Anion Gap (+K)', agKNum !== null ? agKNum.toFixed(1) : '—', 'mmol/L', 'Normal: 12–16')}
                {renderResultRow('corr-ag', 'Albumin-Corrected AG (Figge)', corrAgNum !== null ? corrAgNum.toFixed(1) : '—', 'mmol/L')}
                {renderResultRow('dgap', 'Delta Gap (Corr AG − 12)', deltaGap !== null ? deltaGap.toFixed(1) : '—', 'mmol/L')}
                {renderResultRow('dratio', 'Delta Ratio (ΔAG / ΔHCO3)', deltaRatio !== null && Number.isFinite(deltaRatio) ? deltaRatio.toFixed(2) : '—', 'Ratio', deltaNote)}
                <div className="grid grid-cols-3 gap-1">
                  {renderResultRow('na-k', 'Na / K', naKRatio, '')}
                  {renderResultRow('na-cl', 'Na / Cl', naClRatio, '')}
                  {renderResultRow('cl-na', 'Cl / Na', clNaRatio, '')}
                </div>
                {renderResultRow('corr-cl', 'Corrected Chloride', corrCl, 'mmol/L')}
                {renderResultRow('corr-na', 'Corrected Na (Katz, gluc ≤400)', corrNaKatz, 'mmol/L')}
                {renderResultRow('corr-na2', 'Corrected Na (Hillier, gluc >400)', corrNaHillier, 'mmol/L')}
                {renderResultRow('osmo', 'Serum Osmolality (calc)', calcOsmoNum !== null ? calcOsmoNum.toFixed(1) : '—', 'mOsm/kg')}
                {renderResultRow('osmo-gap', 'Osmolar Gap', osmoGap, 'mOsm/kg', 'Normal <10')}

                <div className={sectionHdrCls}>Calcium, Free Water & Sodium Deficit</div>
                {renderResultRow('corr-ca', 'Corrected Calcium (Payne)', corrCaNum !== null ? corrCaNum.toFixed(2) : '—', 'mg/dL')}
                {renderResultRow('est-ica', 'Est. Ionized Ca (~50% Corr Ca)', estIcaMmol !== null ? estIcaMmol.toFixed(2) : '—', 'mmol/L', estIcaMg !== null ? `≈ ${estIcaMg.toFixed(2)} mg/dL` : undefined)}
                {renderResultRow('ica-74', 'iCa Normalized to pH 7.40', icaAt74, 'mmol/L')}
                {renderResultRow('cap', 'Ca × P Product', caPhosProd, 'mg²/dL²', 'Target <55')}
                {renderResultRow('fwd', 'Free Water Deficit (Na >140)', fwd, 'L')}
                {renderResultRow('na-def', 'Sodium Deficit (Na < Target)', naDeficit, 'mEq')}
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Urine Na</label><input type="number" value={elUNa} onChange={(e) => setElUNa(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine K</label><input type="number" value={elUK} onChange={(e) => setElUK(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine Cl</label><input type="number" value={elUCl} onChange={(e) => setElUCl(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine Osmo</label><input type="number" value={elUOsmo} onChange={(e) => setElUOsmo(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Serum Creat</label><input type="number" step="0.01" value={elSCr} onChange={(e) => setElSCr(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine Creat</label><input type="number" value={elUCr} onChange={(e) => setElUCr(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('uag', 'Urine Anion Gap (UNa+UK−UCl)', uagNum !== null ? uagNum.toFixed(1) : '—', 'mmol/L', uagNum !== null ? (uagNum < 0 ? 'Negative: GI loss' : 'Positive: Renal (RTA)') : undefined)}
                {renderResultRow('ttkg', 'TTKG', ttkg, 'Ratio')}
                {renderResultRow('fena', 'FENa %', fenaNum !== null ? fenaNum.toFixed(2) : '—', '%', fenaNum !== null ? (fenaNum < 1 ? '<1% Prerenal' : '>2% Intrinsic') : undefined)}
              </div>
            </div>
          )}

          {/* ---- 3. ABG GAS ANALYZER ---- */}
          {labCat === 'abg' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-[#17324D]">
                  {isMr ? 'ABG गॅस अ‍ॅनालायझर (संपूर्ण कॅल्क्युलेशन)' : 'ABG Gas Analyzer (Full Derived Panel)'}
                </div>
                <button
                  type="button"
                  onClick={() => { setAbgPh(''); setAbgPaco2(''); setAbgPao2(''); setAbgHco3In(''); setAbgMap(''); }}
                  className="text-[11px] font-bold text-[#475569] hover:text-[#991B1B] flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> {isMr ? 'साफ' : 'Clear'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>pH</label><input type="number" step="0.01" value={abgPh} onChange={(e) => setAbgPh(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>PaCO₂ (mmHg)</label><input type="number" step="0.1" value={abgPaco2} onChange={(e) => setAbgPaco2(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>PaO₂ (mmHg)</label><input type="number" step="0.1" value={abgPao2} onChange={(e) => setAbgPao2(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>HCO₃⁻ (opt)</label><input type="number" step="0.1" value={abgHco3In} onChange={(e) => setAbgHco3In(e.target.value)} className={inputCls} placeholder="Auto HH" /></div>
                <div><label className={labelCls}>FiO₂ (%)</label><input type="number" value={abgFio2} onChange={(e) => setAbgFio2(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>SaO₂/SpO₂ (%)</label><input type="number" step="0.1" value={abgSao2} onChange={(e) => setAbgSao2(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Hb (g/dL)</label><input type="number" step="0.1" value={abgHb} onChange={(e) => setAbgHb(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Age (yrs)</label><input type="number" value={abgAge} onChange={(e) => setAbgAge(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Temp (°C)</label><input type="number" step="0.1" value={abgTemp} onChange={(e) => setAbgTemp(e.target.value)} className={inputCls} /></div>
                <div className="col-span-3"><label className={labelCls}>Mean Airway Pressure / MAP (cmH₂O, opt for OI)</label><input type="number" step="0.1" value={abgMap} onChange={(e) => setAbgMap(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('abg-interp', 'Primary Interpretation', acidBaseLabel, '', undefined, acidBaseWarn)}
                <div className={sectionHdrCls}>Machine-Derived Acid-Base Parameters</div>
                {renderResultRow('abg-hco3', 'Calc. HCO₃⁻ (Henderson-Hasselbalch)', calcHco3Hh !== null ? calcHco3Hh.toFixed(1) : '—', 'mmol/L')}
                {renderResultRow('abg-hion', 'Hydrogen Ion [H⁺]', hIon !== null ? hIon.toFixed(1) : '—', 'nmol/L')}
                {renderResultRow('abg-tco2', 'Total CO₂ (TCO₂)', tco2, 'mmol/L')}
                {renderResultRow('abg-beecf', 'Base Excess (BE-ecf)', beEcf, 'mmol/L', 'Normal: −2 to +2')}
                {renderResultRow('abg-beb', 'Base Excess of Blood (BE-B)', beBlood, 'mmol/L')}
                {renderResultRow('abg-sbc', 'Est. Standard HCO₃⁻ (SBC)', estSbc, 'mmol/L')}

                <div className={sectionHdrCls}>Expected Compensation Rules</div>
                {renderResultRow('winters', "Met. Acidosis — Winter's PaCO₂", wintersMid !== null ? `${(wintersMid - 2).toFixed(1)}–${(wintersMid + 2).toFixed(1)}` : '—', 'mmHg')}
                {renderResultRow('metalk', 'Met. Alkalosis — Exp. PaCO₂', metAlkPaco2 !== null ? `${(metAlkPaco2 - 5).toFixed(1)}–${(metAlkPaco2 + 5).toFixed(1)}` : '—', 'mmHg')}
                <div className="grid grid-cols-2 gap-1">
                  {renderResultRow('ra-a', 'Acute Resp. Acid. HCO₃', respAcAcute, '')}
                  {renderResultRow('ra-c', 'Chronic Resp. Acid. HCO₃', respAcChronic, '')}
                  {renderResultRow('rk-a', 'Acute Resp. Alk. HCO₃', respAlkAcute, '')}
                  {renderResultRow('rk-c', 'Chronic Resp. Alk. HCO₃', respAlkChronic, '')}
                </div>

                <div className={sectionHdrCls}>Oxygenation & Temperature Correction</div>
                {renderResultRow('pf', 'P/F Ratio (PaO₂ / FiO₂)', pfRatioNum !== null ? Math.round(pfRatioNum).toString() : '—', '', pfNote, pfRatioNum !== null && pfRatioNum <= 200)}
                {renderResultRow('sf', 'S/F Ratio (SpO₂ / FiO₂)', sfRatio, '')}
                {renderResultRow('pao2-alv', 'Alveolar O₂ (PAO₂)', pao2Alv !== null ? pao2Alv.toFixed(1) : '—', 'mmHg')}
                {renderResultRow('aa', 'A–a Oxygen Gradient', aaGradNum !== null ? aaGradNum.toFixed(1) : '—', 'mmHg', `Exp. for age: ${expAa} mmHg`)}
                {renderResultRow('aA', 'a / A Ratio (PaO₂ / PAO₂)', aARatio, 'Ratio', 'Normal >0.75')}
                {renderResultRow('oi', 'Oxygenation Index (OI)', oiVal, 'Idx')}
                {renderResultRow('cao2', 'Arterial O₂ Content (CaO₂)', cao2, 'mL/dL')}
                <div className="grid grid-cols-2 gap-1">
                  {renderResultRow('ph-t', 'Temp-Corr pH', phTempCorr, '')}
                  {renderResultRow('co2-t', 'Temp-Corr PaCO₂', paco2TempCorr, 'mmHg')}
                </div>
              </div>
            </div>
          )}

          {/* ---- 4. COAGULATION ANALYZER ---- */}
          {labCat === 'coag' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="text-xs font-black text-[#17324D]">
                {isMr ? 'कोअ‍ॅग्युलेशन अ‍ॅनालायझर (PT/INR, APTT, D-Dimer, DIC)' : 'Coagulation Analyzer (PT/INR, APTT, D-Dimer, DIC)'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Patient PT (s)</label><input type="number" step="0.1" value={ptPatient} onChange={(e) => setPtPatient(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>MNPT/Ctrl (s)</label><input type="number" step="0.1" value={ptControl} onChange={(e) => setPtControl(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>ISI</label><input type="number" step="0.01" value={isi} onChange={(e) => setIsi(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('pt-ratio', 'PT Ratio (Patient / Control)', ptRatioNum !== null ? ptRatioNum.toFixed(2) : '—', 'Ratio')}
                {renderResultRow('inr', 'INR = (PT Ratio)^ISI', inrNum !== null ? inrNum.toFixed(2) : '—', 'INR', inrNum !== null ? (inrNum <= 1.2 ? 'Normal (0.8–1.2)' : inrNum <= 3.0 ? 'Therapeutic' : 'High bleeding risk') : undefined, inrNum !== null && inrNum > 3.5)}
                {renderResultRow('pt-pct', 'PT Activity % (est.)', ptActivityPct !== null ? String(ptActivityPct) : '—', '%')}
              </div>
              <div>
                <label className={labelCls}>MNPT Geometric Mean Helper (comma-separated normal PTs)</label>
                <input type="text" value={mnptList} onChange={(e) => setMnptList(e.target.value)} className={inputCls} placeholder="e.g. 12.1, 12.4, 12.8, 13.0" />
                <div className="mt-1">{renderResultRow('geo-mnpt', 'Calculated MNPT (Geometric Mean)', geoMnpt, 'sec')}</div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Patient APTT (s)</label><input type="number" step="0.1" value={apttPatient} onChange={(e) => setApttPatient(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Normal Pool (s)</label><input type="number" step="0.1" value={apttControl} onChange={(e) => setApttControl(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>1:1 Mix APTT (s)</label><input type="number" step="0.1" value={apttMix} onChange={(e) => setApttMix(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('aptt-ratio', 'APTT Ratio', apttRatio, 'Ratio')}
                {renderResultRow('rosner', 'Rosner Mixing Index', rosnerNum !== null ? rosnerNum.toFixed(1) : '—', '%', rosnerNote)}
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 space-y-1.5">
                <div className={sectionHdrCls}>Fibrinogen & D-Dimer Converter + Age Cutoff</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className={labelCls}>Fibrinogen (g/L)</label>
                    <input
                      type="number" step="0.01" value={fibGl}
                      onChange={(e) => {
                        const raw = e.target.value; setFibGl(raw);
                        const n = parseFloat(raw); setFibMg(Number.isFinite(n) ? (n * 100).toFixed(0) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Fibrinogen (mg/dL)</label>
                    <input
                      type="number" step="1" value={fibMg}
                      onChange={(e) => {
                        const raw = e.target.value; setFibMg(raw);
                        const n = parseFloat(raw); setFibGl(Number.isFinite(n) ? (n / 100).toFixed(2) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className={labelCls}>D-Dimer ng/mL FEU</label>
                    <input
                      type="number" value={ddFeuNg}
                      onChange={(e) => {
                        const raw = e.target.value; setDdFeuNg(raw);
                        const n = parseFloat(raw);
                        setDdFeuUg(Number.isFinite(n) ? (n / 1000).toFixed(3) : '');
                        setDdDduNg(Number.isFinite(n) ? (n / 2).toFixed(0) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>µg/mL FEU</label>
                    <input
                      type="number" step="0.01" value={ddFeuUg}
                      onChange={(e) => {
                        const raw = e.target.value; setDdFeuUg(raw);
                        const n = parseFloat(raw);
                        setDdFeuNg(Number.isFinite(n) ? (n * 1000).toFixed(0) : '');
                        setDdDduNg(Number.isFinite(n) ? (n * 500).toFixed(0) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>ng/mL DDU</label>
                    <input
                      type="number" value={ddDduNg}
                      onChange={(e) => {
                        const raw = e.target.value; setDdDduNg(raw);
                        const n = parseFloat(raw);
                        setDdFeuNg(Number.isFinite(n) ? (n * 2).toFixed(0) : '');
                        setDdFeuUg(Number.isFinite(n) ? (n / 500).toFixed(3) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div><label className={labelCls}>Age (D-Dimer cutoff)</label><input type="number" value={coagAge} onChange={(e) => setCoagAge(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Platelet (for DIC Score)</label><input type="number" value={dicPlt} onChange={(e) => setDicPlt(e.target.value)} className={inputCls} placeholder="/cumm or K" /></div>
                </div>
                <div className="space-y-1">
                  {renderResultRow('dd-age', 'Age-Adjusted D-Dimer Cutoff', ageAdjDdimer, 'ng/mL FEU')}
                  {renderResultRow('dic', 'ISTH Overt DIC Score (0–8)', dicScore !== null ? String(dicScore) : '—', 'Pts', dicScore !== null ? (dicScore >= 5 ? '≥5: Compatible with Overt DIC' : '<5: Suggests Non-Overt DIC') : 'Needs Plt, D-Dimer, PT, Ctrl, Fib', dicScore !== null && dicScore >= 5)}
                </div>
              </div>
            </div>
          )}

          {/* ---- 5. GLUCOSE & HbA1c ANALYZER ---- */}
          {labCat === 'gluc' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2.5">
              <div className="text-xs font-black text-[#17324D]">
                {isMr ? 'ग्लुकोज व HbA1c अ‍ॅनालायझर' : 'Glucose & HbA1c Analyzer'}
              </div>

              <div className="space-y-1.5">
                <div className={sectionHdrCls}>HbA1c (NGSP % ↔ IFCC, eAG & GMI)</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className={labelCls}>HbA1c NGSP (%)</label>
                    <input
                      type="number" step="0.1" value={hba1c}
                      onChange={(e) => {
                        const raw = e.target.value; setHba1c(raw);
                        const n = parseFloat(raw);
                        setIfccIn(Number.isFinite(n) && n > 2.15 ? (10.929 * (n - 2.15)).toFixed(1) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>HbA1c IFCC (mmol/mol)</label>
                    <input
                      type="number" step="0.1" value={ifccIn}
                      onChange={(e) => {
                        const raw = e.target.value; setIfccIn(raw);
                        const n = parseFloat(raw);
                        setHba1c(Number.isFinite(n) ? (0.09148 * n + 2.152).toFixed(2) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {renderResultRow('eag-mg', 'eAG (mg/dL)', eagMgNum !== null ? Math.round(eagMgNum).toString() : '—', 'mg/dL', a1cBand)}
                  {renderResultRow('eag-mm', 'eAG (mmol/L)', eagMmolNum !== null ? eagMmolNum.toFixed(1) : '—', 'mmol/L')}
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div><label className={labelCls}>Mean Blood Gluc (mg/dL)</label><input type="number" value={meanGluc} onChange={(e) => setMeanGluc(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Glucose SD (for CV%)</label><input type="number" value={glucSd} onChange={(e) => setGlucSd(e.target.value)} className={inputCls} /></div>
                </div>
                <div className="space-y-1">
                  {renderResultRow('rev-a1c', 'Est. HbA1c from Mean Gluc', estA1cFromMean, '%')}
                  {renderResultRow('gmi', 'GMI (Glucose Mgmt Ind.)', gmiVal, '%')}
                  {renderResultRow('g-cv', 'Glycemic Variability (CV%)', glucCv !== null ? glucCv.toFixed(1) : '—', '%', glucCv !== null ? (glucCv <= 36 ? '≤36%: Stable' : '>36%: Unstable') : undefined)}
                </div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 space-y-1.5">
                <div className={sectionHdrCls}>Glucose Analyzer (Converters, OGTT & CSF Ratio)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className={labelCls}>mg/dL</label>
                    <input
                      type="number" step="0.1" value={glucMg}
                      onChange={(e) => {
                        const raw = e.target.value; setGlucMg(raw);
                        const n = parseFloat(raw);
                        setGlucMmol(Number.isFinite(n) ? (n / 18.0182).toFixed(2) : '');
                        setGlucGl(Number.isFinite(n) ? (n / 100).toFixed(2) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>mmol/L</label>
                    <input
                      type="number" step="0.01" value={glucMmol}
                      onChange={(e) => {
                        const raw = e.target.value; setGlucMmol(raw);
                        const n = parseFloat(raw);
                        const mg = n * 18.0182;
                        setGlucMg(Number.isFinite(n) ? mg.toFixed(1) : '');
                        setGlucGl(Number.isFinite(n) ? (mg / 100).toFixed(2) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>g/L</label>
                    <input
                      type="number" step="0.01" value={glucGl}
                      onChange={(e) => {
                        const raw = e.target.value; setGlucGl(raw);
                        const n = parseFloat(raw);
                        const mg = n * 100;
                        setGlucMg(Number.isFinite(n) ? mg.toFixed(1) : '');
                        setGlucMmol(Number.isFinite(n) ? (mg / 18.0182).toFixed(2) : '');
                      }}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 items-end">
                  <div><label className={labelCls}>Whole Blood / Strip (mg/dL)</label><input type="number" value={wbGluc} onChange={(e) => setWbGluc(e.target.value)} className={inputCls} /></div>
                  <div>{renderResultRow('pl-est', 'Est. Plasma (×1.12)', estPlasmaGluc, 'mg/dL')}</div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div><label className={labelCls}>OGTT Fasting</label><input type="number" value={ogttF} onChange={(e) => setOgttF(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>OGTT 1 hr</label><input type="number" value={ogtt1h} onChange={(e) => setOgtt1h(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>OGTT 2 hr</label><input type="number" value={ogtt2h} onChange={(e) => setOgtt2h(e.target.value)} className={inputCls} /></div>
                </div>
                {renderResultRow('ogtt-res', 'OGTT Interpretation', ogttInterp, '', gdmFlag ? 'GDM threshold met (IADPSG)' : undefined, ogttInterp === 'Diabetes Mellitus Range')}

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div><label className={labelCls}>CSF Glucose (mg/dL)</label><input type="number" value={csfGluc} onChange={(e) => setCsfGluc(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Paired Serum Glucose</label><input type="number" value={serumGlucCsf} onChange={(e) => setSerumGlucCsf(e.target.value)} className={inputCls} /></div>
                </div>
                {renderResultRow('csf-r', 'CSF / Serum Glucose Ratio', csfRatioNum !== null ? csfRatioNum.toFixed(2) : '—', 'Ratio', csfRatioNum !== null ? (csfRatioNum < 0.4 ? '<0.4: Low (Bacterial?)' : 'Normal ≈ 0.6') : undefined, csfRatioNum !== null && csfRatioNum < 0.4)}

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div><label className={labelCls}>Fasting Insulin (µU/mL)</label><input type="number" step="0.1" value={fastInsulin} onChange={(e) => setFastInsulin(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Fasting Glucose (mg/dL)</label><input type="number" value={fastGluc} onChange={(e) => setFastGluc(e.target.value)} className={inputCls} /></div>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {renderResultRow('homa', 'HOMA-IR', homaIr, 'Idx')}
                  {renderResultRow('homab', 'HOMA-B', homaB, '%')}
                  {renderResultRow('quicki', 'QUICKI', quicki, 'Idx')}
                  {renderResultRow('gir', 'G : I Ratio', giRatio, '')}
                </div>
              </div>
            </div>
          )}

          {/* ---- 6. LIPID ---- */}
          {labCat === 'lipid' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="text-xs font-black text-[#17324D]">Lipid Profile (Friedewald & Ratios)</div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Total Chol</label><input type="number" value={chol} onChange={(e) => setChol(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Triglycerides</label><input type="number" value={trig} onChange={(e) => setTrig(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>HDL</label><input type="number" value={hdl} onChange={(e) => setHdl(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('non-hdl', 'Non-HDL Cholesterol', cholN !== null && hdlN !== null ? (cholN - hdlN).toFixed(1) : '—', 'mg/dL')}
                {renderResultRow('chol-hdl', 'Chol / HDL (Castelli I)', cholN !== null && hdlN !== null && hdlN > 0 ? (cholN / hdlN).toFixed(2) : '—', 'Ratio')}
                {renderResultRow('vldl', 'VLDL (TG ÷ 5)', tgInvalid ? 'Invalid' : vldlNum !== null ? vldlNum.toFixed(1) : '—', 'mg/dL', tgInvalid ? 'TG ≥ 400: Direct LDL आवश्यक' : undefined, tgInvalid)}
                {renderResultRow('ldl', 'LDL (Friedewald)', tgInvalid ? 'Invalid' : ldlNum !== null && ldlNum >= 0 ? ldlNum.toFixed(1) : '—', 'mg/dL', tgInvalid ? 'TG ≥ 400 साठी अमान्य' : undefined, tgInvalid)}
                {renderResultRow('ldl-hdl', 'LDL / HDL (Castelli II)', !tgInvalid && ldlNum !== null && ldlNum >= 0 && hdlN !== null && hdlN > 0 ? (ldlNum / hdlN).toFixed(2) : '—', 'Ratio')}
                {renderResultRow('tg-hdl', 'TG / HDL Ratio', tgHdlRatio, 'Ratio')}
                {renderResultRow('aip', 'Atherogenic Index (AIP)', aip, 'Idx')}
              </div>
            </div>
          )}

          {/* ---- 7. LFT, MELD, SAAG & LIGHT'S ---- */}
          {labCat === 'lft' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="text-xs font-black text-[#17324D]">LFT Ratios, MELD, SAAG & Light's Criteria</div>
              <div className="grid grid-cols-2 gap-1.5">
                <div><label className={labelCls}>Total Bilirubin</label><input type="number" step="0.01" value={tbili} onChange={(e) => setTbili(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Direct Bilirubin</label><input type="number" step="0.01" value={dbili} onChange={(e) => setDbili(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Total Protein</label><input type="number" step="0.01" value={tp} onChange={(e) => setTp(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Serum Albumin</label><input type="number" step="0.01" value={alb} onChange={(e) => setAlb(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('ibili', 'Indirect Bilirubin', ibVal, 'mg/dL')}
                {renderResultRow('glob', 'Globulin', globNum !== null ? globNum.toFixed(2) : '—', 'g/dL')}
                {renderResultRow('ag', 'A / G Ratio', agVal, 'Ratio')}
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>AST/SGOT</label><input type="number" value={ast} onChange={(e) => setAst(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>ALT/SGPT</label><input type="number" value={alt} onChange={(e) => setAlt(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>AST ULN</label><input type="number" value={astUln} onChange={(e) => setAstUln(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Age</label><input type="number" value={lftAge} onChange={(e) => setLftAge(e.target.value)} className={inputCls} /></div>
                <div className="col-span-2"><label className={labelCls}>Platelet (/cumm or 10⁹/L)</label><input type="number" value={lftPlt} onChange={(e) => setLftPlt(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>INR (MELD)</label><input type="number" step="0.01" value={meldInr} onChange={(e) => setMeldInr(e.target.value)} className={inputCls} /></div>
                <div className="col-span-2"><label className={labelCls}>Creatinine (MELD)</label><input type="number" step="0.01" value={meldCr} onChange={(e) => setMeldCr(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('deritis', 'AST / ALT (De Ritis)', deRitis, 'Ratio')}
                {renderResultRow('apri', 'APRI Score', apri, 'Score')}
                {renderResultRow('fib4', 'FIB-4 Index', fib4, 'Score', '<1.3 Low | >2.67 High')}
                {renderResultRow('meld', 'MELD Score', meldScore, 'Pts')}
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 grid grid-cols-2 gap-1.5">
                <div><label className={labelCls}>Ascitic Albumin</label><input type="number" step="0.01" value={ascAlb} onChange={(e) => setAscAlb(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Fluid Protein</label><input type="number" step="0.01" value={flProt} onChange={(e) => setFlProt(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Fluid LDH</label><input type="number" value={flLdh} onChange={(e) => setFlLdh(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Serum LDH</label><input type="number" value={srLdh} onChange={(e) => setSrLdh(e.target.value)} className={inputCls} /></div>
                <div className="col-span-2"><label className={labelCls}>Serum LDH ULN</label><input type="number" value={srLdhUln} onChange={(e) => setSrLdhUln(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('saag', 'SAAG (Serum − Ascitic Alb)', saagNum !== null ? saagNum.toFixed(2) : '—', 'g/dL', saagNum !== null ? (saagNum >= 1.1 ? '≥1.1 Portal HTN' : '<1.1 Non-portal') : undefined)}
                {renderResultRow('l-prot', 'Pleural/Serum Protein', lProtRatio !== null ? lProtRatio.toFixed(2) : '—', 'Ratio', lProtRatio !== null && lProtRatio > 0.5 ? '>0.5 Exudate' : undefined)}
                {renderResultRow('l-ldh', 'Pleural/Serum LDH', lLdhRatio !== null ? lLdhRatio.toFixed(2) : '—', 'Ratio', lightsExudate ? 'Light’s: EXUDATE' : lLdhRatio !== null || lProtRatio !== null ? 'Light’s: TRANSUDATE' : undefined)}
              </div>
            </div>
          )}

          {/* ---- 8. KFT & URINE ---- */}
          {labCat === 'kft' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2">
              <div className="text-xs font-black text-[#17324D]">KFT, eGFR & Urine Ratios</div>
              <div className="grid grid-cols-3 gap-1.5">
                <div><label className={labelCls}>Urea</label><input type="number" step="0.1" value={urea} onChange={(e) => setUrea(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>BUN</label><input type="number" step="0.1" value={bun} onChange={(e) => setBun(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Serum Creat</label><input type="number" step="0.01" value={creat} onChange={(e) => setCreat(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Age</label><input type="number" value={kftAge} onChange={(e) => setKftAge(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Weight (kg)</label><input type="number" value={kftWt} onChange={(e) => setKftWt(e.target.value)} className={inputCls} /></div>
                <div>
                  <label className={labelCls}>Gender</label>
                  <select value={kftGender} onChange={(e) => setKftGender(e.target.value as 'Male' | 'Female')} className={inputCls}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div className="col-span-3"><label className={labelCls}>Child Height (cm — Bedside Schwartz)</label><input type="number" value={kftHt} onChange={(e) => setKftHt(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('bun-urea', ureaN !== null ? 'BUN (Urea ÷ 2.1428)' : 'Urea (BUN × 2.1428)', ureaN !== null ? (ureaN / 2.1428).toFixed(1) : bunN !== null ? (bunN * 2.1428).toFixed(1) : '—', 'mg/dL')}
                {renderResultRow('uc-ratio', 'Urea / Creat Ratio', ucRatio, 'Ratio')}
                {renderResultRow('bc-ratio', 'BUN / Creat Ratio', bcRatio, 'Ratio')}
                {renderResultRow('egfr-ckd', 'eGFR (CKD-EPI 2021)', egfrCkd, 'mL/min', egfrStage)}
                {renderResultRow('egfr-mdrd', 'eGFR (MDRD)', egfrMdrd, 'mL/min')}
                {renderResultRow('cg-crcl', 'Cockcroft-Gault CrCl', cgCrCl, 'mL/min')}
                {renderResultRow('schwartz', 'Pediatric eGFR (Schwartz)', schwartzEgfr, 'mL/min')}
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 grid grid-cols-2 gap-1.5">
                <div><label className={labelCls}>MicroAlb</label><input type="number" value={microAlb} onChange={(e) => setMicroAlb(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine Prot</label><input type="number" value={uProt} onChange={(e) => setUProt(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>Urine Creat</label><input type="number" value={uCreat} onChange={(e) => setUCreat(e.target.value)} className={inputCls} /></div>
                <div><label className={labelCls}>24h Urine Vol (mL)</label><input type="number" value={uVol24} onChange={(e) => setUVol24(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="space-y-1">
                {renderResultRow('uacr', 'uACR', uacrNum !== null ? uacrNum.toFixed(1) : '—', 'mg/g', uacrStage)}
                {renderResultRow('upcr', 'uPCR', upcrVal, 'mg/mg')}
                {renderResultRow('crcl', 'Creat Clearance (24h)', crClVal, 'mL/min')}
              </div>
            </div>
          )}

          {/* ---- 9. IRON, PSA, BMI/BSA ---- */}
          {labCat === 'misc' && (
            <div className="p-2.5 bg-white border border-[#94A3B8] rounded-xl space-y-2.5">
              <div className="space-y-1.5">
                <div className="text-xs font-black text-[#17324D]">Iron Profile (TSAT %, TIBC, UIBC, Transferrin)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div><label className={labelCls}>Iron (µg/dL)</label><input type="number" value={serumIron} onChange={(e) => setSerumIron(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>TIBC</label><input type="number" value={tibc} onChange={(e) => setTibc(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>UIBC</label><input type="number" value={uibc} onChange={(e) => setUibc(e.target.value)} className={inputCls} /></div>
                </div>
                <div className="space-y-1">
                  {renderResultRow('tsat', 'Transferrin Sat (TSAT)', tsat, '%')}
                  {renderResultRow('tibc-out', 'TIBC (Iron + UIBC)', effTibc !== null ? effTibc.toFixed(1) : '—', 'µg/dL')}
                  {renderResultRow('uibc-out', 'UIBC (TIBC − Iron)', effUibc !== null ? effUibc.toFixed(1) : '—', 'µg/dL')}
                  {renderResultRow('transf', 'Est. Transferrin (0.7×TIBC)', estTransferrin, 'mg/dL')}
                </div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 space-y-1.5">
                <div className="text-xs font-black text-[#17324D]">PSA Ratios (Free/Total % & Density)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div><label className={labelCls}>Total PSA</label><input type="number" step="0.01" value={totalPsa} onChange={(e) => setTotalPsa(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Free PSA</label><input type="number" step="0.01" value={freePsa} onChange={(e) => setFreePsa(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Prostate Vol (cc)</label><input type="number" step="0.1" value={prosVol} onChange={(e) => setProsVol(e.target.value)} className={inputCls} /></div>
                </div>
                <div className="space-y-1">
                  {renderResultRow('fpsa', 'Free / Total PSA %', freePsaPct, '%')}
                  {renderResultRow('psad', 'PSA Density', psaDensity, 'ng/mL/cc')}
                </div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-2 space-y-1.5">
                <div className="text-xs font-black text-[#17324D]">BMI & BSA (Mosteller)</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div><label className={labelCls}>Weight (kg)</label><input type="number" step="0.1" value={wtKg} onChange={(e) => setWtKg(e.target.value)} className={inputCls} /></div>
                  <div><label className={labelCls}>Height (cm)</label><input type="number" step="0.1" value={htCm} onChange={(e) => setHtCm(e.target.value)} className={inputCls} /></div>
                </div>
                <div className="space-y-1">
                  {renderResultRow('bmi', 'BMI', bmiNum !== null ? bmiNum.toFixed(1) : '—', 'kg/m²', bmiStatus)}
                  {renderResultRow('bsa', 'BSA (Mosteller)', bsa, 'm²')}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
