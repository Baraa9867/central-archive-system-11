import {
  ArchiveDocument,
  AuditLogEntry,
  CategoryItem,
  DepartmentItem,
  StorageAccount,
} from '../types/archive';
import { isValidUuid } from './crypto';
import { isSupabaseConfigured, supabase } from './supabase';

export async function getActiveAuthSession(): Promise<{ userId: string | null; email: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { userId: null, email: null };
  const { data } = await supabase.auth.getUser();
  return {
    userId: data.user?.id ?? null,
    email: data.user?.email ?? null,
  };
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ ok: boolean; userId?: string; email?: string; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, errorMessage: 'إعدادات Supabase غير مضبوطة في ملف .env.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { ok: false, errorMessage: error?.message || 'تعذر تسجيل الدخول.' };
  }

  return { ok: true, userId: data.user.id, email: data.user.email ?? email };
}

export async function signOutFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.auth.signOut();
}

export async function fetchDepartmentsFromSupabase(
  companyId: string
): Promise<DepartmentItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(companyId)) return null;
  const { data, error } = await supabase
    .from('departments')
    .select('id, company_id, name_ar, code, is_active')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('name_ar');
  if (error || !data) return null;
  return data as DepartmentItem[];
}

export async function insertDepartmentToSupabase(
  dept: Omit<DepartmentItem, 'id'>
): Promise<{ ok: boolean; id?: string; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };
  const payload = {
    company_id: dept.company_id,
    name_ar: dept.name_ar,
    code: dept.code,
    is_active: dept.is_active,
  };
  const { data, error } = await supabase
    .from('departments')
    .insert(payload)
    .select('id')
    .single();
  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'تعذر إضافة القسم.' };
  }
  return { ok: true, id: data.id as string };
}

export async function fetchCategoriesFromSupabase(
  companyId: string
): Promise<CategoryItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(companyId)) return null;
  const { data, error } = await supabase
    .from('categories')
    .select('id, company_id, name_ar, code, is_active')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('name_ar');
  if (error || !data) return null;
  return data as CategoryItem[];
}

export async function insertCategoryToSupabase(
  cat: Omit<CategoryItem, 'id'>
): Promise<{ ok: boolean; id?: string; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };
  const { data, error } = await supabase
    .from('categories')
    .insert({
      company_id: cat.company_id,
      name_ar: cat.name_ar,
      code: cat.code,
      is_active: cat.is_active,
    })
    .select('id')
    .single();
  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'تعذر إضافة التصنيف.' };
  }
  return { ok: true, id: data.id as string };
}

export async function fetchDocumentsFromSupabase(companyId: string): Promise<ArchiveDocument[] | null> {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(companyId)) return null;
  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error || !data) return null;
  return data as ArchiveDocument[];
}

export async function updateDocumentClassificationInSupabase(params: {
  docId: string;
  departmentId: string | null;
  categoryId: string | null;
  userId: string;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };
  const { data, error } = await supabase
    .from('documents')
    .update({
      department_id: params.departmentId && isValidUuid(params.departmentId) ? params.departmentId : null,
      category_id: params.categoryId && isValidUuid(params.categoryId) ? params.categoryId : null,
      updated_by: isValidUuid(params.userId) ? params.userId : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.docId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'لم يتم تحديث المستند؛ تحقق من وجوده وصلاحياتك.' };
  }
  return { ok: true };
}

export async function updateDocumentStatusInSupabase(params: {
  docId: string;
  status: 'active' | 'trash';
  userId: string;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };
  const { data, error } = await supabase
    .from('documents')
    .update({
      status: params.status,
      updated_by: isValidUuid(params.userId) ? params.userId : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.docId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'لم يتم تحديث المستند؛ تحقق من وجوده وصلاحياتك.' };
  }
  return { ok: true };
}

export async function updateDocumentOcrInSupabase(params: {
  docId: string;
  correctedText: string;
  userId: string;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };
  const { data, error } = await supabase
    .from('documents')
    .update({
      ocr_corrected_text: params.correctedText,
      ocr_is_manually_corrected: true,
      updated_by: isValidUuid(params.userId) ? params.userId : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.docId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'لم يتم تحديث المستند؛ تحقق من وجوده وصلاحياتك.' };
  }
  return { ok: true };
}

export async function fetchStorageAccountsFromSupabase(
  companyId: string
): Promise<StorageAccount[] | null> {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(companyId)) return null;
  const { data, error } = await supabase
    .from('storage_accounts')
    .select('*')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('priority_order', { ascending: true });

  if (error || !data) return null;
  return data as StorageAccount[];
}

export async function fetchAuditLogsFromSupabase(companyId: string): Promise<AuditLogEntry[] | null> {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(companyId)) return null;
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) return null;
  return data as AuditLogEntry[];
}

export async function insertAuditLogToSupabase(params: {
  companyId: string | null;
  userId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (!params.companyId || !isValidUuid(params.companyId)) return;
  const validUserId = isValidUuid(params.userId) ? params.userId : null;
  await supabase.from('audit_logs').insert({
    company_id: params.companyId,
    user_id: validUserId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    metadata: params.metadata ?? {},
  });
}

export async function insertDocumentToSupabase(
  doc: ArchiveDocument,
  userId: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };

  const validUserId = isValidUuid(userId) ? userId : null;

  const { error } = await supabase.from('documents').insert({
    ...(isValidUuid(doc.id) ? { id: doc.id } : {}),
    company_id: doc.company_id,
    document_number: doc.document_number,
    original_name: doc.original_name,
    display_name: doc.display_name,
    document_type: doc.document_type,
    department_id: doc.department_id && isValidUuid(doc.department_id) ? doc.department_id : null,
    category_id: doc.category_id && isValidUuid(doc.category_id) ? doc.category_id : null,
    storage_account_id:
      doc.storage_account_id && isValidUuid(doc.storage_account_id)
        ? doc.storage_account_id
        : null,
    external_file_id: doc.external_file_id,
    storage_path: doc.storage_path,
    file_size: doc.file_size,
    mime_type: doc.mime_type,
    sha256: doc.sha256,
    ocr_text: doc.ocr_text,
    ocr_corrected_text: doc.ocr_corrected_text,
    ocr_is_manually_corrected: doc.ocr_is_manually_corrected,
    ocr_confidence: doc.ocr_confidence,
    search_keywords: doc.search_keywords,
    current_version: doc.current_version,
    status: doc.status,
    legal_hold: doc.legal_hold,
    description: doc.description,
    notes: doc.notes,
    created_by: validUserId,
    updated_by: validUserId,
  });

  if (error) {
    return { ok: false, errorMessage: error.message };
  }
  return { ok: true };
}

export async function insertStorageAccountToSupabase(
  acc: Omit<StorageAccount, 'id'>
): Promise<{ ok: boolean; id?: string; errorMessage?: string }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false };

  const { data, error } = await supabase
    .from('storage_accounts')
    .insert({
      company_id: acc.company_id,
      provider: acc.provider,
      role_type: acc.role_type,
      priority_order: acc.priority_order,
      fill_threshold_pct: acc.fill_threshold_pct,
      owner_email: acc.owner_email,
      account_label: acc.account_label,
      drive_root_folder_id: acc.drive_root_folder_id,
      quota_total_bytes: acc.quota_total_bytes,
      quota_used_bytes: acc.quota_used_bytes,
      is_primary: acc.is_primary,
      is_active: acc.is_active,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { ok: false, errorMessage: error?.message || 'تعذر حفظ حساب التخزين في Supabase.' };
  }
  return { ok: true, id: data.id as string };
}


export type CompanyRole = 'company_admin' | 'archivist' | 'auditor' | 'viewer';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'المدير العام',
  company_admin: 'مدير الشركة',
  archivist: 'أمين الأرشيف',
  auditor: 'مدقق',
  viewer: 'مشاهد',
};

type Assignment = import('../types/archive').UserCompanyAssignment;

export async function fetchCompanyMemberships(
  companyId: string
): Promise<{ ok: boolean; assignments: Assignment[]; errorMessage?: string }> {
  if (!supabase) return { ok: false, assignments: [], errorMessage: 'Supabase غير مضبوط.' };
  const { data, error } = await supabase.rpc('ca_list_members', { cid: companyId });
  if (error) return { ok: false, assignments: [], errorMessage: error.message };
  const rows = (data ?? []) as { id: string; user_id: string; company_id: string; role: string; is_active: boolean }[];
  return {
    ok: true,
    assignments: rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      user_email: r.user_id,
      company_id: r.company_id,
      role_name: r.role,
      role_label_ar: ROLE_LABELS[r.role] || r.role,
      is_active: r.is_active,
    })),
  };
}

export async function addCompanyMembership(params: {
  companyId: string;
  userId: string;
  role: CompanyRole;
}): Promise<{ ok: boolean; assignment?: Assignment; errorMessage?: string }> {
  if (!supabase) return { ok: false, errorMessage: 'Supabase غير مضبوط.' };
  const { error } = await supabase.rpc('ca_add_member', {
    cid: params.companyId,
    uid: params.userId,
    new_role: params.role,
  });
  if (error) return { ok: false, errorMessage: error.message };
  const list = await fetchCompanyMemberships(params.companyId);
  const assignment = list.assignments.find((a) => a.user_id === params.userId);
  return assignment ? { ok: true, assignment } : { ok: false, errorMessage: list.errorMessage };
}

export async function setCompanyMembershipActive(params: {
  membershipId: string;
  active: boolean;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!supabase) return { ok: false, errorMessage: 'Supabase غير مضبوط.' };
  const { error } = await supabase.rpc('ca_set_member_active', {
    mid: params.membershipId,
    active: params.active,
  });
  return error ? { ok: false, errorMessage: error.message } : { ok: true };
}
