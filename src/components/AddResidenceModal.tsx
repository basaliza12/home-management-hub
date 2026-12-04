import { Building2, Check, Home, MapPin, ShieldCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { FamilyMember } from '../types/hub';

interface AddResidenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentResidenceName?: string;
  currentAddress?: string;
  currentNotes?: string;
  headOfHouseMember: FamilyMember;
  onSaveResidence: (details: {
    residenceName: string;
    address: string;
    notes?: string;
  }) => void;
}

export function AddResidenceModal({
  isOpen,
  onClose,
  currentResidenceName = '',
  currentAddress = '',
  currentNotes = '',
  headOfHouseMember,
  onSaveResidence,
}: AddResidenceModalProps) {
  const [residenceName, setResidenceName] = useState(
    currentResidenceName === 'Home Management Hub' ||
      currentResidenceName === 'Pending Residence Addition'
      ? ''
      : currentResidenceName
  );
  const [address, setAddress] = useState(currentAddress);
  const [notes, setNotes] = useState(currentNotes);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!residenceName.trim()) {
      setError('Please provide a name for the family residence.');
      return;
    }

    onSaveResidence({
      residenceName: residenceName.trim(),
      address: address.trim(),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
              <Home className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Add &amp; Register Family Residence
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Authorized for Head of House ({headOfHouseMember.name})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Head of House Authority Callout */}
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-teal-200/80 bg-teal-50/60 p-3 dark:border-teal-900/60 dark:bg-teal-950/30">
          <ShieldCheck className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
          <div className="text-xs text-teal-950 dark:text-teal-200">
            <strong>Head of House Governance:</strong> In Home Management Hub, the family residence
            is exclusively established by the Head of House account to ensure household privacy and
            sovereignty.
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Residence / Household Name *
            </label>
            <div className="relative mt-1">
              <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                required
                value={residenceName}
                onChange={(e) => {
                  setResidenceName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Family Residence"
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              This official name will appear on monthly household statements, reports, and notice boards.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Physical Location &amp; Address
            </label>
            <div className="relative mt-1">
              <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Plot 14, Lubowa Estate, Entebbe Road, Kampala"
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Household Tagline / Residence Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Official family residence established for harmony, faith, and progress."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
            >
              <Check className="h-4 w-4" />
              Save Family Residence
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
