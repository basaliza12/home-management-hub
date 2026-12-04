import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BillEntry, CurrencyCode, ExpenseEntry } from '../types/hub';
import { downloadTextFile, escapeCsvCell, formatMoney, toLocalDateKey } from './storage';

export type ExportFormat = 'csv' | 'pdf';

export interface TableExportConfig {
  filenameBase: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number | undefined)[][];
  orientation?: 'portrait' | 'landscape';
}

export interface FinancesReportConfig {
  householdName: string;
  currency: CurrencyCode;
  monthLabel: string;
  monthlySpendingCap: number;
  budgetRows: Array<{
    category: string;
    monthlyLimit: number;
    actual: number;
    rawPct: number;
    exceeds80Pct: boolean;
    exceedsThreshold?: boolean;
    thresholdPct?: number;
  }>;
  bills: BillEntry[];
  expenses: ExpenseEntry[];
}

function sanitizePdfText(value: string | number | undefined): string {
  if (value === undefined) return '';
  return String(value)
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function exportTableAsCsv({
  filenameBase,
  headers,
  rows,
}: Pick<TableExportConfig, 'filenameBase' | 'headers' | 'rows'>): void {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  downloadTextFile(
    `${filenameBase}.csv`,
    [headerLine, ...bodyLines].join('\n'),
    'text/csv;charset=utf-8;'
  );
}

export function exportTableAsPdf({
  filenameBase,
  title,
  subtitle,
  headers,
  rows,
  orientation,
}: TableExportConfig): void {
  const chosenOrientation = orientation ?? (headers.length >= 6 ? 'landscape' : 'portrait');
  const doc = new jsPDF({
    orientation: chosenOrientation,
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Header strip
  doc.setFillColor(19, 78, 74); // Home Management Hub deep teal (#134e4a)
  doc.rect(0, 0, pageWidth, 58, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(`Home Management Hub - ${title}`), marginX, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const subText = sanitizePdfText(
    subtitle
      ? `${subtitle} | Generated ${new Date().toLocaleString()}`
      : `Generated ${new Date().toLocaleString()}`
  );
  doc.text(subText, marginX, 45);

  const pdfHeaders = headers.map((h) => sanitizePdfText(h));
  const pdfRows = rows.map((row) => row.map((cell) => sanitizePdfText(cell)));

  autoTable(doc, {
    startY: 74,
    head: [pdfHeaders],
    body: pdfRows,
    margin: { left: marginX, right: marginX, bottom: 40 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Home Management Hub Household Record · Page ${data.pageNumber} of ${pageCount}`,
        marginX,
        pageHeight - 18
      );
    },
  });

  doc.save(`${filenameBase}.pdf`);
}

export function exportFinancesComprehensivePdf({
  householdName,
  currency,
  monthLabel,
  monthlySpendingCap,
  budgetRows,
  bills,
  expenses,
}: FinancesReportConfig): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Header strip
  doc.setFillColor(13, 148, 136); // teal-600
  doc.rect(0, 0, pageWidth, 64, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(`${householdName} - Household Financial Report`), marginX, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(sanitizePdfText(`Month: ${monthLabel} | Generated ${new Date().toLocaleString()}`), marginX, 46);

  let currentY = 80;

  // Overview Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText('1. Executive Financial Summary'), marginX, currentY);
  currentY += 16;

  const totalSpentExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const totalBudgetLimit = budgetRows.reduce((s, r) => s + r.monthlyLimit, 0);
  const totalBudgetSpent = budgetRows.reduce((s, r) => s + r.actual, 0);
  const pendingBills = bills.filter((b) => b.status === 'Pending');
  const totalPendingBills = pendingBills.reduce((s, b) => s + Math.max(0, b.amountDue - b.amountPaid), 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(sanitizePdfText(`• Monthly Spending Cap: ${formatMoney(monthlySpendingCap, currency)}`), marginX + 10, currentY);
  currentY += 14;
  doc.text(sanitizePdfText(`• Total Logged Expenses (${monthLabel}): ${formatMoney(totalSpentExpenses, currency)}`), marginX + 10, currentY);
  currentY += 14;
  doc.text(sanitizePdfText(`• Total Category Budget Spent: ${formatMoney(totalBudgetSpent, currency)} of ${formatMoney(totalBudgetLimit, currency)}`), marginX + 10, currentY);
  currentY += 14;
  doc.text(sanitizePdfText(`• Pending Bills Amount Due: ${formatMoney(totalPendingBills, currency)} (${pendingBills.length} pending bills)`), marginX + 10, currentY);
  currentY += 22;

  // Section 2: Category Budgets Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(sanitizePdfText('2. Monthly Category Budgets & Actual Spending'), marginX, currentY);
  currentY += 6;

  autoTable(doc, {
    startY: currentY,
    head: [['Category', 'Monthly Limit', 'Actual Spent', 'Status', '% Used']],
    body: budgetRows.map((r) => [
      sanitizePdfText(r.category),
      formatMoney(r.monthlyLimit, currency),
      formatMoney(r.actual, currency),
      (r.exceedsThreshold ?? r.exceeds80Pct) ? `Exceeds ${r.thresholdPct ?? 80}%` : 'Normal',
      `${r.rawPct}%`,
    ]),
    margin: { left: marginX, right: marginX },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY + 22;

  // Section 3: Pending Bills Table
  if (currentY > 700) {
    doc.addPage();
    currentY = 40;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText('3. Pending & Overdue Bills for the Month'), marginX, currentY);
  currentY += 6;

  autoTable(doc, {
    startY: currentY,
    head: [['Bill Title', 'Category', 'Due Date', 'Amount Due', 'Status']],
    body: (pendingBills.length > 0 ? pendingBills : bills).map((b) => [
      sanitizePdfText(b.title),
      sanitizePdfText(b.category),
      sanitizePdfText(b.dueDate),
      formatMoney(b.amountDue, currency),
      sanitizePdfText(b.status),
    ]),
    margin: { left: marginX, right: marginX },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY + 22;

  // Section 4: Recent Expenses Ledger
  if (currentY > 700) {
    doc.addPage();
    currentY = 40;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText('4. Household Expenses Ledger'), marginX, currentY);
  currentY += 6;

  autoTable(doc, {
    startY: currentY,
    head: [['Date', 'Category', 'Description', 'Amount']],
    body: expenses.slice(0, 50).map((e) => [
      sanitizePdfText(e.date),
      sanitizePdfText(e.category),
      sanitizePdfText(e.description),
      formatMoney(e.amount, currency),
    ]),
    margin: { left: marginX, right: marginX },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${householdName} Financial Report · Page ${data.pageNumber} of ${pageCount}`,
        marginX,
        pageHeight - 18
      );
    },
  });

  doc.save(`home-hub-financial-report-${toLocalDateKey()}.pdf`);
}

export function exportTableData(format: ExportFormat, config: TableExportConfig): void {
  if (format === 'pdf') {
    exportTableAsPdf(config);
  } else {
    exportTableAsCsv(config);
  }
}

