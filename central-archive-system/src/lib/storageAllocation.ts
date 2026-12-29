import { StorageAccount } from '../types/archive';

export interface TargetAccountResolution {
  account: StorageAccount | null;
  reason: 'primary_available' | 'overflow_to_expansion' | 'all_full';
  messageAr: string;
}

export function resolveTargetStorageAccount(
  accounts: StorageAccount[],
  incomingBytes: number
): TargetAccountResolution {
  const activeAccounts = accounts
    .filter((a) => a.is_active)
    .sort((a, b) => {
      if (a.role_type === 'primary' && b.role_type !== 'primary') return -1;
      if (a.role_type !== 'primary' && b.role_type === 'primary') return 1;
      return a.priority_order - b.priority_order;
    });

  for (const acc of activeAccounts) {
    const thresholdBytes = (acc.quota_total_bytes * acc.fill_threshold_pct) / 100;
    const fitsThreshold = acc.quota_used_bytes + incomingBytes <= thresholdBytes;
    const fitsQuota = acc.quota_used_bytes + incomingBytes <= acc.quota_total_bytes;

    if (fitsThreshold && fitsQuota) {
      const isExpansion = acc.role_type === 'expansion';
      return {
        account: acc,
        reason: isExpansion ? 'overflow_to_expansion' : 'primary_available',
        messageAr: isExpansion
          ? `تم التوجيه تلقائياً إلى حساب التوسعة (${acc.account_label}) بعد وصول الحساب الأساسي لحد الامتلاء.`
          : `سيُرفع على حساب Google Drive الأساسي (${acc.account_label}).`,
      };
    }
  }

  return {
    account: null,
    reason: 'all_full',
    messageAr: 'جميع حسابات التخزين المرتبطة بلغت حد الامتلاء؛ أضف حساب توسعة جديد لإكمال الرفع.',
  };
}
