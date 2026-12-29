# Central Archive System
React + TypeScript + Vite + Supabase + Google Drive.

## قاعدة البيانات (القائمة)
خذ نسخة احتياطية، ثم نفّذ من `supabase/migrations/` في SQL Editor: `00_inspect.sql` ثم `01_rls_isolation.sql` ثم `02_members_rpc.sql`.
لا تنفّذ أي شيء من `docs/`.

## التشغيل
انسخ `.env.example` إلى `.env` ثم `npm install && npm run dev`.
لا تضع مفتاح `service_role` في الواجهة.

## قيود معروفة
التنزيل يتطلب حساب Google الذي رفع الملف. لا توجد إصدارات أو وسوم أو إشعارات أو إعدادات أو نسخ احتياطي. حصة التخزين لا تُحجز ذرّياً. رفع Drive من المتصفح دون تحقق من مالك الحساب. لا فحص فيروسات.
