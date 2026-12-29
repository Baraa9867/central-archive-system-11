import { ArchiveDocument } from '../types/archive';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Prevent spreadsheet formula injection, including cells prefixed by whitespace.
  const neutralized = /^[\u0000-\u0020]*[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportDocumentsToCsv(params: {
  documents: ArchiveDocument[];
  companyNameMap: Map<string, string>;
  departmentNameMap: Map<string, string>;
  categoryNameMap: Map<string, string>;
  filePrefix: string;
}): void {
  const headers = [
    'رقم المستند',
    'الشركة',
    'العنوان',
    'اسم الملف الأصلي',
    'القسم',
    'التصنيف',
    'الحجم (بايت)',
    'المسار',
    'معرّف Drive',
    'بصمة SHA-256',
    'حفظ قانوني',
    'تاريخ الإنشاء',
  ];

  const rows = params.documents.map((doc) => [
    doc.document_number,
    params.companyNameMap.get(doc.company_id) ?? doc.company_id,
    doc.display_name,
    doc.original_name,
    doc.department_id ? params.departmentNameMap.get(doc.department_id) ?? '' : '',
    doc.category_id ? params.categoryNameMap.get(doc.category_id) ?? '' : '',
    doc.file_size,
    doc.storage_path,
    doc.external_file_id ?? '',
    doc.sha256,
    doc.legal_hold ? 'نعم' : 'لا',
    doc.created_at,
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];

  // UTF-8 BOM لضمان ظهور الحروف العربية بشكل سليم في Excel
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${params.filePrefix}-documents-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
