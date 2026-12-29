import React from 'react';
import { ClipboardList } from 'lucide-react';
import { AuditLogEntry } from '../types/archive';

interface AuditLogsPanelProps {
  companyName: string;
  logs: AuditLogEntry[];
}

export const AuditLogsPanel: React.FC<AuditLogsPanelProps> = ({ companyName, logs }) => {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            سجل العمليات والتدقيق — {companyName}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            توثيق عمليات الأرشفة، التصنيف وتعديل OCR، النقل إلى السلة والاستعادة، وإعدادات التخزين.
          </p>
        </div>
        <ClipboardList className="w-6 h-6 text-brand-700 dark:text-brand-400 shrink-0" />
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
              <th className="py-3.5 px-4">الإجراء</th>
              <th className="py-3.5 px-4">النوع</th>
              <th className="py-3.5 px-4">التفاصيل</th>
              <th className="py-3.5 px-4">التوقيت</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                  لا توجد سجلات عمليات مسجلة لهذه الشركة حالياً.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-mono text-xs font-bold text-brand-700 dark:text-brand-300">
                    {log.action}
                  </td>
                  <td className="py-3.5 px-4 text-xs">{log.entity_type}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 max-w-md truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500">
                    {new Date(log.created_at).toLocaleString('ar-SY')}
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
