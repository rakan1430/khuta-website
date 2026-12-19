// Run after node tools/build-public.cjs with Playwright and Chromium installed.
// Local assets and synthetic data only. Never send an event to a real service.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {chromium, webkit} = require("playwright");

const files = new Set(fs.readFileSync(path.join(__dirname, "public-files.txt"), "utf8").trim().split(/\r?\n/));
const mime = {txt:"text/plain", html:"text/html", js:"text/javascript", css:"text/css", json:"application/json", woff2:"font/woff2", png:"image/png"};
let browser, origin, stylesheet;
const site = http.createServer((req,res) => {
    const file = req.url.slice(1).split("?")[0] || "index.html";
    if (!files.has(file)) return res.writeHead(404).end();
    if (stylesheet && file === "styles.css") return stylesheet(res);
    res.setHeader("Content-Type", mime[file.split(".").pop()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-cache");
    fs.createReadStream(path.join(__dirname, "../dist", file)).pipe(res);
});
before(async () => {
    await new Promise(resolve => site.listen(0, "127.0.0.1", resolve));
    origin = "http://127.0.0.1:" + site.address().port;
    // KHUTA_UI_BROWSER=webkit node --test --test-name-pattern="Reduced motion" tools/student-ui.test.cjs
    browser = process.env.KHUTA_UI_BROWSER === "webkit"
        ? await webkit.launch()
        : await chromium.launch({executablePath:process.env.CHROME || undefined});
});
after(async () => { await browser?.close(); site.closeAllConnections(); site.close(); });

async function student(t, lang, {worker = false, hold = async () => {}, fresh = false} = {}) {
    const p = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true,
        serviceWorkers:worker ? "allow" : "block", reducedMotion:"reduce"});
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    t.after(async () => {await p.close(); assert.deepEqual(errors, []);});
    p.setDefaultTimeout(6500);
    await p.context().route("**/*", async r => {
        const url = new URL(r.request().url());
        if (url.origin === origin) return r.continue();
        if (url.hostname.endsWith("supabase.co")) {
            if (url.pathname.endsWith("/shared_exam_questions") && r.request().method() === "GET") await hold();
            return r.fulfill({json:[], headers:{"access-control-allow-origin":"*",
                "access-control-allow-headers":"*", "access-control-allow-methods":"GET,POST,OPTIONS"}});
        }
        return r.abort();
    });
    if (!fresh) await p.addInitScript(lang => {
        if (localStorage.khuta_name) return;
        Object.assign(localStorage,{khuta_lang:lang, khuta_theme:lang === "en" ? "dark":"light",
            khuta_fontsize:"large", khuta_intro_seen:1, khuta_consent_asked:1, khuta_onboarding_done:1,
            khuta_install_announced:1, khuta_name:"LongStudentNameWithoutSpaces_1234567890",
            khuta_sidebar_collapsed:0, khuta_plan_days:45, khuta_exam_date:"2027-03-01", khuta_plan_start:"2026-12-18"});
    },lang);
    if (worker) {
        await p.goto(origin + "/robots.txt");
        await p.evaluate(async () => {
            await caches.open("khuta-shell-v47");
            await caches.open("unrelated");
        });
    }
    await p.goto(origin + "/");
    if (!fresh) await ready(p);
    return p;
}
function ready(p) {
    return p.waitForFunction(() => document.querySelector("#app-loading-screen.hidden") &&
        document.querySelector("#login-overlay").style.display === "none" && document.querySelector(".header-panel").offsetHeight);
}
function layout(p) {
    return p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
}
async function visible(p, selectors) {
    const bad = await p.evaluate(list => list.filter(s => {
        const el = document.querySelector(s);
        if (!el?.offsetWidth) return true;
        const b = el.getBoundingClientRect();
        return b.left < -1 || b.right > innerWidth+1 || b.top < -1 || b.bottom > innerHeight+1;
    }), selectors);
    assert.deepEqual(bad, [], JSON.stringify(p.viewportSize()) + " " + bad.join(" "));
}

for (const lang of ["ar", "en"]) test("Header, notices, chat, navigation and focus " + lang, async t => {
    const p = await student(t, lang);
    assert.ok(await p.evaluate(async () => (await document.fonts.load('900 16px "Font Awesome 6 Free"')).length));
    for (const [width,height] of [[320,568],[390,844],[667,320],[844,390],[768,1024],[992,600],[993,652],[1024,768],[1366,800]]) {
        await p.setViewportSize({width,height});
        await layout(p);
        const header = [".notif-bell-btn", ".header-settings-btn", ".daynight-toggle"];
        await visible(p, header);
        assert.ok(await p.locator(".xp-hero-info").evaluate(e => e.clientWidth >= 100), "XP " + width);
        assert.ok(await p.evaluate(list => {
            const boxes = list.map(s => document.querySelector(s).getBoundingClientRect());
            return boxes.every((b,i) => boxes.slice(i+1).every(a =>
                b.right<=a.left || b.left>=a.right || b.top>=a.bottom || b.bottom<=a.top));
        }, header));
        await p.evaluate(() => toggleNotificationPanel(true));
        await layout(p);
        await visible(p, ["#notif-panel"]);
        assert.equal(await p.evaluate(() => document.querySelector("#notif-panel").parentElement.tagName), "BODY");
        await p.evaluate(() => toggleNotificationPanel(false));
        await p.waitForSelector("#notif-panel", {state:"hidden"});
        await p.evaluate(() => toggleChatbot());
        await layout(p);
        await visible(p, [".chatbot-head-top button", "#chatbot-input", ".chatbot-panel .btn-sm"]);
        await p.evaluate(() => toggleChatbot());
        if (width <= 992) {
            await p.evaluate(() => switchTab("examsim"));
            await layout(p);
            await visible(p, [".mobile-nav-item.active"]);
            await p.evaluate(() => switchTab("dashboard"));
        }
    }
    await p.evaluate(() => toggleSidebar());
    await p.waitForSelector(".sidebar-collapsed");
    await p.evaluate(() => openFocusMode());
    await p.locator("#focus-header-bell").click();
    await visible(p, ["#focus-mode-overlay #notif-panel"]);
    await p.evaluate(() => toggleNotificationPanel(false));
    for (const [width,height] of [[1024,768],[844,390],[568,320],[320,568]]) {
        await p.setViewportSize({width,height});
        await layout(p);
        await p.locator("#focus-start-pause-btn").click({trial:true});
        await visible(p, ["#focus-start-pause-btn"]);
        await p.locator(".focus-mode-topbar button").first().click({trial:true});
    }
});

test("Reduced motion keeps the greeting, points and statistics in the active theme", async t => {
    const p = await student(t, "ar");
    const colors = new Set();
    for (const dark of [true, false, true, false]) {
        await p.locator(".daynight-toggle").click();
        await layout(p);
        const state = await p.evaluate(() => {
            const color = getComputedStyle(document.body).color;
            const selectors = ["#welcome-text", "#xp-widget-value", "#streak-widget-value", ".overview-stat-card b"];
            return {
                dark:document.body.classList.contains("dark-mode"), color,
                stale:selectors.filter(s => getComputedStyle(document.querySelector(s)).color !== color)
            };
        });
        assert.equal(state.dark, dark);
        assert.deepEqual(state.stale, []);
        colors.add(state.color);
    }
    assert.equal(colors.size, 2);
});

test("A first guest sees the welcome step before and after reloading an unfinished plan", async t => {
    const p = await student(t, "ar", {fresh:true});
    await p.locator("#intro-skip-btn").click();
    await p.locator(".guest-cta").click();
    for (const [width,height] of [[320,568],[568,320]]) {
        await p.setViewportSize({width,height});
        await p.waitForSelector("#setup-overlay");
        await layout(p);
        assert.equal(await p.locator(".wiz-step.active").count(), 1);
        assert.ok(await p.locator(".wiz-welcome h3").isVisible());
        assert.equal(await p.locator(".wiz-dot.current").count(), 1);
        await p.locator("#wiz-next-btn").click();
        await p.waitForSelector('.wiz-step.active[data-key="plans"]');
        if (width === 320) await p.reload();
    }
});

test("Full notices, sidebar and plan controls stay reachable across desktop zoom changes", async t => {
    const p = await student(t, "ar");
    await p.evaluate(() => {
        const notices = Array.from({length:16}, (_, i) => ({
            icon:"fa-bell", titleAr:"مراجعة " + i, bodyAr:"مهام اليوم", ts:Date.now(), read:false
        }));
        localStorage.khuta_notifications = JSON.stringify(notices);
        toggleNotificationPanel(true);
    });
    for (const [width,height,size] of [[992,600,"large"],[993,650,"large"],[1024,768,"large"],
        [1280,720,"large"],[1280,720,"medium"],[1280,720,"large"],[844,390,"large"]]) {
        await p.setViewportSize({width,height});
        await p.evaluate(s => setFontSize(s), size);
        await p.waitForFunction(() => {
            const height = parseFloat(document.documentElement.style.getPropertyValue("--kh-height"));
            const zoom = parseFloat(getComputedStyle(document.body).zoom) || 1;
            return Math.abs(height * zoom - visualViewport.height) < 1 &&
                !document.querySelector("#notif-panel").getAnimations().length;
        });
        await layout(p);
        await visible(p, ["#notif-panel", "#notif-panel-list", ...(width>992 ? [".sidebar"] : [])]);
        const list = p.locator("#notif-panel-list");
        assert.ok(await list.evaluate(e => e.scrollHeight > e.clientHeight));
        await list.evaluate(e => {e.scrollTop = e.scrollHeight;});
        await layout(p);
        await visible(p, ["#notif-panel-list .notif-row:last-child"]);
    }
    await p.evaluate(() => toggleNotificationPanel(false));
    await p.waitForSelector("#notif-panel", {state:"hidden"});
    await p.setViewportSize({width:993,height:650});
    await p.evaluate(() => openSetupOverlay());
    await layout(p);
    await visible(p, ["#setup-overlay", "#wiz-next-btn"]);
    await p.locator("#wiz-next-btn").click();
    await p.waitForSelector('.wiz-step.active[data-key="plans"]');
    await p.locator("#wiz-prev-btn").click();
    await p.waitForSelector('.wiz-step.active[data-key="welcome"]');
});

test("A slow question bank only blocks its own section on a saved plan", async t => {
    let release, started = false;
    const pending = new Promise(resolve => {release = resolve;});
    try {
        const p = await student(t, "ar", {hold:() => {started=true; return pending;}});
        assert.ok(started);
        await p.evaluate(() => switchTab("examsim"));
        const start = p.locator('#view-examsim [onclick="startExamSimulation()"]');
        assert.equal(await p.locator("#view-examsim").getAttribute("aria-busy"), "true");
        assert.equal(await start.isVisible(), false);
        release();
        await start.waitFor({state:"visible"});
        await p.setViewportSize({width:568,height:320});
        p.on("dialog", dialog => dialog.accept());
        await p.evaluate(() => startExamSimulation());
        await p.waitForSelector(".exam-question-scroll");
        assert.ok(await p.locator(".exam-question-scroll").evaluate(el => el.clientHeight >= 120));
        await p.locator(".exam-question-footer button").last().scrollIntoViewIfNeeded();
        await visible(p, [".exam-question-footer"]);
    } finally {release();}
});

test("Update the shell, retain unrelated storage and recover from offline or slow refresh", async t => {
    const p = await student(t, "ar", {worker:true});
    t.after(() => {stylesheet = null;});
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    const keys = await p.evaluate(() => caches.keys());
    assert.ok(keys.includes("unrelated") && !keys.includes("khuta-shell-v47"));
    const name = keys.find(k => /^khuta-shell-v\d+$/.test(k));
    assert.ok(name);
    const saved = await p.evaluate(async name => (await (await caches.open(name)).keys()).map(r => new URL(r.url).pathname), name);
    for (const file of ["/","/styles.css","/vendor/css/all.min.css","/vendor/webfonts/fa-solid-900.woff2"]) assert.ok(saved.includes(file), file);
    const css = () => p.evaluate(() => fetch("/styles.css").then(r => r.text()));
    const source = await css();
    assert.ok(source.includes(".header-panel"));
    stylesheet = res => res.writeHead(503).end("unavailable");
    assert.equal(await css(), source);
    // A stalled connection must yield a good cached response, then update it in the background.
    let finish;
    stylesheet = res => {finish = () => res.writeHead(200, {"Content-Type":"text/css"}).end(source + "/*new*/");};
    try {
        await Promise.race([css().then(body => assert.equal(body, source)),
            new Promise((_, reject) => setTimeout(() => reject(Error("stalled stylesheet")), 5000).unref())]);
    } finally {finish?.();}
    await p.waitForFunction(async name => (await (await (await caches.open(name)).match("/styles.css")).text()).endsWith("/*new*/"), name);
    stylesheet = null;
    assert.equal(await css(), source);
    await p.evaluate(() => fetch("/index.html?invite=mock"));
    assert.equal(await p.evaluate(async () => !!(await caches.match("/index.html?invite=mock"))), false);
    await p.context().setOffline(true);
    const response = await p.reload();
    assert.ok(response.ok() && response.fromServiceWorker());
    await ready(p);
    assert.ok(await p.evaluate(async () => (await document.fonts.load('900 16px "Font Awesome 6 Free"')).length));
    await p.context().setOffline(false);
    assert.equal(await css(), source);
});

for (const lang of ["ar", "en"]) test("Phone tabs and temporary messages stay separate " + lang, async t => {
    const page = await student(t, lang);
    for (const width of [320, 355, 390, 430]) {
        await page.setViewportSize({width, height: 780});
        await page.evaluate(() => {
            document.documentElement.style.setProperty("--kh-safe-bottom", "34px");
            showToast("تنبيه قصير لاختبار تباعد العناصر");
        });
        await layout(page);
        const result = await page.evaluate(() => {
            const box = el => el.getBoundingClientRect();
            const nav = document.querySelector(".mobile-nav");
            const tabs = [...nav.children].map(box).filter(r => r.right > 1 && r.left < innerWidth - 1 && r.width);
            const toast = box(document.getElementById("toast"));
            const assistant = box(document.querySelector(".chatbot-fab"));
            return {
                count: tabs.length,
                inside: tabs.every(r => r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 44 && r.bottom <= innerHeight - 33),
                separate: toast.right <= assistant.left || toast.left >= assistant.right
            };
        });
        assert.deepEqual(result, {count:5, inside:true, separate:true}, width + "px " + JSON.stringify(result));
    }
});
