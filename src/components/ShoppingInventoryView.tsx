import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  Package,
  PackagePlus,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { HOUSEHOLD_CATEGORIES } from '../data/householdCatalog';
import {
  CurrencyCode,
  FamilyMember,
  HouseholdCategory,
  InventoryItem,
  ShoppingItem,
} from '../types/hub';
import { ExportFormat, exportTableData } from '../utils/exportReport';
import { forecastAllInventoryItems, InventoryForecast } from '../utils/inventoryForecasting';
import { formatMoney } from '../utils/storage';
import { AddInventoryModal } from './AddInventoryModal';
import { ExportFormatButton } from './ExportFormatButton';

interface ShoppingInventoryViewProps {
  shoppingList: ShoppingItem[];
  inventory: InventoryItem[];
  familyMembers: FamilyMember[];
  currency: CurrencyCode;
  defaultAlertThreshold: number;
  globalSearch?: string;
  onAddShoppingItem: (input: Omit<ShoppingItem, 'id'>) => void;
  onToggleShoppingChecked: (id: string) => void;
  onDeleteShoppingItem: (id: string) => void;
  onDeleteMultipleShoppingItems?: (ids: string[]) => void;
  onClearCheckedShopping: () => void;
  onAddInventoryItem: (input: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
  onAdjustInventoryQty: (id: string, delta: number, note?: string) => void;
  onToggleInventoryEmailAlert: (id: string) => void;
  onUpdateDefaultAlertThreshold: (nextThreshold: number) => void;
  onDeleteInventoryItem: (id: string) => void;
  onDeleteMultipleInventoryItems?: (ids: string[]) => void;
}

const URGENCY_STYLES: Record<InventoryForecast['urgency'], string> = {
  Critical:
    'border-red-200 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200',
  'Restock Soon':
    'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  'On Track':
    'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
};

export function ShoppingInventoryView({
  shoppingList,
  inventory,
  familyMembers,
  currency,
  defaultAlertThreshold,
  globalSearch = '',
  onAddShoppingItem,
  onToggleShoppingChecked,
  onDeleteShoppingItem,
  onDeleteMultipleShoppingItems,
  onClearCheckedShopping,
  onAddInventoryItem,
  onAdjustInventoryQty,
  onToggleInventoryEmailAlert,
  onUpdateDefaultAlertThreshold,
  onDeleteInventoryItem,
  onDeleteMultipleInventoryItems,
}: ShoppingInventoryViewProps) {
  const [subTab, setSubTab] = useState<'shopping' | 'inventory'>('shopping');
  const [showForecastPanel, setShowForecastPanel] = useState(false);
  const [forecastFeedback, setForecastFeedback] = useState<string | null>(null);
  const [addStockModalOpen, setAddStockModalOpen] = useState(false);

  // Bulk delete state
  const [shopBulkMode, setShopBulkMode] = useState(false);
  const [selectedShopIds, setSelectedShopIds] = useState<string[]>([]);
  const [confirmBulkDeleteShop, setConfirmBulkDeleteShop] = useState(false);
  const [invBulkMode, setInvBulkMode] = useState(false);
  const [selectedInvIds, setSelectedInvIds] = useState<string[]>([]);
  const [confirmBulkDeleteInv, setConfirmBulkDeleteInv] = useState(false);

  // Quick Shopping form
  const [shopName, setShopName] = useState('');
  const [shopCat, setShopCat] = useState<HouseholdCategory | 'General'>('Kitchen');
  const [shopQty, setShopQty] = useState('1 unit');
  const [shopPrice, setShopPrice] = useState('');

  const filteredShoppingList = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return shoppingList;
    return shoppingList.filter(
      (i) =>
        i.name.toLowerCase().includes(gq) ||
        i.category.toLowerCase().includes(gq) ||
        (i.addedFrom ?? '').toLowerCase().includes(gq)
    );
  }, [shoppingList, globalSearch]);

  const filteredInventory = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return inventory;
    return inventory.filter(
      (i) =>
        i.name.toLowerCase().includes(gq) ||
        i.category.toLowerCase().includes(gq) ||
        i.location.toLowerCase().includes(gq)
    );
  }, [inventory, globalSearch]);

  const forecasts = useMemo(
    () => forecastAllInventoryItems(filteredInventory),
    [filteredInventory]
  );

  const lowStockItems = useMemo(
    () => inventory.filter((item) => item.quantity <= item.minThreshold),
    [inventory]
  );

  const pendingShopCount = useMemo(
    () => filteredShoppingList.filter((i) => !i.checked).length,
    [filteredShoppingList]
  );

  const shoppingTotalEst = useMemo(
    () => filteredShoppingList.reduce((s, i) => s + i.estimatedPrice, 0),
    [filteredShoppingList]
  );

  const handleAddShop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    onAddShoppingItem({
      name: shopName.trim(),
      category: shopCat,
      quantity: shopQty.trim() || '1 unit',
      estimatedPrice: Math.max(0, Number(shopPrice) || 0),
      checked: false,
    });
    setShopName('');
    setShopPrice('');
  };

  const toggleSelectAllShop = () => {
    if (selectedShopIds.length === filteredShoppingList.length) {
      setSelectedShopIds([]);
    } else {
      setSelectedShopIds(filteredShoppingList.map((i) => i.id));
    }
  };

  const toggleSelectOneShop = (id: string) => {
    setSelectedShopIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDeleteShop = () => {
    if (selectedShopIds.length === 0) return;
    if (onDeleteMultipleShoppingItems) {
      onDeleteMultipleShoppingItems(selectedShopIds);
    } else {
      selectedShopIds.forEach((id) => onDeleteShoppingItem(id));
    }
    setSelectedShopIds([]);
    setConfirmBulkDeleteShop(false);
    setShopBulkMode(false);
  };

  const toggleSelectAllInv = () => {
    if (selectedInvIds.length === filteredInventory.length) {
      setSelectedInvIds([]);
    } else {
      setSelectedInvIds(filteredInventory.map((i) => i.id));
    }
  };

  const toggleSelectOneInv = (id: string) => {
    setSelectedInvIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDeleteInv = () => {
    if (selectedInvIds.length === 0) return;
    if (onDeleteMultipleInventoryItems) {
      onDeleteMultipleInventoryItems(selectedInvIds);
    } else {
      selectedInvIds.forEach((id) => onDeleteInventoryItem(id));
    }
    setSelectedInvIds([]);
    setConfirmBulkDeleteInv(false);
    setInvBulkMode(false);
  };

  const handleScheduleForecastRestock = (forecast: InventoryForecast) => {
    onAddShoppingItem({
      name: forecast.itemName,
      category: forecast.category,
      quantity: `${forecast.recommendedOrderQty} ${forecast.unit}`,
      estimatedPrice: 0,
      checked: false,
      addedFrom: `Restock Forecast (${forecast.suggestedRestockDate})`,
    });
    setForecastFeedback(
      `Added ${forecast.recommendedOrderQty} ${forecast.unit} of ${forecast.itemName} to your Shopping List.`
    );
    setTimeout(() => setForecastFeedback(null), 3500);
  };

  const handleExportShoppingList = (format: ExportFormat) => {
    exportTableData(format, {
      filenameBase: 'home-hub-shopping-list',
      title: 'Household Shopping List',
      subtitle: `Items: ${filteredShoppingList.length} | To Buy: ${pendingShopCount} | Estimate: ${formatMoney(shoppingTotalEst, currency)}`,
      headers: ['Item', 'Category', 'Quantity', 'Estimated Cost', 'Status', 'Source'],
      rows: filteredShoppingList.map((item) => [
        item.name,
        item.category,
        item.quantity,
        formatMoney(item.estimatedPrice, currency),
        item.checked ? 'Purchased' : 'To Buy',
        item.addedFrom || 'Manual Entry',
      ]),
    });
  };

  const handleExportForecasts = (format: ExportFormat) => {
    exportTableData(format, {
      filenameBase: `home-hub-inventory-forecast-${new Date().toISOString().slice(0, 10)}`,
      title: 'Household Inventory Restock Forecast',
      subtitle: `${forecasts.length} items analyzed`,
      headers: [
        'Item',
        'Category',
        'Current Stock',
        'Min Level',
        'Daily Usage',
        'Suggested Restock Date',
        'Recommended Order',
        'Urgency',
      ],
      rows: forecasts.map((f) => [
        f.itemName,
        f.category,
        `${f.currentQuantity} ${f.unit}`,
        `${f.minThreshold} ${f.unit}`,
        `${f.dailyUsageRate} ${f.unit}/day`,
        f.suggestedRestockDate,
        `${f.recommendedOrderQty} ${f.unit}`,
        f.urgency,
      ]),
      orientation: 'landscape',
    });
  };

  return (
    <div className="space-y-6">
      {/* Crisp Page Header & View Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{pendingShopCount}</span> to buy ·{' '}
              <span className="font-mono tabular-nums">{lowStockItems.length}</span> low-stock item
              {lowStockItems.length === 1 ? '' : 's'}
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Shopping List &amp; Inventory
            </h1>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('shopping')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'shopping'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Shopping List ({filteredShoppingList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Inventory Stock ({filteredInventory.length})</span>
          </button>
        </div>
      </div>

      {subTab === 'shopping' ? (
        <div className="space-y-4">
          {/* Streamlined Quick-Add Bar */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <form onSubmit={handleAddShop} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                required
                aria-label="Shopping item name"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Add item to buy (e.g. Cooking oil, Rice, Soap)"
                className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                aria-label="Item category"
                value={shopCat}
                onChange={(e) => setShopCat(e.target.value as HouseholdCategory | 'General')}
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="General">General</option>
                {HOUSEHOLD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Quantity"
                value={shopQty}
                onChange={(e) => setShopQty(e.target.value)}
                placeholder="Qty (e.g. 2 kg)"
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                min="0"
                step="any"
                aria-label="Estimated cost"
                value={shopPrice}
                onChange={(e) => setShopPrice(e.target.value)}
                placeholder={`Est. ${currency}`}
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-teal-900 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>
          </section>

          {/* Clean Checklist */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Shopping Checklist
                </h2>
                <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                  Est. Total: {formatMoney(shoppingTotalEst, currency)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {shoppingList.some((i) => i.checked) && (
                  <button
                    type="button"
                    onClick={onClearCheckedShopping}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-teal-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 dark:hover:bg-slate-700"
                  >
                    Clear Checked
                  </button>
                )}
                {filteredShoppingList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShopBulkMode(!shopBulkMode);
                      setConfirmBulkDeleteShop(false);
                      if (shopBulkMode) setSelectedShopIds([]);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      shopBulkMode
                        ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>{shopBulkMode ? 'Done' : 'Select'}</span>
                  </button>
                )}
                <ExportFormatButton
                  label="Export"
                  compact
                  onExport={handleExportShoppingList}
                />
              </div>
            </div>

            {shopBulkMode && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50/70 px-5 py-2.5 dark:border-rose-900/60 dark:bg-rose-950/30">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleSelectAllShop}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {selectedShopIds.length === filteredShoppingList.length &&
                    filteredShoppingList.length > 0
                      ? 'Deselect All'
                      : `Select All (${filteredShoppingList.length})`}
                  </button>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {selectedShopIds.length} selected
                  </span>
                </div>
                {confirmBulkDeleteShop ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleConfirmBulkDeleteShop}
                      className="rounded bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      Confirm Delete ({selectedShopIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDeleteShop(false)}
                      className="rounded px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={selectedShopIds.length === 0}
                    onClick={() => setConfirmBulkDeleteShop(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete ({selectedShopIds.length})</span>
                  </button>
                )}
              </div>
            )}

            {filteredShoppingList.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {shoppingList.length === 0
                  ? 'Your shopping list is empty. Add an item above.'
                  : 'No shopping items match your search.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredShoppingList.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {shopBulkMode && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name} for deletion`}
                          checked={selectedShopIds.includes(item.id)}
                          onChange={() => toggleSelectOneShop(item.id)}
                          className="h-4 w-4 rounded border-rose-400 text-rose-700 focus:ring-rose-600 shrink-0"
                        />
                      )}
                      <label className="flex items-center gap-3 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleShoppingChecked(item.id)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                        />
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              item.checked
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.category} · {item.quantity}
                            {item.addedFrom ? ` · ${item.addedFrom}` : ''}
                          </p>
                        </div>
                      </label>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.estimatedPrice > 0 && (
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {formatMoney(item.estimatedPrice, currency)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteShoppingItem(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact Inventory Metrics Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tracked Stock Items
              </p>
              <p className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {filteredInventory.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Low Stock Alerts (≤ {defaultAlertThreshold} default)
              </p>
              <p
                className={`mt-1 font-mono tabular-nums text-xl font-bold ${
                  lowStockItems.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {lowStockItems.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Next Suggested Restock
                </p>
                <p className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {forecasts[0]?.suggestedRestockDate ?? 'All stocked'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForecastPanel((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shrink-0"
              >
                <span>{showForecastPanel ? 'Hide' : 'Forecast'}</span>
                {showForecastPanel ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Primary Pantry & Supply Table */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Boxes className="h-4 w-4 text-teal-800 dark:text-teal-400" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pantry &amp; Supply Stock
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAddStockModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
                >
                  <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Stock Item</span>
                </button>
                {filteredInventory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInvBulkMode(!invBulkMode);
                      setConfirmBulkDeleteInv(false);
                      if (invBulkMode) setSelectedInvIds([]);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      invBulkMode
                        ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{invBulkMode ? 'Done' : 'Select'}</span>
                  </button>
                )}
              </div>
            </div>

            {invBulkMode && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50/70 px-5 py-2.5 dark:border-rose-900/60 dark:bg-rose-950/30">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleSelectAllInv}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {selectedInvIds.length === filteredInventory.length &&
                    filteredInventory.length > 0
                      ? 'Deselect All'
                      : `Select All (${filteredInventory.length})`}
                  </button>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {selectedInvIds.length} selected
                  </span>
                </div>
                {confirmBulkDeleteInv ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleConfirmBulkDeleteInv}
                      className="rounded bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      Confirm Delete ({selectedInvIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDeleteInv(false)}
                      className="rounded px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={selectedInvIds.length === 0}
                    onClick={() => setConfirmBulkDeleteInv(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete ({selectedInvIds.length})</span>
                  </button>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                    {invBulkMode && (
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all inventory items"
                          checked={
                            filteredInventory.length > 0 &&
                            selectedInvIds.length === filteredInventory.length
                          }
                          onChange={toggleSelectAllInv}
                          className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800"
                        />
                      </th>
                    )}
                    <th className="px-5 py-3">Item &amp; Location</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">In Stock</th>
                    <th className="px-4 py-3 text-right">Min Level</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredInventory.length === 0 ? (
                    <tr>
                      <td
                        colSpan={invBulkMode ? 7 : 6}
                        className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        {inventory.length === 0
                          ? 'No stock items added yet. Click "Add Stock Item" to start tracking pantry levels.'
                          : 'No inventory items match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredInventory.map((item) => {
                      const isLow = item.quantity <= item.minThreshold;
                      const alertsOn = item.lowStockEmailAlert !== false;
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          {invBulkMode && (
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Select ${item.name}`}
                                checked={selectedInvIds.includes(item.id)}
                                onChange={() => toggleSelectOneInv(item.id)}
                                className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800"
                              />
                            </td>
                          )}
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {item.location}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onAdjustInventoryQty(item.id, -1, 'Daily consumption')}
                                aria-label={`Decrease ${item.name} quantity`}
                                className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Minus className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-[54px] text-center">
                                {item.quantity} {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => onAdjustInventoryQty(item.id, 1, 'Stock addition')}
                                aria-label={`Increase ${item.name} quantity`}
                                className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {item.minThreshold} {item.unit}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            {isLow ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                Low Stock
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Stocked
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {isLow && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddShoppingItem({
                                      name: item.name,
                                      category: item.category,
                                      quantity: `${Math.max(1, item.minThreshold * 2)} ${item.unit}`,
                                      estimatedPrice: 0,
                                      checked: false,
                                      addedFrom: 'Low Stock Alert',
                                    });
                                    setSubTab('shopping');
                                  }}
                                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-teal-900 hover:text-white hover:border-teal-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-teal-700 transition-colors"
                                >
                                  + Restock
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleInventoryEmailAlert(item.id)}
                                title={
                                  alertsOn
                                    ? 'Low-stock alerts active (click to mute)'
                                    : 'Low-stock alerts muted (click to enable)'
                                }
                                aria-label={`Toggle low-stock alert for ${item.name}`}
                                className={`rounded p-1 transition-colors ${
                                  alertsOn
                                    ? 'text-teal-800 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/60'
                                    : 'text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800'
                                }`}
                              >
                                {alertsOn ? (
                                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteInventoryItem(item.id)}
                                aria-label={`Delete ${item.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Optional Expandable Restock Forecast Details */}
          {showForecastPanel && (
            <section
              aria-label="Restock Forecast Details"
              className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Restock Forecast Details
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Estimated depletion dates based on usage adjustments
                  </p>
                </div>
                <ExportFormatButton
                  label="Export Forecast"
                  compact
                  onExport={handleExportForecasts}
                />
              </div>

              {forecastFeedback && (
                <div className="border-b border-emerald-200 bg-emerald-50/80 px-5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {forecastFeedback}
                </div>
              )}

              {forecasts.length === 0 ? (
                <p className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Add inventory items to view restock predictions.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                        <th className="px-5 py-2.5">Item</th>
                        <th className="px-4 py-2.5 text-right">Usage Rate</th>
                        <th className="px-4 py-2.5">Restock Date</th>
                        <th className="px-4 py-2.5 text-right">Order Qty</th>
                        <th className="px-5 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {forecasts.map((fc) => (
                        <tr key={fc.itemId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {fc.itemName}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1">
                              <Activity className="h-3 w-3 text-slate-400" aria-hidden="true" />
                              {fc.dailyUsageRate} {fc.unit}/day
                            </span>
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono tabular-nums text-[11px] font-semibold ${URGENCY_STYLES[fc.urgency]}`}
                            >
                              <CalendarClock className="h-3 w-3" aria-hidden="true" />
                              {fc.suggestedRestockDate}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-900 dark:text-teal-300">
                            +{fc.recommendedOrderQty} {fc.unit}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleScheduleForecastRestock(fc)}
                              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-teal-900 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
                            >
                              + Shopping List
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <AddInventoryModal
        open={addStockModalOpen}
        defaultAlertThreshold={defaultAlertThreshold}
        familyMembers={familyMembers}
        onClose={() => setAddStockModalOpen(false)}
        onUpdateDefaultAlertThreshold={onUpdateDefaultAlertThreshold}
        onAddInventoryItem={onAddInventoryItem}
      />
    </div>
  );
}
