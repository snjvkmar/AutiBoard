/* =====================================================================
   CARE LOOP — shared by the grown-up pages (modes.js, checkin.html,
   summary.html): loads the framework, activities and the family's
   check-ins / plan / practice notes, scores them, suggests a plan and
   draws the spider chart. No page-specific DOM in here except spider().
   ===================================================================== */
(function () {
  "use strict";
  var L = window.L || function (en) { return en; };
  var tx = window.tx || function (o) { return o && o.en || ""; };
  var DAY = 864e5;

  function api(path, opts) {
    opts = opts || {}; opts.credentials = "same-origin";
    if (opts.json !== undefined) { opts.body = JSON.stringify(opts.json); opts.headers = { "content-type": "application/json" }; opts.method = opts.method || "POST"; }
    return fetch("api/" + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || String(r.status)); e.status = r.status; throw e; }
        return d;
      });
    });
  }

  /* every activity the plan can use: home tiles + do-together cards */
  function activities(stories, together) {
    var HIDE = { "norsk-vocab": 1 };   // still in Kid zone, but not offered as a grown-up activity or in plans
    var out = (stories || []).filter(function (s) { return !HIDE[s.id]; }).map(function (s) {
      return { id: s.id, title: s.title, goal: s.goal || s.title, skills: s.skills || [], link: s.link || "", cover: s.cover, coverImg: s.coverImg, kind: "app" };
    });
    ((together && together.cards) || []).forEach(function (c) {
      out.push({ id: "together:" + c.id, title: c.title, goal: c.title, skills: c.skills || [], link: "together.html?c=" + encodeURIComponent(c.id),
        cover: c.emoji, kind: "together", minutes: c.minutes });
    });
    return out;
  }

  var cache = null;
  function load(force) {
    if (cache && !force) return cache;
    var me = api("me").catch(function () { return null; });
    var fw = window.loadData("framework");
    var st = window.loadData("stories").catch(function () { return []; });
    var tg = window.loadData("together").catch(function () { return null; });
    var care = api("care").catch(function () { return null; });
    cache = Promise.all([me, fw, st, tg, care]).then(function (r) {
      var d = { me: r[0], fw: r[1], stories: r[2], together: r[3], acts: activities(r[2], r[3]), care: r[4] };
      d.skills = {}; d.dims = {};
      d.fw.dimensions.forEach(function (dim) {
        d.dims[dim.id] = dim;
        dim.skills.forEach(function (s) { d.skills[s.id] = { skill: s, dim: dim }; });
      });
      return d;
    });
    return cache;
  }

  /* ---------- scoring ---------- */
  function completed(checkins) {
    return (checkins || []).filter(function (c) { return c.completedAt; }).sort(function (a, b) { return a.completedAt - b.completedAt; });
  }
  // completed check-ins, then an unfinished one (if any): its answers count as the latest, so
  // Progress, the spider chart and the home panel move as soon as an answer is saved
  function withOpen(checkins) {
    var open = (checkins || []).filter(function (c) { return !c.completedAt && c.answers && Object.keys(c.answers).length; })
      .sort(function (a, b) { return (a.startedAt || 0) - (b.startedAt || 0); });
    return completed(checkins).concat(open);
  }
  function mean(xs) { return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : null; }
  // average level of the answered questions in a list; "not sure" (null) and unanswered are left out
  // every answer is put on one 0..3 line: parent questions are 1..3 already; skill items with their
  // own 0..4 scale become score / 4 * 3, so a skill's level is (sum of scores / sum of maximums)
  function qMax(q) { return q.scale ? Math.max.apply(null, q.scale.map(function (s) { return s.value; })) : 3; }
  function norm(q, v) { return v === null || v === undefined ? v : v * 3 / qMax(q); }
  function scoreOf(checkin, questions) {
    var v = questions.map(function (q) { return norm(q, checkin.answers[q.id]); }).filter(function (x) { return x !== null && x !== undefined; });
    return { score: mean(v), answered: v.length, total: questions.length };
  }
  function dimQuestions(dim) { var q = []; dim.skills.forEach(function (s) { q = q.concat(s.questions); }); return q; }
  // per dimension: the latest completed check-in that covered it, and the one before
  function dimScores(fw, checkins) {
    var done = withOpen(checkins);
    return fw.dimensions.map(function (dim) {
      var qs = dimQuestions(dim), hits = [];
      done.forEach(function (c) { var s = scoreOf(c, qs); if (s.answered) hits.push({ c: c, s: s }); });
      var now = hits[hits.length - 1], prev = hits[hits.length - 2];
      return {
        dim: dim,
        now: now ? now.s.score : null, prev: prev ? prev.s.score : null,
        at: now ? now.c.completedAt : null,
        faded: !!now && now.s.answered < now.s.total / 2,
      };
    });
  }
  function skillScore(checkin, skill) { return scoreOf(checkin, skill.questions).score; }
  function skillHistory(checkins, skill) {
    return withOpen(checkins).map(function (c) { return { at: c.completedAt || null, score: skillScore(c, skill) }; })
      .filter(function (h) { return h.score !== null; });
  }
  function latestSkill(checkins, skill) { var h = skillHistory(checkins, skill); return h.length ? h[h.length - 1].score : null; }
  // Skill Mapper scale: 1 = Beginner (33%), 2 = Learner (67%), 3 = Expert (100%); index 0 is unused
  var WORDS = [["Not checked yet", "Ikke kartlagt ennå"], ["Beginner", "Nybegynner"], ["Learner", "Lærer"], ["Expert", "Ekspert"]];
  function step(score) { return score === null ? -1 : score < 1.5 ? 1 : score < 2.5 ? 2 : 3; }   // below 50% Beginner, below 83% Learner
  function word(score, lang) {
    var s = step(score); if (s < 0) return L("Not checked yet", "Ikke kartlagt ennå");
    return WORDS[s][(lang || window.LANG) === "no" ? 1 : 0];
  }

  /* ---------- plan suggestion: simple rules a parent can follow ----------
     1. skills rated Beginner or Learner come first (Expert is never suggested) (practice pays off most there)
     2. areas chosen in the latest check-in come first
     3. at most one skill per area while there are other areas to pick from, three in all
     4. each skill gets up to two app activities and one do-together card            */
  function actsFor(d, skillId) {
    var all = d.acts.filter(function (a) { return a.skills.indexOf(skillId) >= 0; });
    var app = all.filter(function (a) { return a.kind === "app"; }).slice(0, 2);
    var tog = all.filter(function (a) { return a.kind === "together"; }).slice(0, 1);
    return app.concat(tog).map(function (a) { return a.id; });
  }
  function candidates(d) {
    var checkins = d.care ? d.care.checkins : [];
    var done = completed(checkins), last = done[done.length - 1];
    var chosen = last ? last.dims : [];
    var list = [];
    Object.keys(d.skills).forEach(function (sid) {
      var sk = d.skills[sid], score = latestSkill(checkins, sk.skill);
      if (score === null) return;
      var s = step(score);
      var pri = chosen.indexOf(sk.dim.id) >= 0;
      var band = s === 1 || s === 2 ? 0 : s === 0 ? 1 : 2;           // Beginner/Learner, never Expert
      if (band === 2) return;
      list.push({ skill: sid, score: score, band: band, pri: pri, dim: sk.dim.id });
    });
    list.sort(function (a, b) { return a.band - b.band || (b.pri - a.pri) || b.score - a.score; });
    return list.map(function (c) {
      var sk = d.skills[c.skill];
      var dimT = sk.dim.title;
      var reason = {
        en: "Rated " + WORDS[step(c.score)][0] + " at the last check-in" + (c.pri ? ", in an area you chose (" + dimT.en + ")." : "."),
        no: "Vurdert som «" + WORDS[step(c.score)][1] + "» ved forrige kartlegging" + (c.pri ? ", i et område du valgte (" + (dimT.no || dimT.en) + ")." : "."),
      };
      return { skill: c.skill, dim: c.dim, reason: reason, activities: actsFor(d, c.skill) };
    });
  }
  function suggest(d) {
    var all = candidates(d), pick = [], used = {};
    all.forEach(function (c) { if (pick.length < 3 && !used[c.dim]) { pick.push(c); used[c.dim] = 1; } });
    all.forEach(function (c) { if (pick.length < 3 && pick.indexOf(c) < 0) pick.push(c); });
    return { pick: pick, all: all };
  }

  /* ---------- today ---------- */
  function actById(d, id) { return d.acts.filter(function (a) { return a.id === id; })[0]; }
  function todayItems(d) {
    var plan = d.care && d.care.plan;
    if (!plan) return [];
    var day = Math.floor((Date.now() - plan.createdAt) / DAY);
    return plan.focus.map(function (f) {
      var acts = f.activities.map(function (id) { return actById(d, id); }).filter(Boolean);
      if (!acts.length) return null;
      var a = acts[day % acts.length];
      return { id: a.id, skill: f.skill, title: a.title, goal: a.goal, link: a.link, cover: a.cover, coverImg: a.coverImg, kind: a.kind };
    }).filter(Boolean);
  }
  function lastCheckin(d) { var c = completed(d.care && d.care.checkins); return c[c.length - 1] || null; }
  function nextCheckin(d) {
    var last = lastCheckin(d); if (!last) return null;
    return last.completedAt + (d.care.weeks || 8) * 7 * DAY;
  }
  function practiceCounts(d, skillId, since) {
    var c = { alone: 0, help: 0, "not-today": 0 };
    ((d.care && d.care.practice) || []).forEach(function (p) { if (p.skill === skillId && p.at >= (since || 0) && c[p.result] !== undefined) c[p.result]++; });
    return c;
  }
  function fmtDate(t) {
    try { return new Date(t).toLocaleDateString(window.LANG === "no" ? "nb-NO" : "en-GB", { day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return new Date(t).toDateString(); }
  }

  /* ---------- spider chart ---------- */
  var NS = "http://www.w3.org/2000/svg";
  // one colour per pillar, in framework order
  // warm pillar palette, from the Strengths map reference design
  var PILLAR_COLORS = ["#8B3A1F", "#CF5B35", "#D9912A", "#6E9A4B", "#3F6B55", "#075E5A", "#2F6C8E", "#4C5D9A", "#74518E", "#A14466"];
  function pillarColor(i) { return PILLAR_COLORS[i % PILLAR_COLORS.length]; }
  function spider(svg, rows, opts) {
    opts = opts || {};
    var w = svg.clientWidth || 320, mini = w < 300;
    var pad = mini ? w * 0.25 : Math.min(120, w * 0.27);
    var h = opts.dotsOnly ? w * (opts.big ? 0.9 : 0.84) : Math.min(w * 0.86, 560);
    var r = opts.dotsOnly ? w * (opts.big ? 0.34 : 0.29) : Math.min(w / 2 - pad, h / 2 - (mini ? 22 : 34)), cx = w / 2, cy = h / 2, n = rows.length;
    svg.setAttribute("viewBox", "0 0 " + w + " " + h); svg.setAttribute("height", h);
    function pt(i, v) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * r * v / 3, cy + Math.sin(a) * r * v / 3]; }
    function poly(vals) { return vals.map(function (v, i) { return pt(i, v || 0).join(","); }).join(" "); }
    var o = "";
    var gridC = opts.dotsOnly ? "#DCC3BC" : "var(--line)", spokeC = opts.dotsOnly ? "#E9E5E3" : "var(--line)";
    for (var k = 1; k <= 3; k++) o += '<polygon points="' + poly(rows.map(function () { return k; })) + '" fill="none" stroke="' + gridC + '" stroke-width="1.2"/>';
    rows.forEach(function (row, i) { var p = pt(i, 3); o += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '" stroke="' + spokeC + '"/>'; });
    if (!mini) [1, 2, 3].forEach(function (k) {
      var p = pt(0, k);
      if (opts.dotsOnly) o += '<text x="' + (p[0] + w * 0.013) + '" y="' + (p[1] + w * 0.026) + '" class="sp-ring" style="font-size:' + Math.max(11, Math.round(w * 0.021)) + 'px">' + esc(WORDS[k][window.LANG === "no" ? 1 : 0]) + "</text>";
      else o += '<text x="' + (p[0] + 6) + '" y="' + (p[1] + 4) + '" class="sp-ring">' + esc(WORDS[k][window.LANG === "no" ? 1 : 0]) + "</text>";
    });
    if (rows.some(function (x) { return x.prev !== null; }))
      o += '<polygon points="' + poly(rows.map(function (x) { return x.prev; })) + '" fill="none" stroke="var(--ink-soft)" stroke-width="2" stroke-dasharray="5 4"/>';
    if (rows.some(function (x) { return x.now !== null; })) {
      var shapeC = opts.dotsOnly ? "#8B3A1F" : "var(--accent)";
      o += '<polygon points="' + poly(rows.map(function (x) { return x.now; })) + '" fill="' + shapeC + '" fill-opacity=".18" stroke="' + shapeC + '" stroke-width="2.5" stroke-linejoin="round"/>';
      rows.forEach(function (x, i) { if (x.now === null) return; var p = pt(i, x.now); o += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (mini ? 3 : 6) + '" fill="' + pillarColor(i) + '" stroke="#fff" stroke-width="2"' + (x.faded ? ' fill-opacity=".4"' : "") + "/>"; });
    }
    if (opts.dotsOnly) {
      rows.forEach(function (x, i) { var p = pt(i, 3.33); o += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + Math.max(6, w * 0.012) + '" fill="' + pillarColor(i) + '"><title>' + esc(tx(x.dim.title)) + "</title></circle>"; });
      o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.max(5, w * 0.011) + '" fill="#DCC3BC"/>';
      svg.innerHTML = o; svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", L("Spider chart: ", "Edderkoppdiagram: ") + rows.map(function (x) { return tx(x.dim.title) + " " + word(x.now); }).join(", "));
      return;
    }
    rows.forEach(function (x, i) { var p = pt(i, 3); o += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (mini ? 2.5 : 4) + '" fill="' + pillarColor(i) + '"/>'; });
    rows.forEach(function (x, i) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), off = mini ? 8 : 16;
      var X = cx + c * (r + off), Y = cy + s * (r + off);
      var anc = Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end";
      var label = tx(mini ? x.dim.short : x.dim.title), lines = label.split(" ");
      if (lines.length > 2) lines = [lines.slice(0, Math.ceil(lines.length / 2)).join(" "), lines.slice(Math.ceil(lines.length / 2)).join(" ")];
      if (x.now === null) lines.push(L("not checked", "ikke kartlagt"));
      else if (x.faded) lines.push(L("few answers", "få svar"));
      var lh = mini ? 12 : 16;
      var y0 = Y + (s > 0.3 ? 10 : s < -0.3 ? -(lines.length - 1) * lh - 2 : 4 - (lines.length - 1) * lh / 2);
      var nl = lines.length - (x.now === null || x.faded ? 1 : 0);
      o += '<text class="sp-label' + (mini ? " mini" : "") + '" text-anchor="' + anc + '" x="' + X + '" y="' + y0 + '">' +
        lines.map(function (l, j) { return '<tspan x="' + X + '" dy="' + (j ? lh : 0) + '"' + (j < nl ? ' fill="' + pillarColor(i) + '" font-weight="700"' : ' class="sp-note"') + '>' + esc(l) + "</tspan>"; }).join("") + "</text>";
    });
    svg.innerHTML = o;
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", L("Spider chart: ", "Edderkoppdiagram: ") + rows.map(function (x) { return tx(x.dim.title) + " " + word(x.now); }).join(", "));
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function spiderLive(svg, rows, opts) {
    spider(svg, rows, opts);
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { spider(svg, rows, opts); }); ro.observe(svg); }
  }

  /* ---------- practice notes: saved now, or queued until online ---------- */
  var QKEY = "ab.pq";
  function queue() { try { return JSON.parse(localStorage.getItem(QKEY)) || []; } catch (e) { return []; } }
  function setQueue(q) { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch (e) {} }
  function addPractice(note) {
    return api("practice", { json: note }).catch(function (e) {
      if (e.status && e.status < 500) throw e;                       // refused: don't keep it
      var q = queue(); q.push(note); setQueue(q.slice(-200));
    });
  }
  function flush() {
    var q = queue(); if (!q.length) return;
    setQueue([]);
    q.reduce(function (p, n) { return p.then(function () { return api("practice", { json: n }).catch(function (e) { if (!e.status || e.status >= 500) { var r = queue(); r.push(n); setQueue(r); } }); }); }, Promise.resolve());
  }
  addEventListener("online", flush);
  setTimeout(flush, 3000);

  window.Care = {
    api: api, load: load, withOpen: withOpen, dimScores: dimScores, skillHistory: skillHistory, latestSkill: latestSkill, skillScore: skillScore,
    word: word, step: step, norm: norm, qMax: qMax, suggest: suggest, candidates: candidates, todayItems: todayItems, actById: actById,
    lastCheckin: lastCheckin, nextCheckin: nextCheckin, completed: completed, practiceCounts: practiceCounts,
    fmtDate: fmtDate, spider: spiderLive, pillarColor: pillarColor, addPractice: addPractice, esc: esc, DAY: DAY,
  };
})();
