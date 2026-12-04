import { Mail, PackagePlus, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HOUSEHOLD_CATEGORIES } from '../data/householdCatalog';
import { FamilyMember, HouseholdCategory, InventoryItem } from '../types/hub';

interface AddInventoryModalProps {
  open: boolean;
  defaultAlertThreshold: number;
  familyMembers: FamilyMember[];
  onClose: () => void;
  onUpdateDefaultAlertThreshold: (nextThreshold: number) => void;
  onAddInventoryItem: (input: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
}

export function AddInventoryModal({
  open,
  defaultAlertThreshold,
  familyMembers,
  onClose,
  onUpdateDefaultAlertThreshold,
  onAddInventoryItem,
}: AddInventoryModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<HouseholdCategory>('Kitchen');
  const [quantity, setQuantity] = useState('5');
  const [minThreshold, setMinThreshold] = useState(String(defaultAlertThreshold));
  const [defaultThresholdInput, setDefaultThresholdInput] = useState(
    String(defaultAlertThreshold)
  );
  const [lowStockEmailAlert, setLowStockEmailAlert] = useState(true);
  const [unit, setUnit] = useState('kg');
  const [location, setLocation] = useState('Pantry');
  const [defaultSavedNote, setDefaultSavedNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMinThreshold(String(defaultAlertThreshold));
    setDefaultThresholdInput(String(defaultAlertThreshold));
    setLowStockEmailAlert(true);
    setDefaultSavedNote(null);
  }, [open, defaultAlertThreshold]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const emailRecipients = familyMembers
    .map((m) => m.email)
    .filter((em) => Boolean(em) && em !== '—' && em.includes('@'));

  const handleSaveDefaultThreshold = () => {
    const cleanDefault = Math.max(0, Number(defaultThresholdInput) || 0);
    onUpdateDefaultAlertThreshold(cleanDefault);
    setMinThreshold(String(cleanDefault));
    setDefaultSavedNote(`Default threshold saved (${cleanDefault})`);
    window.setTimeout(() => setDefaultSavedNote(null), 2500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanDefault = Math.max(0, Number(defaultThresholdInput) || 0);
    if (cleanDefault !== defaultAlertThreshold) {
      onUpdateDefaultAlertThreshold(cleanDefault);
    }

    onAddInventoryItem({
      name: name.trim(),
      category,
      quantity: Math.max(0, Number(quantity) || 0),
      minThreshold: Math.max(0, Number(minThreshold) || 0),
      lowStockEmailAlert,
      unit: unit.trim() || 'units',
      location: location.trim() || 'Storage',
    });

    setName('');
    setQuantity('5');
    setUnit('kg');
    setLocation('Pantry');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Inventory Stock Item"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                📦 Add Inventory Stock
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Log household supplies, set default alert thresholds, and configure low-stock email alerts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Inventory Stock Modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Default Alert Threshold Setting Banner */}
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-3.5 dark:border-teal-900/70 dark:bg-teal-950/35">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <SlidersHorizontal
                  className="mt-0.5 h-4 w-4 text-teal-800 dark:text-teal-300 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <label
                    htmlFor="inv-default-threshold"
                    className="block text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    Default Alert Threshold Setting
                  </label>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Auto-fills Minimum Alert Threshold whenever you add new stock items.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  id="inv-default-threshold"
                  type="number"
                  min="0"
                  step="1"
                  value={defaultThresholdInput}
                  onChange={(e) => setDefaultThresholdInput(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleSaveDefaultThreshold}
                  className="rounded-lg bg-teal-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
                >
                  Save Default
                </button>
              </div>
            </div>
            {defaultSavedNote && (
              <p className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                ✓ {defaultSavedNote}
              </p>
            )}
          </div>

          {/* Item Fields */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="inv-modal-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Item Name
              </label>
              <input
                id="inv-modal-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cooking Oil, Basmati Rice, Bath Soap"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="inv-modal-cat"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category
              </label>
              <select
                id="inv-modal-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as HouseholdCategory)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {HOUSEHOLD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inv-modal-loc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Storage Location
              </label>
              <input
                id="inv-modal-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Pantry Shelf A"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="inv-modal-qty"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Initial Stock Quantity
              </label>
              <input
                id="inv-modal-qty"
                type="number"
                min="0"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="inv-modal-unit"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Unit
              </label>
              <input
                id="inv-modal-unit"
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg, litres, rolls, pcs"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="inv-modal-min"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Item Alert Threshold (Low Stock Trigger)
              </label>
              <input
                id="inv-modal-min"
                type="number"
                min="0"
                step="any"
                value={minThreshold}
                onChange={(e) => setMinThreshold(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Alert triggers whenever stock is at or below this quantity (default: {defaultAlertThreshold}).
              </p>
            </div>
          </div>

          {/* Per-item Low-Stock Email Notification Toggle */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Mail
                  className="mt-0.5 h-4 w-4 text-indigo-700 dark:text-indigo-400 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Low-Stock Email Notifications for This Item
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {lowStockEmailAlert
                      ? `Enabled · Sends automated low-stock email alert notices${
                          emailRecipients.length > 0
                            ? ` (${emailRecipients.slice(0, 2).join(', ')}${
                                emailRecipients.length > 2 ? ` +${emailRecipients.length - 2}` : ''
                              })`
                            : ''
                        } when quantity hits ≤ ${minThreshold || 0}.`
                      : 'Muted · Only dashboard & ML forecast alerts will be shown for this item.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={lowStockEmailAlert}
                aria-label="Toggle low-stock email notifications for this item"
                onClick={() => setLowStockEmailAlert((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  lowStockEmailAlert
                    ? 'border-teal-700 bg-teal-700 dark:border-teal-500 dark:bg-teal-600'
                    : 'border-slate-300 bg-slate-300 dark:border-slate-700 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    lowStockEmailAlert ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
            >
              Add Stock Item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
