import React, { useEffect, useState } from 'react';
import { HardDrive, Plus, ShieldCheck, Layers, KeyRound } from 'lucide-react';
import { StorageAccount, StorageRoleType } from '../types/archive';
import { formatBytes } from '../lib/crypto';
import { clearGoogleDriveToken, getGoogleClientId, requestGoogleDriveToken } from '../lib/googleDrive';

interface StorageAccountsPanelProps {
  companyId: string;
  companyName: string;
  accounts?: StorageAccount[];
  onAddAccount: (account: Omit<StorageAccount, 'id'>) => void;
  onNotify: (msg: string) => void;
}

const DRIVE_SESSION_KEY = 'central_archive_drive_connected';

export const StorageAccountsPanel: React.FC<StorageAccountsPanelProps> = ({
  companyId,
  companyName,
  accounts,
  onAddAccount,
  onNotify,
}) => {
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [roleType, setRoleType] = useState<StorageRoleType>('expansion');
  const [quotaGb, setQuotaGb] = useState(15);
  const [thresholdPct, setThresholdPct] = useState(95);
  const [driveConnected, setDriveConnected] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);

  const clientIdConfigured = Boolean(getGoogleClientId());

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(DRIVE_SESSION_KEY);
      if (saved === 'true' && clientIdConfigured) {
        setDriveConnected(true);
      }
    } catch {
      // تجاهل قيود التخزين في المتصفح
    }
  }, [clientIdConfigured]);

  const setPersistedConnection = (connected: boolean) => {
    setDriveConnected(connected);
    try {
      if (connected) {
        window.sessionStorage.setItem(DRIVE_SESSION_KEY, 'true');
      } else {
        window.sessionStorage.removeItem(DRIVE_SESSION_KEY);
      }
    } catch {
      // تجاهل قيود التخزين في المتصفح
    }
  };

  const handleConnectDrive = async () => {
    setConnectingDrive(true);
    try {
      const primaryEmail = safeAccounts.find((a) => a.role_type === 'primary')?.owner_email;
      await requestGoogleDriveToken(primaryEmail);
      setPersistedConnection(true);
      onNotify('تم ربط جلسة Google Drive بنجاح.');
    } catch (err) {
      setPersistedConnection(false);
      onNotify(err instanceof Error ? err.message : 'تعذر الربط مع Google Drive.');
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = () => {
    clearGoogleDriveToken();
    setPersistedConnection(false);
    onNotify('تم فصل جلسة Google Drive المحلية.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !label.trim()) return;

    if (!companyId) {
      onNotify('تعذر إضافة الحساب: معرّف الشركة غير محدد.');
      return;
    }

    const priorities = safeAccounts
      .map((a) => Number(a.priority_order))
      .filter((n) => Number.isFinite(n));

    const nextPriority =
      roleType === 'primary'
        ? 1
        : (priorities.length > 0 ? Math.max(1, ...priorities) : 1) + 1;

    onAddAccount({
      company_id: companyId,
      provider: 'google_drive',
      role_type: roleType,
      priority_order: nextPriority,
      fill_threshold_pct: thresholdPct,
      owner_email: email.trim(),
      account_label: label.trim(),
      drive_root_folder_id: null,
      quota_total_bytes: quotaGb * 1024 * 1024 * 1024,
      quota_used_bytes: 0,
      is_primary: roleType === 'primary',
      is_active: true,
    });

    setEmail('');
    setLabel('');
    onNotify('تمت إضافة حساب التخزين بنجاح.');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-brand-700 dark:text-brand-400" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              ربط حساب Google Drive (OAuth 2.0)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {clientIdConfigured
              ? 'معرّف Google OAuth مضبوط؛ يمكنك تفويض الرفع المباشر إلى مجلدات الأرشيف.'
              : 'أضف VITE_GOOGLE_CLIENT_ID في متغيرات Netlify/البيئة لتفعيل الربط المباشر مع Google Drive.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={connectingDrive}
            onClick={handleConnectDrive}
            className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold transition"
          >
            {connectingDrive
              ? 'جارٍ الربط...'
              : driveConnected
              ? 'مرتبط بـ Google Drive'
              : 'ربط Google Drive'}
          </button>
          {driveConnected && (
            <button
              type="button"
              onClick={handleDisconnectDrive}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              فصل
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              إدارة الجيميل الأساسي وحسابات التوسعة — {companyName || 'الشركة'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              يُستخدم حساب Google Drive الأساسي لجميع الشركات افتراضياً، وتُفعّل حسابات التوسعة تلقائياً فقط عند وصول الحساب الأساسي لحد الامتلاء.
            </p>
          </div>
          <Layers className="w-6 h-6 text-brand-700 dark:text-brand-400 shrink-0" />
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="البريد الإلكتروني (Gmail)"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
          />
          <input
            type="text"
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="تسمية الحساب (مثال: توسعة 02)"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
          />
          <select
            value={roleType}
            onChange={(e) => setRoleType(e.target.value as StorageRoleType)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
          >
            <option value="expansion">حساب توسعة (احتياطي عند الامتلاء)</option>
            <option value="primary">حساب أساسي (Primary)</option>
          </select>
          <input
            type="number"
            min={1}
            max={2048}
            value={quotaGb}
            onChange={(e) => setQuotaGb(Number(e.target.value) || 15)}
            placeholder="السعة (GB)"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-sm font-bold px-4 py-2 transition"
          >
            <Plus className="w-4 h-4" />
            إضافة حساب
          </button>
        </form>

        <div className="mt-3 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>حد الانتقال التلقائي عند الامتلاء:</span>
          <input
            type="range"
            min={70}
            max={99}
            value={thresholdPct}
            onChange={(e) => setThresholdPct(Number(e.target.value))}
            className="w-32 accent-brand-700"
          />
          <span className="font-bold text-slate-800 dark:text-slate-200">{thresholdPct}%</span>
        </div>
      </div>

      {safeAccounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          لا توجد حسابات تخزين مضافة بعد لهذه الشركة. يمكنك إضافة حساب أساسي أو توسعة من النموذج بالأعلى.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {safeAccounts.map((acc) => {
            const totalBytes = Number(acc.quota_total_bytes) || 0;
            const usedBytes = Number(acc.quota_used_bytes) || 0;
            const pct = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;

            return (
              <div
                key={acc.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <HardDrive className="w-5 h-5 text-brand-700 dark:text-brand-400" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {acc.account_label || 'حساب بدون تسمية'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {acc.owner_email || 'حساب غير محدد'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg ${
                      acc.role_type === 'primary'
                        ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {acc.role_type === 'primary' ? 'أساسي' : `توسعة #${acc.priority_order}`}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    المستخدم: {formatBytes(usedBytes)} / {formatBytes(totalBytes)}
                  </span>
                  <span>العتبة: {acc.fill_threshold_pct ?? thresholdPct}%</span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-brand-600 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
