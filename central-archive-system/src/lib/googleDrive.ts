import { supabase } from './supabase';

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  expires_in?: number;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (resp: GoogleTokenResponse) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
type CachedDriveToken = { accessToken: string; expiresAt: number };
const cachedDriveTokens = new Map<string, CachedDriveToken>();
let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity يعمل داخل المتصفح فقط.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('google-gsi-script') as HTMLScriptElement | null;
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gsiScriptPromise = null;
          reject(new Error('تعذر تحميل مكتبة Google Identity.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error('تعذر تحميل مكتبة Google Identity.'));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
}

const pendingTokens = new Map<string, Promise<string>>();

function tokenCacheKey(loginHint?: string | null): string {
  return (loginHint || '').trim().toLowerCase() || '__default_google_account__';
}

export function requestGoogleDriveToken(
  loginHint?: string | null,
  forceRefresh = false
): Promise<string> {
  const key = tokenCacheKey(loginHint);
  if (forceRefresh) {
    cachedDriveTokens.delete(key);
  }
  const existing = pendingTokens.get(key);
  if (existing) return existing;

  const pending = fetchGoogleDriveToken(loginHint, key).finally(() => {
    pendingTokens.delete(key);
  });
  pendingTokens.set(key, pending);
  return pending;
}

async function fetchGoogleDriveToken(
  loginHint: string | null | undefined,
  cacheKey: string
): Promise<string> {
  const cached = cachedDriveTokens.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt - 60_000) return cached.accessToken;
  cachedDriveTokens.delete(cacheKey);

  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('لم يتم ضبط VITE_GOOGLE_CLIENT_ID في متغيرات البيئة.');
  }

  await loadGoogleIdentityScript();

  return new Promise((resolve, reject) => {
    const tokenClient = window.google?.accounts?.oauth2?.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      ...(loginHint ? { hint: loginHint } : {}),
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'تعذر الحصول على صلاحية الوصول إلى Google Drive.'));
          return;
        }
        cachedDriveTokens.set(cacheKey, {
          accessToken: resp.access_token,
          expiresAt: Date.now() + Math.max(60, resp.expires_in ?? 3600) * 1000,
        });
        resolve(resp.access_token);
      },
    });

    if (!tokenClient) {
      reject(new Error('تعذر تهيئة عميل OAuth الخاص بـ Google.'));
      return;
    }

    tokenClient.requestAccessToken({
      prompt: loginHint ? '' : 'consent',
    });
  });
}

export function clearGoogleDriveToken(loginHint?: string | null): void {
  if (loginHint) {
    cachedDriveTokens.delete(tokenCacheKey(loginHint));
    pendingTokens.delete(tokenCacheKey(loginHint));
    return;
  }
  cachedDriveTokens.clear();
  pendingTokens.clear();
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetchWithRetry(
  url: string,
  init: RequestInit,
  loginHint?: string | null
): Promise<Response> {
  let res = await fetch(url, init);
  if (res.status === 401) {
    const freshToken = await requestGoogleDriveToken(loginHint, true);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${freshToken}`);
    res = await fetch(url, { ...init, headers });
  }
  return res;
}

async function findOrCreateFolder(
  token: string,
  name: string,
  parentId?: string | null,
  loginHint?: string | null
): Promise<string> {
  const id = await lookupOrCreateFolder(token, name, parentId, loginHint);
  if (!supabase || !parentId) return id;
  try {
    const { data, error } = await supabase.rpc('ca_claim_folder', {
      k: `${parentId}/${name}`,
      fid: id,
    });
    if (error) {
      // لا نوقف الرفع إذا لم تكن RPC مفعلة بعد في قاعدة البيانات
      return id;
    }
    return (data as string) || id;
  } catch {
    return id;
  }
}

async function lookupOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string | null,
  loginHint?: string | null
): Promise<string> {
  const escapedName = escapeDriveQueryValue(folderName);
  const parentClause = parentId
    ? `'${escapeDriveQueryValue(parentId)}' in parents and `
    : `'root' in parents and `;
  const query = encodeURIComponent(
    `${parentClause}name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );

  const searchRes = await driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    loginHint
  );

  if (!searchRes.ok) {
    throw new Error(`تعذر البحث عن مجلد الأرشفة في Google Drive (HTTP ${searchRes.status}).`);
  }

  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetchWithRetry(
    'https://www.googleapis.com/drive/v3/files',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    },
    loginHint
  );

  if (!createRes.ok) {
    throw new Error(`تعذر إنشاء مجلد الأرشفة في Google Drive (HTTP ${createRes.status}).`);
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export interface DriveFileMetadata {
  id: string;
  name?: string;
  size?: string;
  appProperties?: {
    ca_job_id?: string;
    ca_sha256?: string;
  };
}

export type DriveLookupResult =
  | { status: 'found'; file: DriveFileMetadata }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export function verifyDriveFileMetadata(
  file: DriveFileMetadata,
  expected: { name: string; size: number; sha256?: string }
): boolean {
  const actualName = file.name ?? '';
  const actualSize = file.size !== undefined ? Number(file.size) : NaN;
  const actualSha = file.appProperties?.ca_sha256;

  if (actualName !== expected.name) return false;
  if (!Number.isFinite(actualSize) || actualSize !== expected.size) return false;
  if (expected.sha256 && actualSha !== expected.sha256) return false;

  return true;
}

export async function findExistingDriveFileByJobOrHash(params: {
  token: string;
  parentFolderId: string;
  expectedName: string;
  expectedSize: number;
  jobId?: string;
  sha256?: string;
  loginHint?: string | null;
}): Promise<DriveLookupResult> {
  try {
    let lookupClause = '';
    if (params.jobId) {
      lookupClause = `appProperties has { key='ca_job_id' and value='${escapeDriveQueryValue(params.jobId)}' }`;
    } else if (params.sha256) {
      lookupClause = `'${escapeDriveQueryValue(params.parentFolderId)}' in parents and appProperties has { key='ca_sha256' and value='${escapeDriveQueryValue(params.sha256)}' }`;
    }

    if (!lookupClause) {
      return { status: 'not_found' };
    }

    const q = encodeURIComponent(`${lookupClause} and trashed = false`);
    const res = await driveFetchWithRetry(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,size,appProperties)&spaces=drive`,
      { headers: { Authorization: `Bearer ${params.token}` } },
      params.loginHint
    );

    if (!res.ok) {
      return {
        status: 'error',
        message: `تعذر التحقق من وجود ملف سابق في Google Drive (HTTP ${res.status}). تم إيقاف الرفع لمنع التكرار.`,
      };
    }

    const data = (await res.json()) as { files?: DriveFileMetadata[] };
    const candidates = data.files ?? [];
    for (const candidate of candidates) {
      if (
        verifyDriveFileMetadata(candidate, {
          name: params.expectedName,
          size: params.expectedSize,
          sha256: params.sha256,
        })
      ) {
        return { status: 'found', file: candidate };
      }
    }

    return { status: 'not_found' };
  } catch (err) {
    return {
      status: 'error',
      message:
        err instanceof Error
          ? `فشل التحقق من Google Drive: ${err.message}. تم إيقاف الرفع لمنع التكرار.`
          : 'فشل التحقق من Google Drive. تم إيقاف الرفع لمنع التكرار.',
    };
  }
}

export async function uploadFileToGoogleDrive(params: {
  file: File;
  companyCode: string;
  rootFolderId?: string | null;
  loginHint?: string | null;
  jobId?: string;
  sha256?: string;
}): Promise<{ fileId: string; folderPath: string; reusedExisting?: boolean }> {
  const token = await requestGoogleDriveToken(params.loginHint);
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');

  const archiveRootId =
    params.rootFolderId ||
    (await findOrCreateFolder(token, 'CENTRAL_ARCHIVE', null, params.loginHint));
  const companyFolderId = await findOrCreateFolder(
    token,
    params.companyCode,
    archiveRootId,
    params.loginHint
  );
  const yearFolderId = await findOrCreateFolder(token, year, companyFolderId, params.loginHint);
  const monthFolderId = await findOrCreateFolder(token, month, yearFolderId, params.loginHint);
  const folderPath = `/CENTRAL_ARCHIVE/${params.companyCode}/${year}/${month}/${params.file.name}`;

  if (params.jobId || params.sha256) {
    const lookup = await findExistingDriveFileByJobOrHash({
      token,
      parentFolderId: monthFolderId,
      expectedName: params.file.name,
      expectedSize: params.file.size,
      jobId: params.jobId,
      sha256: params.sha256,
      loginHint: params.loginHint,
    });

    if (lookup.status === 'error') {
      throw new Error(lookup.message);
    }

    if (lookup.status === 'found') {
      return {
        fileId: lookup.file.id,
        folderPath,
        reusedExisting: true,
      };
    }
  }

  const appProperties: Record<string, string> = {};
  if (params.jobId) appProperties.ca_job_id = params.jobId;
  if (params.sha256) appProperties.ca_sha256 = params.sha256;

  const metadata = {
    name: params.file.name,
    parents: [monthFolderId],
    ...(Object.keys(appProperties).length > 0 ? { appProperties } : {}),
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', params.file);

  const uploadRes = await driveFetchWithRetry(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,appProperties',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    },
    params.loginHint
  );

  if (!uploadRes.ok) {
    throw new Error(`فشل رفع الملف إلى Google Drive (HTTP ${uploadRes.status}).`);
  }

  const uploaded = (await uploadRes.json()) as DriveFileMetadata;
  return {
    fileId: uploaded.id,
    folderPath,
    reusedExisting: false,
  };
}

export async function downloadDriveFile(fileId: string, name: string): Promise<void> {
  const token = await requestGoogleDriveToken();
  const res = await driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error('تعذر التنزيل. سجّل الدخول بحساب Google الذي رفع الملف.');
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
