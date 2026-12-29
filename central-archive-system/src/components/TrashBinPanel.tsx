import React from 'react';
import { Trash2, RotateCcw, Lock } from 'lucide-react';
import { ArchiveDocument } from '../types/archive';
import { formatBytes } from '../lib/crypto';

interface TrashBinPanelProps {
  companyName: string;
  retentionDays: number;
  trashedDocuments: ArchiveDocument[];
  onRestoreDocument: (doc: ArchiveDocument) => void;
}

export const TrashBinPanel: React.FC<TrashBinPanelProps> = ({
  companyName,
  retentionDays,
  trashedDocuments,
  onRestoreDocument,
}) => {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            سلة المحذوفات والاستعادة — {companyName}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            فترة الاحتفاظ المعتمدة قبل التنظيف: {retentionDays} يوماً، مع إمكانية استعادة أي مستند إلى الأرشيف النشط.
          </p>
        </div>
        <Trash2 className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0" />
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
              <th className="py-3.5 px-4">رقم المستند</th>
              <th className="py-3.5 px-4">العنوان / الملف</th>
              <th className="py-3.5 px-4">الحجم</th>
              <th className="py-3.5 px-4">آخر تحديث</th>
              <th className="py-3.5 px-4">استعادة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {trashedDocuments.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                  سلة المحذوفات فارغة لهذه الشركة حالياً.
                </td>
              </tr>
            ) : (
              trashedDocuments.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                    {doc.document_number}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">{doc.display_name}</p>
                      {doc.legal_hold && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          <Lock className="w-3 h-3" />
                          حفظ قانوني
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{doc.original_name}</p>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {formatBytes(doc.file_size)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500">
                    {new Date(doc.updated_at).toLocaleString('ar-SY')}
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => onRestoreDocument(doc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      استعادة
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
