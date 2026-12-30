import { downloadDriveFile } from './lib/googleDrive';
import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  FileText,
  HardDrive,
  Moon,
  Search,
  Sun,
  Upload,
  Database,
  ShieldCheck,
  Users,
  ClipboardList,
  Trash2,
  LogIn,
  LogOut,
  FileSearch,
  FolderTree,
  Download,
} from 'lucide-react';
import {
  ArchiveDocument,
  AuditLogEntry,
  CategoryItem,
  Company,
  DepartmentItem,
  QueuedUploadItem,
  StorageAccount,
  UserCompanyAssignment,
} from './types/archive';
import {
  COMPANY_UUIDS,
  INITIAL_ASSIGNMENTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CATEGORIES,
  INITIAL_COMPANIES,
  INITIAL_DEPARTMENTS,
  INITIAL_DOCUMENTS,
  INITIAL_STORAGE_ACCOUNTS,
} from './data/mockArchive';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  addCompanyMembership,
  fetchCompanyMemberships,
  setCompanyMembershipActive,
  fetchAuditLogsFromSupabase,
  fetchCategoriesFromSupabase,
  fetchDepartmentsFromSupabase,
  fetchDocumentsFromSupabase,
  fetchStorageAccountsFromSupabase,
  getActiveAuthSession,
  insertAuditLogToSupabase,
  insertCategoryToSupabase,
  insertDepartmentToSupabase,
  insertDocumentToSupabase,
  insertStorageAccountToSupabase,
  signOutFromSupabase,
  updateDocumentClassificationInSupabase,
  updateDocumentOcrInSupabase,
  updateDocumentStatusInSupabase,
} from './lib/supabaseSync';
import type { CompanyRole } from './lib/supabaseSync';
import { formatBytes, generateUuidV4 } from './lib/crypto';
import { clearGoogleDriveToken } from './lib/googleDrive';
import { exportDocumentsToCsv } from './lib/csvExport';
import { UploadDropzone } from './components/UploadDropzone';
import { StorageAccountsPanel } from './components/StorageAccountsPanel';
import { RolesAccessPanel } from './components/RolesAccessPanel';
import { AuditLogsPanel } from './components/AuditLogsPanel';
import { TrashBinPanel } from './components/TrashBinPanel';
import { AuthModal } from './components/AuthModal';
import { DocumentOcrModal } from './components/DocumentOcrModal';
import { ClassificationsPanel } from './components/ClassificationsPanel';

type ActiveTab =
  | 'archive'
  | 'upload'
  | 'classifications'
  | 'storage'
  | 'access'
  | 'trash'
  | 'audit';

export function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('archive');
  const [companies, setCompanies] = useState<Company[]>(isSupabaseConfigured ? [] : INITIAL_COMPANIES);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(isSupabaseConfigured ? '' : COMPANY_UUIDS.SIVARA);
  const [departments, setDepartments] = useState<DepartmentItem[]>(isSupabaseConfigured ? [] : INITIAL_DEPARTMENTS);
  const [categories, setCategories] = useState<CategoryItem[]>(isSupabaseConfigured ? [] : INITIAL_CATEGORIES);
  const [storageAccounts, setStorageAccounts] = useState<StorageAccount[]>(isSupabaseConfigured ? [] : INITIAL_STORAGE_ACCOUNTS);
  const [documents, setDocuments] = useState<ArchiveDocument[]>(isSupabaseConfigured ? [] : INITIAL_DOCUMENTS);
  const [assignments, setAssignments] = useState<UserCompanyAssignment[]>(isSupabaseConfigured ? [] : INITIAL_ASSIGNMENTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(isSupabaseConfigured ? [] : INITIAL_AUDIT_LOGS);
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [companyFilterMode, setCompanyFilterMode] = useState<'selected' | 'all'>('selected');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedOcrDocId, setSelectedOcrDocId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    setDepartmentFilter('all');
    setCategoryFilter('all');
  }, [selectedCompanyId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id ?? null;
      setAuthUserId(nextUserId);
      setAuthEmail(session?.user?.email ?? null);
      if (!nextUserId) {
        setCompanies([]);
        setSelectedCompanyId('');
        setDepartments([]);
        setCategories([]);
        setStorageAccounts([]);
        setDocuments([]);
        setAssignments([]);
        setAuditLogs([]);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let mounted = true;

    (async () => {
      const session = await getActiveAuthSession();
      if (mounted) {
        setAuthUserId(session.userId);
        setAuthEmail(session.email);
      }

      const { data, error } = await supabase
        .from('companies')
        .select(
          'id, code, name_ar, name_en, storage_quota_bytes, storage_used_bytes, alert_threshold_1, alert_threshold_2, alert_threshold_3, trash_retention_days, is_active'
        )
        .eq('is_active', true)
        .order('code');
      if (mounted && !error && data) {
        setCompanies(data as Company[]);
        setSelectedCompanyId((prev) => (data.some((c) => c.id === prev) ? prev : (data[0]?.id || '')));
      }
    })();

    return () => {
      mounted = false;
    };
  }, [authUserId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !selectedCompanyId || !authUserId) return;
    let mounted = true;

    (async () => {
      const [remoteDocs, remoteAccounts, remoteLogs, remoteDepts, remoteCats] = await Promise.all([
        fetchDocumentsFromSupabase(selectedCompanyId),
        fetchStorageAccountsFromSupabase(selectedCompanyId),
        fetchAuditLogsFromSupabase(selectedCompanyId),
        fetchDepartmentsFromSupabase(selectedCompanyId),
        fetchCategoriesFromSupabase(selectedCompanyId),
      ]);

      if (!mounted) return;
      if (remoteDocs !== null) {
        setDocuments((prev) => {
          const others = prev.filter((d) => d.company_id !== selectedCompanyId);
          return [...remoteDocs, ...others];
        });
      }
      if (remoteAccounts !== null) {
        setStorageAccounts((prev) => {
          const others = prev.filter((a) => a.company_id !== selectedCompanyId);
          return [...remoteAccounts, ...others];
        });
      }
      if (remoteLogs !== null) {
        setAuditLogs((prev) => {
          const others = prev.filter((l) => l.company_id !== selectedCompanyId);
          return [...remoteLogs, ...others];
        });
      }
      if (remoteDepts !== null) {
        setDepartments((prev) => {
          const others = prev.filter((d) => d.company_id !== selectedCompanyId);
          return [...remoteDepts, ...others];
        });
      }
      if (remoteCats !== null) {
        setCategories((prev) => {
          const others = prev.filter((c) => c.company_id !== selectedCompanyId);
          return [...remoteCats, ...others];
        });
      }
    })();

    return () => {
      mounted = false;
    };
  }, [authUserId, selectedCompanyId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !authUserId || !selectedCompanyId) {
      if (isSupabaseConfigured) setAssignments([]);
      return;
    }
    let mounted = true;
    fetchCompanyMemberships(selectedCompanyId).then((result) => {
      if (!mounted) return;
      if (result.ok) setAssignments((prev) => [
        ...prev.filter((item) => item.company_id !== selectedCompanyId),
        ...result.assignments,
      ]);
      else setToastMessage(result.errorMessage || 'تعذر تحميل عضويات الشركة.');
    });
    return () => { mounted = false; };
  }, [authUserId, selectedCompanyId]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) || companies[0],
    [companies, selectedCompanyId]
  );

  const companyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of companies) map.set(c.id, c.name_ar);
    return map;
  }, [companies]);

  const companyDepartments = useMemo(
    () => departments.filter((d) => !selectedCompany || d.company_id === selectedCompany.id),
    [departments, selectedCompany]
  );

  const companyCategories = useMemo(
    () => categories.filter((c) => !selectedCompany || c.company_id === selectedCompany.id),
    [categories, selectedCompany]
  );

  const departmentNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of departments) map.set(d.id, d.name_ar);
    return map;
  }, [departments]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name_ar);
    return map;
  }, [categories]);

  const selectedOcrDoc = useMemo(
    () => documents.find((d) => d.id === selectedOcrDocId) || null,
    [documents, selectedOcrDocId]
  );

  const companyLogs = useMemo(
    () => auditLogs.filter((l) => !selectedCompany || l.company_id === selectedCompany.id),
    [auditLogs, selectedCompany]
  );

  const trashedDocuments = useMemo(
    () =>
      documents.filter(
        (d) => d.status === 'trash' && (!selectedCompany || d.company_id === selectedCompany.id)
      ),
    [documents, selectedCompany]
  );

  const existingHashes = useMemo(
    () => new Set(documents.map((d) => d.sha256)),
    [documents]
  );

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (doc.status === 'trash') return false;
      const matchesCompany =
        companyFilterMode === 'all' || !selectedCompany
          ? true
          : doc.company_id === selectedCompany.id;
      if (!matchesCompany) return false;
      if (departmentFilter !== 'all' && doc.department_id !== departmentFilter) return false;
      if (categoryFilter !== 'all' && doc.category_id !== categoryFilter) return false;
      if (!q) return true;

      const ocrCombined = `${doc.ocr_corrected_text || ''} ${doc.ocr_text || ''}`.toLowerCase();
      return (
        doc.document_number.toLowerCase().includes(q) ||
        doc.display_name.toLowerCase().includes(q) ||
        doc.original_name.toLowerCase().includes(q) ||
        doc.document_type.toLowerCase().includes(q) ||
        ocrCombined.includes(q)
      );
    });
  }, [categoryFilter, companyFilterMode, departmentFilter, documents, searchQuery, selectedCompany]);

  const appendAuditLog = async (
    action: string,
    entityType: string,
    entityId: string | null,
    metadata: Record<string, unknown>
  ) => {
    const entry: AuditLogEntry = {
      id: generateUuidV4(),
      company_id: selectedCompany?.id || null,
      user_id: authUserId || 'local-preview',
      action,
      entity_type: entityType,
      entity_id: entityId,
      metadata,
      created_at: new Date().toISOString(),
    };
    setAuditLogs((prev) => [entry, ...prev]);

    if (authUserId) {
      await insertAuditLogToSupabase({
        companyId: selectedCompany?.id || null,
        userId: authUserId,
        action,
        entityType,
        entityId,
        metadata,
      });
    }
  };

  const handleExportCsv = async () => {
    if (filteredDocuments.length === 0) {
      setToastMessage('لا توجد مستندات معروضة لتصديرها إلى CSV.');
      return;
    }
    const prefix =
      companyFilterMode === 'all'
        ? 'ALL-COMPANIES'
        : selectedCompany?.code || 'ARCHIVE';
    exportDocumentsToCsv({
      documents: filteredDocuments,
      companyNameMap,
      departmentNameMap,
      categoryNameMap,
      filePrefix: prefix,
    });
    await appendAuditLog('documents_exported_csv', 'document', null, {
      count: filteredDocuments.length,
      scope: companyFilterMode,
    });
    setToastMessage(`تم تصدير ${filteredDocuments.length} مستنداً إلى ملف CSV.`);
  };

  const handleAddDepartment = async (nameAr: string, code: string) => {
    if (!selectedCompany) return;
    let id = generateUuidV4();
    if (authUserId) {
      const res = await insertDepartmentToSupabase({
        company_id: selectedCompany.id,
        name_ar: nameAr,
        code,
        is_active: true,
      });
      if (!res.ok || !res.id) {
        setToastMessage(`فشل الحفظ: ${res.errorMessage || 'سجّل الدخول أولاً'}`);
      return;
    }
      id = res.id;
    } else {
      setToastMessage('سجّل الدخول أولاً.');
      return;
    }
    setDepartments((prev) => [
      ...prev,
      { id, company_id: selectedCompany.id, name_ar: nameAr, code, is_active: true },
    ]);
    await appendAuditLog('department_added', 'department', id, { name_ar: nameAr, code });
    setToastMessage(`تمت إضافة القسم "${nameAr}".`);
  };

  const handleAddCategory = async (nameAr: string, code: string) => {
    if (!selectedCompany) return;
    let id = generateUuidV4();
    if (authUserId) {
      const res = await insertCategoryToSupabase({
        company_id: selectedCompany.id,
        name_ar: nameAr,
        code,
        is_active: true,
      });
      if (!res.ok || !res.id) {
        setToastMessage(`فشل الحفظ: ${res.errorMessage || 'سجّل الدخول أولاً'}`);
      return;
    }
      id = res.id;
    } else {
      setToastMessage('سجّل الدخول أولاً.');
      return;
    }
    setCategories((prev) => [
      ...prev,
      { id, company_id: selectedCompany.id, name_ar: nameAr, code, is_active: true },
    ]);
    await appendAuditLog('category_added', 'category', id, { name_ar: nameAr, code });
    setToastMessage(`تمت إضافة التصنيف "${nameAr}".`);
  };

  const handleSaveClassification = async (
    docId: string,
    departmentId: string | null,
    categoryId: string | null
  ) => {
    if (!authUserId) {
      setToastMessage('سجّل الدخول أولاً.');
      return;
    }
    const res = await updateDocumentClassificationInSupabase({
        docId,
        departmentId,
        categoryId,
        userId: authUserId,
      });
    if (!res.ok) {
      setToastMessage(`فشل الحفظ: ${res.errorMessage || 'سجّل الدخول أولاً'}`);
      return;
    }
    const nowIso = new Date().toISOString();
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? { ...d, department_id: departmentId, category_id: categoryId, updated_at: nowIso }
          : d
      )
    );
    if (authUserId) {
          }
  };

  const handleSaveCorrectedOcr = async (docId: string, correctedText: string) => {
    const targetDoc = documents.find((d) => d.id === docId);
    const nowIso = new Date().toISOString();

    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              ocr_corrected_text: correctedText,
              ocr_is_manually_corrected: true,
              updated_at: nowIso,
            }
          : d
      )
    );

    await appendAuditLog('ocr_text_corrected', 'document', docId, {
      document_number: targetDoc?.document_number ?? docId,
      length: correctedText.length,
    });

    if (authUserId) {
      const res = await updateDocumentOcrInSupabase({
        docId,
        correctedText,
        userId: authUserId,
      });
      if (!res.ok && res.errorMessage) {
        setToastMessage(`حُفظ محلياً، ولم يُحدّث في Supabase: ${res.errorMessage}`);
        return;
      }
    }

    setToastMessage('تم حفظ التصنيف ونص OCR المصحّح بنجاح.');
  };

  const handleMoveToTrash = async (doc: ArchiveDocument) => {
    if (doc.legal_hold) {
      setToastMessage('هذا المستند خاضع لحفظ قانوني (Legal Hold) ولا يمكن نقله إلى السلة.');
      return;
    }
    if (!authUserId) {
      setToastMessage('سجّل الدخول أولاً.');
      return;
    }
    const res = await updateDocumentStatusInSupabase({ docId: doc.id, status: 'trash', userId: authUserId });
    if (!res.ok) {
      setToastMessage(`فشل الحفظ: ${res.errorMessage || 'سجّل الدخول أولاً'}`);
      return;
    }
    const nowIso = new Date().toISOString();
    setDocuments((prev) =>
      prev.map((d) => (d.id === doc.id ? { ...d, status: 'trash', updated_at: nowIso } : d))
    );
    await appendAuditLog('document_trashed', 'document', doc.id, {
      document_number: doc.document_number,
      file_name: doc.original_name,
    });
    if (authUserId) {
          }
    setToastMessage(`تم نقل "${doc.display_name}" إلى سلة المحذوفات.`);
  };

  const handleRestoreDocument = async (doc: ArchiveDocument) => {
    if (!authUserId) {
      setToastMessage('سجّل الدخول أولاً.');
      return;
    }
    const res = await updateDocumentStatusInSupabase({ docId: doc.id, status: 'active', userId: authUserId });
    if (!res.ok) {
      setToastMessage(`فشل الحفظ: ${res.errorMessage || 'سجّل الدخول أولاً'}`);
      return;
    }
    const nowIso = new Date().toISOString();
    setDocuments((prev) =>
      prev.map((d) => (d.id === doc.id ? { ...d, status: 'active', updated_at: nowIso } : d))
    );
    await appendAuditLog('document_restored', 'document', doc.id, {
      document_number: doc.document_number,
      file_name: doc.original_name,
    });
    if (authUserId) {
          }
    setToastMessage(`تمت استعادة "${doc.display_name}" إلى الأرشيف النشط.`);
  };

  const handleDocumentCreated = async (
    item: QueuedUploadItem,
    targetAccount: StorageAccount | null
  ): Promise<{ ok: boolean; errorMessage?: string }> => {
    const companyCode = selectedCompany?.code || 'ARC';
    const now = new Date();
    const year = String(now.getFullYear());
    const randomSuffix = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    const docNum = `${companyCode}-${year}-${randomSuffix}`;
    const defaultDeptId = departmentFilter !== 'all' ? departmentFilter : companyDepartments[0]?.id || null;
    const defaultCatId = categoryFilter !== 'all' ? categoryFilter : companyCategories[0]?.id || null;

    const newDoc: ArchiveDocument = {
      id: item.id,
      company_id: selectedCompany?.id || COMPANY_UUIDS.SIVARA,
      document_number: docNum,
      original_name: item.file.name,
      display_name: item.file.name.replace(/\.[^/.]+$/, ''),
      document_type: item.file.type || 'مستند مؤرشف',
      department_id: defaultDeptId,
      category_id: defaultCatId,
      storage_account_id: targetAccount?.id || null,
      external_file_id: item.externalDriveFileId || null,
      storage_path: item.storagePath || `/CENTRAL_ARCHIVE/${companyCode}/${year}/${String(now.getMonth() + 1).padStart(2, '0')}/${item.relativePath}`, 
      file_size: item.file.size,
      mime_type: item.file.type || 'application/octet-stream',
      sha256: item.sha256,
      ocr_text: item.ocrText || null,
      ocr_corrected_text: null,
      ocr_is_manually_corrected: false,
      ocr_confidence: item.ocrConfidence,
      search_keywords: [],
      current_version: 1,
      status: 'active',
      legal_hold: false,
      description: null,
      notes: targetAccount ? `وجهة التخزين: ${targetAccount.account_label}` : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (!authUserId || !item.externalDriveFileId) {
      const errorMessage = `لم تتم الأرشفة: "${item.file.name}" يتطلب تسجيل الدخول ورفعاً ناجحاً إلى Google Drive.`;
      setToastMessage(errorMessage);
      return { ok: false, errorMessage };
    }
    const saved = await insertDocumentToSupabase(newDoc, authUserId);
    if (!saved.ok) {
      const errorMessage = saved.errorMessage || 'تعذر حفظ سجل المستند في Supabase.';
      setToastMessage(`رُفع الملف إلى Drive لكن فشل حفظ سجله: ${errorMessage}`);
      return { ok: false, errorMessage };
    }
    setDocuments((prev) => [newDoc, ...prev]);

    if (targetAccount) {
      setStorageAccounts((prev) =>
        prev.map((acc) =>
          acc.id === targetAccount.id
            ? { ...acc, quota_used_bytes: acc.quota_used_bytes + item.file.size }
            : acc
        )
      );
    }

    await appendAuditLog('document_archived', 'document', newDoc.id, {
      document_number: docNum,
      file_name: item.file.name,
      storage_role: targetAccount?.role_type ?? null,
    });

    setToastMessage(`تمت أرشفة "${item.file.name}" بنجاح.`);
    return { ok: true };
  };

  const handleAddStorageAccount = async (newAcc: Omit<StorageAccount, 'id'>) => {
    let createdId = generateUuidV4();

    if (authUserId) {
      const syncRes = await insertStorageAccountToSupabase(newAcc);
      if (syncRes.ok && syncRes.id) {
        createdId = syncRes.id;
      } else if (syncRes.errorMessage) {
        setToastMessage(`أُضيف محلياً، ولم يُحفظ في Supabase: ${syncRes.errorMessage}`);
      }
    }

    const created: StorageAccount = {
      ...newAcc,
      id: createdId,
    };

    setStorageAccounts((prev) => {
      const updated = created.is_primary
        ? prev.map((a) =>
            a.company_id === created.company_id
              ? { ...a, is_primary: false, role_type: 'expansion' as const }
              : a
          )
        : prev;
      return [...updated, created];
    });

    await appendAuditLog('storage_account_added', 'storage_account', created.id, {
      role_type: created.role_type,
      owner_email: created.owner_email,
      fill_threshold_pct: created.fill_threshold_pct,
    });

    setToastMessage(`تمت إضافة حساب التخزين "${created.account_label}".`);
  };

  const handleAssignUser = async (userId: string, role: CompanyRole): Promise<{ ok: boolean; errorMessage?: string }> => {
    if (!authUserId || !selectedCompany) {
      return { ok: false, errorMessage: 'سجّل الدخول أولاً.' };
    }
    const result = await addCompanyMembership({ companyId: selectedCompany.id, userId, role });
    if (!result.ok || !result.assignment) {
      return { ok: false, errorMessage: result.errorMessage || 'تعذر حفظ العضوية.' };
    }
    setAssignments((prev) => [
      result.assignment!,
      ...prev.filter((item) => item.id !== result.assignment!.id),
    ]);
    await insertAuditLogToSupabase({
      companyId: selectedCompany.id,
      userId: authUserId,
      action: 'company_membership_created',
      entityType: 'company_membership',
      entityId: result.assignment.id,
      metadata: { target_user_id: userId, role },
    });
    return { ok: true };
  };

  const handleToggleAssignment = async (id: string, active: boolean): Promise<{ ok: boolean; errorMessage?: string }> => {
    if (!authUserId) return { ok: false, errorMessage: 'سجّل الدخول أولاً.' };
    const result = await setCompanyMembershipActive({ membershipId: id, active });
    if (!result.ok) return result;
    setAssignments((prev) => prev.map((item) => item.id === id ? { ...item, is_active: active } : item));
    await insertAuditLogToSupabase({
      companyId: selectedCompany?.id || null,
      userId: authUserId,
      action: active ? 'company_membership_activated' : 'company_membership_deactivated',
      entityType: 'company_membership',
      entityId: id,
      metadata: {},
    });
    return { ok: true };
  };

  const handleSignOut = async () => {
    await signOutFromSupabase();
    clearGoogleDriveToken();
    setAuthUserId(null);
    setAuthEmail(null);
    if (isSupabaseConfigured) {
      setCompanies([]);
      setSelectedCompanyId('');
      setDepartments([]);
      setCategories([]);
      setStorageAccounts([]);
      setDocuments([]);
      setAssignments([]);
      setAuditLogs([]);
    }
    setToastMessage('تم تسجيل الخروج من الجلسة.');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center font-extrabold">
              CA
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight">
                CENTRAL ARCHIVE
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                سيفارا • أودوراتا • زينكس
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full ${
                isSupabaseConfigured
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              {isSupabaseConfigured ? 'Supabase متصل' : 'وضع المعاينة المحلي'}
            </span>

            {authUserId ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
                  {authEmail}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  خروج
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold"
              >
                <LogIn className="w-3.5 h-3.5" />
                تسجيل الدخول
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="تبديل المظهر"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(uid, email) => {
          setAuthUserId(uid);
          setAuthEmail(email);
          setToastMessage(`تم تسجيل الدخول بنجاح (${email}).`);
        }}
      />

      <DocumentOcrModal
        document={selectedOcrDoc}
        departments={companyDepartments}
        categories={companyCategories}
        onClose={() => setSelectedOcrDocId(null)}
        onSaveCorrectedText={handleSaveCorrectedOcr}
        onSaveClassification={handleSaveClassification}
      />

      {toastMessage && (
        <div className="fixed bottom-5 left-5 z-50 rounded-xl bg-slate-900 dark:bg-brand-700 text-white px-4 py-3 text-xs sm:text-sm font-semibold shadow-lg">
          {toastMessage}
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 ml-1">
              <Building2 className="w-4 h-4" />
              الشركة النشطة:
            </span>
            {companies.map((comp) => {
              const active = comp.id === selectedCompany?.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => setSelectedCompanyId(comp.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                    active
                      ? 'bg-brand-700 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {comp.name_ar}
                </button>
              );
            })}
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('archive')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'archive'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4" />
              المستندات
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'upload'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Upload className="w-4 h-4" />
              رفع ملفات ومجلدات
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('classifications')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'classifications'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FolderTree className="w-4 h-4" />
              التصنيفات والأقسام
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('storage')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'storage'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <HardDrive className="w-4 h-4" />
              التخزين وDrive
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('access')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'access'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" />
              الأدوار والصلاحيات
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('trash')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'trash'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              السلة ({trashedDocuments.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === 'audit'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              سجل التدقيق
            </button>
          </nav>
        </div>

        {selectedCompany && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">المستندات المؤرشفة</p>
              <p className="text-2xl font-extrabold mt-1">{filteredDocuments.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">حصة التخزين المستهلكة</p>
              <p className="text-2xl font-extrabold mt-1">
                {formatBytes(selectedCompany.storage_used_bytes)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">سياسة الأمان والعزل</p>
                <p className="text-sm font-bold mt-1 text-emerald-700 dark:text-emerald-400">
                  RLS + SHA-256 مفعّلة
                </p>
              </div>
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
        )}

        {activeTab === 'upload' && selectedCompany && (
          <UploadDropzone
            selectedCompanyCode={selectedCompany.code}
            selectedCompanyName={selectedCompany.name_ar}
            storageAccounts={storageAccounts.filter((a) => a.company_id === selectedCompany.id)}
            existingHashes={existingHashes}
            onDocumentCreated={handleDocumentCreated}
          />
        )}

        {activeTab === 'classifications' && selectedCompany && (
          <ClassificationsPanel
            companyName={selectedCompany.name_ar}
            departments={companyDepartments}
            categories={companyCategories}
            onAddDepartment={handleAddDepartment}
            onAddCategory={handleAddCategory}
          />
        )}

        {activeTab === 'storage' && selectedCompany && (
          <StorageAccountsPanel
            companyId={selectedCompany.id}
            companyName={selectedCompany.name_ar}
            accounts={storageAccounts}
            onAddAccount={handleAddStorageAccount}
            onNotify={(msg) => setToastMessage(msg)}
          />
        )}

        {activeTab === 'access' && selectedCompany && (
          <RolesAccessPanel
            companyId={selectedCompany.id}
            companyName={selectedCompany.name_ar}
            assignments={assignments}
            onAssignUser={handleAssignUser}
            onToggleAssignment={handleToggleAssignment}
            currentUserId={authUserId}
          />
        )}

        {activeTab === 'trash' && selectedCompany && (
          <TrashBinPanel
            companyName={selectedCompany.name_ar}
            retentionDays={selectedCompany.trash_retention_days}
            trashedDocuments={trashedDocuments}
            onRestoreDocument={handleRestoreDocument}
          />
        )}

        {activeTab === 'audit' && selectedCompany && (
          <AuditLogsPanel companyName={selectedCompany.name_ar} logs={companyLogs} />
        )}

        {activeTab === 'archive' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث برقم المستند، الاسم، أو نص OCR..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pr-10 pl-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>

                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  aria-label="تصفية حسب القسم"
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="all">كل الأقسام</option>
                  {companyDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name_ar}
                    </option>
                  ))}
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="تصفية حسب التصنيف"
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="all">كل التصنيفات</option>
                  {companyCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ar}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCompanyFilterMode('selected')}
                  className={`px-3 py-2 rounded-xl border ${
                    companyFilterMode === 'selected'
                      ? 'bg-brand-50 border-brand-600 text-brand-800 dark:bg-brand-950/50 dark:text-brand-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {selectedCompany?.name_ar || 'الشركة المحددة'}
                </button>
                <button
                  type="button"
                  onClick={() => setCompanyFilterMode('all')}
                  className={`px-3 py-2 rounded-xl border ${
                    companyFilterMode === 'all'
                      ? 'bg-brand-50 border-brand-600 text-brand-800 dark:bg-brand-950/50 dark:text-brand-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  جميع الشركات
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  تصدير CSV
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                    <th className="py-3.5 px-4">رقم المستند</th>
                    <th className="py-3.5 px-4">العنوان / الملف</th>
                    <th className="py-3.5 px-4">القسم والتصنيف</th>
                    <th className="py-3.5 px-4">الحجم</th>
                    <th className="py-3.5 px-4">المسار</th>
                    <th className="py-3.5 px-4">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredDocuments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        لا توجد مستندات مطابقة للبحث أو الفلاتر الحالية.
                      </td>
                    </tr>
                  ) : (
                    filteredDocuments.map((doc) => {
                      const deptLabel = doc.department_id
                        ? departmentNameMap.get(doc.department_id)
                        : null;
                      const catLabel = doc.category_id
                        ? categoryNameMap.get(doc.category_id)
                        : null;
                      return (
                        <tr
                          key={doc.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                        >
                          <td className="py-3.5 px-4 font-mono text-xs font-bold text-brand-700 dark:text-brand-300">
                            {doc.document_number}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-slate-900 dark:text-white">{doc.display_name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{doc.original_name}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                            <div className="flex flex-wrap gap-1">
                              {deptLabel && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold">
                                  {deptLabel}
                                </span>
                              )}
                              {catLabel && (
                                <span className="px-2 py-0.5 rounded-md bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold">
                                  {catLabel}
                                </span>
                              )}
                              {!deptLabel && !catLabel && <span>{doc.document_type}</span>}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                            {formatBytes(doc.file_size)}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 max-w-xs truncate">
                            {doc.storage_path}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedOcrDocId(doc.id)}
                                title="تصنيف ومعاينة وتعديل نص OCR"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-brand-700 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition"
                              >
                                <FileSearch className="w-3.5 h-3.5" />
                                تصنيف وOCR
                              </button>
                              {doc.external_file_id && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadDriveFile(doc.external_file_id!, doc.original_name).catch((e: Error) =>
                                      setToastMessage(e.message)
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-700 dark:text-emerald-400"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  تنزيل
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleMoveToTrash(doc)}
                                title="نقل إلى السلة"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                للسلة
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
