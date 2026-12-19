/* ============================================================
   5) تسجيل الدخول والتخصيص
   ============================================================ */
// الملفات المؤجلة تكتمل قبل DOMContentLoaded. لا تنتظر خطاً أو صورة خارجية
// لبدء تهيئة الطالب. أبقِ ترتيب load لمسارات الدخول الخاصة والعرض التجريبي.
const studentBoot = hasFeature("studentUI") && !introWouldInterrupt();
function bootKhuta(){
    /* ⚠️ النوافذ المنبثقة تُنقل لتكون ابناً مباشراً لـbody. بعضها مكتوب داخل
       ‎.main-content‎ (إرسال الاختبار، نتائجه، إسناد الفصل)، وتلك حاويةٌ لها
       z-index:1 فتُنشئ سياق تكديس يحبس النافذة تحتها مهما علا رقمها — فكان شريط
       «دخول سريع» (z-index:60 في body) يغطّي رأس النافذة على الجوّال: عنوان
       النتائج ونصّها وأزرار «فصول/مراحل/طلاب». التقطه الفحص البصري الشامل. */
    try{
        document.querySelectorAll(".main-content .overlay-screen").forEach(el => document.body.appendChild(el));
    }catch(e){ /* لا يجوز أن يُسقط الإقلاع */ }
    captureReferralParam();
    logSiteVisit();
    applyI18n();
    // الدخول لأول مرة واستئناف خطة غير مكتملة يُظهران النافذة مباشرة.
    // جهّز محتوى خطوتها الأولى ومؤشر التقدّم قبل أيٍّ من المسارين.
    if(hasFeature("studentUI") && !localStorage.getItem("khuta_plan_days")) goToWizStep("welcome");
    ensureTaskStatusFreshToday();
    initIdleDetection();
    startLoadingCaptionRotation();
    // نؤخّرها عمداً كي لا تزاحم بدء الصفحة ولا الجولة التعريفية للمستخدم الجديد
    setTimeout(maybeAskForMarketingConsent, 6000);

    // D05: الانتظار ضروري قبل استخدام البيانات. لا ينبغي لتعثر بنك الأسئلة
    // إيقاف جدول طالب عائد أو إجباره على الانتظار عند فتح الإعدادات.
    const returning = studentBoot && !!(localStorage.getItem(INTRO_SEEN_KEY)
        && localStorage.getItem("khuta_name") && localStorage.getItem("khuta_plan_days"));
    const data = {
        universities:tryLoadUniversitiesFromSupabase, remoteUniversities:tryLoadRemoteUniversities,
        plan:tryLoadRemoteContent, curriculum:tryLoadRemoteCurriculum, majors:tryLoadRemoteSpecialties,
        questions:tryLoadRemoteExamQuestions, sharedQuestions:loadSharedExamQuestions
    };
    let loaded = 0;
    const total = Object.keys(data).length;
    updateLoadingProgress(0, total);
    for(const [key, load] of Object.entries(data)){
        // عزل فشل كل مصدر بما فيه الاستثناء المتزامن. لكل مصدر بديله المدمج.
        data[key] = Promise.resolve().then(load).catch(() => {
            console.warn("[خُطى] تعذّر تجهيز المصدر", key);
        }).then(() => updateLoadingProgress(++loaded, total));
    }
    const deadline = new Promise(resolve => {
        // عند انقطاع الشبكة لا تنتظر إعادة محاولات المصادر العامة على حساب الخطة المحلية.
        if(returning && !navigator.onLine) return resolve();
        const timer = setTimeout(done, 8000);
        function done(){
            clearTimeout(timer);
            window.removeEventListener("offline", done);
            resolve();
        }
        if(returning) window.addEventListener("offline", done);
    });
    const waitFor = (...loads) => Promise.race([Promise.all(loads), deadline]);
    if(returning){
        const ready = {
            calculator:waitFor(data.universities, data.remoteUniversities, data.curriculum),
            profile:waitFor(data.universities, data.remoteUniversities),
            examsim:waitFor(data.questions, data.sharedQuestions),
            specialties:waitFor(data.majors)
        };
        for(const [tab, promise] of Object.entries(ready)){
            const view = document.getElementById("view-" + tab);
            if(!view) continue;
            view.setAttribute("aria-busy", "true");
            view.classList.add("awaiting-data");
            promise.then(() => {
                view.classList.remove("awaiting-data");
                view.removeAttribute("aria-busy");
                // قد تكون الترويسة رُسمت قبل وصول اسم الجامعة البعيدة.
                if(tab === "profile") updateProfileHeader();
            });
        }
    }

    checkDevPanel();
    initContactLinks();
    checkAbandonedSession();
    renderGamification();
    checkBadges();
    restoreSession();
    checkAdminStatus();
    renderAccountUI();
    checkAndClaimReferralRewards();
    checkExamReminder();

    applyThemeChrome(localStorage.getItem("khuta_theme") === "dark");
    if(localStorage.getItem("khuta_theme") === "dark"){
        document.body.classList.add("dark-mode");
    }
    setAccent(localStorage.getItem("khuta_accent") || "");
    setFontSize(localStorage.getItem("khuta_fontsize") || "medium");
    if(localStorage.getItem("khuta_sidebar_collapsed") === null){
        // مستخدم جديد لم يختر بعد — الافتراضي على الكمبيوتر: مطوية (تظهر بالتمرير أو الضغط)
        if(window.innerWidth >= 993) document.getElementById("app-container").classList.add("sidebar-collapsed");
    } else if(localStorage.getItem("khuta_sidebar_collapsed") === "1"){
        document.getElementById("app-container").classList.add("sidebar-collapsed");
    }

    function enterApp(){
        // وضع العرض التجريبي يتولّى الواجهة بنفسه (روابط المعاينة فقط).
        // بدون هذا الحارس يُعيد الإقلاع إظهار شاشة الدخول فوق العرض، لأن
        // enterApp تعمل بعد اكتمال جلب البيانات — أي بعد بدء العرض بثوانٍ.
        if(typeof isDemoMode === "function" && isDemoMode()) return;
        const session = getSession();
        const name = localStorage.getItem("khuta_name");
        // في نسخة بلا وضع ضيف (المدرسة) لا يكفي وجود اسم محفوظ في المتصفح
        // للدخول — وهذا ليس تفصيلاً: أي زيارة سابقة تترك khuta_name، فلولا
        // هذا الشرط لدخل أي شخص فتح الرابط مرة واحدة قبلاً بلا حساب إطلاقاً.
        const mustHaveAccount = !hasFeature("guestMode");
        const blocked = mustHaveAccount ? !session : (!session && !name);
        if(blocked){
            document.getElementById("login-overlay").style.display = "flex";
        } else {
            document.getElementById("login-overlay").style.display = "none";
            updateWelcomeText();
            loadProfileForm();
            finishLoginBoot();
        }
    }

    // أول زيارة: انتظر كل المصادر كما في السابق. عند العودة انتظر بيانات
    // الخطة نفسها، وباقي الأقسام تنتظر مصادرها بالتوازي بنفس مهلة الأمان.
    const ready = returning ? waitFor(data.plan) : waitFor(...Object.values(data));
    ready.then(() => hideLoadingScreen(returning)).then(() => showIntroIfFirstVisit(() => {
        enterApp();
        renderConnectionStatus();
        maybeAnnounceInstallOnce();
    }));
}
if(studentBoot) document.addEventListener("DOMContentLoaded", bootKhuta, {once:true});
else window.addEventListener("load", bootKhuta, {once:true});

// يخفي شاشة التحميل بعد ضمان مدة عرض دنيا بسيطة (كي لا تومض بسرعة مزعجة
// على اتصال سريع جداً)، ويلغي مؤقّت الأمان المستقل لأننا لسنا بحاجته الآن.
// يُرجع Promise يكتمل بعد انتهاء انتقال الإخفاء البصري فعلياً — يستخدمه
// bootKhuta لمعرفة متى يظهر ترحيب أول زيارة (إن وُجد) بدل تراكب الشاشتين
function hideLoadingScreen(returning){
    clearTimeout(window.__loadingScreenSafetyTimer);
    clearInterval(loadingCaptionTimer);
    const el = document.getElementById("app-loading-screen");
    if(!el) return Promise.resolve();
    const MIN_DISPLAY_MS = returning ? 250 : 900;
    const elapsed = Date.now() - (window.__loadingScreenShownAt || 0);
    const remaining = Math.max(0, MIN_DISPLAY_MS - elapsed);
    const FADE_MS = studentBoot && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : returning ? 180 : 500;
    el.style.transitionDuration = FADE_MS + "ms";
    return new Promise(resolve => {
        setTimeout(() => {
            el.classList.add("hidden");
            setTimeout(resolve, FADE_MS);
        }, remaining);
    });
}

/* ============================================================
   ترحيب أول زيارة — يظهر مرة واحدة فقط لكل متصفح (localStorage flag)،
   بعد اختفاء شاشة التحميل مباشرة وقبل شاشة الدخول. أقصى مدة 10 ثوانٍ ثم
   ينتقل تلقائياً، أو تخطٍّ فوري بالضغط على الزر — لا يحبس الطالب أبداً
   ============================================================ */
const INTRO_SEEN_KEY = "khuta_intro_seen";
const INTRO_MAX_SECONDS = 10;
let introFinishFn = null;

function dismissIntro(){
    if(introFinishFn) introFinishFn();
}

/* ⚠️ شاشة التعريف تُقرَّر قبل أن نعرف من الداخل — لا دور ولا حساب بعد.
   فكانت تظهر في أسوأ اللحظات: على جوّال المعلّم وهو يكتب رمز التحقق لفتح
   السبورة (عشر ثوانٍ تحجب الحقل)، وعلى السبورة نفسها أمام الصف، وللإدارة.
   وهي أصلاً موجَّهة لطالب جديد في خُطى: القدرات والحاسبة الموزونة والمجتمع.

   العنوان وحده يكفي للتمييز قبل أي تسجيل دخول: من فتح رابط موافقة QR أو
   طلب انضمام معلّم أو السبورة أو رابط ملف — فهو في منتصف مهمة، لا زائر
   جديد يُعرَّف بالموقع. ونعلّمها مشاهَدة في هذه الحالات عمداً: قطعُ مهمة
   قائمة أسوأ بكثير من تفويت مقدّمة تعريفية. */
function introWouldInterrupt(){
    try{
        const q = new URLSearchParams(location.search);
        return ["screen", "apply", "board", "panel", "f", "demo"].some(k => q.get(k));
    }catch(e){ return false; }
}

function showIntroIfFirstVisit(onDone){
    if(localStorage.getItem(INTRO_SEEN_KEY)){ onDone(); return; }
    if(introWouldInterrupt()){
        localStorage.setItem(INTRO_SEEN_KEY, "1");
        onDone(); return;
    }
    localStorage.setItem(INTRO_SEEN_KEY, "1"); // يُعلَّم كمُشاهَد فوراً — لن يظهر مجدداً حتى لو أُغلقت الصفحة أثناءه
    const overlay = document.getElementById("intro-overlay");
    if(!overlay){ onDone(); return; }

    const lines = currentLang === "ar" ? [
        "رفيقك الذكي في رحلة اختبار القدرات 🎯",
        "📅 جدول مذاكرة يبنيه لك النظام تلقائياً حسب مصادرك ووقتك",
        "🧮 حاسبة موزونة دقيقة لأكثر من 30 جامعة سعودية",
        "🤝 تذاكر مع مجتمع طلاب مثلك، ومساعد ذكاء اصطناعي يشرح لك خطوة بخطوة",
    ] : [
        "Your smart companion for the GAT journey 🎯",
        "📅 A study schedule the system builds for you automatically",
        "🧮 An accurate weighted-score calculator for 30+ Saudi universities",
        "🤝 Study alongside a community of students, with an AI that explains step by step",
    ];
    lines.forEach((text, i) => {
        const el = document.getElementById("intro-line-" + i);
        if(el) el.textContent = text;
    });

    overlay.style.display = "flex";
    let seconds = INTRO_MAX_SECONDS;
    const countEl = document.getElementById("intro-skip-count");
    const tick = setInterval(() => {
        seconds--;
        if(countEl) countEl.textContent = String(Math.max(seconds, 0));
        if(seconds <= 0) finish();
    }, 1000);

    let finished = false;
    function finish(){
        if(finished) return;
        finished = true;
        clearInterval(tick);
        introFinishFn = null;
        overlay.classList.add("hidden");
        setTimeout(() => { overlay.style.display = "none"; onDone(); }, 450);
    }
    introFinishFn = finish;
}

/* ============================================================
   هوية المنصة لعضو المدرسة — «خُطى · منصة المتقدمة»
   ------------------------------------------------------------
   طلب المالك: اسم خُطى في الأعلى يكون شيئاً يخصّ المدرسة لمعلّميها
   وإدارتها وطلابها، ويبقى «رفيق القدرات» كما هو لطلاب خُطى.
   نعدّل قيمة المفتاح في القاموس نفسه (لا نصّ العنصر وحده) كي لا يعيده
   أوّل تبديل لغة، ونحفظ الأصل لنرجعه عند الخروج من حساب المدرسة.
   ============================================================ */
function schoolPlatformName(){
    if(typeof schoolCtx === "undefined" || !schoolCtx) return null;
    /* طالب المدرسة له وضعان: في «مدرستي» اسم منصّته، وفي «القدرات» خُطى كما
       هي (طلب المالك ٢٦ سبتمبر). المعلّم والإدارة في منصّة المدرسة دائماً. */
    const staff = schoolCtx.role === "teacher" || schoolCtx.role === "admin";
    const mode = (typeof khutaMode !== "undefined" && khutaMode) || (typeof defaultMode === "function" ? defaultMode() : "school");
    if(!staff && mode !== "school") return null;
    // الاسم الذي حدّده المالك لهذه المدرسة، وإلا يُشتقّ من اسمها
    if(schoolCtx.platformNameAr) return { ar: schoolCtx.platformNameAr, en: schoolCtx.platformNameEn || "School platform" };
    const raw = String(schoolCtx.schoolName || (typeof TENANT !== "undefined" && TENANT.schoolName) || "").split(/[—–-]/)[0].trim();
    const core = raw.replace(/^(مدارس|مدرسة|مدرسه)\s+/, "").trim();
    return core ? { ar: "منصة " + core, en: "School platform" } : { ar: "منصة المدرسة", en: "School platform" };
}
function applySchoolBrand(){
    if(typeof I18N === "undefined") return;
    if(!window.__brandTagOrig) window.__brandTagOrig = { ar: I18N.ar["brand.tag"], en: I18N.en["brand.tag"] };
    const p = schoolPlatformName();
    I18N.ar["brand.tag"] = p ? p.ar : window.__brandTagOrig.ar;
    I18N.en["brand.tag"] = p ? p.en : window.__brandTagOrig.en;
    const el = document.getElementById("brand-tag");
    if(el) el.textContent = t("brand.tag");
    document.body.classList.toggle("brand-school", !!p);
    try{ document.title = p ? `خُطى — ${p.ar}` : (TENANT.taglineAr ? `${TENANT.brandAr} — ${TENANT.taglineAr}` : TENANT.brandAr); }catch(e){}
}

function updateWelcomeText(){
    const name = localStorage.getItem("khuta_name");
    if(name){
        let greeting = t("welcome", {name});
        /* الصاروخ لطالب في رحلة — لا للمعلّم والإدارة (طلب المالك ٢٦ سبتمبر) */
        const staff = typeof schoolCtx !== "undefined" && schoolCtx && (schoolCtx.role === "teacher" || schoolCtx.role === "admin");
        if(staff) greeting = greeting.replace(/\s*🚀/gu, "");
        document.getElementById("welcome-text").textContent = greeting;
        const focusName = document.getElementById("focus-header-name");
        if(focusName) focusName.textContent = greeting;
    }
}

/* ============================================================
   بدء من جديد بالكامل — يمسح كل ما يخص "الخطة الحالية" فقط (المصادر،
   الجدول، مسار التقدم، السلسلة)، ويحافظ عمداً على كل ما هو "إنجاز شخصي
   دائم" للطالب: نقاط الخبرة (XP)، الأوسمة/التروفيات، عدد الدروس المُنجزة
   مدى الحياة، دروع الحماية، الإحصائيات الكلية، ملفه الشخصي، ومشاركاته في
   المجتمع (حائط الأسئلة والقوالب — هذه أصلاً مخزَّنة في Supabase وليس
   محلياً، فلا يمسها هذا التصفير إطلاقاً بغض النظر).
   ============================================================ */
function confirmFreshStart(){
    if(!confirm(currentLang==='ar'
        ? "⚠️ سيُعاد ضبط جدولك ومصادرك ومسار تقدمك وسلسلتك بالكامل من الصفر — كأنك تبدأ اليوم الأول. نقاط الـXP وأوسمتك وإحصائياتك ومشاركاتك في المجتمع ستبقى محفوظة كما هي. هذا الإجراء لا يمكن التراجع عنه. متابعة؟"
        : "⚠️ Your schedule, sources, progress path, and streak will fully reset — as if starting day one. Your XP, badges, stats, and community posts stay intact. This can't be undone. Continue?")) return;
    performFreshStart();
}
function performFreshStart(){
    const todayStr = new Date().toDateString();
    const keysToWipe = [
        "khuta_config", "khuta_plan_days", "khuta_plan_start", "khuta_session_minutes",
        "khuta_task_status", "khuta_task_status_date", "khuta_xp_awarded_today",
        "khuta_completed_dates", "khuta_missed_days_count", "khuta_postponed_dates", "khuta_redday_tracking_start",
        "khuta_today_scale", "khuta_streak", "khuta_streak_last",
        "khuta_checkin_verbal", "khuta_checkin_quant", "khuta_quant_share",
        "khuta_last_session_minutes", "khuta_custom_tasks", "khuta_start_section",
        "khuta_session_active", "khuta_exam_date", "khuta_dev_day_offset",
        "khuta_autobreak_minutes", "khuta_short_break_limit",
        "khuta_exam_reminder_shown_" + todayStr, "khuta_short_break_used_" + todayStr,
        "khuta_nightowl_count", "khuta_earlybird_count",
    ];
    keysToWipe.forEach(k => localStorage.removeItem(k));
    // نُبقي عمداً: khuta_xp, khuta_badges, khuta_lifetime_*_done, khuta_shields,
    // khuta_total_minutes, khuta_daily_minutes_log, khuta_daily_xp_log، بيانات الملف الشخصي، تفضيلات اللغة/الثيم
    showToast(currentLang==='ar' ? "🔄 بدأنا من جديد — لنبنِ خطتك من الصفر" : "🔄 Starting fresh — let's build your plan from scratch");
    debouncedSync();
    // ⚠️ نتجنّب location.reload() هنا عمداً: كان أحياناً يُظهر شاشة تسجيل الدخول
    // خطأً بسبب توقيت فحص جلسة الحساب عند التحميل من جديد. بدلاً من ذلك نحدّث
    // الواجهة مباشرة وننتقل لمعالج تخصيص الخطة دون أي إعادة تحميل للصفحة إطلاقاً.
    document.querySelectorAll(".overlay-screen").forEach(el => { el.style.display = "none"; });
    buildScheduleTable();
    renderProgress();
    renderGamification();
    renderBadges();
    switchTab("dashboard");
    setTimeout(() => {
        if(hasFeature("studentUI")) return openSetupOverlay("welcome");
        document.getElementById("setup-overlay").style.display = "flex";
        restoreSetupForm();
    }, 500);
}

/* ============================================================
   المعالج التدريجي لتخصيص الخطة — تنقّل بالخطوات بأنيميشن، مع دعم
   القفز المباشر لخطوة معيّنة (مثال: اختصار "خططي وروتيني" في اللوحة)
   ============================================================ */
const WIZ_STEPS = ["welcome","plans","verbal","found","train","extra","pace","routine","breaks","confirm"];
let wizCurrentIndex = 0;

function openSetupOverlay(jumpToKey){
    document.getElementById("setup-overlay").style.display = "flex";
    restoreSetupForm();
    const targetIndex = jumpToKey ? Math.max(0, WIZ_STEPS.indexOf(jumpToKey)) : 0;
    goToWizStep(targetIndex);
}

function closeSetupOverlayIfAllowed(){
    // لا نسمح بإغلاق المعالج قبل بناء أول خطة على الإطلاق (لا يوجد جدول
    // بعد لعرضه) — لكن نسمح به بحرية عند التعديل على خطة موجودة أصلاً
    if(!localStorage.getItem("khuta_plan_days")){
        showToast(currentLang==='ar' ? "أكمل الخطوات لإنشاء خطتك أولاً 🙂" : "Finish the steps to create your plan first 🙂");
        goToWizStep(WIZ_STEPS.length - 1);
        return;
    }
    document.getElementById("setup-overlay").style.display = "none";
}

function goToWizStep(indexOrKey){
    const index = typeof indexOrKey === "number" ? indexOrKey : WIZ_STEPS.indexOf(indexOrKey);
    if(index < 0 || index >= WIZ_STEPS.length) return;
    wizCurrentIndex = index;
    const key = WIZ_STEPS[index];

    document.querySelectorAll(".wiz-step").forEach(el => el.classList.toggle("active", el.dataset.key === key));
    document.getElementById("wiz-viewport").scrollTop = 0;

    // خطوتا الخطط/الروتين تعرضان بيانات حيّة من التخزين المحلي — نُحدّثهما
    // فور الدخول إليهما (بدل الاعتماد على تهيئة واحدة عند فتح نافذة منفصلة
    // كما كان سابقاً في النافذة القديمة المستقلة)
    if(key === "plans" && typeof renderSavedPlansList === "function") renderSavedPlansList();
    if(key === "routine" && typeof renderRoutineEditor === "function"){
        renderRoutineEditor();
        renderExcludedDates();
        updateRoutinePressure();
    }
    if(key === "pace") renderPacePreview(); // لا تأثير إن كانت الصندوق مطويّة أصلاً (انظر الحارس داخل الدالة)

    renderWizProgress();
}

function renderWizProgress(){
    const total = WIZ_STEPS.length;
    const pct = Math.round((wizCurrentIndex / (total - 1)) * 100);
    const fill = document.getElementById("wiz-progress-fill");
    if(fill) fill.style.width = pct + "%";

    const dotsBox = document.getElementById("wiz-dots");
    if(dotsBox){
        dotsBox.innerHTML = WIZ_STEPS.map((k, i) => {
            const cls = i === wizCurrentIndex ? "current" : (i < wizCurrentIndex ? "done" : "");
            return `<button type="button" class="wiz-dot ${cls}" onclick="goToWizStep(${i})" aria-label="step ${i+1}"></button>`;
        }).join("");
    }

    const counter = document.getElementById("wiz-step-counter");
    if(counter) counter.textContent = currentLang === "ar"
        ? `الخطوة ${wizCurrentIndex + 1} من ${total}`
        : `Step ${wizCurrentIndex + 1} of ${total}`;

    const prevBtn = document.getElementById("wiz-prev-btn");
    const skipBtn = document.getElementById("wiz-skip-btn");
    const nextBtn = document.getElementById("wiz-next-btn");
    const isFirst = wizCurrentIndex === 0;
    const isLast = wizCurrentIndex === total - 1;
    if(prevBtn) prevBtn.classList.toggle("wiz-hidden", isFirst);
    if(skipBtn) skipBtn.classList.toggle("wiz-hidden", isLast);
    if(nextBtn) nextBtn.style.display = isLast ? "none" : "";
}

function wizNext(){ if(wizCurrentIndex < WIZ_STEPS.length - 1) goToWizStep(wizCurrentIndex + 1); }
function wizPrev(){ if(wizCurrentIndex > 0) goToWizStep(wizCurrentIndex - 1); }
function wizSkip(){ wizNext(); }

// الزر الأخير في المعالج: يبني الجدول عبر finalizeSetup() الأصلية دون أي
// تعديل على منطقها، ثم — إن كتب الطالب اسماً — يحفظ لقطة الخطة بهذا الاسم
// بالضبط بنفس آلية "خططي المحفوظة" الحالية (إعادة استخدام كاملة، لا تكرار).
function finalizeSetupFromWizard(){
    const planName = (document.getElementById("wiz-final-plan-name").value || "").trim();
    // نتحقق قبل finalizeSetup() لأنها ستكتب قيماً جديدة فوق أي خطة سابقة —
    // وجود خطة مسبقة هنا يعني هذا تعديل لخطة قائمة لا إنشاءً أول لمرة
    const isReEdit = !!localStorage.getItem("khuta_plan_start");
    finalizeSetup();
    if(isReEdit) logBehaviorEvent("plan_edit");
    if(planName && typeof saveCurrentPlanAs === "function"){
        const nameInput = document.getElementById("plan-name-input");
        if(nameInput){
            nameInput.value = planName;
            saveCurrentPlanAs();
        }
    }
}

function toggleSelection(element, type){
    // يُستخدم الآن لبطاقات الاختيار الفردي (radio) فقط
    element.parentElement.querySelectorAll(".path-card").forEach(sib => sib.classList.remove("selected"));
    element.classList.add("selected");
    const input = element.querySelector("input");
    if(input && input.name === "quant_found"){
        const warn = document.getElementById("einstein-warning");
        if(warn) warn.style.display = input.value === "einstein" ? "block" : "none";
    }
}

// بطاقات الاختيار المتعدد (checkbox): الاعتماد الكامل على حالة الـ checkbox
// نفسها (التي يُبدّلها المتصفح تلقائياً عند الضغط على الـ label) بدل تبديلها
// يدوياً — هذا يمنع "التبديل المزدوج" الذي كان يُلغي الضغطة.
function syncCheckboxCard(inputEl){
    inputEl.closest(".path-card").classList.toggle("selected", inputEl.checked);
}

function toggleCustomSourceFields(kind){
    const enabled = document.getElementById(`custom_${kind}_enable`).checked;
    document.getElementById(`custom-${kind}-fields`).style.display = enabled ? "block" : "none";
}

function unitLabel(unit, count){
    const n = Number(count) || 0;
    const dict = {
        section: { ar: n === 1 ? "قسم" : "أقسام", en: "section(s)" },
        bank:    { ar: n === 1 ? "بنك" : "بنوك",  en: "bank(s)" },
        question:{ ar: "سؤال", en: "question(s)" },
        page:    { ar: n === 1 ? "صفحة" : "صفحات", en: "page(s)" },
    };
    const entry = dict[unit] || dict.section;
    return currentLang === "ar" ? entry.ar : entry.en;
}

function readCustomSourceForm(prefix){
    const enabled = document.getElementById(`custom_${prefix === "cv" ? "verbal" : "quant"}_enable`).checked;
    if(!enabled) return null;
    const total = parseInt(document.getElementById(`${prefix}-total`).value) || 0;
    if(total <= 0) return null;
    return {
        name: document.getElementById(`${prefix}-name`).value.trim(),
        origin: document.getElementById(`${prefix}-origin`).value.trim(),
        unit: document.getElementById(`${prefix}-unit`).value,
        total,
        qper: document.getElementById(`${prefix}-qper`).value.trim(),
    };
}

function restoreSetupForm(){
    let config = {};
    try{ config = JSON.parse(localStorage.getItem("khuta_config")) || {}; }catch(e){}
    if(!config || Object.keys(config).length === 0) return;

    if(config.found){
        document.querySelectorAll('input[name="quant_found"]').forEach(r => {
            r.checked = (r.value === config.found);
            r.closest(".path-card").classList.toggle("selected", r.checked);
        });
        document.getElementById("einstein-warning").style.display = config.found === "einstein" ? "block" : "none";
    }
    document.getElementById("einstein_review_only").checked = !!config.einsteinReviewOnly;
    document.getElementById("skip_verbal_entirely").checked = !!config.skipVerbal;
    toggleSkipVerbalUI();
    document.getElementById("rest-day-select").value = (config.restDay === null || config.restDay === undefined) ? "" : String(config.restDay);
    const map = { train_monsif:"tMonsif", train_mufakkir_sec:"tMufSec", train_mufakkir_rep:"tMufRep", train_moasser:"tMoasser" };
    Object.keys(map).forEach(inputId => {
        const el = document.getElementById(inputId);
        if(!el) return;
        el.checked = !!config[map[inputId]];
        el.closest(".path-card").classList.toggle("selected", el.checked);
    });
    document.getElementById("night_review").checked = !!config.nightRev;

    if(config.customVerbal){
        document.getElementById("custom_verbal_enable").checked = true;
        document.getElementById("cv-name").value = config.customVerbal.name || "";
        document.getElementById("cv-origin").value = config.customVerbal.origin || "";
        document.getElementById("cv-unit").value = config.customVerbal.unit || "section";
        document.getElementById("cv-total").value = config.customVerbal.total || "";
        document.getElementById("cv-qper").value = config.customVerbal.qper || "";
        toggleCustomSourceFields("verbal");
    }
    if(config.customQuant){
        document.getElementById("custom_quant_enable").checked = true;
        document.getElementById("cq-name").value = config.customQuant.name || "";
        document.getElementById("cq-origin").value = config.customQuant.origin || "";
        document.getElementById("cq-unit").value = config.customQuant.unit || "bank";
        document.getElementById("cq-total").value = config.customQuant.total || "";
        document.getElementById("cq-qper").value = config.customQuant.qper || "";
        toggleCustomSourceFields("quant");
    }

    const days = localStorage.getItem("khuta_plan_days");
    if(days) document.getElementById("plan-days").value = days;
    const examDate = localStorage.getItem("khuta_exam_date");
    if(examDate) document.getElementById("exam-date").value = examDate;
    const sessionMinutes = parseInt(localStorage.getItem("khuta_session_minutes"));
    if(sessionMinutes){
        document.getElementById("plan-hours").value = Math.floor(sessionMinutes / 60);
        document.getElementById("plan-minutes").value = sessionMinutes % 60;
    }
    const autoBreak = localStorage.getItem("khuta_autobreak_minutes");
    if(autoBreak) document.getElementById("auto-break-minutes").value = autoBreak;
    const shortBreakLimit = localStorage.getItem("khuta_short_break_limit");
    if(shortBreakLimit != null) document.getElementById("short-break-limit").value = shortBreakLimit;
    const startSection = localStorage.getItem("khuta_start_section");
    if(startSection){
        document.querySelectorAll('input[name="start_section"]').forEach(r => {
            r.checked = (r.value === startSection);
            r.closest(".path-card").classList.toggle("selected", r.checked);
        });
    }
}

function setDaysFromExamDate(){
    const val = document.getElementById("exam-date").value;
    if(!val) return;
    const examDate = new Date(val);
    const today = new Date();
    today.setHours(0,0,0,0);
    examDate.setHours(0,0,0,0);
    const days = Math.round((examDate - today) / 86400000);
    if(days < 3){
        showToast(currentLang === "ar" ? "اختر تاريخاً بعد اليوم بثلاثة أيام على الأقل" : "Pick a date at least 3 days from today");
        return;
    }
    document.getElementById("plan-days").value = days;
    document.querySelectorAll("#intensity-row .intensity-chip").forEach(c => c.classList.remove("selected"));
    localStorage.setItem("khuta_exam_date", val);
    updateExamCountdownWidget();
    renderPacePreview();
}

/* ============================================================
   معاينة إيقاع الخطة — يحسب فعلياً (لا تقريباً عشوائياً) كم يوماً سيحتاجه
   الطالب لإنهاء كل مصادره المختارة بمعدل الساعات اليومية التي اختارها،
   بإعادة استخدام نفس بيانات content.json التي يعتمدها buildScheduleTable
   نفسه — حتى لا يتضارب رقمان مختلفان لنفس الحساب في مكانين من الموقع.
   مخفية افتراضياً، تظهر فقط عند ضغط الطالب "إظهار التفاصيل" صراحة.
   ============================================================ */
function estimateTotalPlanMinutes(){
    const content = getContent();
    let totalMinutes = 0;
    const breakdown = [];
    function add(labelAr, labelEn, units, minutesPerUnit, approx){
        if(!units || !minutesPerUnit) return;
        const minutes = Math.round(units * minutesPerUnit);
        totalMinutes += minutes;
        breakdown.push({ labelAr, labelEn, minutes, approx: !!approx });
    }

    const skipVerbalEl = document.getElementById("skip_verbal_entirely");
    if(!(skipVerbalEl && skipVerbalEl.checked)){
        add("اللفظي (إيهاب)","Verbal (Ehab)", content.ehab.totalSections, content.ehab.minutesPerSection);
    }
    const foundRadio = document.querySelector('input[name="quant_found"]:checked');
    const found = foundRadio ? foundRadio.value : null;
    if(found === "moasser"){
        const f = content.moasserFoundation;
        // ملاحظة: لا يوفّر content.json وقتاً بالدقيقة لكل صفحة (المصدر
        // مبني على "صفحات/يوم" لا "دقائق")، فنقدّرها بمعدل معقول (5 د/صفحة)
        // — نُعلم الطالب بوضوح أن هذا الرقم تحديداً تقريبي في الواجهة
        add("تأسيس كمي (المعاصر)","Quant foundation (Al-Moaasir)", f.days * f.pagesPerDay, 5, true);
    }
    if(found === "einstein"){
        const e = content.einstein;
        const reviewOnlyEl = document.getElementById("einstein_review_only");
        const totalVideos = (reviewOnlyEl && reviewOnlyEl.checked) ? e.reviewVideos : e.totalVideos;
        add("تأسيس كمي (أينشتاين)","Quant foundation (Einstein)", totalVideos, e.minutesPerVideo);
    }
    if(document.getElementById("train_monsif")?.checked){
        add("تدريب (المنصف)","Training (Al-Monsif)", content.monsif.totalBanks, content.monsif.minutesPerBank);
    }
    if(document.getElementById("train_mufakkir_sec")?.checked){
        add("تدريب أقسام (المفكر)","Training sections (Al-Mufakkir)", content.mufakkirSections.total, content.mufakkirSections.minutesPerSection);
    }
    if(document.getElementById("train_mufakkir_rep")?.checked){
        add("متكرر (المفكر)","Repeated (Al-Mufakkir)", content.mufakkirRepeated.total / 10, content.mufakkirRepeated.minutesPer10Questions);
    }
    if(document.getElementById("train_moasser")?.checked){
        add("تدريب (المعاصر)","Training (Al-Moaasir)", content.moasserTraining.totalBanks, content.moasserTraining.minutesPerBank);
    }
    return { totalMinutes, breakdown };
}

function togglePacePreview(){
    const box = document.getElementById("pace-preview-box");
    const btn = document.getElementById("pace-preview-toggle-btn");
    const isOpen = box.classList.toggle("open");
    btn.innerHTML = isOpen
        ? `<i class="fa-solid fa-chevron-up"></i> ${labT("إخفاء التفاصيل","Hide details")}`
        : `<i class="fa-solid fa-chevron-down"></i> ${labT("إظهار التفاصيل","Show details")}`;
    if(isOpen) renderPacePreview();
}

function renderPacePreview(){
    const box = document.getElementById("pace-preview-box");
    if(!box || !box.classList.contains("open")) return; // لا داعي للحساب إن كانت مطويّة أصلاً

    const hours = parseInt(document.getElementById("plan-hours").value) || 0;
    const minutes = parseInt(document.getElementById("plan-minutes").value) || 0;
    const dailyMinutes = hours * 60 + minutes;
    const availableDays = parseInt(document.getElementById("plan-days").value) || 0;

    if(dailyMinutes <= 0){
        box.innerHTML = `<p class="pace-preview-note">${labT("حدّد وقتك اليومي أولاً لنعرض لك التقدير","Set your daily time first to see the estimate")}</p>`;
        return;
    }

    const { totalMinutes, breakdown } = estimateTotalPlanMinutes();
    if(totalMinutes === 0){
        box.innerHTML = `<p class="pace-preview-note">${labT("اختر مصدراً واحداً على الأقل من الخطوات السابقة لنعرض لك التقدير","Pick at least one source from earlier steps to see the estimate")}</p>`;
        return;
    }

    const neededDays = Math.max(1, Math.ceil(totalMinutes / dailyMinutes));
    const buffer = availableDays - neededDays;
    const hasApprox = breakdown.some(b => b.approx);

    let bufferHtml;
    if(availableDays <= 0){
        bufferHtml = "";
    } else if(buffer >= 0){
        bufferHtml = `<div class="pace-preview-stat good"><b>${buffer}</b><span>${labT("يوم احتياطي للظروف","buffer day(s) for emergencies")}</span></div>`;
    } else {
        bufferHtml = `<div class="pace-preview-stat warn"><b>${Math.abs(buffer)}-</b><span>${labT("يوم — وقتك اليومي الحالي غير كافٍ لإنهاء كل شيء بالمدة المختارة","day(s) short — your current daily time won't finish everything in the chosen duration")}</span></div>`;
    }

    box.innerHTML = `
        <div class="pace-preview-stats">
            <div class="pace-preview-stat"><b>${neededDays}</b><span>${labT("يوماً لإنهاء كل مصادرك بهذا المعدل","day(s) to finish everything at this pace")}</span></div>
            <div class="pace-preview-stat"><b>${breakdown.length}</b><span>${labT("مساراً دراسياً ستنجزه كاملاً","study track(s) you'll fully complete")}</span></div>
            ${bufferHtml}
        </div>
        <div class="pace-preview-breakdown">
            ${breakdown.map(b => `<div class="pace-preview-row"><span>${labT(b.labelAr, b.labelEn)}${b.approx ? " *" : ""}</span><b>${Math.round(b.minutes/60*10)/10} ${labT("ساعة","hr")}</b></div>`).join("")}
        </div>
        ${hasApprox ? `<p class="pace-preview-note">* ${labT("تقدير تقريبي (لا يوفّر المصدر وقتاً دقيقاً بالدقيقة)","approximate estimate (source doesn't provide exact per-minute timing)")}</p>` : ""}
    `;
}

/* ---------- ودجة العد التنازلي الصغيرة في الرأس ---------- */
function updateExamCountdownWidget(){
    const widget = document.getElementById("exam-countdown-widget");
    if(!widget) return;
    const examDateStr = localStorage.getItem("khuta_exam_date");
    if(!examDateStr){ widget.style.display = "none"; return; }
    const examDate = new Date(examDateStr); examDate.setHours(0,0,0,0);
    const today = khutaNow(); today.setHours(0,0,0,0);
    const daysLeft = Math.round((examDate - today) / 86400000);
    const valueEl = document.getElementById("exam-countdown-value");
    if(daysLeft < 0){ widget.style.display = "none"; return; }
    widget.style.display = "flex";
    if(daysLeft === 0){
        valueEl.textContent = currentLang==='ar' ? "اليوم! 🌟" : "Today! 🌟";
    } else {
        valueEl.textContent = currentLang==='ar' ? `${daysLeft} يوم متبقٍ` : `${daysLeft} days left`;
    }
    widget.title = currentLang==='ar' ? "الأيام المتبقية حتى اختبارك" : "Days remaining until your exam";
}

function setExamDateFromProfile(){
    const val = document.getElementById("prof-exam-date").value;
    if(!val) return;
    localStorage.setItem("khuta_exam_date", val);
    updateExamCountdownWidget();
    showToast(currentLang==='ar' ? "📅 تم تحديث تاريخ اختبارك" : "📅 Exam date updated");
}

/* ---------- تذكير العد التنازلي للاختبار ---------- */
/* ============================================================
   27) نظام تذكيرات الاختبار الذكي — رسائل مختلفة حسب التزامك الفعلي
   بجدولك، وليس رسالة ثابتة واحدة. يعتمد على khuta_missed_days_count
   (المتاح أصلاً) كمقياس واقعي لمدى التزامك.
   ============================================================ */
function checkExamReminder(){
    const examDateStr = localStorage.getItem("khuta_exam_date");
    if(!examDateStr || !localStorage.getItem("khuta_plan_days")) return;
    const examDate = new Date(examDateStr);
    const today = khutaNow();
    today.setHours(0,0,0,0);
    examDate.setHours(0,0,0,0);
    const daysLeft = Math.round((examDate - today) / 86400000);

    const shownKey = "khuta_exam_reminder_shown_" + khutaNow().toDateString();
    if(localStorage.getItem(shownKey)) return; // مرة واحدة فقط في اليوم
    if(daysLeft < 0 || daysLeft > 20) return;

    const missed = getMissedDaysCount();
    const ar = currentLang === "ar";

    if(daysLeft === 0){
        showExamReminderModal(ar?"🌟 اليوم يوم اختبارك!":"🌟 Today's the day!",
            ar?"بالتوفيق — أنت جاهز تماماً. ثق بنفسك وبكل الجهد الذي بذلته طوال هذه المدة.":"Good luck — you're fully ready. Trust yourself and everything you've put into this.");
    } else if(daysLeft === 20 || daysLeft === 15){
        showExamReminderModal(ar?`⏳ باقي ${daysLeft} يوماً`:`⏳ ${daysLeft} days left`,
            ar?"استمر بخطتك بثبات — كل يوم تُنجزه الآن يقرّبك أكثر من هدفك.":"Keep steady with your plan — every day you complete now brings you closer to your goal.");
    } else if(daysLeft === 10){
        if(missed <= 2){
            showExamReminderModal(ar?"💪 باقي 10 أيام — أنت على المسار الصحيح":"💪 10 days left — you're on track",
                ar?"التزامك بخطتك ممتاز حتى الآن. استمر بنفس الوتيرة ولا تتراخَ في الأيام الأخيرة.":"Your commitment so far is excellent. Keep the same pace and don't ease off in these final days.");
        } else {
            showExamReminderModal(ar?"⚠️ باقي 10 أيام — تأخرت عن خطتك":"⚠️ 10 days left — you've fallen behind",
                ar?`فاتتك ${missed} أيام من خطتك حتى الآن. أقترح ضغط جدولك المتبقي ليتناسب مع الوقت الحقيقي المتاح — هل تريد ذلك؟`:`You've missed ${missed} days of your plan so far. I suggest compressing your remaining schedule to fit the real time left — want me to do that?`,
                true);
        }
    } else if(daysLeft === 5){
        if(missed === 0){
            showExamReminderModal(ar?"🎉 باقي 5 أيام — أنجزت كل شيء!":"🎉 5 days left — you've done it all!",
                ar?"أتممت خطتك بالكامل. حان وقت مذاكرة التسريبات والمراجعة السريعة العامة بدل الدروس الجديدة.":"You've completed your full plan. Time for leaked-question practice and a fast general review instead of new material.");
        } else if(missed <= 4){
            showExamReminderModal(ar?"🔥 باقي 5 أيام — اضغط على نفسك الآن":"🔥 5 days left — push hard now",
                ar?`تبقّى القليل من خطتك (فاتتك ${missed} أيام). بإمكانك تعويضها في الأيام الأخيرة — هل تريد جدولاً مضغوطاً جداً لإنجاز الباقي بأسرع وقت؟`:`Just a little of your plan remains (${missed} missed days). You can still catch up — want a very compressed schedule to finish what's left as fast as possible?`,
                true);
        } else {
            showExamReminderModal(ar?"😟 باقي 5 أيام فقط — لم تلتزم بخطتك":"😟 Only 5 days left — you haven't kept up",
                ar?`فاتتك ${missed} يوماً من خطتك، وهذا على الأغلب سيؤثر على نتيجتك. لا يزال بإمكانك تحسين الموقف بجدول مضغوط جداً للأيام المتبقية — هل تريد ذلك؟`:`You've missed ${missed} days of your plan, which will likely affect your score. You can still improve things with a very compressed schedule for the remaining days — want that?`,
                true);
        }
    }
    localStorage.setItem(shownKey, "1");
}

function showExamReminderModal(title, message, offerIntensify){
    pushNotification(title, title, message, message, "fa-hourglass-half");
    const overlay = document.createElement("div");
    overlay.className = "overlay-screen";
    overlay.style.zIndex = "4800";
    overlay.innerHTML = `
        <div class="wizard-card" style="max-width:440px; text-align:center;">
            <h2 style="margin-bottom:12px;">${title}</h2>
            <p class="card-sub" style="margin-bottom:20px; line-height:1.9;">${escapeHtml(message)}</p>
            <div style="display:flex; flex-direction:column; gap:10px;">
                ${offerIntensify ? `<button type="button" class="btn" onclick="generateIntensifiedSchedule(); this.closest('.overlay-screen').remove();">${currentLang==='ar'?'نعم، اضغط جدولي':'Yes, compress my schedule'}</button>` : ""}
                <button type="button" class="btn ${offerIntensify?'btn-ghost':''}" onclick="this.closest('.overlay-screen').remove()">${offerIntensify ? (currentLang==='ar'?'لا، سأكمل بنفس الوتيرة':"No, I'll continue at my own pace") : (currentLang==='ar'?'متابعة':'Continue')}</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
}

/* ضغط الجدول: يعيد استخدام آلية "الأيام الفائتة" الموجودة أصلاً (التي
   تقلّل مقام حساب الكمية اليومية) بحيث يصبح المقام = الأيام الحقيقية
   المتبقية فقط حتى الاختبار، مهما كان طول الخطة الأصلي. */
function generateIntensifiedSchedule(){
    const examDateStr = localStorage.getItem("khuta_exam_date");
    const totalPlanDays = parseInt(localStorage.getItem("khuta_plan_days")) || 45;
    if(!examDateStr) return;
    const examDate = new Date(examDateStr); examDate.setHours(0,0,0,0);
    const today = khutaNow(); today.setHours(0,0,0,0);
    const daysLeft = Math.max(1, Math.round((examDate - today) / 86400000));
    const neededMissedValue = Math.max(0, totalPlanDays - daysLeft);
    localStorage.setItem("khuta_missed_days_count", neededMissedValue);
    buildScheduleTable();
    renderProgress();
    showToast(currentLang==='ar'
        ? `🧠 تم ضغط جدولك ليتناسب مع ${daysLeft} يوماً المتبقية فعلياً حتى اختبارك.`
        : `🧠 Your schedule was compressed to fit the ${daysLeft} real days remaining until your exam.`);
}

function setIntensity(days, el){
    document.querySelectorAll("#intensity-row .intensity-chip").forEach(c => c.classList.remove("selected"));
    el.classList.add("selected");
    const daysInput = document.getElementById("plan-days");
    if(days === "custom"){ daysInput.focus(); return; }
    daysInput.value = days;
    renderPacePreview();
}

function toggleSkipVerbalUI(){
    const skip = document.getElementById("skip_verbal_entirely").checked;
    document.getElementById("verbal-section-fields").style.display = skip ? "none" : "block";
}

function finalizeSetup(){
    const days = parseInt(document.getElementById("plan-days").value) || 45;
    const hours = parseInt(document.getElementById("plan-hours").value) || 0;
    const minutes = parseInt(document.getElementById("plan-minutes").value) || 0;

    localStorage.setItem("khuta_plan_days", days);
    localStorage.setItem("khuta_session_minutes", (hours * 60) + minutes);
    localStorage.setItem("khuta_autobreak_minutes", document.getElementById("auto-break-minutes").value || 10);
    localStorage.setItem("khuta_short_break_limit", document.getElementById("short-break-limit").value || 0);
    /* ⚠️ عطل حقيقي وقع فعلياً: ‎restoreSetupForm‎ تُنزّل ‎checked‎ عن كل
       أزرار الاختيار في المجموعة إن كانت قيمة config.found المحفوظة لا
       تطابق أياً من الخيارات الحالية حرفياً (r.checked = r.value ===
       config.found لكل عنصر) — فتنتهي المجموعة كلها بلا اختيار. ‎.value‎
       المباشر على ‎querySelector(…: checked)‎ حينها يرمي خطأً يوقف
       الدالّة **قبل** إغلاق ‎setup-overlay‎ أدناه، فيبقى المعالج مفتوحاً
       للأبد بصمت. والمستخدم يرى أزرار المعالج (بطاقات، خانات اختيار)
       تُعلَّم فعلاً عند اللمس/النقر — لأن ذلك تصرّفها الطبيعي كعناصر نموذج
       — لكن لا شيء "يُفتح" أبداً، لأنه لم يغادر المعالج قط. هذا ما بدا
       "لمسة تُحدِّد ولا تفتح" ولم يكن خللاً في اللمس إطلاقاً.
       الحلّ: قيمة احتياطية آمنة بدل الرمي، تطابق الخيار الافتراضي
       المُعلَّم ‎checked‎ في HTML. */
    const startRadio = document.querySelector('input[name="start_section"]:checked');
    localStorage.setItem("khuta_start_section", startRadio ? startRadio.value : "verbal");
    if(!localStorage.getItem("khuta_plan_start")){
        localStorage.setItem("khuta_plan_start", new Date().toISOString());
    }

    const foundRadio2 = document.querySelector('input[name="quant_found"]:checked');
    const found = foundRadio2 ? foundRadio2.value : "moasser";
    const einsteinReviewOnly = document.getElementById("einstein_review_only").checked;
    const skipVerbal = document.getElementById("skip_verbal_entirely").checked;
    const restDayVal = document.getElementById("rest-day-select").value;
    const customVerbal = readCustomSourceForm("cv");
    const customQuant = readCustomSourceForm("cq");
    const config = {
        found,
        einsteinReviewOnly,
        skipVerbal,
        restDay: restDayVal === "" ? null : parseInt(restDayVal),
        tMonsif: document.getElementById("train_monsif").checked,
        tMufSec: document.getElementById("train_mufakkir_sec").checked,
        tMufRep: document.getElementById("train_mufakkir_rep").checked,
        tMoasser: document.getElementById("train_moasser").checked,
        nightRev: document.getElementById("night_review").checked,
        customVerbal,
        customQuant,
    };
    localStorage.setItem("khuta_config", JSON.stringify(config));

    if(customVerbal && customVerbal.name) reportCustomSource("verbal", customVerbal);
    if(customQuant && customQuant.name) reportCustomSource("quant", customQuant);

    document.getElementById("setup-overlay").style.display = "none";
    buildScheduleTable();
    renderProgress();
    switchTab("dashboard");
    showToast(t("toast.planReady"));
    debouncedSync();
    setTimeout(startOnboardingTour, 700);
}

/* ============================================================
   6) التنقل بين الأقسام
   ============================================================ */
/* ============================================================
   قائمة الأقسام على الجوّال
   ------------------------------------------------------------
   وصف المالك: «على الهاتف القوائم الجديدة كلها لا تظهر». السبب: الشريط
   الجانبي مخفيّ تحت ٩٩٢ بكسل، وشريط الجوّال السفلي فيه أربعة أقسام ثابتة —
   فكل قسم أُضيف للشريط الجانبي وحده (الواجبات، السجلّ، المكتبة، القدرات،
   ملفاتي، المرشد) لا طريق إليه من الهاتف.
   ⚠️ فالقائمة تُبنى من الشريط الجانبي نفسه لحظة فتحها، بما هو ظاهر للمستخدم
   فعلاً (الوضع والدور والعضوية) — فأي قسم يُضاف لاحقاً يظهر هنا تلقائياً،
   ولا تتباعد القائمتان أبداً.
   ============================================================ */
function navItemVisible(el){
    if(el.classList.contains("mode-hidden") || el.classList.contains("disabled")) return false;
    for(let n = el; n && n !== document.body; n = n.parentElement){
        if(n.style && n.style.display === "none") return false;
        if(n.classList && n.classList.contains("mode-hidden")) return false;
    }
    return true;
}

function openNavSheet(){
    closeNavSheet();
    const current = (document.querySelector(".view-section.active") || {}).id || "";
    const items = [...document.querySelectorAll(".sidebar .nav-item[data-tab]")].filter(navItemVisible);
    const sheet = document.createElement("div");
    sheet.id = "nav-sheet";
    sheet.className = "nav-sheet";
    sheet.addEventListener("click", e => { if(e.target === sheet) closeNavSheet(); });
    const card = document.createElement("div");
    card.className = "nav-sheet-card";
    const head = document.createElement("div");
    head.className = "nav-sheet-head";
    head.innerHTML = `<b>${currentLang === "ar" ? "الأقسام" : "Sections"}</b>`;
    const close = document.createElement("button");
    close.type = "button"; close.className = "btn btn-ghost btn-sm";
    close.setAttribute("aria-label", currentLang === "ar" ? "إغلاق" : "Close");
    close.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    close.addEventListener("click", closeNavSheet);
    head.appendChild(close);
    const grid = document.createElement("div");
    grid.className = "nav-sheet-grid";
    items.forEach(el => {
        const tab = el.getAttribute("data-tab");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "nav-sheet-item" + (current === "view-" + tab ? " active" : "");
        const icon = el.querySelector("i");
        const label = el.querySelector("span[data-i18n], span");
        // النصّ والأيقونة منسوخان كنصّ وصنف — لا innerHTML من عنصر آخر
        const i = document.createElement("i");
        i.className = icon ? icon.className : "fa-solid fa-circle";
        const t = document.createElement("span");
        t.textContent = label ? label.textContent.trim() : tab;
        b.append(i, t);
        b.addEventListener("click", () => { closeNavSheet(); switchTab(tab); });
        grid.appendChild(b);
    });
    card.append(head, grid);
    sheet.appendChild(card);
    document.body.appendChild(sheet);
}

function closeNavSheet(){
    const s = document.getElementById("nav-sheet");
    if(s) s.remove();
}

/* ============================================================
   بطاقات قابلة للطيّ
   ------------------------------------------------------------
   قول المالك: «اجعلها فيها إمكانية طيّ، لأن تمتلئ الشاشة بشيء لا يحتاجه
   المستخدم». البطاقة المعلَّمة data-collapsible يصير عنوانها (h3) زرّاً يطويها،
   وتُطوى افتراضياً إلا إن حملت data-open. ويُحفظ اختيار كل مستخدم لكل بطاقة
   (في متصفّحه) — ما فتحه يبقى مفتوحاً في الزيارة التالية.
   ============================================================ */
const COLLAPSE_KEY = "khuta_collapsed_v1";
function collapsePrefs(){
    try{ return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || "{}") || {}; }catch(e){ return {}; }
}
function setCardCollapsed(card, collapsed){
    card.classList.toggle("is-collapsed", collapsed);
    const head = card.querySelector(":scope > h3");
    if(head) head.setAttribute("aria-expanded", collapsed ? "false" : "true");
}
function initCollapsibleCards(root){
    const prefs = collapsePrefs();
    (root || document).querySelectorAll(".card[data-collapsible]").forEach(card => {
        if(card.dataset.collapsibleReady) return;
        const head = card.querySelector(":scope > h3");
        if(!head) return;
        card.dataset.collapsibleReady = "1";
        head.classList.add("collapse-head");
        head.setAttribute("role", "button");
        head.setAttribute("tabindex", "0");
        const key = card.id || card.getAttribute("data-collapsible");
        const saved = key && Object.prototype.hasOwnProperty.call(prefs, key) ? prefs[key] : null;
        setCardCollapsed(card, saved !== null ? saved : !card.hasAttribute("data-open"));
        const toggle = () => {
            const now = !card.classList.contains("is-collapsed");
            setCardCollapsed(card, now);
            if(key){ const p = collapsePrefs(); p[key] = now; try{ localStorage.setItem(COLLAPSE_KEY, JSON.stringify(p)); }catch(e){} }
        };
        head.addEventListener("click", toggle);
        head.addEventListener("keydown", e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); toggle(); } });
    });
}
document.addEventListener("DOMContentLoaded", () => initCollapsibleCards());

function switchTab(tabId, element){
    document.querySelectorAll(".view-section").forEach(el => el.classList.remove("active"));
    document.getElementById("view-" + tabId).classList.add("active");
    document.querySelectorAll(".nav-item, .mobile-nav-item").forEach(el => el.classList.remove("active"));
    document.querySelectorAll(`[data-tab="${tabId}"]`).forEach(el => el.classList.add("active"));
    window.scrollTo({top:0, behavior:"smooth"});
    if(tabId === "community") initCommunityIfNeeded();
    if(tabId === "specialties") renderSpecialties();
    if(tabId === "profile"){ renderProfileStats(); renderMistakeBank(); if(typeof renderAliasBox === "function") renderAliasBox(); }
    if(tabId === "settings") renderSettings();
    if(tabId === "tutors") renderTutors();
    if((tabId === "schoolexams" || tabId === "schoolhw") && typeof setExamWorkKind === "function")
        setExamWorkKind(tabId === "schoolhw" ? "homework" : "exam");
    if(tabId === "schoolrecord" && typeof renderRecordTab === "function") renderRecordTab();
    if(tabId === "schoollib" && typeof renderLibraryTab === "function") renderLibraryTab();
    if(tabId === "schoolgat" && typeof renderGatTab === "function") renderGatTab();
    if(tabId === "schoolcounselor" && typeof renderCounselorTab === "function") renderCounselorTab();
    if(tabId === "schooladmin" && typeof renderSchoolMessages === "function") renderSchoolMessages();
    /* «ملفاتي» لطلاب خُطى كلّهم: على الجوّال تُحمَّل عند أول فتح (js/39) */
    if(tabId === "myfiles" && typeof khutaLoadGroup === "function"){
        khutaLoadGroup("myfiles").then(() => { if(typeof renderMyFilesTab === "function") renderMyFilesTab(); })
            .catch(e => console.error("[خُطى] تعذّر تحميل ملفاتي:", e));
    }
    /* ⚠️ يُعاد التطبيق بعد كل انتقال: بعض الأقسام تُعيد رسم محتواها هنا
       (renderProfileStats مثلاً)، فيعود ما أخفيناه للمعلّم لو طبّقناه مرة
       واحدة عند الدخول فقط. وهذا سبب عودة أشياء ظننّاها أُخفيت. */
    if(typeof applyStaffHome === "function"){
        try{ applyStaffHome(); }catch(e){ console.warn("[خُطى] تعذّر تطبيق واجهة المعلّم:", e); }
    }
    // بعض الأقسام تُعيد رسم محتواها هنا، فيعود ما أخفاه الوضع
    if(typeof applyMode === "function"){ try{ applyMode(); }catch(e){} }
    try{ sweepEmptyMediaBoxes(); }catch(e){ /* الكنس لا يجوز أن يُسقط الانتقال */ }
}

/* ============================================================
   كنس "المربّعات البيضاء" — العناصر التي تعرض إطاراً فارغاً
   ------------------------------------------------------------
   شكا المالك مراراً من مربّع أبيض بأيقونة مستند أسفل الصفحة. وقد ثبت أن
   هذا الشكل بالضبط هو ما يرسمه كروم لعنصر وسائط بلا مصدر صالح:
   ‎<img>‎ بلا src، أو ‎<embed>/<object>/<iframe>‎ بمصدر فارغ.

   فبدل مطاردة كل موضع على حدة، هذه كنسةٌ عامة: أي عنصر وسائط بلا مصدر
   يُخفى فوراً. ولا تمسّ عنصراً له مصدر حقيقي، ولا عنصراً مخفياً أصلاً.

   ⚠️ وهي علاج للعَرَض لا للسبب: لو ظهر المربّع مرة أخرى بعدها فمصدره
   ليس عنصر وسائط، وعندها تُعرَف هويته بسطر واحد في وحدة تحكّم المتصفح:
       khutaWhatIsAtBottom()
   ============================================================ */
function khutaHideBrokenBox(el, why){
    if(el.hidden) return;
    el.hidden = true;
    console.warn("[خُطى] عنصر وسائط أُخفي (" + why + "):", el);
}

/* ============================================================
   إخفاء درج Netlify المحجوب — سبب «المربّع الأبيض» الحقيقي
   ------------------------------------------------------------
   Netlify يحقن في *روابط المعاينة وحدها* أداة تعاون (Netlify Drawer) هي
   إطار iframe يعرض ‎https://app.netlify.com‎. وسياسة CSP في netlify.toml
   عندنا ‎default-src 'self'‎ بلا ‎frame-src‎ — فتُحجب الأداة، والإطار
   المحجوب يرسمه المتصفّح مستطيلاً أبيض فارغاً بأيقونة مستند مكسور.

   وهذا يفسّر كل علامة وصفها المالك:
     • أسفل الوسط بعرض 780 وارتفاع 48 — مقاس الدرج (قياس فعلي).
     • لا يظهر على ‎khutaa.netlify.app‎ إطلاقاً — Netlify لا يحقنه في
       الإنتاج، بل في المعاينات فقط. وهذه كانت أقوى علامة وأهملتُها.
     • يظهر في Brave وEdge معاً — العلّة في CSP لا في المتصفّح.
     • لا يظهر في الآيباد ولا الجوّال — الدرج لسطح المكتب.
     • يظهر بعد الدخول لا في شاشة التحميل — شفرة الدرج تُحقن بعد الرسم.

   ⚠️ ولا نُوسّع CSP لتسمح بـapp.netlify.com: لو سُمح له لظهر شريط تعاون
   من Netlify أمام إدارة المدرسة — وهو أسوأ من مربّع أبيض. فنُخفيه.
   ⚠️ والعلاج الجذري في إعدادات Netlify (إيقاف Netlify Drawer)، وهذه
   الدالّة شبكة أمان لا بديل عنه. وهي لا تلمس شيئاً من محتوى الموقع:
   شرطها أن يكون مصدر الإطار على app.netlify.com.
   ============================================================ */
function khutaHideBlockedNetlifyDrawer(){
    document.querySelectorAll('iframe[src*="app.netlify.com"]').forEach(fr => {
        /* نخفي الحاوية المثبَّتة لا الإطار وحده: المستطيل الأبيض يرسمه
           الـdiv المثبَّت الذي يحويه، فإخفاء الإطار يترك الحاوية. */
        let el = fr;
        for(let hops = 0; el && hops < 4; hops++){
            if(getComputedStyle(el).position === "fixed"){
                el.style.display = "none";
                console.warn("[خُطى] أُخفي درج Netlify المحجوب بـCSP (مربّع أبيض):", el);
                return;
            }
            el = el.parentElement;
        }
        fr.style.display = "none";
    });
}

function sweepEmptyMediaBoxes(root){
    const scope = root || document;
    try{ khutaHideBlockedNetlifyDrawer(); }catch(e){ /* لا يجوز أن يُسقط الكنس */ }
    scope.querySelectorAll("img, embed, object, iframe, video, audio").forEach(el => {
        if(el.hidden || el.style.display === "none") return;
        if(el.hasAttribute("data-exam-img")) return;    // ينتظر رابطاً موقَّعاً
        if(el.tagName === "IFRAME" && el.name) return;  // إطار الإرسال المخفي

        const src = el.getAttribute("src") || el.getAttribute("data") || "";
        if(!src.trim()){ khutaHideBrokenBox(el, "بلا مصدر"); return; }

        /* ⚠️ ووجودُ مصدرٍ لا يعني أنّ الصورة وصلت. كانت الكنسة السابقة
           تتحقّق من فراغ src وحده، فتمرّ الصورة التي لها رابط لكنّه يفشل —
           وهي بالضبط الحالة التي يرسم لها كروم أيقونة الورقة المكسورة التي
           يشكو منها المالك. ومصدر الفشل قد لا يكون الموقع إطلاقاً: متصفّح
           Brave يحجب صور حسابات Google افتراضياً، فتفشل صورة الحساب على
           الكمبيوتر وتنجح على الجوّال — وهو ما يطابق وصفه تماماً. */
        if(el.tagName === "IMG"){
            if(el.complete && el.naturalWidth === 0){
                khutaHideBrokenBox(el, "مصدره لم يُحمَّل");
            }else if(!el.complete && !el.dataset.khutaWatched){
                el.dataset.khutaWatched = "1";
                el.addEventListener("error", () => khutaHideBrokenBox(el, "فشل تحميل المصدر"), { once:true });
            }
        }
    });
}

/* ⚠️ والكنسة مرّةً بعد الإقلاع لا تكفي: المالك لاحظ أنّ المربّع «لا يظهر
   في صفحة التحميل ولا شاشة الدخول، ويظهر فقط عند الدخول للموقع» — أي بعد
   أن تُرسم الواجهة ببيانات الحساب، وقد يكون ذلك بعد الكنسة بثوانٍ. فنُراقب
   ما يُضاف لاحقاً بدل انتظار تبديل تبويب. */
function khutaWatchForBrokenBoxes(){
    if(window.__khutaMediaObserver || typeof MutationObserver !== "function") return;
    let pending = null;
    window.__khutaMediaObserver = new MutationObserver(() => {
        clearTimeout(pending);   // تجميع الدفعات: الرسم يضيف عشرات العقد
        pending = setTimeout(() => { try{ sweepEmptyMediaBoxes(); }catch(e){} }, 250);
    });
    window.__khutaMediaObserver.observe(document.body, { childList:true, subtree:true });
}

/* ============================================================
   جسر اللمس ← نقرة — لعناصر القائمة المخصّصة على سبورة لمس حقيقية
   ------------------------------------------------------------
   المالك وصف عطلاً على سبورة BenQ فعلية: العناصر الأصلية تعمل باللمس
   تماماً — زرّ "المتابعة كضيف" وزرّ الإشعارات كلاهما ‎<button>‎ حقيقي
   ويفتحان. لكن عناصر القائمة (‎<div role="button" onclick=…>‎) تُميَّز
   عند اللمس (نفس تأثير :hover/:active) ولا تُفتح أبداً.

   ⚠️ وهذا ليس ما أصلحه user-select: تلك كانت لمشكلة "يُحدَّد نصّاً بدل
   أن يُنقر"، وهذه مختلفة — الدليل أنّها بقيت بعد ذلك الإصلاح. الفرق بين
   ما يعمل وما لا يعمل هو نوع العنصر نفسه: أصلي مقابل مخصَّص. والتفسير
   الأرجح: طبقة اللمس في هذا اللوح لا تولّد حدث click حقيقياً إلا على
   عناصر النموذج الأصلية (button, a…) — وrole="button" يخاطب قارئ
   الشاشة فقط، ولا يغيّر شيئاً في توليد المتصفّح لحدث النقرة من اللمسة.

   فالحلّ: نستولي على touchend بأنفسنا، ونُطلق click() برمجياً على أي
   عنصر onclick ليس عنصر نموذج أصلياً أصلاً (فتلك تعمل ولا نمسّها) —
   بشرط أن تكون اللمسة ضغطاً لا سحباً (حركة أقل من 10px)، ومنع السلوك
   الافتراضي بعدها كي لا تتكرّر النقرة إن كانت الآلية الأصلية تعمل جزئياً
   على جهاز آخر. ولا صلة له بمسارات النقر بالفأرة إطلاقاً — لا تُلمس. */
(function initTouchClickBridge(){
    const NATIVE_TAGS = new Set(["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA", "LABEL"]);
    let startX = 0, startY = 0, startEl = null;

    document.addEventListener("touchstart", (e) => {
        if(e.touches.length !== 1){ startEl = null; return; }
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startEl = e.target && e.target.closest ? e.target.closest("[onclick]") : null;
    }, { passive:true });

    document.addEventListener("touchend", (e) => {
        const el = startEl;
        startEl = null;
        if(!el || NATIVE_TAGS.has(el.tagName)) return; // عنصر أصلي — يعمل أصلاً، لا نتدخّل
        if(!document.contains(el)) return;             // تغيّرت الصفحة قبل رفع الإصبع
        const t = e.changedTouches && e.changedTouches[0];
        if(!t) return;
        const moved = Math.hypot(t.clientX - startX, t.clientY - startY);
        if(moved > 10) return; // سحب لا ضغط — على الأرجح تمرير
        e.preventDefault();
        el.click();
    }, { passive:false });
})();

/** أداة تشخيص: تقول ما هو العنصر الموجود أسفل منتصف الشاشة، مهما كان. */
function khutaWhatIsAtBottom(){
    const x = Math.round(innerWidth / 2);
    const out = [];
    for(let y = innerHeight - 6; y > innerHeight - 90; y -= 8){
        document.elementsFromPoint(x, y).slice(0, 3).forEach(el => {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            out.push(`${el.tagName}#${el.id || "-"}.${String(el.className || "-").slice(0, 40)}` +
                     ` | ${cs.backgroundColor} | ${cs.position} | w=${Math.round(r.width)} h=${Math.round(r.height)}`);
        });
    }
    const uniq = [...new Set(out)];
    console.log("%c[خُطى] ما أسفل منتصف الشاشة:", "font-weight:bold");
    uniq.forEach(l => console.log("  " + l));
    return uniq;
}

/* ============================================================
   لوحة التشخيص المرئية — ‎?diag=1‎ على روابط المعاينة
   ------------------------------------------------------------
   ⚠️ لماذا لوحة على الصفحة بدل وحدة التحكّم؟ لأن وحدة التحكّم فشلت مرّتين
   مع المالك: كروم يرفض لصق أي شفرة حتى يُكتب "allow pasting" أولاً، وهي
   رسالة تبدو تحذيراً أمنياً فيتوقّف عندها أي عاقل. فالنتيجة تُرسَم هنا
   بخطّ كبير يُصوَّر بالكاميرا — لا كتابة ولا لصق ولا أدوات مطوّرين.

   ⚠️ ومحصورة بروابط المعاينة كوضع العرض: لا تظهر على العنوان الحقيقي
   مهما أُضيف للرابط.
   ============================================================ */
function khutaDiagPanel(){
    const esc = (s) => String(s).replace(/[&<>]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;" }[c]));
    const cs  = (el) => getComputedStyle(el);
    const rootCS = cs(document.documentElement), bodyCS = cs(document.body);

    const lines = [];
    lines.push(["الشاشة", innerWidth + "×" + innerHeight + "  ·  كثافة " + (devicePixelRatio || 1)]);
    lines.push(["شريط تمرير html", rootCS.scrollbarColor || "(غير مضبوط)"]);
    lines.push(["شريط تمرير body", bodyCS.scrollbarColor || "(غير مضبوط)"]);
    lines.push(["خلفية html", rootCS.backgroundColor]);
    lines.push(["أصناف body", document.body.className || "(بلا)"]);

    /* شريط تمرير الصفحة: أفقي أم رأسي أم لا شيء؟ */
    const de = document.documentElement;
    lines.push(["تمرير الصفحة",
        "رأسي: " + (de.scrollHeight > de.clientHeight ? "نعم" : "لا") +
        "  ·  أفقي: " + (de.scrollWidth > de.clientWidth ? "نعم" : "لا") +
        "  ·  فرق العرض: " + (innerWidth - de.clientWidth) + "px"]);

    /* صور فشل تحميلها — المشتبه به الثاني */
    /* ⚠️ ويُستثنى المخفيّ فعلاً: avatar-img يولد بـ‎src=""‎ و‎display:none‎،
       فبلا هذا الاستثناء يظهر في التقرير كـ«صورة مكسورة» وهو غير مرئي
       إطلاقاً — بلاغٌ كاذب يُرسل المالك والقارئ في طريق خاطئ. */
    const broken = [...document.querySelectorAll("img")]
        .filter(i => !i.hidden && cs(i).display !== "none" && cs(i).visibility !== "hidden"
                     && i.complete && i.naturalWidth === 0)
        .map(i => (i.id || i.className || "img") + " ← " + ((i.getAttribute("src") || "(بلا مصدر)").slice(0, 60)));
    lines.push(["صور مكسورة ظاهرة", broken.length ? broken.join(" / ") : "لا شيء ✅"]);

    /* ما الذي يشغل أسفل منتصف الشاشة فعلاً */
    const atBottom = (typeof khutaWhatIsAtBottom === "function") ? khutaWhatIsAtBottom() : [];

    const box = document.createElement("div");
    box.id = "khuta-diag-panel";
    box.style.cssText =
        "position:fixed; inset:12px; z-index:2147483647; overflow:auto;" +
        "background:#0B1020; color:#F3EFE6; border:3px solid #E8C77E; border-radius:14px;" +
        "padding:16px; font-family:monospace; font-size:15px; line-height:1.75; direction:rtl; text-align:right;";
    box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">' +
        '<b style="font-size:19px;color:#E8C77E;">تشخيص المربّع الأبيض</b>' +
        '<button type="button" style="background:#CD4256;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:15px;cursor:pointer;"' +
        ' onclick="document.getElementById(\'khuta-diag-panel\').remove()">إغلاق</button></div>' +
        lines.map(([k, v]) =>
            '<div style="margin-bottom:7px;"><span style="color:#E8C77E;">' + esc(k) + ':</span> ' + esc(v) + '</div>').join("") +
        '<div style="margin-top:12px;color:#E8C77E;">أسفل منتصف الشاشة:</div>' +
        (atBottom.length
            ? atBottom.map(l => '<div style="margin-right:10px;font-size:13px;">• ' + esc(l) + '</div>').join("")
            : '<div style="margin-right:10px;">لا عنصر — أي أنّ ما تراه ليس من محتوى الصفحة (شريط تمرير أو واجهة متصفّح)</div>');
    document.body.appendChild(box);
}

/* ⚠️ الشرط يُفحَص داخل معالج load لا عند تحليل هذا الملف: دالّة
   isNetlifyPreviewHost تعيش في js/15-demo.js الذي يُحمَّل بعد هذا الملف،
   ففحصها هنا مباشرةً يجدها "غير معرَّفة" دائماً فلا تظهر اللوحة أبداً.
   (وقع هذا فعلاً في أول تشغيل.) */
window.addEventListener("load", () => setTimeout(() => {
    try{
        if(new URLSearchParams(location.search).get("diag") !== "1") return;
        if(typeof isNetlifyPreviewHost !== "function" || !isNetlifyPreviewHost()) return;
        khutaDiagPanel();
    }catch(e){ /* التشخيص لا يجوز أن يكسر الإقلاع */ }
}, 2500));

function setAccent(accent){
    document.body.classList.remove("accent-green", "accent-purple", "accent-blue", "accent-rose", "accent-teal2", "accent-amber", "accent-indigo");
    if(accent) document.body.classList.add(accent);
    localStorage.setItem("khuta_accent", accent);
    document.querySelectorAll(".theme-swatch").forEach(sw => {
        const active = sw.dataset.accent === accent;
        sw.classList.toggle("active", active);
        sw.querySelector("i").style.display = active ? "block" : "none";
    });
}

function setFontSize(size){
    document.documentElement.classList.remove("fontsize-small", "fontsize-medium", "fontsize-large");
    if(size !== "medium") document.documentElement.classList.add("fontsize-" + size);
    localStorage.setItem("khuta_fontsize", size);
    ["small","medium","large"].forEach(s => {
        const btn = document.getElementById("fontsize-" + s + "-btn");
        if(btn) btn.classList.toggle("active", s === size);
    });
}

function toggleSidebar(){
    const container = document.getElementById("app-container");
    // فئة انتقالية مؤقتة: أثناءها تبقى القائمة داخل تدفّق الشبكة (وليست عائمة
    // مثبَّتة) كي يُحرَّك عرضها بسلاسة من/إلى الصفر، وبعد انتهاء الحركة تعود
    // قواعد "العائمة عند الطي" للعمل كالمعتاد. لا نلمس grid-template-columns
    // بأي انتقال إطلاقاً (درس الحوادث السابقة الموثَّقة).
    container.classList.add("sidebar-animating");
    clearTimeout(window.__khutaSidebarAnimT);
    window.__khutaSidebarAnimT = setTimeout(() => container.classList.remove("sidebar-animating"), 460);
    const collapsed = container.classList.toggle("sidebar-collapsed");
    localStorage.setItem("khuta_sidebar_collapsed", collapsed ? "1" : "0");
}

function applyThemeChrome(isDark){
    // لون شريط حالة المتصفح (theme-color) + خلفية عنصر html نفسه — كانا
    // ثابتين على الذهبي/الأبيض فيظهران كحواف فاتحة غريبة حول الصفحة على الهاتف
    const meta = document.getElementById("meta-theme-color");
    if(meta) meta.setAttribute("content", isDark ? "#0A0920" : "#F2EDE3");
    document.documentElement.style.background = isDark ? "#0A0920" : "#F2EDE3";

    /* ⚠️ وشريط التمرير كذلك — وهذا هو «المربّع الأبيض» الذي طارده المالك
       طويلاً. في styles.css قاعدة ‎*{ scrollbar-color: var(--border) var(--bg-alt) }‎
       وهي تنطبق على html أيضاً، لكن html يقرأ القيم الفاتحة لأن ‎.dark-mode‎
       على body لا على html. وشريط تمرير الصفحة يُرسم من الجذر، فيخرج بلون
       الورق ‎#E8E1D2‎ فوق صفحة داكنة. (قياس: html أعطى rgb(232,225,210)
       بينما body أعطى rgb(13,20,36).)

       ولماذا الكمبيوتر وحده؟ لأن تنسيق الأشرطة كلّه داخل
       ‎@media (min-width:993px)‎، والجوّال يستعمل أشرطة عائمة تختفي وحدها.

       ⚠️ ولا يُصلحه ‎body.dark-mode ::-webkit-scrollbar-track‎ الموجود في
       styles.css: حين تُضبط ‎scrollbar-color‎ القياسية يتجاهل كروم الحديث
       أشباه العناصر ‎::-webkit-scrollbar-*‎ بالكامل، فتلك القاعدة شفرة ميتة.
       ولا يُصلحه CSS من body أصلاً — الجذر لا يرث من ابنه. */
    document.documentElement.style.scrollbarColor = isDark ? "#293552 #0D1424" : "#DDD4C0 #E8E1D2";
}

function toggleTheme(){
    document.body.classList.toggle("dark-mode");
    const isDark = document.body.classList.contains("dark-mode");
    localStorage.setItem("khuta_theme", isDark ? "dark" : "light");
    applyThemeChrome(isDark);
    renderThemeModeButtons(); // زر الرأس وأزرار الإعدادات يعبّران عن نفس الحالة
}

/* ============================================================
   6) قسم الإعدادات
   ------------------------------------------------------------
   تفضيلات الطالب كانت موزّعة داخل "الملف الشخصي" بين بطاقات لا تجمعها فكرة
   واحدة (لون، لغة، حساب، خصوصية) — نُقلت كلها هنا مجمّعة حسب الغرض، مع
   إضافات يتوقّعها الطالب في أي موقع مذاكرة: الوضع الليلي كخيار صريح، تثبيت
   التطبيق، حالة الاتصال، نسخة النظام، ونسخة احتياطية من بياناته.
   ============================================================ */

/* نسخة النظام المعروضة في الإعدادات، وتُكتب داخل ملف النسخة الاحتياطية.
   ⚠️ قاعدة المالك المُلزِمة (٢٦ سبتمبر): «كل تحديث جديد يجب تغيير رقم
   الإصدار». بقي الرقم 1.4.0 من ١٣ أغسطس حتى ٢٦ سبتمبر رغم عشرات
   التحديثات — لم يرفعه أحد. الآن:
     • كل دفعة للرابط الثابت تغيّر الموقع ترفعه: إصلاح ← الرقم الأخير
       (2.0.0 → 2.0.1)، ميزة ← الأوسط (2.0.1 → 2.1.0)، إصدار كبير ← الأول.
     • وأداة tools/تدقيق-الدمج.js تفشل إن تغيّر الموقع ولم يرتفع الرقم
       (مقارنةً بآخر حفظ، وبالموقع الأساسي main)، أو لم يتغيّر CACHE_NAME
       في sw.js — وإلا بقي العائدون على نسخة مخزّنة قديمة. */
const APP_VERSION = "2.1.3";

/* ---------- المظهر ---------- */
function setThemeMode(mode){
    const isDark = mode === "dark";
    document.body.classList.toggle("dark-mode", isDark);
    localStorage.setItem("khuta_theme", isDark ? "dark" : "light");
    applyThemeChrome(isDark);
    renderThemeModeButtons();
}

function renderThemeModeButtons(){
    const isDark = document.body.classList.contains("dark-mode");
    const light = document.getElementById("settings-mode-light-btn");
    const dark = document.getElementById("settings-mode-dark-btn");
    if(light) light.classList.toggle("active", !isDark);
    if(dark) dark.classList.toggle("active", isDark);
}

/* ---------- التثبيت كتطبيق (PWA) ---------- */

// ⚠️ المتصفح يطلق beforeinstallprompt مرة واحدة فقط وفي لحظة يختارها هو. إن لم
// نلتقطه ونحتفظ به، ضاعت إمكانية فتح نافذة التثبيت الأصلية نهائياً حتى إعادة
// تحميل الصفحة — لذلك يُسجَّل المستمع هنا عند أعلى مستوى للملف وليس داخل
// window.onload (الذي يعمل متأخراً بعد اكتمال كل الموارد).
let deferredInstallPrompt = null;
const INSTALL_ANNOUNCED_KEY = "khuta_install_announced";

window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // نمنع شريط المتصفح التلقائي، ونعرض دعوتنا في وقتنا نحن
    deferredInstallPrompt = e;
    renderInstallState();
});

window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    localStorage.setItem(INSTALL_ANNOUNCED_KEY, "1"); // لا معنى لدعوة التثبيت بعد التثبيت
    hideInstallBanner();
    renderInstallState();
    showToast(labT("تم تثبيت خُطى على جهازك 🎉","Khuta is now installed on your device 🎉"));
});

// التطبيق مفتوح فعلاً كتطبيق مثبَّت (وليس في تبويب متصفح عادي)
function isRunningAsInstalledApp(){
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
        || window.navigator.standalone === true; // صيغة iOS القديمة
}

// iOS لا يدعم beforeinstallprompt إطلاقاً في أي متصفح عليه (كلها تستخدم محرّك
// Safari نفسه) — التثبيت هناك يدوي بالكامل عبر "إضافة إلى الشاشة الرئيسية"
function isIosDevice(){
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPadOS الحديث
}

function renderInstallState(){
    const btn = document.getElementById("settings-install-btn");
    const hint = document.getElementById("settings-install-hint");
    if(!btn || !hint) return;

    if(isRunningAsInstalledApp()){
        btn.style.display = "none";
        hint.textContent = labT("✅ أنت تستخدم خُطى كتطبيق مثبَّت على جهازك بالفعل.",
                                "✅ You're already using Khuta as an installed app.");
        return;
    }
    if(deferredInstallPrompt){
        btn.style.display = "";
        hint.textContent = labT("لا يستهلك مساحة تُذكر، وتقدر تحذفه في أي وقت كأي تطبيق.",
                                "It takes almost no space, and you can remove it any time like any app.");
        return;
    }
    // لا نافذة تثبيت متاحة: iOS (لا يدعمها) أو متصفح لم يُطلق الحدث بعد
    btn.style.display = "none";
    hint.textContent = isIosDevice()
        ? labT("على الآيفون/الآيباد: افتح خُطى في Safari، ثم زر المشاركة ⬆️ → «إضافة إلى الشاشة الرئيسية».",
               "On iPhone/iPad: open Khuta in Safari, then Share ⬆️ → \"Add to Home Screen\".")
        : labT("متصفحك لم يُتِح التثبيت بعد. جرّب فتح خُطى في Chrome أو Edge، وتصفّح الموقع دقيقة ثم عد هنا.",
               "Your browser hasn't offered installation yet. Try Chrome or Edge, browse for a minute, then come back.");
}

async function installKhutaApp(){
    if(!deferredInstallPrompt){ renderInstallState(); return; }
    const promptEvent = deferredInstallPrompt;
    // الحدث صالح لاستعمال واحد فقط — نُسقطه فوراً كي لا يُستدعى prompt() مرتين
    deferredInstallPrompt = null;
    try{
        promptEvent.prompt();
        await promptEvent.userChoice; // ننتظر قرار الطالب لتحديث الحالة بدقة
    }catch(e){
        console.error("[خُطى] تعذّر فتح نافذة التثبيت:", e);
    }
    renderInstallState();
}

/* ---------- إعلان التثبيت لمرة واحدة فقط (لكل الطلاب) ---------- */

// يظهر مرة واحدة لكل متصفح ولا يعود أبداً بعد إغلاقه أو استخدامه. لا يعتمد على
// beforeinstallprompt عمداً كي يصل لطلاب iOS أيضاً (لا يُطلَق الحدث عندهم إطلاقاً).
/* ⚠️ هذا هو "المربّع الأبيض" الذي شكا منه المالك مراراً.
   ------------------------------------------------------------
   بحثتُ عنه طويلاً في أقسام المدرسة وهو ليس منها: إنه إعلان تثبيت التطبيق،
   وهو العنصر الوحيد في كل ملف التنسيق المثبَّت أسفل الشاشة في وسطها
   (‎position:fixed; left:50%; bottom:26px‎). والأيقونة التي بدت "مستنداً"
   هي fa-mobile-screen-button — رسمُ جوّال يقرأه النظر مستنداً بهذا الحجم.

   وثلاثة أشياء كانت خاطئة فيه:
   ١) يظهر لطالب المدرسة وللمعلّم على سبورة الفصل — والسبورة جهاز مشترك
      لا يُثبَّت عليه تطبيق، فالإعلان بلا معنى هناك ويغطّي آخر البطاقات.
   ٢) يبقى معلّقاً إلى الأبد حتى يُغلقه أحد. ومن لا يعرف ما هو لا يغلقه —
      فيبقى مربّعاً غامضاً في أسفل الشاشة كل يوم.
   ٣) لا شيء يضمن لونه لو تعطّل تحميل التنسيق أو بقيت نسخة قديمة منه في
      ذاكرة المتصفح — عندها يسقط ‎--surface-raised‎ إلى قيمة الجذر البيضاء
      فيصير مربّعاً أبيض في وضع داكن. (عولج في styles.css أيضاً.) */
function maybeAnnounceInstallOnce(){
    if(localStorage.getItem(INSTALL_ANNOUNCED_KEY) === "1") return;
    if(isRunningAsInstalledApp()){
        localStorage.setItem(INSTALL_ANNOUNCED_KEY, "1"); // مثبَّت أصلاً — لا داعي لإخباره
        return;
    }
    // نؤخّرها كي لا تزاحم شاشة التحميل ولا ترحيب أول زيارة
    setTimeout(() => {
        const bar = document.getElementById("install-banner");
        if(!bar || localStorage.getItem(INSTALL_ANNOUNCED_KEY) === "1") return;

        // حساب مدرسي؟ لا إعلان إطلاقاً — ونعلّمه مقروءاً فلا يعود
        if(typeof schoolCtx !== "undefined" && schoolCtx){
            localStorage.setItem(INSTALL_ANNOUNCED_KEY, "1");
            return;
        }

        bar.style.display = "flex";
        requestAnimationFrame(() => bar.classList.add("show"));

        // ينصرف وحده بعد اثنتي عشرة ثانية — رأى الطالب الرسالة، ولا يبقى
        // مربّعٌ غامض في أسفل شاشته لأنه لم يعرف أن عليه إغلاقه
        clearTimeout(window.__khutaInstallAutoHide);
        window.__khutaInstallAutoHide = setTimeout(dismissInstallBanner, 12000);
    }, 4000);
}

function hideInstallBanner(){
    const bar = document.getElementById("install-banner");
    if(!bar) return;
    bar.classList.remove("show");
    setTimeout(() => { bar.style.display = "none"; }, 320);
}

// الإغلاق والاستخدام كلاهما يُعلَّم كـ"شوهد" — الوعد للطالب أنها لمرة واحدة
function dismissInstallBanner(){
    localStorage.setItem(INSTALL_ANNOUNCED_KEY, "1");
    hideInstallBanner();
}

function openInstallFromBanner(){
    dismissInstallBanner();
    switchTab("settings");
    setTimeout(() => {
        const box = document.getElementById("settings-install-box");
        if(box) box.scrollIntoView({ behavior:"smooth", block:"center" });
    }, 350);
}

/* ---------- حالة الاتصال ---------- */
function renderConnectionStatus(){
    const online = navigator.onLine;

    const pill = document.getElementById("settings-conn-status");
    if(pill){
        pill.textContent = online ? labT("متصل","Online") : labT("غير متصل","Offline");
        pill.classList.toggle("is-offline", !online);
    }
    const bar = document.getElementById("offline-bar");
    if(bar) bar.style.display = online ? "none" : "flex";
}

window.addEventListener("online",  renderConnectionStatus);
window.addEventListener("offline", renderConnectionStatus);

/* ---------- النسخة الاحتياطية ---------- */

// ⚠️ مفاتيح مستثناة عمداً من النسخ والاستعادة: هي رابط هذا المتصفح بحساب
// بعينه، لا "تقدّم مذاكرة". استعادتها على جهاز آخر تجعل واجهة الموقع تظن أن
// المستخدم هو صاحب النسخة بينما جلسة Supabase الحقيقية لشخص آخر — تعارض
// مربك بلا فائدة. (رموز الدخول الفعلية ليست بهذه البادئة أصلاً فلا تُصدَّر.)
const BACKUP_EXCLUDED_KEYS = ["khuta_session", "khuta_last_sync"];

function collectBackupData(){
    const data = {};
    for(let i = 0; i < localStorage.length; i++){
        const k = localStorage.key(i);
        if(!k || !k.startsWith("khuta_")) continue;
        if(BACKUP_EXCLUDED_KEYS.includes(k)) continue;
        data[k] = localStorage.getItem(k);
    }
    return data;
}

function exportKhutaBackup(){
    const data = collectBackupData();
    const payload = {
        app: "khuta",
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        data,
    };
    let url;
    try{
        const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
        url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `khuta-backup-${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }catch(e){
        console.error("[خُطى] تعذّر إنشاء النسخة الاحتياطية:", e);
        showToast(labT("تعذّر إنشاء النسخة الاحتياطية على هذا المتصفح","Couldn't create the backup in this browser"));
        return;
    }finally{
        if(url) setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
    showToast(labT(`تم تنزيل نسخة احتياطية (${Object.keys(data).length} عنصراً) 💾`,
                   `Backup downloaded (${Object.keys(data).length} items) 💾`));
}

function importKhutaBackup(event){
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = ""; // كي يعمل اختيار الملف نفسه مرة أخرى لو احتاج الطالب
    if(!file) return;

    const reader = new FileReader();
    reader.onerror = () => showToast(labT("تعذّرت قراءة الملف","Couldn't read the file"));
    reader.onload = () => {
        let payload;
        try{ payload = JSON.parse(reader.result); }
        catch(e){ showToast(labT("الملف غير صالح — تأكد أنه ملف النسخة الاحتياطية نفسه","Invalid file — make sure it's the backup file")); return; }

        if(!payload || payload.app !== "khuta" || !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)){
            showToast(labT("هذا ليس ملف نسخة احتياطية من خُطى","This isn't a Khuta backup file"));
            return;
        }

        // لا نثق بمحتوى الملف: نقبل فقط مفاتيح خُطى النصية، ونتجاهل أي شيء آخر
        // قد يكون مدسوساً فيه (مفاتيح خارج نطاقنا، أو قيماً غير نصية)
        const entries = Object.entries(payload.data).filter(([k, v]) =>
            typeof k === "string" && k.startsWith("khuta_") &&
            !BACKUP_EXCLUDED_KEYS.includes(k) && typeof v === "string"
        );
        if(entries.length === 0){
            showToast(labT("الملف لا يحتوي بيانات خُطى صالحة","The file has no valid Khuta data"));
            return;
        }

        const when = payload.exportedAt ? new Date(payload.exportedAt).toLocaleDateString(khutaLocale()) : "—";
        const ok = confirm(labT(
            `استعادة نسخة بتاريخ ${when} (${entries.length} عنصراً).\n\nسيستبدل هذا تقدّمك الحالي على هذا الجهاز. متأكد؟`,
            `Restore backup from ${when} (${entries.length} items).\n\nThis replaces your current progress on this device. Continue?`
        ));
        if(!ok) return;

        try{
            // نمسح مفاتيح خُطى الحالية أولاً (عدا المستثناة) كي لا تبقى بقايا خطة
            // قديمة مختلطة بالمستعادة — الاستعادة يجب أن تعطي الحالة نفسها تماماً
            const stale = [];
            for(let i = 0; i < localStorage.length; i++){
                const k = localStorage.key(i);
                if(k && k.startsWith("khuta_") && !BACKUP_EXCLUDED_KEYS.includes(k)) stale.push(k);
            }
            stale.forEach(k => localStorage.removeItem(k));
            entries.forEach(([k, v]) => localStorage.setItem(k, v));
        }catch(e){
            console.error("[خُطى] تعذّرت الاستعادة:", e);
            showToast(labT("تعذّرت الاستعادة — قد تكون مساحة التخزين ممتلئة","Restore failed — storage may be full"));
            return;
        }

        showToast(labT("تمت الاستعادة ✅ — سنعيد تحميل الصفحة","Restored ✅ — reloading"));
        setTimeout(() => location.reload(), 1200);
    };
    reader.readAsText(file);
}

/* ---------- رسم القسم بالكامل ---------- */
function renderSettings(){
    renderThemeModeButtons();
    if(typeof renderCalendarButtons === "function") renderCalendarButtons();
    if(typeof renderPushState === "function") renderPushState();
    renderInstallState();
    renderConnectionStatus();
    renderPrivacyCard();   // بطاقة الخصوصية انتقلت من الملف الشخصي إلى هنا
    renderAccountUI();     // وكذلك بطاقة الحساب والمزامنة
    const ver = document.getElementById("settings-version");
    if(ver) ver.textContent = "v" + APP_VERSION;
}

