/* ============================================================
   طبقة البيانات الحقيقية: قراءة الشيت + تحويله لطلبات.
   مفيش أي بيانات وهمية هنا — لو المصدر فشل، بيرجع خطأ صريح.
   ============================================================ */
(function (global) {
  "use strict";

  function parseCsv(text) {
    var rows = [], row = [], cur = "", inQ = false, i = 0;
    text = String(text).replace(/^\uFEFF/, "");
    while (i < text.length) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cur += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cur += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ",") { row.push(cur); cur = ""; i++; continue; }
      if (c === "\r") { i++; continue; }
      if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; i++; continue; }
      cur += c; i++;
    }
    if (cur.length || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) {
      return r.some(function (x) { return String(x).trim() !== ""; });
    });
  }

  function urlFor(cfg) {
    if (!cfg || !cfg.source) return "";
    if (cfg.source.type === "csvUrl") return cfg.source.url;
    return "https://docs.google.com/spreadsheets/d/" + cfg.source.sheetId +
      "/gviz/tq?tqx=out:csv&sheet=" + encodeURIComponent(cfg.source.sheetName || "");
  }

  function mapRows(rows, cols) {
    if (!rows.length) return { headers: [], items: [] };
    var headers = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {};
    Object.keys(cols).forEach(function (k) { idx[k] = headers.indexOf(String(cols[k]).trim()); });
    var items = [];
    for (var r = 1; r < rows.length; r++) {
      var o = {}, empty = true;
      Object.keys(cols).forEach(function (k) {
        var v = idx[k] >= 0 ? String(rows[r][idx[k]] == null ? "" : rows[r][idx[k]]).trim() : "";
        o[k] = v;
        if (v) empty = false;
      });
      if (!empty) { o._row = r; items.push(o); }
    }
    return { headers: headers, items: items };
  }

  function parseWhen(v) {
    if (!v) return null;
    var d = new Date(v);
    if (!isNaN(d.getTime())) return d;
    var m = String(v).match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})[ ,]+(\d{1,2}):(\d{2})/);
    if (m) {
      var y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      var dd = new Date(y, +m[2] - 1, +m[1], +m[4], +m[5]);
      if (!isNaN(dd.getTime())) return dd;
    }
    return null;
  }

  function load(cfg) {
    var url = urlFor(cfg);
    var started = new Date();
    if (!url) {
      return Promise.resolve({ ok: false, error: "مفيش مصدر بيانات في الإعداد", url: url, fetchedAt: started });
    }
    return fetch(url, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(function (text) {
        if (/^\s*<(!doctype|html)/i.test(text)) throw new Error("الرد صفحة HTML — الشيت مش متاح للقراءة");
        var parsed = mapRows(parseCsv(text), cfg.columns);
        parsed.items.forEach(function (it) { it._when = parseWhen(it.time); });
        return { ok: true, items: parsed.items, headers: parsed.headers, url: url, fetchedAt: new Date() };
      })
      .catch(function (e) {
        var msg = e && e.message ? e.message : "فشل تحميل البيانات";
        if (/failed to fetch|networkerror|load failed/i.test(msg)) {
          msg = "مش قادر أوصل للشيت من الصفحة — إما الشيت مش متاح للقراءة باللينك، أو اتصال النت قطع.";
        }
        return { ok: false, error: msg, url: url, fetchedAt: new Date() };
      });
  }

  global.BuildingData = { load: load, parseCsv: parseCsv, mapRows: mapRows, urlFor: urlFor, parseWhen: parseWhen };
})(window);
