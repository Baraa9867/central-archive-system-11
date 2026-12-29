export type CompanyCode = 'SIVARA' | 'ODORATA' | 'ZENIX' | string;

export interface Company {
  id: string;
  code: CompanyCode;
  name_ar: string;
  name_en: string;
  storage_quota_bytes: number;
  storage_used_bytes: number;
  alert_threshold_1: number;
  alert_threshold_2: number;
  alert_threshold_3: number;
  trash_retention_days: number;
  is_active: boolean;
}

export interface DepartmentItem {
  id: string;
  company_id: string;
  name_ar: string;
  code: string;
  is_active: boolean;
}

export interface CategoryItem {
  id: string;
  company_id: string;
  name_ar: string;
  code: string;
  is_active: boolean;
}

export type StorageRoleType = 'primary' | 'expansion';

export interface StorageAccount {
  id: string;
  company_id: string;
  provider: 'google_drive' | 'supabase_storage' | 'r2';
  role_type: StorageRoleType;
  priority_order: number;
  fill_threshold_pct: number;
  owner_email: string | null;
  account_label: string;
  drive_root_folder_id: string | null;
  quota_total_bytes: number;
  quota_used_bytes: number;
  is_primary: boolean;
  is_active: boolean;
}

export type DocumentStatus = 'quarantine' | 'active' | 'archived' | 'trash';

export interface ArchiveDocument {
  id: string;
  company_id: string;
  document_number: string;
  original_name: string;
  display_name: string;
  document_type: string;
  department_id: string | null;
  category_id: string | null;
  storage_account_id: string | null;
  external_file_id: string | null;
  storage_path: string;
  file_size: number;
  mime_type: string;
  sha256: string;
  ocr_text: string | null;
  ocr_corrected_text: string | null;
  ocr_is_manually_corrected: boolean;
  ocr_confidence: number | null;
  search_keywords: string[];
  current_version: number;
  status: DocumentStatus;
  legal_hold: boolean;
  description: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface QueuedUploadItem {
  id: string;
  file: File;
  relativePath: string;
  sha256: string;
  status:
    | 'pending'
    | 'hashing'
    | 'ocr'
    | 'allocating'
    | 'uploading_drive'
    | 'completed'
    | 'duplicate'
    | 'error';
  progress: number;
  ocrText: string;
  ocrConfidence: number | null;
  assignedAccountId?: string;
  assignedAccountLabel?: string;
  assignedRoleType?: StorageRoleType;
  externalDriveFileId?: string | null;
  storagePath?: string;
  errorMessage?: string;
}

export interface RoleDefinition {
  id: string;
  name: string;
  description_ar: string;
  permissions: string[];
}

export interface UserCompanyAssignment {
  id: string;
  user_id: string;
  user_email: string;
  company_id: string;
  role_name: string;
  role_label_ar: string;
  is_active: boolean;
}

export interface AuditLogEntry {
  id: string;
  company_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
