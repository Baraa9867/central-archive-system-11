import React, { useEffect, useState } from 'react';
import { FileSearch, Save, X, CheckCircle2 } from 'lucide-react';
import { ArchiveDocument, CategoryItem, DepartmentItem } from '../types/archive';

interface DocumentOcrModalProps {
  document: ArchiveDocument | null;
  departments: DepartmentItem[];
  categories: CategoryItem[];
  onClose: () => void;
  onSaveCorrectedText: (docId: string, correctedText: string) => Promise<void> | void;
  onSaveClassification: (
    docId: string,
    departmentId: string | null,
    categoryId: string | null
  ) => Promise<void> | void;
}

export const DocumentOcrModal: React.FC<DocumentOcrModalProps> = ({
  document,
  departments,
  categories,
  onClose,
  onSaveCorrectedText,
  onSaveClassification,
}) => {
  const [text, setText] = useState('');
  const [deptId, setDeptId] = useState<string>('');
  const [catId, setCatId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!document) return;
    setText(document.ocr_corrected_text ?? document.ocr_text ?? '');
    setDeptId(document.department_id ?? '');
    setCatId(document.category_id ?? '');
  }, [document]);

  if (!document) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveClassification(document.id, deptId || null, catId || null);
      await onSaveCorrectedText(document.id, text);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSearch className="w-5 h-5 text-brand-700 dark:text-brand-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                تفاصيل المستند، التصنيف، ونص OCR — {document.document_number}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {document.display_name} ({document.original_name})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono">
            SHA-256: {document.sha256.slice(0, 16)}...
          </span>
          {typeof document.ocr_confidence === 'number' && (
            <span className="px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold">
              دقة OCR: {document.ocr_confidence}%
            </span>
          )}
          {document.ocr_is_manually_corrected && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              مصحّح يدوياً
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                القسم الإداري
              </label>
              <select
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="">— بدون قسم محدد —</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name_ar} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تصنيف المستند
              </label>
              <select
                value={catId}
                onChange={(e) => setCatId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="">— بدون تصنيف محدد —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_ar} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              النص المستخرج / القابل للبحث (يمكنك تعديله لتحسين نتائج البحث)
            </label>
            <textarea
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="لا يوجد نص مستخرج لهذا الملف؛ يمكنك إدخال ملخص أو نص قابل للبحث يدوياً..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              إغلاق
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جارٍ الحفظ...' : 'حفظ التصنيف والنص'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
