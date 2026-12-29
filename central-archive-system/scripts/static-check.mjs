import fs from 'node:fs';
const sql = fs.readFileSync('supabase/migrations/01_rls_isolation.sql', 'utf8');
const sync = fs.readFileSync('src/lib/supabaseSync.ts', 'utf8');
if (/using\s*\(\s*true\s*\)/i.test(sql)) throw new Error('Open RLS policy');
if (sync.includes("from('company_memberships')")) throw new Error('Wrong membership table');
console.log('Static checks passed');

const upload = fs.readFileSync('src/components/UploadDropzone.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const drive = fs.readFileSync('src/lib/googleDrive.ts', 'utf8');
if (!upload.includes('await onDocumentCreated(')) {
  throw new Error('Upload must await document persistence before reporting completion');
}
if (!app.includes('Promise<{ ok: boolean; errorMessage?: string }>')) {
  throw new Error('Document creation callback must return an explicit persistence result');
}
if (!drive.includes('const cachedDriveTokens = new Map<string, CachedDriveToken>()')) {
  throw new Error('Google Drive tokens must be cached separately per account');
}
if (!drive.includes("appProperties has { key='ca_job_id'")) {
  throw new Error('Drive upload recovery lookup by job ID is missing');
}
console.log('Upload lifecycle static checks passed');
