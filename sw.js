/* ============================================================
   خُطى — Service Worker
   ------------------------------------------------------------
   الهدف الوحيد لهذا الملف: السماح بتثبيت الموقع كتطبيق (PWA) وتحسين
   سرعة التحميل. لا يلمس إطلاقاً أي طلب خارج نطاق الموقع نفسه (Supabase،
   Gemini، الخطوط، GitHub) — تمر هذه دائماً مباشرة للشبكة بدون أي تدخل،
   لتفادي أي احتمال لعرض بيانات قديمة مخزَّنة مؤقتاً.
   ============================================================ */
// ارفع رقم النسخة مع أي تغيير في قائمة الملفات أدناه.
const CACHE_NAME = "khuta-shell-v49";
// app.js قُسّم إلى js/*.js فصار لا بد من سردها بالاسم هنا.
//
// ملاحظة للمطوّر: لست مضطراً لتذكّر تحديث هذه القائمة. لو أضفت ملفاً جديداً في js/
// ولم تكتبه هنا، سيُخزَّن تلقائياً بمجرد أول زيارة للموقع باتصال (عبر معالج
// fetch أدناه)، ولو حذفت ملفاً وتركت اسمه هنا فلن يتعطّل شيء أيضاً — انظر
// سبب ذلك في تعليق install أدناه.
const SHELL_FILES = [
  "./", "./index.html", "./styles.css", "./manifest.json",
  "./icon-192.png", "./icon-512.png", "./icon-512-maskable.png",
  "./vendor/css/all.min.css", "./vendor/supabase-2.112.3.js",
  "./vendor/webfonts/fa-solid-900.woff2", "./vendor/webfonts/fa-regular-400.woff2",
  "./vendor/webfonts/fa-brands-400.woff2", "./vendor/webfonts/fa-v4compatibility.woff2",
  "./js/00-tenant.js",
  "./js/01-core-config.js",
  "./js/02-universities.js",
  "./js/03-i18n.js",
  "./js/04-utils.js",
  "./js/05-boot-nav.js",
  "./js/06-schedule.js",
  "./js/07-focus.js",
  "./js/08-calc-profile.js",
  "./js/09-features.js",
  "./js/10-account.js",
  "./js/11-community.js",
  "./js/12-ai.js",
  "./js/13-school.js",
  "./js/14-school-work.js",
  "./js/15-demo.js",
  "./js/16-qr.js",
  "./js/17-qr-login.js",
  "./js/18-exam-builder.js",
  "./js/19-exam-send.js",
  "./js/20-entry.js",
  "./js/21-classes.js",
  "./js/22-errors.js",
  "./js/23-school-home.js",
  "./js/24-student-exam.js",
  "./js/25-import.js",
  "./js/26-mode.js",
  "./js/27-alias.js",
  "./js/28-report.js",
  "./js/29-moderation.js",
  "./js/30-parent-links.js",
  "./js/31-year.js",
  "./js/32-member-leave.js",
  "./js/33-attendance.js",
  "./js/34-school-settings.js",
  "./js/35-owner-schools.js",
  "./js/36-records.js",
  "./js/37-library.js",
  "./js/38-gat-space.js",
  "./js/39-my-files.js",
  "./js/40-counselor.js",
  "./js/41-school-messages.js",
  "./js/42-assistant.js",
  "./js/43-notices.js",
  "./js/99-boot-flush.js",
];

self.addEventListener("install", (event) => {
  // ⚠️ نخزّن كل ملف على حدة عمداً بدل cache.addAll: الأخيرة ترفض العملية
  // بالكامل لو فشل ملف واحد فقط من القائمة (اسم خاطئ أو ملف حُذف)، فتضيع
  // كل قدرة العمل بدون إنترنت دفعة واحدة وبصمت. بهذه الطريقة يكلّف أي اسم
  // قديم في القائمة ملفه وحده لا غير، ويبقى الباقي مخزَّناً وشغّالاً.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(SHELL_FILES.map((f) =>
        cache.add(f).catch((e) => console.warn("[خُطى][sw] تعذّر تخزين", f, e))
      ))
    ).catch(() => {})
  );
  self.skipWaiting();
});

const shellPaths = new Set(SHELL_FILES.map(file => new URL(file, self.location.href).pathname));
const CACHE_FALLBACK_MS = 2400;
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // احذف إصدارات خُطى السابقة فقط، وانتظر تسلّم التبويبات.
    const names = await caches.keys();
    await Promise.all(names.filter(n => /^khuta-shell-v\d+$/.test(n) && n !== CACHE_NAME)
      .map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET" || request.headers.has("range")) return;
  const page = request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html");
  // لا تخزّن معاملات الدخول أو الدعوات أو نتائج الدوال أو بيانات الحساب.
  if (!shellPaths.has(url.pathname) && !/^\/js\/[\w-]+\.js$/.test(url.pathname)) return;
  if (url.search && !page) return;

  const cache = caches.open(CACHE_NAME).catch(() => null);
  const network = fetch(request);
  const good = response => response.ok && !response.redirected && response.status === 200;
  // الشبكة أولاً كي يصل التحديث في نفس الزيارة. لا تستبدل نسخة سليمة بصفحة خطأ.
  // لا تعتمد الاستجابة على نجاح الكتابة، خاصة عند امتلاء ذاكرة الجهاز.
  if (!url.search) {
    event.waitUntil(network.then(async response => {
      if (!good(response)) return;
      const copy = response.clone();
      const store = await cache;
      if (store) await store.put(request, copy);
    }).catch(() => {}));
  }

  event.respondWith((async () => {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, CACHE_FALLBACK_MS); });
    const live = await Promise.race([network.catch(() => null), timeout]);
    clearTimeout(timer);
    if (live && live.status < 500) return live;
    // إن توقّف الاتصال بلا خطأ، أعد نسخة سليمة إن وُجدت. يكتمل الجلب في الخلفية.
    try {
      const store = await cache;
      const saved = store && (await store.match(url.pathname) ||
        (page && await store.match(url.pathname === "/" ? "/index.html" : "/")));
      if (saved && good(saved)) return saved;
    } catch (_) { /* تعطيل التخزين لا يعطّل الشبكة */ }
    return network;
  })());
});

/* ============================================================
   إشعارات Push الحقيقية — تصل حتى مع إغلاق الموقع تماماً. الإشعار
   يُرسَل من دالة Netlify مجدولة يومياً (netlify/functions/send-reminders.js)،
   وهذا الجزء هنا فقط يستقبله ويعرضه للطالب.
   ============================================================ */
self.addEventListener("push", (event) => {
  // التذكير اليومي (netlify/functions/send-reminders.js) يصل بلا محتوى عمداً —
  // فهذا النصّ هو ما يراه الطالب. ولو وصل محتوى JSON يُعرض هو بدلاً منه.
  let payload = { title: "خُطى 🚀", body: "لا تنسَ جلستك اليوم — حتى 20 دقيقة تفرق!" };
  try { if (event.data) payload = event.data.json(); } catch (e) { /* نص عادي بدل JSON */ }

  event.waitUntil(
    self.registration.showNotification(payload.title || "خُطى", {
      body: payload.body || "",
      icon: "icon-192.png",
      badge: "icon-192.png",
      dir: "rtl",
      lang: "ar",
      tag: "khuta-daily-reminder",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
