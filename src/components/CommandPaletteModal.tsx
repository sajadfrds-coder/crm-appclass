import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSearch, FolderOpen, Search, User, Users, X } from 'lucide-react';
import type { LeadRecord, MaterialRecord, StudentRecord } from '../types';
import type { DocumentAnalysisSummary } from '../lib/docsClient';
import { LEAD_STAGE_LABELS, MATERIAL_KIND_LABELS } from '../lib/formatters';

interface CommandAction {
  id: string;
  label: string;
  sublabel?: string;
  category: 'ابزارها' | 'سرنخ‌های CRM' | 'فایل‌های تحلیل‌شده' | 'محتوای ذخیره‌شده' | 'زبان‌آموزان';
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  navItems: { id: string; label: string }[];
  materials: MaterialRecord[];
  students: StudentRecord[];
  leads?: LeadRecord[];
  documents?: DocumentAnalysisSummary[];
  onClose: () => void;
  onNavigate: (viewId: string) => void;
  onOpenMaterial: (item: MaterialRecord) => void;
  onOpenStudent: (student: StudentRecord) => void;
  onOpenDoc?: (docId: number) => void;
}

export function CommandPaletteModal({
  navItems,
  materials,
  students,
  leads = [],
  documents = [],
  onClose,
  onNavigate,
  onOpenMaterial,
  onOpenStudent,
  onOpenDoc,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const actions = useMemo<CommandAction[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandAction[] = [];

    for (const nav of navItems) {
      if (!q || nav.label.toLowerCase().includes(q) || nav.id.toLowerCase().includes(q)) {
        list.push({
          id: `nav-${nav.id}`,
          label: nav.label,
          sublabel: 'رفتن به بخش',
          category: 'ابزارها',
          onSelect: () => {
            onNavigate(nav.id);
            onClose();
          },
        });
      }
    }

    for (const m of materials) {
      if (
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.topic.toLowerCase().includes(q) ||
        m.cefrLevel.toLowerCase().includes(q) ||
        (m.studentName || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: `mat-${m.id}`,
          label: m.title,
          sublabel: `${MATERIAL_KIND_LABELS[m.kind]} · ${m.cefrLevel}${m.studentName ? ` · ${m.studentName}` : ''}`,
          category: 'محتوای ذخیره‌شده',
          onSelect: () => {
            onOpenMaterial(m);
            onClose();
          },
        });
      }
    }

    for (const s of students) {
      if (
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.cefrLevel.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        s.goal.toLowerCase().includes(q)
      ) {
        list.push({
          id: `stu-${s.id}`,
          label: s.name,
          sublabel: `${s.cefrLevel}${s.goal ? ` · ${s.goal}` : ''}`,
          category: 'زبان‌آموزان',
          onSelect: () => {
            onOpenStudent(s);
            onClose();
          },
        });
      }
    }

    for (const l of leads) {
      if (
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        l.interest.toLowerCase().includes(q)
      ) {
        list.push({
          id: `lead-${l.id}`,
          label: l.name,
          sublabel: `${LEAD_STAGE_LABELS[l.stage]} · ${l.targetLevel} · ${l.source}`,
          category: 'سرنخ‌های CRM',
          onSelect: () => {
            onNavigate('crm');
            onClose();
          },
        });
      }
    }

    for (const d of documents) {
      if (
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.filename.toLowerCase().includes(q) ||
        d.documentType.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        list.push({
          id: `doc-${d.id}`,
          label: d.title,
          sublabel: `${d.documentType} · ${d.cefrEstimate} · ${d.filename}`,
          category: 'فایل‌های تحلیل‌شده',
          onSelect: () => {
            if (onOpenDoc) {
              onOpenDoc(d.id);
            } else {
              onNavigate('docs');
            }
            onClose();
          },
        });
      }
    }

    return list.slice(0, 26);
  }, [query, navItems, materials, students, leads, documents, onNavigate, onOpenMaterial, onOpenStudent, onOpenDoc, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (actions.length ? (prev + 1) % actions.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (actions.length ? (prev - 1 + actions.length) % actions.length : 0));
    } else if (e.key === 'Enter' && actions[activeIndex]) {
      e.preventDefault();
      actions[activeIndex].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-900/35 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="جستجوی سریع ابزار، طرح درس، تکلیف یا نام زبان‌آموز..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="بستن جستجو"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {actions.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">نتیجه‌ای پیدا نشد.</p>
          ) : (
            <div className="space-y-0.5">
              {actions.map((action, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={action.onSelect}
                    className={`w-full text-right px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {action.category === 'زبان‌آموزان' ? (
                        <User className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : action.category === 'سرنخ‌های CRM' ? (
                        <Users className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : action.category === 'فایل‌های تحلیل‌شده' ? (
                        <FileSearch className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                      ) : action.category === 'محتوای ذخیره‌شده' ? (
                        <FolderOpen className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <Search className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{action.label}</p>
                        {action.sublabel && (
                          <p className="text-[11px] text-slate-500 truncate">{action.sublabel}</p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">{action.category}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>جابه‌جایی با کلیدهای جهت‌نما و Enter</span>
          <span className="font-mono" dir="ltr">Esc</span>
        </div>
      </div>
    </div>
  );
}
