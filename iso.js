/* ============================================================
   محرك الرسم الأيزومترك — إسقاط + رسم طوابق وزجاج وناس.
   مفيش أي مكتبات خارجية.
   ============================================================ */
(function (global) {
  "use strict";

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }

  function makeCamera() {
    return {
      yaw: Math.PI * 0.25,
      yawGoal: Math.PI * 0.25,
      k: 0.52,          // تسطيح العمق
      vk: 0.9,         // مقياس الارتفاع
      scale: 15,
      scaleGoal: 15,
      cx: 0, cxGoal: 0,
      cy: 0, cyGoal: 0
    };
  }

  function proj(cam, x, y, z) {
    var ca = Math.cos(cam.yaw), sa = Math.sin(cam.yaw);
    var rx = x * ca - y * sa;
    var ry = x * sa + y * ca;
    return {
      x: cam.cx + rx * cam.scale,
      y: cam.cy + (ry * cam.k - z * cam.vk) * cam.scale
    };
  }

  function depthOf(cam, x, y) {
    return x * Math.sin(cam.yaw) + y * Math.cos(cam.yaw);
  }

  function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  function boxFaces(cam, b) {
    var x = b.x, y = b.y, z = b.z, w = b.w, d = b.d, h = b.h;
    var sa = Math.sin(cam.yaw), ca = Math.cos(cam.yaw);
    var t00 = proj(cam, x, y, z + h), t10 = proj(cam, x + w, y, z + h),
        t11 = proj(cam, x + w, y + d, z + h), t01 = proj(cam, x, y + d, z + h);
    var b00 = proj(cam, x, y, z), b10 = proj(cam, x + w, y, z),
        b11 = proj(cam, x + w, y + d, z), b01 = proj(cam, x, y + d, z);
    var out = { top: [t00, t10, t11, t01], sides: [], hidden: [] };
    if (sa > 0) {
      out.sides.push({ id: "px", pts: [t10, t11, b11, b10], light: 0.9 });
      out.hidden.push({ id: "nx", pts: [t00, t01, b01, b00] });
    } else {
      out.sides.push({ id: "nx", pts: [t00, t01, b01, b00], light: 0.9 });
      out.hidden.push({ id: "px", pts: [t10, t11, b11, b10] });
    }
    if (ca > 0) {
      out.sides.push({ id: "py", pts: [t01, t11, b11, b01], light: 0.72 });
      out.hidden.push({ id: "ny", pts: [t00, t10, b10, b00] });
    } else {
      out.sides.push({ id: "ny", pts: [t00, t10, b10, b00], light: 0.72 });
      out.hidden.push({ id: "py", pts: [t01, t11, b11, b01] });
    }
    out.corners = { t00: t00, t10: t10, t11: t11, t01: t01, b00: b00, b10: b10, b11: b11, b01: b01 };
    return out;
  }

  function pointInPoly(pt, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  /* ---------- خلفية وأرضية ---------- */
  function drawGround(ctx, W, H, cam) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.55, "#f4f5f7");
    g.addColorStop(1, "#e9ebef");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // بقعة ضوء ناعمة ورا المبنى
    var cx = W * 0.5, cy = H * 0.5;
    var r = Math.max(W, H) * 0.55;
    var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, "rgba(255,255,255,0.95)");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawShadow(ctx, cam, decks) {
    // ظل ناعم تحت المبنى على شكل بصمة أصغر طابق
    var base = decks[0];
    var c = proj(cam, base.x + base.w / 2 + 2, base.y + base.d / 2 + 3, 0);
    var rx = (base.w * 0.95) * cam.scale;
    var ry = rx * cam.k * 0.72;
    ctx.save();
    ctx.translate(c.x, c.y + cam.scale * 0.6);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    g.addColorStop(0, "rgba(24,26,34,0.26)");
    g.addColorStop(0.55, "rgba(24,26,34,0.12)");
    g.addColorStop(1, "rgba(24,26,34,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ---------- عناصر داخل الأوضة ---------- */
  function drawPerson(ctx, cam, wx, wy, wz, color, t, seed) {
    var p = proj(cam, wx, wy, wz);
    var s = cam.scale;
    var h = 1.5 * s;                       // طول الواقف على الشاشة
    var bw = 0.44 * s;                     // عرض الجسم
    var bob = Math.sin(t * 1.4 + seed) * 0.05 * s;
    var baseY = p.y + bob;

    // ظل
    ctx.fillStyle = "rgba(20,22,30,0.20)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, bw * 0.7, bw * 0.3, 0, 0, TAU);
    ctx.fill();

    // جسم
    var topY = baseY - h * 0.74;
    ctx.beginPath();
    ctx.moveTo(p.x - bw / 2, baseY);
    ctx.lineTo(p.x - bw / 2, topY + bw * 0.34);
    ctx.quadraticCurveTo(p.x - bw / 2, topY, p.x - bw / 2 + bw * 0.34, topY);
    ctx.lineTo(p.x + bw / 2 - bw * 0.34, topY);
    ctx.quadraticCurveTo(p.x + bw / 2, topY, p.x + bw / 2, topY + bw * 0.34);
    ctx.lineTo(p.x + bw / 2, baseY);
    ctx.closePath();
    ctx.fillStyle = "#fbfcfd";
    ctx.fill();
    ctx.strokeStyle = "rgba(46,50,60,0.28)";
    ctx.lineWidth = Math.max(0.6, s * 0.022);
    ctx.stroke();

    // شريط لون القسم
    ctx.fillStyle = color;
    ctx.fillRect(p.x - bw / 2 + bw * 0.1, topY + h * 0.20, bw * 0.8, h * 0.10);

    // راس
    ctx.beginPath();
    ctx.arc(p.x, topY - bw * 0.34, bw * 0.40, 0, TAU);
    ctx.fillStyle = "#f4f7fa";
    ctx.fill();
    ctx.strokeStyle = "rgba(46,50,60,0.30)";
    ctx.stroke();
  }

  function drawDesk(ctx, cam, wx, wy, wz) {
    var s = cam.scale;
    var a = proj(cam, wx, wy, wz), b = proj(cam, wx + 1.5, wy, wz),
        c = proj(cam, wx + 1.5, wy + 0.8, wz), d = proj(cam, wx, wy + 0.8, wz);
    ctx.fillStyle = "#b9bec6";
    poly(ctx, [a, b, c, d]); ctx.fill();
    ctx.strokeStyle = "rgba(60,64,72,0.45)";
    ctx.lineWidth = Math.max(0.5, s * 0.025);
    ctx.stroke();
    // شاشة
    var m = proj(cam, wx + 0.55, wy + 0.15, wz + 0.45);
    ctx.fillStyle = "rgba(120,230,255,0.85)";
    ctx.fillRect(m.x - s * 0.18, m.y - s * 0.2, s * 0.36, s * 0.26);
  }

  /* ---------- زجاج ---------- */
  function glassWall(ctx, cam, face, room, accent, lit, t) {
    var pts = face.pts;
    poly(ctx, pts);
    var g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
    if (lit) {
      g.addColorStop(0, "rgba(206,230,238,0.20)");
      g.addColorStop(0.5, "rgba(178,208,218,0.16)");
      g.addColorStop(1, "rgba(216,238,244,0.20)");
    } else {
      g.addColorStop(0, "rgba(146,166,178,0.26)");
      g.addColorStop(1, "rgba(116,136,150,0.20)");
    }
    ctx.fillStyle = g;
    ctx.fill();

    // لمعة قطرية
    ctx.save();
    poly(ctx, pts); ctx.clip();
    var minX = Math.min(pts[0].x, pts[2].x), maxX = Math.max(pts[0].x, pts[2].x);
    var sg = ctx.createLinearGradient(minX, 0, maxX, 0);
    sg.addColorStop(0.0, "rgba(255,255,255,0)");
    sg.addColorStop(0.34, "rgba(255,255,255,0.30)");
    sg.addColorStop(0.46, "rgba(255,255,255,0.06)");
    sg.addColorStop(0.72, "rgba(255,255,255,0.16)");
    sg.addColorStop(1.0, "rgba(255,255,255,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(minX, Math.min(pts[0].y, pts[2].y), maxX - minX + 2, Math.abs(pts[2].y - pts[0].y) + 2);
    ctx.restore();

    // شبكة الشبابيك
    var cols = 4;
    ctx.strokeStyle = "rgba(232,242,246,0.55)";
    ctx.lineWidth = Math.max(0.7, cam.scale * 0.035);
    var p0 = pts[0], p1 = pts[1], p2 = pts[2], p3 = pts[3];
    for (var i = 1; i < cols; i++) {
      var f = i / cols;
      var top = { x: lerp(p0.x, p1.x, f), y: lerp(p0.y, p1.y, f) };
      var bot = { x: lerp(p3.x, p2.x, f), y: lerp(p3.y, p2.y, f) };
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
    }
    // عارضة أفقية
    var mid0 = { x: lerp(p0.x, p3.x, 0.62), y: lerp(p0.y, p3.y, 0.62) };
    var mid1 = { x: lerp(p1.x, p2.x, 0.62), y: lerp(p1.y, p2.y, 0.62) };
    ctx.strokeStyle = "rgba(232,242,246,0.35)";
    ctx.beginPath(); ctx.moveTo(mid0.x, mid0.y); ctx.lineTo(mid1.x, mid1.y); ctx.stroke();

    // حدود
    poly(ctx, pts);
    ctx.strokeStyle = "rgba(46,48,56,0.55)";
    ctx.lineWidth = Math.max(0.8, cam.scale * 0.04);
    ctx.stroke();
  }

  /* ---------- الأوضة الزجاجية ---------- */
  function drawRoom(ctx, cam, room, dep, state, t, isSelected) {
    var lit = room.lit;
    var z0 = room.z, glassH = room.h - room.roof;
    var body = { x: room.x, y: room.y, z: z0, w: room.w, d: room.d, h: glassH };

    // أرضية الأوضة
    var fl = boxFaces(cam, body).top;
    poly(ctx, fl);
    if (lit) {
      var g = ctx.createLinearGradient(fl[0].x, fl[0].y, fl[2].x, fl[2].y);
      g.addColorStop(0, "rgba(255,236,206,0.85)");
      g.addColorStop(1, "rgba(236,238,244,0.55)");
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = "rgba(96,102,116,0.45)";
    }
    ctx.fill();

    // حيطان خلفية — بتدّي عمق للصندوق الزجاجي
    var bodyFaces = boxFaces(cam, body);
    for (var hi = 0; hi < bodyFaces.hidden.length; hi++) {
      var hf = bodyFaces.hidden[hi];
      poly(ctx, hf.pts);
      var hg = ctx.createLinearGradient(hf.pts[0].x, hf.pts[0].y, hf.pts[2].x, hf.pts[2].y);
      if (lit) {
        hg.addColorStop(0, "rgba(255,236,208,0.92)");
        hg.addColorStop(1, "rgba(226,222,214,0.72)");
      } else {
        hg.addColorStop(0, "rgba(74,80,92,0.85)");
        hg.addColorStop(1, "rgba(58,63,74,0.85)");
      }
      ctx.fillStyle = hg;
      ctx.fill();
    }

    // سقف مضاء
    if (lit) {
      var cz = z0 + glassH - 0.18;
      var strips = [
        { x: room.x + 1.1, y: room.y + room.d * 0.26, w: room.w * 0.34, d: room.d * 0.14 },
        { x: room.x + room.w * 0.52, y: room.y + room.d * 0.26, w: room.w * 0.34, d: room.d * 0.14 },
        { x: room.x + 1.1, y: room.y + room.d * 0.62, w: room.w * 0.34, d: room.d * 0.14 },
        { x: room.x + room.w * 0.52, y: room.y + room.d * 0.62, w: room.w * 0.34, d: room.d * 0.14 }
      ];
      ctx.save();
      ctx.shadowColor = "rgba(255,226,180,0.9)";
      ctx.shadowBlur = Math.max(4, cam.scale * 0.7);
      for (var si = 0; si < strips.length; si++) {
        var st = strips[si];
        var q = [proj(cam, st.x, st.y, cz), proj(cam, st.x + st.w, st.y, cz),
                 proj(cam, st.x + st.w, st.y + st.d, cz), proj(cam, st.x, st.y + st.d, cz)];
        poly(ctx, q);
        ctx.fillStyle = "rgba(255,240,214,0.92)";
        ctx.fill();
      }
      ctx.restore();
    }

    // المحتويات
    if (lit) {
      var slots = room.slots || [];
      var i;
      for (i = 0; i < slots.length; i++) drawDesk(ctx, cam, slots[i].x, slots[i].y, z0);
      for (i = 0; i < slots.length && i < room.staff; i++) {
        drawPerson(ctx, cam, slots[i].x + 0.75, slots[i].y + 1.35, z0, dep.accent, t, i * 1.7 + room.x);
      }
      // توهج داخلي دافي
      var c = proj(cam, room.x + room.w / 2, room.y + room.d / 2, z0 + 0.1);
      var rr = room.w * cam.scale * 0.5;
      var rg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rr);
      rg.addColorStop(0, "rgba(255,214,150,0.30)");
      rg.addColorStop(1, "rgba(255,214,150,0)");
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(c.x, c.y, rr, 0, TAU); ctx.fill();
    }

    // الجدران
    var faces = boxFaces(cam, body);
    for (var s = 0; s < faces.sides.length; s++) {
      glassWall(ctx, cam, faces.sides[s], room, dep.accent, lit, t);
    }

    // سقف الأوضة
    var roofBody = { x: room.x - 0.15, y: room.y - 0.15, z: z0 + glassH, w: room.w + 0.3, d: room.d + 0.3, h: room.roof };
    drawSolidBox(ctx, cam, roofBody, "#454852", "#33363e", "#282a31", lit ? 1 : 0.75);

    if (isSelected) {
      var top = boxFaces(cam, body).top;
      poly(ctx, top);
      ctx.strokeStyle = dep.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawSolidBox(ctx, cam, b, topColor, sideA, sideB, dim) {
    var f = boxFaces(cam, b);
    for (var i = 0; i < f.sides.length; i++) {
      var side = f.sides[i];
      poly(ctx, side.pts);
      ctx.fillStyle = shade(side.light > 0.8 ? sideA : sideB, dim);
      ctx.fill();
      ctx.strokeStyle = "rgba(14,15,18,0.35)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    poly(ctx, f.top);
    var g = ctx.createLinearGradient(f.top[0].x, f.top[0].y, f.top[2].x, f.top[2].y);
    g.addColorStop(0, shade(topColor, dim));
    g.addColorStop(1, shade(topColor, dim * 0.82));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(14,15,18,0.45)";
    ctx.stroke();
  }

  function shade(hex, dim) {
    if (dim >= 1) return hex;
    var n = parseInt(hex.slice(1), 16);
    var r = Math.round(((n >> 16) & 255) * dim), g = Math.round(((n >> 8) & 255) * dim), b = Math.round((n & 255) * dim);
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* ---------- الطابق ---------- */
  function drawDeck(ctx, cam, deck, state, t, selectedId, hitRegions) {
    var slab = { x: deck.x, y: deck.y, z: deck.z, w: deck.w, d: deck.d, h: deck.slab };
    drawSolidBox(ctx, cam, slab, "#3f424b", "#484b55", "#2f3138", 1);

    // نسيج خفيف على وش البلاطة
    deckTexture(ctx, cam, deck, slab);

    // خط النيون على حرف البلاطة
    var f = boxFaces(cam, slab);
    var top = f.top;
    ctx.save();
    ctx.strokeStyle = "#ff3b30";
    ctx.shadowColor = "rgba(255,59,48,0.95)";
    ctx.shadowBlur = Math.max(6, cam.scale * 0.9);
    ctx.lineWidth = Math.max(1.2, cam.scale * 0.09);
    poly(ctx, top);
    ctx.stroke();
    ctx.restore();

    // الأوض
    var rooms = deck.rooms.slice().sort(function (a, b) {
      return depthOf(cam, a.x + a.w / 2, a.y + a.d / 2) - depthOf(cam, b.x + b.w / 2, b.y + b.d / 2);
    });
    for (var i = 0; i < rooms.length; i++) {
      var room = rooms[i];
      var dep = state.departments[room.dep];
      drawRoom(ctx, cam, room, dep, state, t, selectedId === deck.id);
    }

    // عمائر على السطح (بس على أعلى طابق)
    if (deck.props) {
      for (var p = 0; p < deck.props.length; p++) drawProp(ctx, cam, deck.props[p], state, t);
    }

    // منطقة الضغط للطابق
    hitRegions.push({ kind: "deck", id: deck.id, poly: top });
  }

  function deckTexture(ctx, cam, deck, slab) {
    var top = deck.z + slab.h;
    var inset = 0.9;
    var corners = [
      proj(cam, deck.x + inset, deck.y + inset, top),
      proj(cam, deck.x + deck.w - inset, deck.y + inset, top),
      proj(cam, deck.x + deck.w - inset, deck.y + deck.d - inset, top),
      proj(cam, deck.x + inset, deck.y + deck.d - inset, top)
    ];
    ctx.save();
    poly(ctx, corners);
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.lineWidth = Math.max(1, cam.scale * 0.06);
    ctx.stroke();
    // خطوط موازية خفيفة
    ctx.strokeStyle = "rgba(255,255,255,0.035)";
    ctx.lineWidth = Math.max(0.8, cam.scale * 0.04);
    for (var i = 1; i < 5; i++) {
      var f = i / 5;
      var a = proj(cam, deck.x + inset, deck.y + inset + (deck.d - 2 * inset) * f, top);
      var b = proj(cam, deck.x + deck.w - inset, deck.y + inset + (deck.d - 2 * inset) * f, top);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.restore();
  }

  function drawProp(ctx, cam, prop, state, t) {
    if (prop.type === "hvac") {
      drawSolidBox(ctx, cam, { x: prop.x, y: prop.y, z: prop.z, w: prop.w, d: prop.d, h: prop.h }, "#4a4c55", "#3d3f47", "#2e3037", 1);
    } else if (prop.type === "panel") {
      var z = prop.z;
      var a = proj(cam, prop.x, prop.y, z + 0.9), b = proj(cam, prop.x + prop.w, prop.y, z + 0.9),
          c = proj(cam, prop.x + prop.w, prop.y + prop.d, z + 0.35), d = proj(cam, prop.x, prop.y + prop.d, z + 0.35);
      poly(ctx, [a, b, c, d]);
      ctx.fillStyle = "#1b2740";
      ctx.fill();
      ctx.strokeStyle = "rgba(120,160,220,0.55)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.strokeStyle = "rgba(120,160,220,0.3)";
      for (var i = 1; i < 4; i++) {
        var f1 = i / 4;
        ctx.beginPath();
        ctx.moveTo(lerp(a.x, d.x, f1), lerp(a.y, d.y, f1));
        ctx.lineTo(lerp(b.x, c.x, f1), lerp(b.y, c.y, f1));
        ctx.stroke();
      }
    } else if (prop.type === "planter") {
      drawSolidBox(ctx, cam, { x: prop.x, y: prop.y, z: prop.z, w: prop.w, d: prop.d, h: 0.55 }, "#3c3e46", "#33353c", "#26282e", 1);
      var c = proj(cam, prop.x + prop.w / 2, prop.y + prop.d / 2, prop.z + 0.55);
      ctx.fillStyle = "rgba(74,120,74,0.95)";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, prop.w * cam.scale * 0.34, prop.w * cam.scale * 0.18, 0, 0, TAU);
      ctx.fill();
    } else if (prop.type === "sign") {
      // لوحة البراند على السطح — بتقرا الاسم من الإعداد
      var base = proj(cam, prop.x, prop.y, prop.z);
      var w = prop.w * cam.scale, h = prop.h * cam.scale;
      ctx.save();
      ctx.shadowColor = "rgba(229,52,43,0.55)";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#e5342b";
      roundRectPath(ctx, base.x - w / 2, base.y - h, w, h, h * 0.22);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,0.96)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      var fs = Math.max(9, h * 0.44);
      var fontOf = function (px) { return "700 " + px + "px 'IBM Plex Sans Arabic', system-ui, sans-serif"; };
      ctx.font = fontOf(fs);
      // الاسم اللاتيني أطول من العربي — نصغّر الخط لحد ما يدخل جوه اللوحة
      var maxW = w * 0.86, tw = ctx.measureText(prop.text).width;
      if (tw > maxW) { fs = Math.max(7, fs * maxW / tw); ctx.font = fontOf(fs); }
      ctx.fillText(prop.text, base.x, base.y - h * 0.52);
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ---------- رسم المشهد كامل ---------- */
  function render(ctx, W, H, cam, state, t) {
    ctx.clearRect(0, 0, W, H);
    drawGround(ctx, W, H, cam);
    drawShadow(ctx, cam, state.decks);
    var hitRegions = [];
    var decks = state.decks.slice().sort(function (a, b) { return a.z - b.z; });
    for (var i = 0; i < decks.length; i++) {
      drawDeck(ctx, cam, decks[i], state, t, state.selectedDeck, hitRegions);
    }
    return hitRegions;
  }

  global.Iso = {
    makeCamera: makeCamera,
    proj: proj,
    render: render,
    pointInPoly: pointInPoly,
    clamp: clamp,
    lerp: lerp,
    ease: ease,
    roundRectPath: roundRectPath
  };
})(window);
