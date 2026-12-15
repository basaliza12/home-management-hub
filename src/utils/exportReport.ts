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

export interface SaccoMemberWeeklyPdfConfig {
  householdName?: string;
  currency: CurrencyCode;
  memberName: string;
  memberRole: string;
  walletNumber: string;
  weekFrom: number;
  weekTo: number;
  statusFilter: string;
  totalApproved: number;
  totalPending: number;
  avgWeekly: number;
  chairmanName: string;
  treasurerName: string;
  rows: Array<{
    weekLabel: string;
    date: string;
    tierLabel: string;
    amount: number;
    paymentMethod: string;
    reference: string;
    popLabel: string;
    status: string;
    verifiedBy: string;
  }>;
}

export function exportSaccoMemberWeeklyPdf(config: SaccoMemberWeeklyPdfConfig): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;
  const saccoTitle = config.householdName
    ? `${config.householdName} Family Sacco — Individual Weekly Payments Statement`
    : 'Basaliza Family Sacco — Individual Weekly Payments Statement';

  // Header strip
  doc.setFillColor(19, 78, 74); // #134e4a deep teal
  doc.rect(0, 0, pageWidth, 62, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(sanitizePdfText(saccoTitle), marginX, 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    sanitizePdfText(
      `Member: ${config.memberName} (${config.memberRole}) | Wallet: ${config.walletNumber} | Scope: Wk ${config.weekFrom} - Wk ${config.weekTo} (${config.statusFilter})`
    ),
    marginX,
    45
  );

  // Summary Box
  let y = 78;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, pageWidth - marginX * 2, 42, 6, 6, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    sanitizePdfText(`Verified Savings: ${formatMoney(config.totalApproved, config.currency)}`),
    marginX + 14,
    y + 17
  );
  doc.text(
    sanitizePdfText(`Pending POP: ${formatMoney(config.totalPending, config.currency)}`),
    marginX + 230,
    y + 17
  );
  doc.text(
    sanitizePdfText(`Average Weekly Deposit: ${formatMoney(config.avgWeekly, config.currency)}`),
    marginX + 430,
    y + 17
  );
  doc.text(sanitizePdfText(`Entries: ${config.rows.length}`), marginX + 660, y + 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    sanitizePdfText(`0% Interest Mutual Cooperative · Generated ${new Date().toLocaleString()}`),
    marginX + 14,
    y + 33
  );

  y += 56;

  autoTable(doc, {
    startY: y,
    head: [['Week', 'Date', 'Savings Tier', 'Amount', 'Channel', 'Reference', 'POP', 'Status', 'Verified By']],
    body:
      config.rows.length > 0
        ? config.rows.map((r) => [
            sanitizePdfText(r.weekLabel),
            sanitizePdfText(r.date),
            sanitizePdfText(r.tierLabel),
            formatMoney(r.amount, config.currency),
            sanitizePdfText(r.paymentMethod),
            sanitizePdfText(r.reference || '-'),
            sanitizePdfText(r.popLabel),
            sanitizePdfText(r.status),
            sanitizePdfText(r.verifiedBy || '-'),
          ])
        : [['-', '-', 'No weekly deposits match the selected filters', '-', '-', '-', '-', '-', '-']],
    margin: { left: marginX, right: marginX, bottom: 48 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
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
        sanitizePdfText(
          `Sacco Chairman: ${config.chairmanName} | Sacco Treasurer: ${config.treasurerName} · Page ${data.pageNumber} of ${pageCount}`
        ),
        marginX,
        pageHeight - 18
      );
    },
  });

  const slug = config.memberName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`sacco-weekly-statement-${slug}-${toLocalDateKey()}.pdf`);
}

export interface SaccoExecutiveAuditPdfConfig {
  householdName?: string;
  currency: CurrencyCode;
  currentWeek: number;
  chairmanName: string;
  treasurerName: string;
  totalPoolSavings: number;
  reserveFund: number;
  totalOutstandingLoans: number;
  netLiquidity: number;
  pendingDepositsCount: number;
  wallets: Array<{
    memberName: string;
    memberRole: string;
    walletNumber: string;
    availableBalance: number;
    pendingBalance: number;
    activeLoanBalance: number;
    netSavings: number;
    poolSharePct: number;
    weeklyStreak: number;
  }>;
  loans: Array<{
    memberName: string;
    purpose: string;
    amountRequested: number;
    amountRepaid: number;
    outstanding: number;
    status: string;
    approverRole: string;
  }>;
}

export function exportSaccoExecutiveAuditPdf(config: SaccoExecutiveAuditPdfConfig): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;
  const headerTitle = config.householdName
    ? `${config.householdName} Family Sacco — Executive Balance Sheet & Audit`
    : 'Basaliza Family Sacco — Executive Balance Sheet & Audit';

  // Header strip
  doc.setFillColor(19, 78, 74); // #134e4a deep teal
  doc.rect(0, 0, pageWidth, 64, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(sanitizePdfText(headerTitle), marginX, 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    sanitizePdfText(
      `Cycle: Week ${config.currentWeek} / 52 | 0% Interest Cooperative | Generated ${new Date().toLocaleString()}`
    ),
    marginX,
    46
  );

  let y = 84;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Cooperative Balance Sheet Summary', marginX, y);
  y += 10;

  autoTable(doc, {
    startY: y,
    head: [['Metric', 'Value', 'Governance Benchmark']],
    body: [
      ['Total Verified Sacco Pool', formatMoney(config.totalPoolSavings, config.currency), '100% Pooled Member Equity'],
      ['5% Statutory Emergency Reserve (Art. 7)', formatMoney(config.reserveFund, config.currency), 'Minimum 5% Liquid Buffer'],
      ['Active 0% Interest Loans Receivable', formatMoney(config.totalOutstandingLoans, config.currency), 'No Guarantor · 0% Interest'],
      ['Net Liquid Pool Available', formatMoney(config.netLiquidity, config.currency), 'Pool minus Active Loans'],
      ['Pending POP Verifications', `${config.pendingDepositsCount} submission(s)`, `Treasurer: ${sanitizePdfText(config.treasurerName)}`],
    ],
    margin: { left: marginX, right: marginX },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // @ts-ignore
  y = doc.lastAutoTable.finalY + 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Member Wallets & Pool Share Schedule', marginX, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['Member', 'Wallet ID', 'Verified', 'Pending POP', '0% Loan', 'Net Equity', 'Share %', 'Streak']],
    body: config.wallets.map((w) => [
      sanitizePdfText(`${w.memberName} (${w.memberRole})`),
      sanitizePdfText(w.walletNumber),
      formatMoney(w.availableBalance, config.currency),
      formatMoney(w.pendingBalance, config.currency),
      formatMoney(w.activeLoanBalance, config.currency),
      formatMoney(w.netSavings, config.currency),
      `${w.poolSharePct}%`,
      `${w.weeklyStreak} wk`,
    ]),
    margin: { left: marginX, right: marginX },
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // @ts-ignore
  y = doc.lastAutoTable.finalY + 22;
  if (y > 680) {
    doc.addPage();
    y = 40;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. 0% Interest Loan Portfolio & Governance Ledger', marginX, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['Applicant', 'Purpose', 'Requested', 'Repaid', 'Balance', 'Status', 'Approver']],
    body:
      config.loans.length > 0
        ? config.loans.map((l) => [
            sanitizePdfText(l.memberName),
            sanitizePdfText(l.purpose),
            formatMoney(l.amountRequested, config.currency),
            formatMoney(l.amountRepaid, config.currency),
            formatMoney(l.outstanding, config.currency),
            sanitizePdfText(l.status),
            sanitizePdfText(l.approverRole),
          ])
        : [['-', 'No 0% loan records logged yet', '-', '-', '-', '-', '-']],
    margin: { left: marginX, right: marginX, bottom: 54 },
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        sanitizePdfText(
          `Sacco Chairman: ${config.chairmanName} | Sacco Treasurer: ${config.treasurerName} · Page ${data.pageNumber} of ${pageCount}`
        ),
        marginX,
        pageHeight - 18
      );
    },
  });

  // @ts-ignore
  const finalY = Math.min(doc.lastAutoTable.finalY + 26, doc.internal.pageSize.getHeight() - 56);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    sanitizePdfText(`Executive Sign-Off — Chairman: ${config.chairmanName}    |    Treasurer: ${config.treasurerName}`),
    marginX,
    finalY
  );

  doc.save(`sacco-executive-audit-${toLocalDateKey()}.pdf`);
}


