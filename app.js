/* ============================================================
   التطبيق: الحالة + السلوك + الواجهة
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.BUILDING_CONFIG;
  var Iso = window.Iso;
  var TAU = Math.PI * 2;

  /* ---------- الحالة ---------- */
  var state = {
    departments: {},
    decks: [],
    roles: [],
    approvals: [],
    log: [],
    tasks: 0,
    selectedDeck: null,
    speed: 1,
    autoRotate: true,
    version: 0
  };

  // بيانات حقيقية من الشيت (منفصلة تمامًا عن المحاكاة)
  state.real = { status: "idle", items: [], error: "", fetchedAt: null, url: "" };

  CFG.departments.forEach(function (d) {
    state.departments[d.id] = { id: d.id, label: d.label, code: d.code, accent: d.accent, staff: 0, hired: false, tasks: 0 };
  });

  function slotsFor(room) {
    var out = [];
    var cols = room.w >= 10 ? 3 : 2;
    var rows = room.d >= 9 ? 3 : 2;
    var dx = (room.w - 2.4) / cols, dy = (room.d - 3.2) / rows;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) out.push({ x: room.x + 1.0 + c * dx, y: room.y + 1.6 + r * dy });
    }
    return out;
  }

  function room(dep, x, y, w, d, h, roof) {
    var r = { dep: dep, x: x, y: y, w: w, d: d, h: h || 4.7, roof: roof || 0.3, lit: false, staff: 0 };
    r.slots = slotsFor(r);
    return r;
  }

  // المبنى: ٣ بلاطات مزحلقة عن بعضها، وكل بلاطة عليها أوض زجاجية
  state.decks = [
    {
      id: "f1", z: 0, x: -13.5, y: -8.5, w: 24, d: 13, slab: 0.6, name: "الدور الأول",
      rooms: [room("dev", -12.5, -7.5, 10.5, 9), room("design", -0.5, -5.5, 10, 9)]
    },
    {
      id: "f2", z: 6, x: -10.5, y: -11, w: 21, d: 12, slab: 0.6, name: "الدور التاني",
      rooms: [room("mkt", -9.5, -10, 10.5, 9.5), room("meet", 1.5, -8.5, 8, 8)]
    },
    {
      id: "f3", z: 12, x: -14, y: -6, w: 18, d: 11.5, slab: 0.6, name: "الدور التالت",
      rooms: [room("ceo", -13, -5, 11.5, 9.5)],
      props: [
        { type: "sign", x: -7.5, y: -0.5, z: 17.35, w: 5.0, h: 1.55, text: CFG.brand.name },
        { type: "panel", x: 1.5, y: -4.5, z: 12.6, w: 3.6, d: 2.2 },
        { type: "hvac", x: -1.2, y: 2.2, z: 12.6, w: 2.2, d: 1.9, h: 1.0 },
        { type: "planter", x: 2.6, y: 2.4, z: 12.6, w: 1.8, d: 1.8 }
      ]
    }
  ];

  // الأوض بتقعد على وش البلاطة
  state.decks.forEach(function (d) {
    d.rooms.forEach(function (r) { r.z = d.z + d.slab; });
  });

  // قسم افتراضي لقاعة الاجتماعات (مش دور وظيفي)
  state.departments.meet = { id: "meet", label: "قاعة الاجتماعات", code: "MEET", accent: "#8a8f99", staff: 3, hired: true, tasks: 0, fixed: true };

  // المدير التنفيذي موجود من الأول
  state.departments.ceo.staff = 3;
  state.departments.ceo.hired = true;
  state.departments.ceo.tasks = 3;

  state.roles = CFG.departments.map(function (d, i) {
    return {
      id: d.id, label: "تعيين " + (d.id === "ceo" ? "المدير التنفيذي" : d.label), code: d.code,
      dep: d.id, status: d.id === "ceo" ? "hired" : "queued", progress: d.id === "ceo" ? 1 : 0, order: i
    };
  });

  function logLine(text, kind) {
    state.log.unshift({ text: text, kind: kind || "info", at: new Date() });
    if (state.log.length > 30) state.log.pop();
    state.version++;
  }

  /* ---------- ربط الحالة بالمبنى ---------- */
  function syncBuilding() {
    state.decks.forEach(function (deck) {
      deck.rooms.forEach(function (r) {
        var dep = state.departments[r.dep];
        r.lit = !!(dep && dep.hired);
        r.staff = dep ? dep.staff : 0;
      });
    });
  }
  syncBuilding();

  /* ---------- محاكاة ---------- */
  var elapsed = 0, approvalTimer = 8, taskTimer = 0, activeRole = null;

  function tick(dt) {
    elapsed += dt;

    // التوظيف التلقائي: دور واحد في المرة
    if (!activeRole) {
      for (var i = 0; i < state.roles.length; i++) {
        if (state.roles[i].status === "queued") { activeRole = state.roles[i]; activeRole.status = "hiring"; break; }
      }
    }
    if (activeRole) {
      activeRole.progress += dt / CFG.hireSeconds;
      if (activeRole.progress >= 1) {
        activeRole.progress = 1;
        activeRole.status = "hired";
        var dep = state.departments[activeRole.dep];
        dep.hired = true;
        dep.staff = Math.max(1, dep.staff + 1);
        dep.tasks += 2;
        logLine("تم توظيف " + dep.label + " — الأوضة اتفتحت في " + deckNameFor(activeRole.dep), "hire");
        syncBuilding();
        activeRole = null;
      }
    }

    // طلبات الموافقة
    approvalTimer -= dt;
    if (approvalTimer <= 0) {
      approvalTimer = CFG.approvalEverySeconds;
      pushApproval();
    }

    // نشاط مستمر
    taskTimer -= dt;
    if (taskTimer <= 0) {
      taskTimer = 5;
      var working = state.departments.dev.hired || state.departments.design.hired || state.departments.mkt.hired;
      if (working) {
        state.tasks += 1;
        for (var k in state.departments) if (state.departments[k].hired) state.departments[k].tasks += 1;
      }
      state.version++;
    }
  }

  function deckNameFor(depId) {
    for (var i = 0; i < state.decks.length; i++) {
      for (var j = 0; j < state.decks[i].rooms.length; j++) {
        if (state.decks[i].rooms[j].dep === depId) return state.decks[i].name;
      }
    }
    return "Your Office";
  }

  var approvalSeq = 0;
  function pushApproval() {
    if (state.approvals.length >= 3) return;
    var tpl = CFG.approvalPool[approvalSeq % CFG.approvalPool.length];
    approvalSeq++;
    var a = {
      id: "req-" + approvalSeq,
      title: tpl.title, dep: tpl.dep, cost: tpl.cost, detail: tpl.detail,
      at: new Date()
    };
    state.approvals.push(a);
    logLine("طلب موافقة جديد: " + a.title, "req");
    state.version++;
    showToast(a);
  }

  /* ---------- الكانفس ---------- */
  var canvas = document.getElementById("scene");
  var ctx = canvas.getContext("2d");
  var cam = Iso.makeCamera();
  var W = 0, H = 0, dpr = 1;
  var hitRegions = [];
  var dragging = false, lastX = 0, lastY = 0, moved = 0;

  var labelEls = {};
  function buildLabels() {
    var host = document.getElementById("deckLabels");
    if (!host) return;
    host.innerHTML = "";
    labelEls = {};
    state.decks.forEach(function (d) {
      var b = document.createElement("button");
      b.className = "deck-label";
      b.setAttribute("data-deck-label", d.id);
      b.innerHTML = '<i></i><b>' + esc(d.name) + '</b><span></span>';
      b.addEventListener("click", function () { selectDeck(d.id); });
      host.appendChild(b);
      labelEls[d.id] = b;
    });
  }

  function placeLabels() {
    state.decks.forEach(function (d) {
      var b = labelEls[d.id];
      if (!b) return;
      var p = Iso.proj(cam, d.x + d.w * 0.5, d.y + d.d, d.z + d.slab);
      b.style.transform = "translate(-50%,-50%) translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px)";
      var staff = 0;
      d.rooms.forEach(function (r) { var dep = state.departments[r.dep]; if (dep) staff += dep.staff; });
      b.querySelector("span").textContent = staff ? (staff + " وكيل") : "فاضي";
    });
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(320, rect.width);
    H = Math.max(280, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitView(false);
  }

  function worldBounds() {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z1 = 0;
    state.decks.forEach(function (d) {
      x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x + d.w);
      y0 = Math.min(y0, d.y); y1 = Math.max(y1, d.y + d.d);
      z1 = Math.max(z1, d.z + 6);
    });
    return { x0: x0, x1: x1, y0: y0, y1: y1, z0: 0, z1: z1 + 2.4 };
  }

  function fitView(animate) {
    var bb = worldBounds();
    var save = { cx: cam.cx, cy: cam.cy, scale: cam.scale };
    cam.cx = 0; cam.cy = 0; cam.scale = 1;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    [bb.x0, bb.x1].forEach(function (x) {
      [bb.y0, bb.y1].forEach(function (y) {
        [bb.z0, bb.z1].forEach(function (z) {
          var p = Iso.proj(cam, x, y, z);
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        });
      });
    });
    var pad = 0.86;
    var s = Math.min((W * pad) / (maxX - minX), (H * pad) / (maxY - minY));
    var cx = W / 2 - ((minX + maxX) / 2) * s;
    var cy = H / 2 - ((minY + maxY) / 2) * s;
    if (animate) {
      cam.scaleGoal = s; cam.cxGoal = cx; cam.cyGoal = cy;
    } else {
      cam.scale = s; cam.cx = cx; cam.cy = cy;
      cam.scaleGoal = s; cam.cxGoal = cx; cam.cyGoal = cy;
    }
  }

  function focusDeck(id) {
    var deck = state.decks.filter(function (d) { return d.id === id; })[0];
    if (!deck) return;
    var s = Math.min(cam.scaleGoal * 1.18, cam.scaleGoal * 1.18);
    var tmp = { yaw: cam.yaw, k: cam.k, vk: cam.vk, scale: 1, cx: 0, cy: 0 };
    var p = Iso.proj(tmp, deck.x + deck.w / 2, deck.y + deck.d / 2, deck.z + 2);
    cam.scaleGoal = s;
    cam.cxGoal = W / 2 - p.x * s;
    cam.cyGoal = H * 0.54 - p.y * s;
  }

  /* ---------- الحلقة ---------- */
  var last = performance.now(), acc = 0, frameCount = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (state.autoRotate && !dragging) cam.yawGoal += dt * 0.05;
    cam.yaw = Iso.lerp(cam.yaw, cam.yawGoal, 0.14);
    cam.scale = Iso.lerp(cam.scale, cam.scaleGoal, 0.12);
    cam.cx = Iso.lerp(cam.cx, cam.cxGoal, 0.12);
    cam.cy = Iso.lerp(cam.cy, cam.cyGoal, 0.12);

    acc += dt;
    if (acc > 0.1) { tick(acc * state.speed); acc = 0; }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hitRegions = Iso.render(ctx, W, H, cam, state, elapsed);
    placeLabels();
    frameCount++;
    requestAnimationFrame(frame);
  }

  /* ---------- تفاعل ---------- */
  function localPoint(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener("pointerdown", function (e) {
    dragging = true; moved = 0;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    cam.yawGoal -= dx * 0.006;
    cam.cyGoal += dy * 0.6;
  });
  canvas.addEventListener("pointerup", function (e) {
    dragging = false;
    if (moved < 8) {
      var p = localPoint(e);
      var hit = null;
      for (var i = hitRegions.length - 1; i >= 0; i--) {
        if (Iso.pointInPoly(p, hitRegions[i].poly)) { hit = hitRegions[i]; break; }
      }
      if (hit && hit.kind === "deck") selectDeck(hit.id);
      else selectDeck(null);
    }
  });
  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    cam.scaleGoal *= (e.deltaY > 0 ? 0.92 : 1.08);
    cam.scaleGoal = Iso.clamp(cam.scaleGoal, 3, 90);
  }, { passive: false });

  /* ---------- اختيار دور ---------- */
  function selectDeck(id) {
    state.selectedDeck = id;
    if (id) focusDeck(id); else fitView(true);
    renderFloorPanel();
  }

  /* ---------- الواجهة ---------- */
  var el = {
    brandName: document.getElementById("brandName"),
    brandNote: document.getElementById("brandNote"),
    brandTag: document.getElementById("brandTag"),
    liveClock: document.getElementById("liveClock"),
    statStaff: document.getElementById("statStaff"),
    statRoles: document.getElementById("statRoles"),
    statTasks: document.getElementById("statTasks"),
    statReq: document.getElementById("statReq"),
    hiringList: document.getElementById("hiringList"),
    hireProgress: document.getElementById("hireProgress"),
    hireNow: document.getElementById("hireNow"),
    logList: document.getElementById("logList"),
    orgChart: document.getElementById("orgChart"),
    floorPanel: document.getElementById("floorPanel"),
    floorTitle: document.getElementById("floorTitle"),
    floorBody: document.getElementById("floorBody"),
    phoneCard: document.getElementById("phoneCard"),
    phoneBody: document.getElementById("phoneBody"),
    phoneCount: document.getElementById("phoneCount"),
    toast: document.getElementById("toast"),
    toastBody: document.getElementById("toastBody"),
    deptBars: document.getElementById("deptBars"),
    realTitle: document.getElementById("realTitle"),
    realStats: document.getElementById("realStats"),
    realChannels: document.getElementById("realChannels"),
    realList: document.getElementById("realList"),
    realError: document.getElementById("realError"),
    realFoot: document.getElementById("realFoot"),
    realRetry: document.getElementById("realRetry"),
    realBadge: document.getElementById("realBadge"),
    liveChip: document.getElementById("liveChip"),
    liveChipText: document.getElementById("liveChipText"),
    speedBtn: document.getElementById("speedBtn"),
    rotateBtn: document.getElementById("rotateBtn"),
    resetBtn: document.getElementById("resetBtn")
  };

  function fmt(n) { return new Intl.NumberFormat("ar-EG").format(n); }

  function renderBrand() {
    el.brandName.textContent = CFG.brand.name;
    el.brandTag.textContent = CFG.brand.tagline;
    var chip = document.querySelector(".chip-temp");
    if (chip) { chip.title = CFG.brand.note; }
    if (el.brandNote) { el.brandNote.textContent = CFG.brand.note; }
    document.title = CFG.brand.name;
  }

  /* ---------- الشغل الحقيقي ---------- */
  function loadReal() {
    if (!CFG.data || !CFG.data.enabled) {
      state.real.status = "off";
      state.version++;
      return;
    }
    if (state.real.status !== "ok") state.real.status = "loading";
    state.version++;
    window.BuildingData.load(CFG.data).then(function (res) {
      if (res.ok) {
        state.real.status = "ok";
        state.real.items = res.items;
        state.real.error = "";
      } else {
        state.real.status = "error";
        state.real.error = res.error;
        state.real.items = [];
      }
      state.real.fetchedAt = res.fetchedAt;
      state.real.url = res.url;
      state.version++;
    });
  }

  function sameDay(a, b) {
    return a && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function timeLabel(when, raw) {
    if (when) return when.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    return raw || "—";
  }

  function statusClass(st) {
    var map = (CFG.data && CFG.data.statusMap) || {};
    return map[st] || "wait";
  }

  function realRow(it) {
    var bits = [it.channel, it.intent].filter(function (x) { return x; }).join(" · ");
    var st = it.status || "—";
    return '<li class="real-row">' +
      '<span class="real-time">' + esc(timeLabel(it._when, it.time)) + '</span>' +
      '<span class="real-main"><b>' + esc(it.request || "طلب") + '</b>' +
        (bits ? '<span>' + esc(bits) + '</span>' : '') + '</span>' +
      '<em class="st ' + statusClass(st) + '">' + esc(st) + '</em>' +
      '</li>';
  }

  function renderReal() {
    var d = CFG.data || {}, r = state.real;
    el.realTitle.textContent = d.label || "الطلبات";
    if (el.liveChip) {
      var showChip = r.status === "ok" && r.items.length > 0;
      el.liveChip.hidden = !showChip;
      if (showChip) el.liveChipText.textContent = fmt(r.items.length) + " طلب حقيقي من الشيت";
    }

    if (r.status === "off") {
      el.realStats.innerHTML = ""; el.realChannels.innerHTML = ""; el.realList.innerHTML = "";
      el.realError.hidden = false;
      el.realError.innerHTML = "<b>مفيش مصدر بيانات متوصل</b><span>فعّل data.source في config.js</span>";
      el.realFoot.textContent = "المصدر متوقف في الإعداد";
      return;
    }

    if (r.status === "error") {
      el.realStats.innerHTML = ""; el.realChannels.innerHTML = ""; el.realList.innerHTML = "";
      el.realError.hidden = false;
      el.realError.innerHTML =
        "<b>مش قادر أقرا الشيت</b>" +
        "<span>" + esc(r.error) + "</span>" +
        "<span class='hint'>الشيت لازم يكون متاح للقراءة باللينك: Share ← Anyone with the link ← Viewer. أو حطّ رابط CSV منشور في config.js.</span>";
      el.realFoot.textContent = "آخر محاولة: " + timeOf(r.fetchedAt || new Date()) + " — مفيش بيانات وهمية بديلة";
      return;
    }

    if (r.status === "loading" && !r.items.length) {
      el.realError.hidden = true;
      el.realStats.innerHTML = '<div class="real-loading">بيقرا الشيت…</div>';
      el.realChannels.innerHTML = ""; el.realList.innerHTML = "";
      el.realFoot.textContent = "بيحاول يقرا المصدر";
      return;
    }

    el.realError.hidden = true;
    var items = r.items, today = new Date();
    var todayCount = items.filter(function (it) { return sameDay(it._when, today); }).length;
    var last = items.length ? items[items.length - 1] : null;

    el.realStats.innerHTML =
      '<div class="stat"><b>' + fmt(items.length) + '</b><span>طلب في الشيت</span></div>' +
      '<div class="stat"><b>' + fmt(todayCount) + '</b><span>النهارده</span></div>' +
      '<div class="stat"><b class="small">' + esc(last ? timeLabel(last._when, last.time) : "—") + '</b><span>آخر طلب</span></div>';

    var counts = {};
    items.forEach(function (it) { var c = it.channel || "غير محدد"; counts[c] = (counts[c] || 0) + 1; });
    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 4);
    var max = keys.length ? counts[keys[0]] : 1;
    el.realChannels.innerHTML = keys.length ? keys.map(function (k) {
      var pct = Math.round((counts[k] / max) * 100);
      return '<div class="chan"><span class="chan-name">' + esc(k) + '</span>' +
        '<span class="chan-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="chan-n">' + fmt(counts[k]) + '</span></div>';
    }).join("") : "";

    el.realList.innerHTML = items.length
      ? items.slice(-6).reverse().map(realRow).join("")
      : '<li class="real-empty">الشيت اتقرأ — مفيش طلبات مسجلة لسه</li>';

    el.realFoot.textContent = "آخر تحديث " + timeOf(r.fetchedAt || new Date()) + " · كل " + fmt(d.refreshSeconds || 60) + " ثانية";
  }

  var lastVersion = -1;
  function renderUI() {
    if (state.version === lastVersion) return;
    lastVersion = state.version;

    var staff = 0, hiredRoles = 0;
    for (var k in state.departments) staff += state.departments[k].staff;
    state.roles.forEach(function (r) { if (r.status === "hired") hiredRoles++; });

    el.statStaff.textContent = fmt(staff);
    el.statRoles.textContent = fmt(hiredRoles) + " / " + fmt(state.roles.length);
    el.statTasks.textContent = fmt(state.tasks);
    el.statReq.textContent = fmt(state.approvals.length);

    renderBars();
    renderReal();

    // قائمة التوظيف
    el.hiringList.innerHTML = state.roles.map(function (r) {
      var dep = state.departments[r.dep];
      var statusText = r.status === "hired" ? "متوظف" : (r.status === "hiring" ? "بيتوظف الآن" : "في الانتظار");
      return '<li class="hire-row ' + r.status + '" data-dep="' + r.dep + '">' +
        '<span class="dot"></span>' +
        '<span class="hire-name">' + esc(r.label) + '</span>' +
        '<span class="code">' + esc(r.code) + '</span>' +
        '<span class="hire-status">' + statusText + '</span>' +
        '</li>';
    }).join("");

    var active = state.roles.filter(function (r) { return r.status === "hiring"; })[0];
    el.hireProgress.style.width = (active ? Math.round(active.progress * 100) : 100) + "%";
    el.hireNow.textContent = active ? ("جاري التوظيف: " + state.departments[active.dep].label + " — " + Math.round(active.progress * 100) + "%")
      : "كل الأدوار اتوظفت";

    // السجل
    el.logList.innerHTML = state.log.slice(0, 6).map(function (l) {
      return '<li class="log-row ' + l.kind + '"><span class="log-time">' + timeOf(l.at) + '</span><span>' + esc(l.text) + '</span></li>';
    }).join("");

    renderPhone();
    renderOrg();
    renderFloorPanel();
  }

  function timeOf(d) {
    return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; });
  }

  function renderBars() {
    var deps = CFG.departments.map(function (d) { return state.departments[d.id]; });
    var max = 1;
    deps.forEach(function (d) { max = Math.max(max, d.tasks); });
    el.deptBars.innerHTML = deps.map(function (d) {
      var h = Math.round((d.tasks / max) * 46) + 4;
      return '<div class="bar" title="' + esc(d.label) + '">' +
        '<i style="height:' + h + 'px;background:linear-gradient(180deg,' + d.accent + 'cc,' + d.accent + ')"></i>' +
        '<span>' + esc(d.code) + '</span></div>';
    }).join("");
  }

  function renderPhone() {
    el.phoneCount.textContent = fmt(state.approvals.length);
    if (el.phoneCard) el.phoneCard.classList.toggle("empty", state.approvals.length === 0);
    if (!state.approvals.length) {
      el.phoneBody.innerHTML = '<div class="phone-empty">مفيش طلبات معلقة دلوقتي</div>';
      return;
    }
    var a = state.approvals[0];
    var dep = state.departments[a.dep];
    el.phoneBody.innerHTML =
      '<div class="phone-req">' +
        '<div class="phone-ico" style="--c:' + dep.accent + '">' + robotSvg(dep.accent) + '</div>' +
        '<div class="phone-txt"><b>' + esc(a.title) + '</b><span>' + esc(a.detail) + '</span>' +
          '<em>' + esc(dep.label) + (a.cost !== "٠" ? " · " + esc(a.cost) + " ج.م" : "") + '</em></div>' +
      '</div>' +
      '<div class="phone-actions">' +
        '<button class="btn-approve" data-approve="' + a.id + '">موافقة</button>' +
        '<button class="btn-reject" data-reject="' + a.id + '">رفض</button>' +
      '</div>' +
      (state.approvals.length > 1 ? '<div class="phone-more">+' + fmt(state.approvals.length - 1) + ' طلب كمان</div>' : '');
  }

  function robotSvg(color) {
    return '<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">' +
      '<rect x="9" y="12" width="22" height="18" rx="6" fill="#f3f5f7" stroke="' + color + '" stroke-width="1.6"/>' +
      '<rect x="14" y="18" width="12" height="5" rx="2.5" fill="' + color + '"/>' +
      '<circle cx="20" cy="8" r="3.4" fill="' + color + '"/>' +
      '<path d="M20 4.6V2" stroke="' + color + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M6 20v6M34 20v6" stroke="' + color + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* ---------- شجرة التنظيم ---------- */
  function renderOrg() {
    var deps = CFG.departments.map(function (d) { return state.departments[d.id]; });
    var w = 340, h = 168;
    var cx = w / 2, topY = 34, botY = 118;
    var step = w / deps.length;
    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="org-svg">';
    svg += '<line x1="' + cx + '" y1="' + (topY + 22) + '" x2="' + cx + '" y2="' + (topY + 42) + '" stroke="#c9ced6" stroke-width="2"/>';
    svg += '<line x1="' + (step / 2) + '" y1="' + (topY + 42) + '" x2="' + (w - step / 2) + '" y2="' + (topY + 42) + '" stroke="#c9ced6" stroke-width="2"/>';
    deps.forEach(function (d, i) {
      var x = step * i + step / 2;
      svg += '<line x1="' + x + '" y1="' + (topY + 42) + '" x2="' + x + '" y2="' + (botY - 4) + '" stroke="#c9ced6" stroke-width="2"/>';
      svg += '<g><rect x="' + (x - 36) + '" y="' + (botY - 4) + '" width="72" height="42" rx="12" fill="#fff" stroke="' + (d.hired ? d.accent : "#dfe3e9") + '" stroke-width="1.6"/>';
      svg += '<text x="' + x + '" y="' + (botY + 14) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#14151a">' + esc(d.label) + '</text>';
      svg += '<text x="' + x + '" y="' + (botY + 30) + '" text-anchor="middle" font-size="10" fill="#7b8290">' + fmt(d.staff) + ' وكيل</text></g>';
    });
    svg += '<g><rect x="' + (cx - 44) + '" y="' + (topY - 22) + '" width="88" height="44" rx="14" fill="#14151a"/>';
    svg += '<text x="' + cx + '" y="' + (topY + 4) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">الإدارة</text>';
    svg += '<text x="' + cx + '" y="' + (topY + 18) + '" text-anchor="middle" font-size="10" fill="#ff8a84">AI · CEO</text></g>';
    svg += '</svg>';
    el.orgChart.innerHTML = svg;
  }

  /* ---------- لوحة الدور ---------- */
  function renderFloorPanel() {
    if (!state.selectedDeck) {
      el.floorPanel.classList.remove("open");
      return;
    }
    var deck = state.decks.filter(function (d) { return d.id === state.selectedDeck; })[0];
    if (!deck) return;
    el.floorPanel.classList.add("open");
    el.floorTitle.textContent = deck.name;
    var rows = deck.rooms.map(function (r) {
      var dep = state.departments[r.dep];
      var stateTxt = dep.hired ? (fmt(dep.staff) + " وكيل شغال") : "أوضة فاضية — مستنية التوظيف";
      return '<div class="floor-room">' +
        '<span class="room-chip" style="--c:' + dep.accent + '">' + esc(dep.code) + '</span>' +
        '<div class="room-main"><b>' + esc(dep.label) + '</b><span>' + stateTxt + '</span></div>' +
        '<span class="room-bar"><i style="width:' + Math.min(100, dep.staff * 22) + '%;background:' + dep.accent + '"></i></span>' +
        '</div>';
    }).join("");
    el.floorBody.innerHTML = rows +
      '<button class="btn-ghost" id="backBtn">رجوع للمبنى</button>';
    var back = document.getElementById("backBtn");
    if (back) back.addEventListener("click", function () { selectDeck(null); });
  }

  /* ---------- توست ---------- */
  var toastTimer = null;
  function showToast(a) {
    var dep = state.departments[a.dep];
    el.toastBody.innerHTML = '<b>' + esc(a.title) + '</b><span>' + esc(dep.label) + ' · ' + timeOf(a.at) + '</span>';
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove("show"); }, 9000);
  }

  /* ---------- أزرار ---------- */
  document.addEventListener("click", function (e) {
    var ap = e.target.closest("[data-approve]");
    var rj = e.target.closest("[data-reject]");
    if (ap) { decide(ap.getAttribute("data-approve"), true); return; }
    if (rj) { decide(rj.getAttribute("data-reject"), false); return; }
  });

  document.addEventListener("click", function (e) {
    var row = e.target.closest(".hire-row");
    if (!row) return;
    var depId = row.getAttribute("data-dep");
    for (var i = 0; i < state.decks.length; i++) {
      for (var j = 0; j < state.decks[i].rooms.length; j++) {
        if (state.decks[i].rooms[j].dep === depId) { selectDeck(state.decks[i].id); return; }
      }
    }
  });

  function decide(id, approve) {
    var i = state.approvals.findIndex(function (a) { return a.id === id; });
    if (i < 0) return;
    var a = state.approvals.splice(i, 1)[0];
    var dep = state.departments[a.dep];
    if (approve) {
      dep.hired = true;
      dep.staff += 1;
      dep.tasks += 1;
      state.tasks += 2;
      logLine("تمت الموافقة على «" + a.title + "» — " + dep.label + " بقى " + fmt(dep.staff) + " وكيل", "ok");
    } else {
      logLine("تم رفض «" + a.title + "»", "no");
    }
    syncBuilding();
    state.version++;
  }

  el.speedBtn.addEventListener("click", function () {
    state.speed = state.speed === 1 ? 3 : (state.speed === 3 ? 0 : 1);
    el.speedBtn.textContent = state.speed === 1 ? "سرعة ١×" : (state.speed === 3 ? "سرعة ٣×" : "متوقف");
    el.speedBtn.classList.toggle("on", state.speed !== 1);
  });
  el.rotateBtn.addEventListener("click", function () {
    state.autoRotate = !state.autoRotate;
    el.rotateBtn.classList.toggle("on", state.autoRotate);
  });
  el.resetBtn.addEventListener("click", function () {
    state.autoRotate = true;
    el.rotateBtn.classList.add("on");
    cam.yawGoal = Math.PI * 0.25;
    selectDeck(null);
  });

  function clock() {
    el.liveClock.textContent = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  /* ---------- تشغيل ---------- */
  function boot() {
    renderBrand();
    buildLabels();
    renderUI();
    resize();
    clock();
    setInterval(clock, 1000);
    setInterval(renderUI, 250);
    loadReal();
    var every = Math.max(15, (CFG.data && CFG.data.refreshSeconds) || 60);
    setInterval(loadReal, every * 1000);
    if (el.realRetry) el.realRetry.addEventListener("click", function () { loadReal(); });
    if (el.liveChip) el.liveChip.addEventListener("click", function () {
      var card = document.getElementById("realCard");
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        card.classList.add("flash");
        setTimeout(function () { card.classList.remove("flash"); }, 900);
      }
    });
    logLine(CFG.brand.name + " اشتغل — التوظيف التلقائي بدأ", "info");
    window.addEventListener("resize", resize);
    if (window.ResizeObserver) {
      var host = document.querySelector(".stage");
      if (host) new ResizeObserver(function () { resize(); }).observe(host);
    }
    setTimeout(resize, 400);
    frame(performance.now());
    requestAnimationFrame(function (t) { last = t; frame(t); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
