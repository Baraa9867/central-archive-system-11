import React, { useState } from 'react';
import { FolderTree, Plus } from 'lucide-react';
import { CategoryItem, DepartmentItem } from '../types/archive';

interface ClassificationsPanelProps {
  companyName: string;
  departments: DepartmentItem[];
  categories: CategoryItem[];
  onAddDepartment: (nameAr: string, code: string) => void;
  onAddCategory: (nameAr: string, code: string) => void;
}

export const ClassificationsPanel: React.FC<ClassificationsPanelProps> = ({
  companyName,
  departments,
  categories,
  onAddDepartment,
  onAddCategory,
}) => {
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');

  const handleDeptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    const code =
      deptCode.trim().toUpperCase() ||
      `D${String(departments.length + 1).padStart(2, '0')}`;
    onAddDepartment(deptName.trim(), code);
    setDeptName('');
    setDeptCode('');
  };

  const handleCatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const code =
      catCode.trim().toUpperCase() ||
      `C${String(categories.length + 1).padStart(2, '0')}`;
    onAddCategory(catName.trim(), code);
    setCatName('');
    setCatCode('');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            إدارة الأقسام والتصنيفات — {companyName}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            تعريف الأقسام الإدارية وتصنيفات المستندات لتسهيل الفهرسة والبحث والفلترة داخل الشركة.
          </p>
        </div>
        <FolderTree className="w-6 h-6 text-brand-700 dark:text-brand-400 shrink-0" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            الأقسام الإدارية ({departments.length})
          </h3>

          <form onSubmit={handleDeptSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="اسم القسم (مثال: الموارد البشرية)"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              placeholder="الرمز (HR)"
              className="w-full sm:w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono uppercase"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs sm:text-sm font-bold px-4 py-2 transition"
            >
              <Plus className="w-4 h-4" />
              إضافة
            </button>
          </form>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {departments.length === 0 ? (
              <li className="py-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                لا توجد أقسام مضافة لهذه الشركة بعد.
              </li>
            ) : (
              departments.map((d) => (
                <li key={d.id} className="py-2.5 flex items-center justify-between">
                  <span className="font-semibold">{d.name_ar}</span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {d.code}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            تصنيفات المستندات ({categories.length})
          </h3>

          <form onSubmit={handleCatSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="اسم التصنيف (مثال: تقارير الأداء)"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={catCode}
              onChange={(e) => setCatCode(e.target.value)}
              placeholder="الرمز (RPT)"
              className="w-full sm:w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono uppercase"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs sm:text-sm font-bold px-4 py-2 transition"
            >
              <Plus className="w-4 h-4" />
              إضافة
            </button>
          </form>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {categories.length === 0 ? (
              <li className="py-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                لا توجد تصنيفات مضافة لهذه الشركة بعد.
              </li>
            ) : (
              categories.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between">
                  <span className="font-semibold">{c.name_ar}</span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {c.code}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
};
