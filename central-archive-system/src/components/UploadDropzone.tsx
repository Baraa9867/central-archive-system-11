import { supabase } from '../lib/supabase';
import React, { useCallback, useRef, useState } from 'react';
import {
  UploadCloud,
  FilePlus2,
  FolderUp,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  HardDrive,
  CloudUpload,
} from 'lucide-react';
import { QueuedUploadItem, StorageAccount } from '../types/archive';
import { computeFileSha256, formatBytes, generateUuidV4 } from '../lib/crypto';
import { extractLocalText } from '../lib/ocr';
import { resolveTargetStorageAccount } from '../lib/storageAllocation';
import { getGoogleClientId, uploadFileToGoogleDrive } from '../lib/googleDrive';

interface UploadDropzoneProps {
  selectedCompanyCode: string;
  selectedCompanyName: string;
  storageAccounts: StorageAccount[];
  existingHashes: Set<string>;
  onDocumentCreated: (
    item: QueuedUploadItem,
    targetAccount: StorageAccount | null
  ) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  selectedCompanyCode,
  selectedCompanyName,
  storageAccounts,
  existingHashes,
  onDocumentCreated,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<QueuedUploadItem[]>([]);
  const [runOcr, setRunOcr] = useState(true);
  const [syncToDrive, setSyncToDrive] = useState(Boolean(getGoogleClientId()));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const processFiles = useCallback(
    async (incoming: Array<{ file: File; relativePath: string }>) => {
      if (!incoming.length) return;

      const initialItems: QueuedUploadItem[] = incoming.map(({ file, relativePath }) => ({
        id: generateUuidV4(),
        file,
        relativePath,
        sha256: '',
        status: 'hashing',
        progress: 10,
        ocrText: '',
        ocrConfidence: null,
      }));

      setQueue((prev) => [...initialItems, ...prev]);

      for (const item of initialItems) {
        try {
          const sha256 = await computeFileSha256(item.file);
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, sha256, progress: 30 } : q))
          );

          if (existingHashes.has(sha256)) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'duplicate',
                      progress: 100,
                      errorMessage: 'هذا الملف مرفوع مسبقاً في أرشيف الشركة (مطابقة SHA-256).',
                    }
                  : q
              )
            );
            continue;
          }

          let ocrText = '';
          let ocrConfidence: number | null = null;

          if (runOcr) {
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, status: 'ocr', progress: 45 } : q))
            );
            const ocrRes = await extractLocalText(item.file, (pct) => {
              const mapped = 45 + Math.round(pct * 0.25);
              setQueue((prev) =>
                prev.map((q) => (q.id === item.id ? { ...q, progress: mapped } : q))
              );
            });
            ocrText = ocrRes.text;
            ocrConfidence = ocrRes.confidence;
          }

          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'allocating', progress: 75 } : q))
          );

          const resolution = resolveTargetStorageAccount(storageAccounts, item.file.size);
          if (!resolution.account) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'error',
                      progress: 100,
                      errorMessage: resolution.messageAr,
                    }
                  : q
              )
            );
            continue;
          }

          if (!syncToDrive || resolution.account.provider !== 'google_drive') {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'error',
                      progress: 100,
                      errorMessage: !syncToDrive
                        ? 'فعّل الرفع إلى Google Drive قبل الأرشفة؛ لا يتم اعتماد سجل دون حفظ الملف الأصلي.'
                        : 'حساب التخزين المحدد ليس Google Drive؛ هذا المسار لا يدعم رفعه حالياً.',
                    }
                  : q
              )
            );
            continue;
          }

          const reserved = await supabase?.rpc('ca_reserve', {
            rid: item.id,
            acc: resolution.account.id,
            size: item.file.size,
            hash: sha256,
          });
          if (!reserved || reserved.error) {
            const message = reserved?.error?.message || 'Supabase غير مضبوط.';
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, status: 'error', progress: 100, errorMessage: message } : q))
            );
            continue;
          }

          let externalDriveFileId: string | null = null;
          const now = new Date();
          const year = String(now.getFullYear());
          const month = String(now.getMonth() + 1).padStart(2, '0');
          let resolvedPath = `/CENTRAL_ARCHIVE/${selectedCompanyCode}/${year}/${month}/${item.relativePath}`;

          if (syncToDrive && resolution.account.provider === 'google_drive') {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id ? { ...q, status: 'uploading_drive', progress: 88 } : q
              )
            );
            try {
              const driveRes = await uploadFileToGoogleDrive({
                file: item.file,
                companyCode: selectedCompanyCode,
                rootFolderId: resolution.account.drive_root_folder_id,
                loginHint: resolution.account.owner_email,
                jobId: item.id,
                sha256,
              });
              externalDriveFileId = driveRes.fileId;
              resolvedPath = driveRes.folderPath;
            } catch (driveErr) {
              await supabase?.rpc('ca_release', { rid: item.id });
              const msg =
                driveErr instanceof Error
                  ? driveErr.message
                  : 'تعذر الرفع المباشر إلى Google Drive.';
              setQueue((prev) =>
                prev.map((q) =>
                  q.id === item.id
                    ? {
                        ...q,
                        status: 'error',
                        progress: 100,
                        errorMessage: msg,
                      }
                    : q
                )
              );
              continue;
            }
          }

          if (!externalDriveFileId) {
            await supabase?.rpc('ca_release', { rid: item.id });
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'error',
                      progress: 100,
                      errorMessage: 'لم يتم الحصول على معرّف ملف من Google Drive؛ لم تُعتمد الأرشفة.',
                    }
                  : q
              )
            );
            continue;
          }

          const completedItem: QueuedUploadItem = {
            ...item,
            relativePath: item.relativePath,
            storagePath: resolvedPath,
            sha256,
            ocrText,
            ocrConfidence,
            status: 'completed',
            progress: 100,
            assignedAccountId: resolution.account.id,
            assignedAccountLabel: resolution.account.account_label,
            assignedRoleType: resolution.account.role_type,
            externalDriveFileId,
          };

          // لا نعلن اكتمال الأرشفة قبل تأكيد حفظ سجل المستند في Supabase.
          const persistResult = await onDocumentCreated(completedItem, resolution.account);
          if (!persistResult?.ok) {
            const detail = persistResult?.errorMessage || 'لم يؤكد التطبيق حفظ سجل المستند في Supabase.';
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'error',
                      progress: 100,
                      errorMessage: `الملف موجود في Google Drive لكن سجل الأرشيف لم يُحفظ. لا تعِد رفعه قبل تسوية هذه العملية. ${detail}`,
                    }
                  : q
              )
            );
            continue;
          }

          setQueue((prev) => prev.map((q) => (q.id === item.id ? completedItem : q)));
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'تعذرت معالجة الملف أثناء التحضير للأرشفة.';
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'error',
                    progress: 100,
                    errorMessage: message,
                  }
                : q
            )
          );
        }
      }
    },
    [existingHashes, onDocumentCreated, runOcr, selectedCompanyCode, storageAccounts, syncToDrive]
  );

  const traverseEntry = async (
    entry: FileSystemEntry,
    parentPath = ''
  ): Promise<Array<{ file: File; relativePath: string }>> => {
    if (entry.isFile) {
      return new Promise((resolve) => {
        (entry as FileSystemFileEntry).file((file) => {
          resolve([{ file, relativePath: `${parentPath}${file.name}` }]);
        });
      });
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const entries: FileSystemEntry[] = [];
      const readBatch = async () => {
        const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve));
        if (batch.length > 0) {
          entries.push(...batch);
          await readBatch();
        }
      };
      await readBatch();
      const nested: Array<{ file: File; relativePath: string }> = [];
      for (const child of entries) {
        const childFiles = await traverseEntry(child, `${parentPath}${entry.name}/`);
        nested.push(...childFiles);
      }
      return nested;
    }
    return [];
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);

    const items = Array.from(e.dataTransfer.items || []);
    const collected: Array<{ file: File; relativePath: string }> = [];

    const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === 'function');
    if (hasEntries) {
      for (const it of items) {
        const entry = it.webkitGetAsEntry();
        if (entry) {
          const found = await traverseEntry(entry, '');
          collected.push(...found);
        }
      }
    } else {
      for (const f of Array.from(e.dataTransfer.files || [])) {
        collected.push({ file: f, relativePath: f.name });
      }
    }

    await processFiles(collected);
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []).map((file) => ({
      file,
      relativePath: file.name,
    }));
    e.target.value = '';
    await processFiles(list);
  };

  const handleFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []).map((file) => ({
      file,
      relativePath: file.webkitRelativePath || file.name,
    }));
    e.target.value = '';
    await processFiles(list);
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 transition ${
          isDragging
            ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-900/20'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center">
            <UploadCloud className="w-7 h-7" />
          </div>

          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              اسحب وأفلت الملفات أو المجلدات هنا للأرشفة في {selectedCompanyName}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              فحص تكرار SHA-256، قراءة OCR محلية، وتوجيه تلقائي إلى الجيميل الأساسي أو حسابات التوسعة.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-sm font-semibold transition"
            >
              <FilePlus2 className="w-4 h-4" />
              اختيار ملفات
            </button>

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition"
            >
              <FolderUp className="w-4 h-4" />
              اختيار مجلد كامل
            </button>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={runOcr}
                onChange={(e) => setRunOcr(e.target.checked)}
                className="rounded text-brand-700 focus:ring-brand-600"
              />
              <Sparkles className="w-4 h-4 text-amber-500" />
              قراءة OCR محلي
            </label>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToDrive}
                onChange={(e) => setSyncToDrive(e.target.checked)}
                className="rounded text-brand-700 focus:ring-brand-600"
              />
              <CloudUpload className="w-4 h-4 text-brand-600" />
              رفع مباشر إلى Google Drive
            </label>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileInput}
            className="hidden"
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported in Chromium/WebKit browsers
            webkitdirectory=""
            directory=""
            onChange={handleFolderInput}
            className="hidden"
          />
        </div>
      </div>

      {queue.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>قائمة معالجة الملفات ({queue.length})</span>
            <button
              type="button"
              onClick={() => setQueue([])}
              className="text-brand-700 dark:text-brand-400 hover:underline"
            >
              مسح القائمة
            </button>
          </div>

          {queue.map((item) => (
            <div key={item.id} className="p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {item.relativePath}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(item.file.size)}
                    {item.assignedAccountLabel ? ` • ${item.assignedAccountLabel}` : ''}
                    {item.externalDriveFileId ? ` • Drive ID: ${item.externalDriveFileId}` : ''}
                  </p>
                </div>

                {item.status === 'completed' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    تمت الأرشفة
                  </span>
                )}
                {item.status === 'duplicate' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    مكرر
                  </span>
                )}
                {item.status === 'error' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    تنبيه
                  </span>
                )}
                {['hashing', 'ocr', 'allocating', 'uploading_drive'].includes(item.status) && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 dark:text-brand-300">
                    <HardDrive className="w-3.5 h-3.5 animate-pulse" />
                    {item.progress}%
                  </span>
                )}
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    item.status === 'completed'
                      ? 'bg-emerald-500'
                      : item.status === 'duplicate' || item.status === 'error'
                      ? 'bg-amber-500'
                      : 'bg-brand-600'
                  }`}
                  style={{ width: `${item.progress}%` }}
                />
              </div>

              {item.errorMessage && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{item.errorMessage}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
