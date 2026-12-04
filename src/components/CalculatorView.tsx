import {
  Calculator as CalculatorIcon,
  CalendarRange,
  Delete,
  History,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CurrencyCode } from '../types/hub';
import { formatMoney } from '../utils/storage';

interface CalculatorViewProps {
  currency: CurrencyCode;
  monthlySpendingCap: number;
}

interface CalcHistoryEntry {
  id: string;
  expression: string;
  result: string;
  timestamp: string;
}

function safeEvaluateExpression(rawExpr: string): number {
  const cleaned = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/().%]+$/.test(cleaned)) {
    throw new Error('Invalid expression');
  }

  // Convert standalone percentage expressions like 200*10% -> 200*(10/100)
  const percentNormalized = cleaned.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  const fn = new Function(`"use strict"; return (${percentNormalized});`);
  const value = fn() as unknown;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Undefined mathematical result');
  }
  return value;
}

function formatCalcResult(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  const rounded = Math.round(num * 1e10) / 1e10;
  return String(rounded);
}

export function CalculatorView({ currency, monthlySpendingCap }: CalculatorViewProps) {
  const [expression, setExpression] = useState('');
  const [display, setDisplay] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [memory, setMemory] = useState<number>(0);
  const [scientificMode, setScientificMode] = useState(false);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);

  // Household Monthly / Termly Set-Aside Estimator (zero bill splitting)
  const [plannerLabel, setPlannerLabel] = useState('School Fees & Termly Reserves');
  const [targetAmount, setTargetAmount] = useState('1800000');
  const [horizonUnit, setHorizonUnit] = useState<'Monthly' | 'Termly' | 'Annual'>('Termly');
  const [cycleCount, setCycleCount] = useState('1');

  const parsedTarget = Math.max(0, Number(targetAmount) || 0);
  const parsedCycles = Math.max(1, Number(cycleCount) || 1);
  const monthsPerUnit = horizonUnit === 'Monthly' ? 1 : horizonUnit === 'Termly' ? 4 : 12;
  const totalMonths = monthsPerUnit * parsedCycles;
  const monthlySetAside = totalMonths > 0 ? parsedTarget / totalMonths : 0;
  const weeklySetAside = monthlySetAside / 4.33;
  const pctOfMonthlyCap =
    monthlySpendingCap > 0 ? Math.round((monthlySetAside / monthlySpendingCap) * 100) : 0;

  const appendValue = useCallback(
    (token: string) => {
      setError(null);
      const isOperator = ['+', '-', '*', '/'].includes(token);
      setExpression((prev) => {
        if (justEvaluated && !isOperator) {
          setJustEvaluated(false);
          return token === '.' ? '0.' : token;
        }
        setJustEvaluated(false);
        if (token === '.' && (!prev || /[+\-*/(]$/.test(prev))) {
          return `${prev}0.`;
        }
        if (isOperator) {
          if (!prev) {
            return token === '-' ? '-' : '';
          }
          if (/[+\-*/]$/.test(prev)) {
            if (token === '-' && !prev.endsWith('-')) {
              return prev + token;
            }
            return prev.slice(0, -1) + token;
          }
        }
        return prev + token;
      });
    },
    [justEvaluated]
  );

  const clearAll = useCallback(() => {
    setExpression('');
    setDisplay('0');
    setError(null);
    setJustEvaluated(false);
  }, []);

  const backspace = useCallback(() => {
    setError(null);
    setJustEvaluated(false);
    setExpression((prev) => prev.slice(0, -1));
  }, []);

  const evaluate = useCallback(() => {
    const source = expression.trim() || display;
    if (!source) return;
    try {
      const value = safeEvaluateExpression(source);
      const formatted = formatCalcResult(value);
      setDisplay(formatted);
      setExpression(formatted);
      setJustEvaluated(true);
      setError(null);
      setHistory((prev) => [
        {
          id: `calc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          expression: source,
          result: formatted,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 14),
      ]);
    } catch {
      setError('Check expression syntax');
    }
  }, [expression, display]);

  const applyUnaryOp = (op: 'sqrt' | 'sq' | 'inv' | 'neg') => {
    setError(null);
    try {
      const currentVal = expression.trim()
        ? safeEvaluateExpression(expression)
        : Number(display) || 0;
      let nextVal = currentVal;
      let label = '';
      if (op === 'sqrt') {
        if (currentVal < 0) throw new Error('Negative root');
        nextVal = Math.sqrt(currentVal);
        label = `√(${formatCalcResult(currentVal)})`;
      } else if (op === 'sq') {
        nextVal = currentVal * currentVal;
        label = `(${formatCalcResult(currentVal)})²`;
      } else if (op === 'inv') {
        if (currentVal === 0) throw new Error('Division by zero');
        nextVal = 1 / currentVal;
        label = `1/(${formatCalcResult(currentVal)})`;
      } else {
        nextVal = -currentVal;
        label = `-(${formatCalcResult(currentVal)})`;
      }
      const formatted = formatCalcResult(nextVal);
      setDisplay(formatted);
      setExpression(formatted);
      setJustEvaluated(true);
      setHistory((prev) => [
        {
          id: `calc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          expression: label,
          result: formatted,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 14),
      ]);
    } catch {
      setError('Invalid mathematical operation');
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (/^[0-9.()+\-*/%]$/.test(e.key)) {
        e.preventDefault();
        appendValue(e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluate();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clearAll();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [appendValue, backspace, clearAll, evaluate]);

  const currentNumeric = (() => {
    try {
      return expression.trim() ? safeEvaluateExpression(expression) : Number(display) || 0;
    } catch {
      return Number(display) || 0;
    }
  })();

  const buttons: { label: string; token?: string; action?: () => void; style: string }[] = [
    {
      label: 'C',
      action: clearAll,
      style:
        'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
    },
    {
      label: '(',
      token: '(',
      style:
        'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    },
    {
      label: ')',
      token: ')',
      style:
        'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    },
    {
      label: '÷',
      token: '/',
      style:
        'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    },

    {
      label: '7',
      token: '7',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '8',
      token: '8',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '9',
      token: '9',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '×',
      token: '*',
      style:
        'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    },

    {
      label: '4',
      token: '4',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '5',
      token: '5',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '6',
      token: '6',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '−',
      token: '-',
      style:
        'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    },

    {
      label: '1',
      token: '1',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '2',
      token: '2',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '3',
      token: '3',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '+',
      token: '+',
      style:
        'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    },

    {
      label: '0',
      token: '0',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '.',
      token: '.',
      style:
        'bg-white text-slate-900 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700',
    },
    {
      label: '%',
      token: '%',
      style:
        'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    },
    {
      label: '=',
      action: evaluate,
      style:
        'bg-teal-900 text-white border-teal-900 hover:bg-teal-800 dark:bg-teal-700 dark:border-teal-600 dark:hover:bg-teal-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <CalculatorIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Offline-Ready Arithmetic, Keyboard Input &amp; Household Savings Set-Aside Planner
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              🧮 Household Calculator
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setScientificMode((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            scientificMode
              ? 'border-teal-800 bg-teal-900 text-white dark:bg-teal-700'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <span>{scientificMode ? 'Standard Mode' : 'Scientific Functions'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Keypad Card */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          {/* Memory Strip */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[
                { label: 'MC', onClick: () => setMemory(0) },
                {
                  label: 'MR',
                  onClick: () => {
                    setError(null);
                    appendValue(formatCalcResult(memory));
                  },
                },
                { label: 'M+', onClick: () => setMemory((m) => m + currentNumeric) },
                { label: 'M-', onClick: () => setMemory((m) => m - currentNumeric) },
              ].map((memBtn) => (
                <button
                  key={memBtn.label}
                  type="button"
                  onClick={memBtn.onClick}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {memBtn.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              M: {formatCalcResult(memory)}
            </span>
          </div>

          {/* Readout Screen */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-right dark:border-slate-800 dark:bg-slate-950">
            <div className="min-h-[18px] truncate font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {expression || '0'}
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={backspace}
                aria-label="Backspace"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Delete className="h-4 w-4" aria-hidden="true" />
              </button>
              <p className="truncate font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {expression || display}
              </p>
            </div>
            {error && (
              <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </div>

          {/* Scientific Row */}
          {scientificMode && (
            <div className="mt-3 grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => applyUnaryOp('sqrt')}
                className="rounded-lg border border-indigo-200 bg-indigo-50 py-2 font-mono text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
              >
                √x
              </button>
              <button
                type="button"
                onClick={() => applyUnaryOp('sq')}
                className="rounded-lg border border-indigo-200 bg-indigo-50 py-2 font-mono text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
              >
                x²
              </button>
              <button
                type="button"
                onClick={() => applyUnaryOp('inv')}
                className="rounded-lg border border-indigo-200 bg-indigo-50 py-2 font-mono text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
              >
                1/x
              </button>
              <button
                type="button"
                onClick={() => applyUnaryOp('neg')}
                className="rounded-lg border border-indigo-200 bg-indigo-50 py-2 font-mono text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
              >
                +/-
              </button>
            </div>
          )}

          {/* Standard Keypad */}
          <div className="mt-3 grid grid-cols-4 gap-2">
            {buttons.map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={() => (btn.action ? btn.action() : btn.token && appendValue(btn.token))}
                className={`rounded-lg border py-3.5 font-mono text-base font-bold transition-colors ${btn.style}`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Keyboard shortcuts: numbers, <span className="font-mono">+ - * /</span>,{' '}
            <span className="font-mono">Enter</span> (=), <span className="font-mono">Backspace</span>,{' '}
            <span className="font-mono">Esc</span> (Clear).
          </p>
        </section>

        {/* Right Column: Household Set-Aside Estimator + Tape History */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                <CalendarRange className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  🎓 Household Budget &amp; Termly Set-Aside Estimator
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plan how much the household needs to set aside monthly &amp; weekly for upcoming bills, school fees, or projects
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="calc-goal-label"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Target Purpose / Item
                </label>
                <input
                  id="calc-goal-label"
                  type="text"
                  value={plannerLabel}
                  onChange={(e) => setPlannerLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-target-amount"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Target Total ({currency})
                </label>
                <input
                  id="calc-target-amount"
                  type="number"
                  min="0"
                  step="any"
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="calc-horizon"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Cycle
                  </label>
                  <select
                    id="calc-horizon"
                    value={horizonUnit}
                    onChange={(e) =>
                      setHorizonUnit(e.target.value as 'Monthly' | 'Termly' | 'Annual')
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="Monthly">Monthly (1 mo)</option>
                    <option value="Termly">Termly (4 mo)</option>
                    <option value="Annual">Annual (12 mo)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="calc-cycles"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Cycles
                  </label>
                  <input
                    id="calc-cycles"
                    type="number"
                    min="1"
                    max="60"
                    value={cycleCount}
                    onChange={(e) => setCycleCount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3.5 dark:border-teal-900/60 dark:bg-teal-950/40">
                <p className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                  Monthly Reserve ({totalMonths} mo)
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-teal-950 dark:text-teal-100">
                  {formatMoney(monthlySetAside, currency)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Weekly Reserve
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatMoney(weeklySetAside, currency)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Share of Monthly Cap
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                  {pctOfMonthlyCap}%
                </p>
              </div>
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const rounded = Math.round(monthlySetAside);
                  setExpression(String(rounded));
                  setDisplay(String(rounded));
                  setJustEvaluated(false);
                }}
                className="text-xs font-semibold text-teal-900 hover:underline dark:text-teal-300"
              >
                Load monthly reserve ({formatMoney(monthlySetAside, currency)}) into calculator →
              </button>
            </div>
          </section>

          {/* Calculation Tape */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <History className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Calculation Tape ({history.length})
                </h2>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Clear Tape</span>
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Recent calculations appear here. Click any past result to reuse it.
              </p>
            ) : (
              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setExpression(item.result);
                      setDisplay(item.result);
                      setJustEvaluated(true);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {item.expression}
                      </p>
                      <p className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        = {item.result}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                      {item.timestamp}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
