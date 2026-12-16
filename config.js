/* ============================================================
   ملف الإعداد الوحيد — كل حاجة خاصة بالعميل بتتغير من هنا وبس.
   عميل جديد = تعديل الملف ده، مفيش أي كود بيتلمس.
   ============================================================ */
window.BUILDING_CONFIG = {

  /* ---------- ١) البراند ---------- */
  brand: {
    // ملاحظة: اسم التطبيق اللي بيتثبت على الشاشة الرئيسية موجود كمان في
    // manifest.json (name و short_name) — غيّر الاتنين مع بعض.
    name: "مبنى بلا اسم",
    isPlaceholder: true,
    note: "اسم مؤقت — غيّره من config.js",
    tagline: "شركة كاملة شغالة لوحدها",
    sector: "نوع النشاط لسه مش محدد"
  },

  /* ---------- ٢) الشغل الحقيقي: مصدر البيانات ---------- */
  data: {
    enabled: true,
    label: "طلبات العملاء",
    source: {
      // التاب العام بس هو اللي منشور على الويب (مفيش اسم/موبايل/رسالة).
      // الشيت الأصلي «الطلبات» لسه مقفول زي ما هو.
      type: "csvUrl",
      url: "https://docs.google.com/spreadsheets/d/e/2PACX-1vS2dtkqAhC094H8sIMlWIk3cc7PNDGTKhius9fYGT7XUkTwkh_csi142JC43AHHgrjpSYmIQ-fABbD7/pub?gid=1079408102&single=true&output=csv"

      // بديل: gviz (محتاج الشيت نفسه يكون متاح للقراءة باللينك)
      // type: "gviz",
      // sheetId: "1ZpxSXUpCRYuiF4_IR76mBdfXgZm6CeXcat2fSa_0JM4",
      // sheetName: "الطلبات العامة"
    },
    refreshSeconds: 60,

    // أسماء الأعمدة في الشيت — لو العميل عنده أسماء تانية، غيّرها هنا
    // أعمدة التاب العام: القناة، الطلب، النية، الحالة، الوقت
    columns: {
      time: "الوقت",
      channel: "القناة",
      intent: "النية",
      request: "الطلب",
      status: "الحالة"
    },

    // الأعمدة اللي مش بتظهر على صفحة عامة (خصوصية العملاء)
    privateColumns: ["name", "phone", "message"],

    // تسمية الحالات اللي بتظهر كشارة
    statusMap: {
      "تم": "ok",
      "منفذ": "ok",
      "قيد التنفيذ": "wait",
      "جديد": "new",
      "مرفوض": "bad"
    }
  },

  /* ---------- ٣) الأقسام = الأدوار اللي بتتوظف ---------- */
  departments: [
    { id: "ceo",    label: "المدير التنفيذي", code: "CEO",    accent: "#e5342b" },
    { id: "design", label: "المصمم",          code: "DESIGN", accent: "#f0632b" },
    { id: "mkt",    label: "المسوّق",         code: "MKT",    accent: "#d8497a" },
    { id: "dev",    label: "المبرمج",         code: "DEV",    accent: "#c93a2e" }
  ],

  /* ---------- ٤) المحاكاة (معلّمة إنها محاكاة في الواجهة) ---------- */
  approvalPool: [
    { id: "a1", title: "توظيف مصمم إضافي",   dep: "design", cost: "٠", detail: "المصمم شغال على ٣ مشاريع في نفس الوقت." },
    { id: "a2", title: "ميزانية حملة تسويق", dep: "mkt",    cost: "٢٥٠٠", detail: "حملة على السوشيال لمدة أسبوع." },
    { id: "a3", title: "إطلاق النسخة الجديدة", dep: "dev",  cost: "٠", detail: "الكود جاهز ومحتاج موافقة قبل النشر." },
    { id: "a4", title: "تعيين مساعد تنفيذي", dep: "ceo",    cost: "٠", detail: "تخفيف المهام اليومية عن المدير." },
    { id: "a5", title: "سيرفر إضافي للتطوير", dep: "dev",   cost: "٤٠٠", detail: "الاختبارات بطيئة على السيرفر الحالي." }
  ],
  hireSeconds: 7,
  approvalEverySeconds: 18
};
