import { useEffect, useRef, useMemo, useState } from 'react';
import * as d3 from 'd3';
import { LineChart, TrendingUp, Info } from 'lucide-react';
import { BillEntry, CurrencyCode, ExpenseEntry, HouseholdCategory } from '../types/hub';
import { HOUSEHOLD_CATEGORIES } from '../data/householdCatalog';
import { formatMoney } from '../utils/storage';

interface CategorySpendingD3ChartProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  currency: CurrencyCode;
  colorMode: 'light' | 'dark';
}

interface MonthCategoryData {
  monthKey: string;
  shortLabel: string;
  [category: string]: string | number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// Distinct, beautiful palette for category lines
const CATEGORY_COLORS: Record<string, string> = {
  'Bills & Utilities': '#0f766e', // teal
  'Kitchen': '#d97706',         // amber
  'Living Room': '#7c3aed',     // violet
  'Bedroom': '#db2777',         // pink
  'Bathroom': '#0284c7',        // sky
  'Household': '#16a34a',       // green
  'Personal': '#ea580c',        // orange
  'School': '#9333ea',          // purple
  'General': '#64748b',         // slate
};

export function CategorySpendingD3Chart({
  bills,
  expenses,
  currency,
  colorMode,
}: CategorySpendingD3ChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [hoveredPoint, setHoveredPoint] = useState<{ month: string; category: string; amount: number } | null>(null);

  const isDark = colorMode === 'dark';

  // Generate past 6 months keys & data matrix
  const { chartData, activeCategories } = useMemo(() => {
    const now = new Date();
    const months: { monthKey: string; shortLabel: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      months.push({
        monthKey: `${y}-${pad2(m + 1)}`,
        shortLabel: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      });
    }

    const categoriesList = ['Bills & Utilities', ...HOUSEHOLD_CATEGORIES];

    const data: MonthCategoryData[] = months.map(({ monthKey, shortLabel }) => {
      const row: MonthCategoryData = { monthKey, shortLabel };

      const monthBills = bills.filter((b) => b.dueDate.startsWith(monthKey));
      const billsTotal = monthBills.reduce((sum, b) => sum + Math.max(b.amountDue, b.amountPaid), 0);
      row['Bills & Utilities'] = billsTotal;

      const monthExps = expenses.filter((e) => e.date.startsWith(monthKey));
      for (const cat of HOUSEHOLD_CATEGORIES) {
        const catTotal = monthExps
          .filter((e) => e.category === cat)
          .reduce((sum, e) => sum + e.amount, 0);
        row[cat] = catTotal;
      }
      return row;
    });

    // Find categories with non-zero spending
    const active = categoriesList.filter((cat) =>
      data.some((row) => Number(row[cat] ?? 0) > 0)
    );

    return {
      chartData: data,
      activeCategories: active.length > 0 ? active : ['Bills & Utilities', 'Kitchen', 'Household'],
    };
  }, [bills, expenses]);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const width = 720;
    const height = 300;
    const margin = { top: 20, right: 30, bottom: 40, left: 60 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // X Scale
    const x = d3
      .scalePoint()
      .domain(chartData.map((d) => d.shortLabel))
      .range([0, innerWidth])
      .padding(0.5);

    // Y Scale
    const categoriesToRender =
      selectedCategory === 'All' ? activeCategories : [selectedCategory];

    const maxVal = d3.max(chartData, (d) =>
      d3.max(categoriesToRender, (cat) => Number(d[cat] ?? 0))
    ) ?? 100;

    const y = d3
      .scaleLinear()
      .domain([0, maxVal * 1.15])
      .nice()
      .range([innerHeight, 0]);

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .selectAll('line')
      .data(y.ticks(5))
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', isDark ? '#334155' : '#e2e8f0')
      .attr('stroke-dasharray', '3,3');

    // X Axis
    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(x).tickSize(0))
      .call((sel) => sel.select('.domain').attr('stroke', isDark ? '#475569' : '#cbd5e1'))
      .selectAll('text')
      .attr('fill', isDark ? '#94a3b8' : '#475569')
      .style('font-size', '11px')
      .style('font-family', 'inherit');

    // Y Axis
    const formatY = (val: Number) => {
      const num = Number(val);
      if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
      if (num >= 1_000) return `${Math.round(num / 1_000)}k`;
      return String(num);
    };

    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(formatY as any).tickSize(0))
      .call((sel) => sel.select('.domain').remove())
      .selectAll('text')
      .attr('fill', isDark ? '#94a3b8' : '#475569')
      .style('font-size', '11px')
      .style('font-family', 'inherit');

    // Line generator
    const line = d3
      .line<{ shortLabel: string; val: number }>()
      .x((d) => x(d.shortLabel) ?? 0)
      .y((d) => y(d.val))
      .curve(d3.curveMonotoneX);

    // Draw lines for each category
    categoriesToRender.forEach((cat) => {
      const lineData = chartData.map((d) => ({
        shortLabel: d.shortLabel,
        monthKey: d.monthKey,
        val: Number(d[cat] ?? 0),
      }));

      const color = CATEGORY_COLORS[cat] || '#0f766e';

      const safeCatClass = cat.replace(/[^a-zA-Z0-9_-]/g, '_');

      // Path
      g.append('path')
        .datum(lineData)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', selectedCategory === 'All' ? 2.5 : 3.5)
        .attr('d', line as any);

      // Dots
      g.selectAll(`.dot-${safeCatClass}`)
        .data(lineData)
        .enter()
        .append('circle')
        .attr('cx', (d) => x(d.shortLabel) ?? 0)
        .attr('cy', (d) => y(d.val))
        .attr('r', 4)
        .attr('fill', color)
        .attr('stroke', isDark ? '#0f172a' : '#ffffff')
        .attr('stroke-width', 2)
        .style('cursor', 'pointer')
        .on('mouseenter', (_event, d) => {
          setHoveredPoint({ month: d.shortLabel, category: cat, amount: d.val });
        })
        .on('mouseleave', () => {
          setHoveredPoint(null);
        });
    });
  }, [chartData, activeCategories, selectedCategory, isDark]);

  return (
    <section
      ref={wrapperRef}
      aria-label="D3 6-Month Category Spending Trend Chart"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-800 dark:bg-teal-700 text-white shrink-0">
            <LineChart className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              D3 Interactive Trend Visualization · Past 6 Months
            </p>
            <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              📉 Category Spending Trends (D3 Line Chart)
            </h2>
          </div>
        </div>

        {/* Category Filter Pills / Selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              selectedCategory === 'All'
                ? 'bg-teal-900 text-white dark:bg-teal-700'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            All Categories
          </button>
          {activeCategories.slice(0, 4).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                selectedCategory === cat
                  ? 'bg-teal-900 text-white dark:bg-teal-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Hover Readout Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {hoveredPoint
              ? `${hoveredPoint.category} (${hoveredPoint.month}): ${formatMoney(hoveredPoint.amount, currency)}`
              : selectedCategory === 'All'
              ? 'Hover over any data point on the lines to inspect exact monthly spending'
              : `Showing trend for ${selectedCategory} over past 6 months`}
          </span>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Visualizing budget habit tracking
        </div>
      </div>

      {/* D3 SVG Container */}
      <div className="mt-4 w-full">
        <svg ref={svgRef} className="w-full h-auto max-h-[300px]" />
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
        {(selectedCategory === 'All' ? activeCategories : [selectedCategory]).map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: CATEGORY_COLORS[cat] || '#0f766e' }}
              aria-hidden="true"
            />
            <span className="font-medium">{cat}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
