import React, { useState } from 'react';
import { Shield, UserPlus, Check } from 'lucide-react';
import { UserCompanyAssignment } from '../types/archive';
import type { CompanyRole } from '../lib/supabaseSync';
import { isSupabaseConfigured } from '../lib/supabase';
import { isValidUuid } from '../lib/crypto';

interface RolesAccessPanelProps {
  companyId: string;
  companyName: string;
  assignments: UserCompanyAssignment[];
  onAssignUser: (userId: string, role: CompanyRole) => Promise<{ ok: boolean; errorMessage?: string }>;
  onToggleAssignment: (id: string, active: boolean) => Promise<{ ok: boolean; errorMessage?: string }>;
  currentUserId: string | null;
}

const ROLE_OPTIONS: { value: CompanyRole; label: string; description: string; permissions: string[] }[] = [
  { value: 'company_admin', label: 'مدير الشركة', description: 'إدارة أعضاء الشركة وإعداداتها', permissions: ['إدارة الأعضاء', 'إدارة إعدادات الشركة', 'إدارة الأرشيف'] },
  { value: 'archivist', label: 'أمين الأرشيف', description: 'إضافة المستندات وإدارتها وتصنيفها', permissions: ['عرض', 'رفع', 'تعديل', 'إدارة التصنيفات'] },
  { value: 'auditor', label: 'مدقق', description: 'مراجعة سجل التدقيق', permissions: ['عرض سجل التدقيق'] },
  { value: 'viewer', label: 'مشاهد', description: 'عرض المستندات فقط', permissions: ['عرض'] },
];

export const RolesAccessPanel: React.FC<RolesAccessPanelProps> = ({
  companyId,
  companyName,
  assignments,
  onAssignUser,
  onToggleAssignment,
  currentUserId,
}) => {
  const [userId, setUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<CompanyRole>('viewer');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const companyAssignments = assignments.filter((a) => a.company_id === companyId);
  const selected = ROLE_OPTIONS.find((r) => r.value === selectedRole) || ROLE_OPTIONS[3];

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    if (!isValidUuid(userId.trim())) {
      setMessage('أدخل UUID صحيحاً لمستخدم موجود في Supabase Auth.');
      return;
    }
    setBusy(true);
    try {
      const result = await onAssignUser(userId.trim(), selectedRole);
      if (!result.ok) {
        setMessage(result.errorMessage || 'تعذر إضافة العضوية.');
        return;
      }
      setUserId('');
      setMessage('تمت إضافة العضوية بنجاح.');

    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (row: UserCompanyAssignment) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await onToggleAssignment(row.id, !row.is_active);
      if (!result.ok) setMessage(result.errorMessage || 'تعذر تحديث العضوية.');

    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              إدارة عضويات وصلاحيات RBAC — {companyName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              تُحفظ الأدوار في Supabase وتُفرض صلاحيات البيانات بواسطة RLS.
            </p>
          </div>
          <Shield className="w-6 h-6 text-brand-700 dark:text-brand-400 shrink-0" />
        </div>

        {!isSupabaseConfigured ? (
          <p role="alert" className="text-sm text-red-600">يجب إعداد Supabase وتسجيل الدخول لإدارة العضويات. وضع المعاينة لا يمنح صلاحيات فعلية.</p>
        ) : (
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="UUID للمستخدم من Supabase Auth"
              aria-label="UUID المستخدم"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as CompanyRole)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {ROLE_OPTIONS.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
            </select>
            <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-sm font-bold px-4 py-2 transition">
              <UserPlus className="w-4 h-4" /> تعيين الصلاحية
            </button>
          </form>
        )}
        {message && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">{message}</p>}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">صلاحيات الدور المحدد ({selected.label}): {selected.description}</p>
          <div className="flex flex-wrap gap-1.5">
            {selected.permissions.map((permission) => (
              <span key={permission} className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200">
                <Check className="w-3 h-3" />{permission}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
            <th className="py-3.5 px-4">المستخدم (UUID)</th><th className="py-3.5 px-4">الدور</th><th className="py-3.5 px-4">الحالة</th><th className="py-3.5 px-4">إجراء</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {companyAssignments.length === 0 ? (
              <tr><td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">لا توجد عضويات مرئية. قد لا تكون لديك صلاحية مدير الشركة.</td></tr>
            ) : companyAssignments.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{row.user_id}{row.user_id === currentUserId ? ' (أنت)' : ''}</td>
                <td className="py-3.5 px-4 text-xs"><span className="font-mono font-bold text-brand-700 dark:text-brand-300">{row.role_name}</span> — {row.role_label_ar}</td>
                <td className="py-3.5 px-4 text-xs"><span className={`px-2.5 py-1 rounded-lg font-bold ${row.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{row.is_active ? 'نشط' : 'موقوف'}</span></td>
                <td className="py-3.5 px-4">
                  <button type="button" disabled={busy || row.user_id === currentUserId} onClick={() => handleToggle(row)} className="text-xs font-bold text-brand-700 dark:text-brand-400 hover:underline disabled:opacity-40" title={row.user_id === currentUserId ? 'لا يمكن إيقاف عضويتك من هذه الشاشة' : undefined}>
                    {row.is_active ? 'إيقاف' : 'تفعيل'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
