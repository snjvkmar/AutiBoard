/* =====================================================================
   TWO MODES on the home page (index.html).
   - Grown-up home: tabs Today, Progress, Activities, Family.
   - Child mode: the picture grid only, plus today's plan as a strip.
     Leaving it takes the lock in the corner and the parent PIN
     (lock.js; a sum question until a PIN is set). The mode is
     remembered on this device (ab.mode). After 30 minutes with no
     activity the grown-up home goes back to child mode.
   - A plan run (ab.run): the child does today's activities in order;
     between them the grown-up gets a two-tap practice note.
   app.js still runs the grid and the story player; this file only shows
   one mode or the other (body.mode-grown / body.mode-child).
   ===================================================================== */
(function () {
  "use strict";
  var KEY = "ab.mode", TAB = "ab.tab", RUN = "ab.run";
  var $ = function (id) { return document.getElementById(id); };
  var L = window.L || function (en) { return en; };
  var tx = window.tx || function (o) { return o && o.en || ""; };
  function get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function put(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }

  var ME = null;          // /api/me (null offline): role and what this person may do
  var D = null;           // Care.load(): framework, activities, check-ins, plan, practice
  var child = "";         // the child's first name

  /* ---------- switching ---------- */
  function setMode(m) {
    put(KEY, m);
    document.body.classList.toggle("mode-child", m === "child");
    document.body.classList.toggle("mode-grown", m !== "child");
    $("grown").hidden = m === "child";
    if (m === "child") { window.scrollTo(0, 0); renderStrip(); }
  }
  function openStory(storyId) {                      // app.js opens a story on popstate
    history.pushState({ id: storyId }, "", "#" + storyId);
    window.dispatchEvent(new PopStateEvent("popstate", { state: { id: storyId } }));
  }
  function openActivity(a) {
    goChild(function () { if (a.link) location.href = a.link; else openStory(a.id); });
  }

  /* ---------- leaving child mode: the lock opens the PIN pad ---------- */
  var Lock = window.AbLock;
  var hold = $("exitHold");
  hold.setAttribute("aria-label", L("Grown-ups: enter your PIN", "Voksne: skriv inn PIN-koden"));
  hold.title = L("Grown-ups", "Voksne");
  hold.addEventListener("click", askGrownUp);
  hold.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  var onCancel = null;            // what the dialog's bottom button does
  function closeGate() { $("gate").hidden = true; $("gate").onkeydown = null; }
  $("gateCancel").addEventListener("click", function () { var fn = onCancel; closeGate(); if (fn) fn(); });
  function backToLock() { hold.focus(); }
  function toGrown() { closeGate(); if (Lock) Lock.touch(); setMode("grown"); showTab("today"); }
  function askGrownUp() {
    if (Lock && Lock.hasPin()) pinPad({ title: L("For grown-ups: enter your PIN", "For voksne: skriv inn PIN-koden"), len: Lock.pinLength(), check: true,
      cancel: L("Back to activities", "Tilbake til aktivitetene"), onCancel: backToLock, forgot: true, done: toGrown });
    else askSum();
  }
  // no PIN set yet: the old grown-up sum question, so nobody is locked out
  function askSum() {
    var a = 3 + Math.floor(Math.random() * 7), b = 2 + Math.floor(Math.random() * 8), answer = a + b;
    var opts = [answer], d = [-3, -2, -1, 1, 2, 3];
    while (opts.length < 4) { var o = answer + d[Math.floor(Math.random() * d.length)]; if (opts.indexOf(o) < 0) opts.push(o); }
    opts.sort(function () { return Math.random() - 0.5; });
    $("gateT").textContent = L("For grown-ups. Set a PIN in Family to make this safer.", "For voksne. Lag en PIN-kode under Familie for å gjøre dette tryggere.");
    $("gateQ").textContent = a + " + " + b + " = ?";
    var box = $("gateOpts"); box.textContent = ""; box.className = "g-gate-opts";
    opts.forEach(function (n) {
      var btn = el("button", "g-btn plain", String(n)); btn.type = "button";
      btn.addEventListener("click", function () { if (n === answer) toGrown(); else askSum(); });
      box.appendChild(btn);
    });
    $("gateCancel").textContent = L("Back to activities", "Tilbake til aktivitetene");
    onCancel = backToLock;
    $("gate").hidden = false;
    box.firstChild.focus();
  }

  /* A number pad in the gate dialog.
     o = { title, len, check (compare with the saved PIN), cancel, onCancel, forgot, done(pin) } */
  function pinPad(o) {
    var typed = "", busy = false, waitTimer = null;
    $("gateT").textContent = o.title;
    var q = $("gateQ"); q.textContent = "";
    var dots = el("span", "pin-dots"); dots.setAttribute("aria-live", "polite");
    var msg = el("p", "pin-msg"); msg.setAttribute("role", "status");
    q.appendChild(dots);
    var box = $("gateOpts"); box.textContent = ""; box.className = "pin-pad";
    function draw() {
      dots.textContent = "";
      for (var i = 0; i < o.len; i++) dots.appendChild(el("span", "pin-dot" + (i < typed.length ? " on" : "")));
      dots.setAttribute("aria-label", typed.length + " / " + o.len);
    }
    function waiting() {
      var w = o.check && Lock.waitLeft();
      clearTimeout(waitTimer);
      if (!w) return false;
      msg.textContent = L("Too many tries. Wait " + Math.ceil(w / 1000) + " seconds.", "For mange forsøk. Vent " + Math.ceil(w / 1000) + " sekunder.");
      waitTimer = setTimeout(function () { if (!waiting()) msg.textContent = ""; }, 1000);
      return true;
    }
    function press(k) {
      if (busy || waiting()) return;
      if (k === "del") typed = typed.slice(0, -1);
      else if (typed.length < o.len) typed += k;
      msg.textContent = ""; draw();
      if (typed.length < o.len) return;
      if (!o.check) { var t = typed; typed = ""; o.done(t); return; }
      busy = true;
      Lock.check(typed).then(function (ok) {
        busy = false;
        if (ok) { typed = ""; o.done(); return; }
        typed = ""; draw();
        if (!waiting()) msg.textContent = L("Wrong PIN. Try again.", "Feil PIN-kode. Prøv igjen.");
        dots.classList.remove("shake"); void dots.offsetWidth; dots.classList.add("shake");
      });
    }
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].forEach(function (k) {
      if (!k) { box.appendChild(el("span")); return; }
      var b = el("button", "g-btn plain", k === "del" ? "⌫" : k); b.type = "button";
      if (k === "del") b.setAttribute("aria-label", L("Delete", "Slett"));
      b.addEventListener("click", function () { press(k); });
      box.appendChild(b);
    });
    box.appendChild(msg);
    if (o.forgot) {
      var f = el("button", "pin-forgot", L("Forgot the PIN?", "Glemt PIN-koden?")); f.type = "button";
      f.addEventListener("click", function () {
        msg.textContent = L("The PIN is kept only on this device. To reset it, remove the website data for AutiBoard in the browser settings and sign in again. Saved progress comes back from your account.",
          "PIN-koden lagres bare på denne enheten. For å nullstille den, slett nettstedsdata for AutiBoard i nettleserinnstillingene og logg inn igjen. Lagret fremgang hentes fra kontoen din.");
      });
      box.appendChild(f);
    }
    $("gate").onkeydown = function (e) {
      if (/^\d$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === "Backspace") { press("del"); e.preventDefault(); }
      else if (e.key === "Escape") $("gateCancel").click();
    };
    $("gateCancel").textContent = o.cancel || L("Cancel", "Avbryt");
    onCancel = o.onCancel || null;
    draw(); waiting();
    $("gate").hidden = false;
    box.querySelector("button").focus();
  }

  // choose a new PIN: type it, then type it again
  function setupPin(len, then) {
    pinPad({ title: L("Choose a " + len + "-digit PIN", "Velg en PIN-kode med " + len + " sifre"), len: len, done: function (first) {
      pinPad({ title: L("Type the same PIN again", "Skriv den samme PIN-koden igjen"), len: len, done: function (second) {
        if (first !== second) { setupPin(len, then); $("gateT").textContent = L("The PINs did not match. Choose a " + len + "-digit PIN", "PIN-kodene var ikke like. Velg en PIN-kode med " + len + " sifre"); return; }
        Lock.setPin(first).then(function () { closeGate(); if (then) then(true); })
          .catch(function () { closeGate(); alertMsg(L("This browser cannot save a PIN.", "Denne nettleseren kan ikke lagre en PIN-kode.")); });
      } });
    } });
  }
  // the saved PIN first, then fn
  function withPin(title, fn) {
    pinPad({ title: title, len: Lock.pinLength(), check: true, forgot: true, done: function () { closeGate(); fn(); } });
  }
  function alertMsg(text) { var m = $("pinStatus"); if (m) m.textContent = text; }

  // going from the grown-up home to the child: offer a PIN once per visit if none is set
  function goChild(then) {
    then = then || function () {};
    var asked = false; try { asked = !!sessionStorage.getItem("ab.pinAsked"); } catch (e) {}
    if (!Lock || !Lock.canHash || Lock.hasPin() || asked || !document.body.classList.contains("mode-grown")) { setMode("child"); then(); return; }
    try { sessionStorage.setItem("ab.pinAsked", "1"); } catch (e) {}
    var go = function () { setMode("child"); then(); };
    chooseLen(L("Before you start", "Før dere starter"), L("Set a grown-up PIN?", "Lage en PIN-kode for voksne?"),
      L("The PIN is needed to leave the activities and come back to these grown-up pages.", "PIN-koden trengs for å gå fra aktivitetene og tilbake til voksensidene."),
      L("Not now", "Ikke nå"), go, go);
  }
  // pick 4 or 6 digits, then set the PIN; then(true) when saved
  function chooseLen(title, question, text, cancelText, cancelFn, then) {
    $("gateT").textContent = title;
    $("gateQ").textContent = question;
    var box = $("gateOpts"); box.textContent = ""; box.className = "g-note-opts";
    if (text) box.appendChild(el("p", "g-muted", text));
    button(box, L("4-digit PIN", "PIN-kode med 4 sifre"), "", function () { setupPin(4, then); });
    button(box, L("6-digit PIN", "PIN-kode med 6 sifre"), "plain", function () { setupPin(6, then); });
    $("gateCancel").textContent = cancelText;
    onCancel = cancelFn;
    $("gate").hidden = false;
    box.querySelector("button").focus();
  }

  /* ---------- plan run: strip, notes, all done ---------- */
  function run() { try { var r = JSON.parse(localStorage.getItem(RUN)); return r && r.day === today() ? r : null; } catch (e) { return null; } }
  function saveRun(r) { put(RUN, r ? JSON.stringify(r) : null); }
  function startRun(items, low) {
    if (items.length) saveRun({ day: today(), items: items, i: 0, started: false, low: !!low });
    goChild();
  }
  function renderStrip() {
    var r = run(), nav = $("runStrip"); nav.textContent = "";
    nav.hidden = !r || document.body.classList.contains("mode-grown");
    if (!r || nav.hidden) return;
    r.items.forEach(function (it, k) {
      var b = el("button", "run-step" + (k < r.i ? " done" : k === r.i ? " now" : "")); b.type = "button";
      var cov = el("span", "run-cover"); cov.setAttribute("aria-hidden", "true");
      if (it.coverImg) { var im = el("img"); im.src = it.coverImg; im.alt = ""; cov.appendChild(im); } else cov.textContent = it.cover || "⭐";
      b.appendChild(el("span", "run-word", k < r.i ? "✓" : k === r.i ? L("Now", "Nå") : L("Then", "Så")));
      b.appendChild(cov);
      b.appendChild(el("span", "run-t", tx(it.title)));
      b.disabled = k !== r.i;
      b.setAttribute("aria-label", (k < r.i ? L("Done: ", "Ferdig: ") : k === r.i ? L("Now: ", "Nå: ") : L("Then: ", "Så: ")) + tx(it.title));
      b.addEventListener("click", function () { r.started = true; saveRun(r); openActivity(it); });
      nav.appendChild(b);
    });
    var end = el("span", "run-step end" + (r.i >= r.items.length ? " now" : ""));
    end.appendChild(el("span", "run-word", L("All done", "Ferdig")));
    var star = el("span", "run-cover", "⭐"); star.setAttribute("aria-hidden", "true"); end.appendChild(star);
    nav.appendChild(end);
  }
  // back on the home page after a plan activity: ask the grown-up how it went
  function maybeNote() {
    var r = run();
    if (!r || !r.started || document.body.classList.contains("mode-grown") || $("library").hidden) return;
    var it = r.items[r.i]; if (!it) return;
    var mood = null;
    $("noteT").textContent = L("For the grown-up · " + tx(it.title), "For den voksne · " + tx(it.title));
    $("noteQ").textContent = L("How did it go?", "Hvordan gikk det?");
    $("noteMoodT").textContent = L("Mood (optional)", "Humør (valgfritt)");
    var mb = $("noteMood"); mb.textContent = "";
    [["calm", "😌", L("Calm", "Rolig")], ["ok", "🙂", L("OK", "OK")], ["upset", "😣", L("Upset", "Lei seg")]].forEach(function (m) {
      var b = el("button", "g-btn plain", m[1] + " " + m[2]); b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () { mood = mood === m[0] ? null : m[0]; mb.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", "false"); }); if (mood) b.setAttribute("aria-pressed", "true"); });
      mb.appendChild(b);
    });
    var rb = $("noteRes"); rb.textContent = "";
    [["alone", L("Did it alone", "Gjorde det selv")], ["help", L("With help", "Med hjelp")], ["not-today", L("Not today", "Ikke i dag")]].forEach(function (x) {
      var b = el("button", "g-btn", x[1]); b.type = "button";
      b.addEventListener("click", function () {
        if (window.Care) Care.addPractice({ activity: it.id, skill: it.skill || "", result: x[0], mood: mood, lowEnergy: !!r.low }).catch(function () {});
        next(r);
      });
      rb.appendChild(b);
    });
    $("noteSkip").textContent = L("Skip the note", "Hopp over notatet");
    $("noteSkip").onclick = function () { next(r); };
    $("note").hidden = false;
    rb.firstChild.focus();
  }
  function next(r) {
    $("note").hidden = true;
    r.i++; r.started = false; saveRun(r);
    renderStrip();
    if (r.i >= r.items.length) {
      $("allDoneT").textContent = L("All done!", "Ferdig!");
      $("allDoneBtn").textContent = L("Play", "Lek");
      $("allDone").hidden = false;
      $("allDoneBtn").onclick = function () { $("allDone").hidden = true; saveRun(null); renderStrip(); };
    }
  }
  // stories open inside this page: notice when the grid shows again
  if (window.MutationObserver) new MutationObserver(function () { if (!$("library").hidden) maybeNote(); })
    .observe($("library"), { attributes: true, attributeFilter: ["hidden"] });

  /* ---------- pages: home (today + two cards), progress, activities, settings (family) ----------
     The white top bar has AutiBoard (back to home) and a settings button; there is no bottom nav. */
  var TABS = [
    ["today", L("Home", "Hjem")],
    ["progress", L("Progress", "Fremgang"), L("Check-ins and how things are going", "Kartlegging og hvordan det går")],
    ["activities", L("Activities", "Aktiviteter"), L("Everything your child can do here", "Alt barnet kan gjøre her")],
    ["family", L("Settings", "Innstillinger")],
  ];
  $("gHome").addEventListener("click", function (e) { e.preventDefault(); showTab("today"); });
  $("gHome").setAttribute("aria-label", L("AutiBoard, home", "AutiBoard, hjem"));
  $("gSettings").setAttribute("aria-label", L("Settings", "Innstillinger"));
  $("gKid").setAttribute("aria-label", L("Kid zone", "Barnesonen")); $("gKid").title = L("Kid zone", "Barnesonen");
  $("gKid").addEventListener("click", function () { goChild(); });
  $("gBack").setAttribute("aria-label", L("Back to home", "Tilbake til hjem"));
  $("gBack").addEventListener("click", function () { showTab("today"); });
  $("gActs").setAttribute("aria-label", L("More activities", "Flere aktiviteter")); $("gActs").title = L("More activities", "Flere aktiviteter");
  $("gActs").addEventListener("click", function () { showTab("activities"); });
  // the gear opens settings; on the settings page it turns into a close (X) that goes back to the page before
  var GEAR = $("gSettings").innerHTML, PREV = "today";
  var CLOSE = '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $("gSettings").addEventListener("click", function () {
    if (CUR === "family") { showTab(PREV); return; }
    if (CUR === "progress") { showTab("today"); return; }
    PREV = CUR; SET = "home"; try { sessionStorage.setItem("ab.set", "home"); } catch (e) {}
    renderFamily(); showTab("family");
  });
  [].forEach.call(document.querySelectorAll("#homeCards .g-tile"), function (b) {
    var t = b.dataset.tab === "kid" ? ["kid", L("Kid zone", "Barnesonen"), L("Picture activities for your child", "Bildeaktiviteter for barnet")]
      : TABS.filter(function (x) { return x[0] === b.dataset.tab; })[0];
    b.querySelector("b").textContent = t[1]; b.querySelector(".g-muted").textContent = t[2];
    b.addEventListener("click", function () {
      if (t[0] === "kid") goChild(); else if (b.dataset.go) location.href = b.dataset.go; else showTab(t[0]);
    });
  });
  // Progress card: "Start your first check-in" until one is started, "Continue check-in" while one is open,
  // then the usual Progress page once a check-in is done
  function renderTiles() {
    document.querySelector('#homeCards [data-tab="kid"] .g-muted').textContent = child
      ? L("Picture activities for " + child, "Bildeaktiviteter for " + child) : L("Picture activities for your child", "Bildeaktiviteter for barnet");
    var b = document.querySelector('#homeCards [data-tab="progress"]'), sub = b.querySelector(".g-muted");
    delete b.dataset.go; sub.textContent = TABS[1][2]; sub.classList.remove("g-cta");
    if (!D || !D.care || !D.care.consent || !can("checkIn") || Care.lastCheckin(D)) return;
    var open = (D.care.checkins || []).some(function (x) { return !x.completedAt; });
    sub.textContent = open ? L("Continue check-in", "Fortsett kartleggingen") : L("Start your first check-in", "Start den første kartleggingen");
    b.dataset.go = "checkin"; sub.classList.add("g-cta");
  }
  var CUR = "today";
  function showTab(name) {
    if (!TABS.some(function (t) { return t[0] === name; })) name = "today";
    CUR = name;
    TABS.forEach(function (t) { $("tab-" + t[0]).hidden = t[0] !== name; });
    $("homeCards").hidden = true;   // home now shows the activities and progress directly (homeLayout)
    // on settings and on Progress the gear becomes a close (X)
    $("gSettings").innerHTML = name === "family" || name === "progress" ? CLOSE : GEAR;
    $("gSettings").setAttribute("aria-label", name === "family" ? L("Close settings", "Lukk innstillinger") : name === "progress" ? L("Close", "Lukk") : L("Settings", "Innstillinger"));
    renderHello();
    try { sessionStorage.setItem(TAB, name); } catch (e) {}
    window.scrollTo(0, 0);
    if (name === "progress") renderProgress();          // the chart measures its width when visible
  }

  function card(parent, title, text) {
    var c = el("div", "g-card");
    if (title) c.appendChild(el("h2", "", title));
    if (text) c.appendChild(el("p", "", text));
    parent.appendChild(c);
    return c;
  }
  function linkBtn(parent, href, text, plain) {
    var a = el("a", "g-btn" + (plain ? " plain" : ""), text); a.href = href; parent.appendChild(a); return a;
  }
  function button(parent, text, cls, fn) { var b = el("button", "g-btn" + (cls ? " " + cls : ""), text); b.type = "button"; b.addEventListener("click", fn); parent.appendChild(b); return b; }
  var can = function (k) { return !ME || !ME.can || ME.can[k]; };        // offline: show everything; the server still checks

  function renderToday() { var p = $("tab-today"); todayCards(p); homeLayout(p); }
  function todayCards(p) {
    p.textContent = "";
    var items = D ? Care.todayItems(D) : [];
    var name = child || L("your child", "barnet");
    if (items.length) {
      var c = card(p, L("Today's plan", "Dagens plan"), L("About " + (items.length * 5) + " minutes. Your child sees the steps in order, and you get a quick note to fill in after each one.",
        "Omtrent " + (items.length * 5) + " minutter. Barnet ser stegene i rekkefølge, og du får et kort notat å fylle ut etter hvert steg."));
      var ul = el("ul", "g-list");
      items.forEach(function (it) {
        var li = el("li", "g-act"), cov = el("span", "g-cover"); cov.setAttribute("aria-hidden", "true");
        if (it.coverImg) { var im = el("img"); im.src = it.coverImg; im.alt = ""; cov.appendChild(im); } else cov.textContent = it.cover || "⭐";
        var body = el("div", "g-body"); body.appendChild(el("b", "", tx(it.title)));
        var sk = D.skills[it.skill];
        body.appendChild(el("span", "g-muted", (sk ? tx(sk.skill.title) : "") + (it.kind === "together" ? L(" · together, off screen", " · sammen, uten skjerm") : "")));
        li.appendChild(cov); li.appendChild(body); ul.appendChild(li);
      });
      c.appendChild(ul);
      var row = el("div", "g-row");
      button(row, L("Start with " + name, "Start med " + name), "big", function () { startRun(items, false); });
      button(row, L("Low-energy day", "Lavenergi-dag"), "plain", lowEnergy);
      c.appendChild(row);
      var r = run();
      if (r && r.i > 0 && r.i < r.items.length) c.appendChild(el("p", "g-muted", L("Started today: " + r.i + " of " + r.items.length + " done. Start continues where you left off.", "Startet i dag: " + r.i + " av " + r.items.length + " ferdig. Start fortsetter der dere slapp.")));
    }   // no plan: the Kid zone button in the header starts the activities
    // check-in status
    if (!D || !D.care) return;
    if (!D.care.consent) {
      var cc = card(p, L("Check-ins and a daily plan", "Kartlegging og dagsplan"),
        can("editChild") ? L("A check-in is a few everyday questions about how your child is doing. Your answers count as health data, so give consent on the account page first.",
          "En kartlegging er noen hverdagsspørsmål om hvordan barnet har det. Svarene regnes som helseopplysninger, så gi samtykke på kontosiden først.")
          : L("A parent can turn on check-ins and a daily plan from their account page.", "En forelder kan slå på kartlegging og dagsplan fra kontosiden sin."));
      if (can("editChild")) linkBtn(cc, "account", L("Open account", "Åpne konto"), true);
      return;
    }
    var last = Care.lastCheckin(D), due = Care.nextCheckin(D);
    var open = (D.care.checkins || []).some(function (x) { return !x.completedAt; });
    if (!can("checkIn")) {
      if (!items.length) card(p, L("Today's plan", "Dagens plan"), L("When a parent has made a plan, today's activities show here.", "Når en forelder har laget en plan, vises dagens aktiviteter her."));
      return;
    }
    // no check-in card on home: the Progress card on home says Start / Continue (renderTiles),
    // and the Progress page has New check-in / Change the plan
  }
  /* activity cards grouped by pillar (the Activities section). keep(dimId) picks the pillars to show.
     Home shows two pillars; the grid icon in the header opens the rest (renderActivities). */
  var HOME_ONLY = {};   // pillar cards all live behind the grid icon now; home has the everyday Activities cards
  var NOT_SHOWN = { "auditory-comprehension": 1 };   // left out of the activity cards (still in Progress and check-ins)
  function actCards(main, keep) {
    function dimOf(a) { var f = a.skills.filter(function (id) { return D.skills[id]; })[0]; return f ? D.skills[f].dim : null; }
    var groups = D.fw.dimensions.map(function (d, i) { return { d: d, col: Care.pillarColor(i), items: [] }; });
    var other = { d: { id: "", title: { en: "Other", no: "Annet" } }, col: "#89331D", items: [] };
    D.acts.forEach(function (a) { var dim = dimOf(a); (dim ? groups[D.fw.dimensions.indexOf(dim)] : other).items.push(a); });
    groups.concat([other]).forEach(function (g) {
      if (!g.items.length || NOT_SHOWN[g.d.id] || !keep(g.d.id)) return;
      var h = el("h2", "g-home-h", tx(g.d.title)); h.style.setProperty("--pc", g.col); main.appendChild(h);
      var grid = el("div", "g-acts");
      g.items.forEach(function (a) {
        var b = el("button", "g-actcard"); b.type = "button"; b.style.setProperty("--pc", g.col);
        b.setAttribute("aria-label", L("Open ", "Åpne ") + tx(a.goal));
        var top = el("span", "g-actcard-top"); top.setAttribute("aria-hidden", "true");
        if (a.coverImg) { var im = el("img"); im.src = a.coverImg; im.alt = ""; top.appendChild(im); } else top.textContent = a.cover || "📖";
        var body = el("span", "g-actcard-body");
        body.appendChild(el("b", "", tx(a.goal)));
        body.appendChild(el("span", "g-muted", a.kind === "together"
          ? L("Together, off screen", "Sammen, uten skjerm") + (a.minutes ? " · " + a.minutes + " min" : "")
          : L("Child sees: ", "Barnet ser: ") + tx(a.title)));
        var go = el("span", "g-actcard-go"); go.setAttribute("aria-hidden", "true");
        go.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
        body.appendChild(go); b.appendChild(top); b.appendChild(body);
        b.addEventListener("click", function () { if (a.kind === "together") location.href = a.link; else openActivity(a); });
        grid.appendChild(b);
      });
      main.appendChild(grid);
    });
  }
  /* home: every activity open as cards on the left (2/3), progress per pillar on the right (1/3) */
  function homeLayout(p) {
    var wrap = el("div", "g-home"), main = el("div", "g-home-main"), side = el("aside", "g-home-side");
    while (p.firstChild) main.appendChild(p.firstChild);   // today's plan, if there is one, stays on top
    wrap.appendChild(main); wrap.appendChild(side); p.appendChild(wrap);
    if (!D) { main.appendChild(el("p", "g-lead", L("Loading…", "Laster…"))); return; }
    // everyday-life activities: cards only for now, their content comes later
    var EVERYDAY = [["🫧", "Calm-Down & Sensory Overload", "Roe ned og sanseoverbelastning", "calm"], ["🗓️", "Daily activity/routines", "Daglige aktiviteter og rutiner", "daily"],
      ["🌙", "Sleep & Bedtime Wind-Down", "Søvn og leggetid", "sleep"], ["🚌", "Out & About / Community Trips", "Ute og på tur", "out"],
      ["🛑", "Safety & Impulsivity", "Sikkerhet og impulsivitet", "safety"], ["🚽", "Potty training", "Dotrening", "potty"], ["🍎", "Food", "Mat", "food"],
      ["➡️", "Then and now", "Først og så", "then-now"], ["🎲", "Simple kids parent game", "Enkel lek for barn og voksen", "game"]];
    var eg = el("div", "g-acts");
    // most-used first: taps are counted on this device; ties keep the listed order.
    // The new order shows the next time the home page is drawn, so a card never jumps away under the finger.
    var USE_KEY = "ab.homeUse", use = {};
    try { use = JSON.parse(localStorage.getItem(USE_KEY)) || {}; } catch (e) {}
    EVERYDAY = EVERYDAY.map(function (e, i) { return { e: e, i: i }; })
      .sort(function (a, b) { return (use[b.e[1]] || 0) - (use[a.e[1]] || 0) || a.i - b.i; })
      .map(function (x) { return x.e; });
    EVERYDAY.forEach(function (e) {
      var b = el("button", "g-actcard g-actcard-soon"); b.type = "button"; b.style.setProperty("--pc", "#89331D");
      b.addEventListener("click", function () {
        try { var u = JSON.parse(localStorage.getItem(USE_KEY)) || {}; u[e[1]] = (u[e[1]] || 0) + 1; localStorage.setItem(USE_KEY, JSON.stringify(u)); } catch (x) {}
      });
      var top = el("span", "g-actcard-top", e[3] ? null : e[0]); top.setAttribute("aria-hidden", "true");
      if (e[3]) { var im = el("img"); im.src = "images/home-acts/" + e[3] + ".svg"; im.alt = ""; top.appendChild(im); top.classList.add("pic"); }
      var body = el("span", "g-actcard-body"); body.appendChild(el("b", "", L(e[1], e[2]))); body.appendChild(el("span", "g-muted", L("Coming soon", "Kommer snart")));
      b.appendChild(top); b.appendChild(body); eg.appendChild(b);
    });
    main.appendChild(eg);
    // progress panel
    var box = el("div", "g-side-card");
    var hd = el("button", "g-side-head"); hd.type = "button";
    hd.appendChild(el("h2", "", L("Progress", "Fremgang")));
    var arr = el("span", "g-side-more", L("See all", "Se alt")); hd.appendChild(arr);
    hd.addEventListener("click", function () { showTab("progress"); });
    box.appendChild(hd);
    var okCare = D.care && D.care.consent && can("seeProgress");
    var rows = okCare ? Care.dimScores(D.fw, D.care.checkins) : null;
    var ul = el("ul", "g-side-dims");
    D.fw.dimensions.forEach(function (dim, i) {
      var r = rows ? rows[i] : null, pct = r && r.now !== null ? Math.round(r.now / 3 * 100) : null;
      var li = el("li"); li.style.setProperty("--pc", Care.pillarColor(i));
      var a = el("a", "g-side-dim"); a.href = can("checkIn") ? "checkin?dim=" + encodeURIComponent(dim.id) : "#";
      if (!can("checkIn")) a.addEventListener("click", function (e) { e.preventDefault(); showTab("progress"); });
      a.appendChild(el("span", "g-dim-ic"));
      var t = el("span", "g-side-txt"); t.appendChild(el("b", "", tx(dim.title)));
      var bar = el("span", "g-dim-bar"), f = el("span"); f.style.width = (pct || 0) + "%"; bar.appendChild(f); t.appendChild(bar);
      a.appendChild(t);
      a.appendChild(el("span", "g-side-pct", pct === null ? "–" : pct + "%"));
      li.appendChild(a); ul.appendChild(li);
    });
    box.appendChild(ul);
    if (okCare) {
      var last = Care.lastCheckin(D), open = (D.care.checkins || []).some(function (x) { return !x.completedAt; });
      box.appendChild(el("p", "g-muted g-side-note", last ? L("Last check-in ", "Siste kartlegging ") + Care.fmtDate(last.completedAt)
        : L("No check-in yet. Tap a pillar to start with its questions.", "Ingen kartlegging ennå. Trykk på et område for å starte med spørsmålene.")));
      if (can("checkIn")) linkBtn(box, "checkin", open ? L("Continue the check-in", "Fortsett kartleggingen") : L("New check-in", "Ny kartlegging"), true);
    } else if (D.care === null) {
      box.appendChild(el("p", "g-muted g-side-note", L("Progress shows here when you are online.", "Fremgang vises her når du er på nett.")));
    } else {
      box.appendChild(el("p", "g-muted g-side-note", L("Check-ins are turned on from the account page.", "Kartlegging slås på fra kontosiden.")));
    }
    side.appendChild(box);
  }
  function lowEnergy() {
    var calm = D && Care.actById(D, "calm");
    var items = Care.todayItems(D);
    var one = calm ? { id: calm.id, skill: "feelings.calming", title: calm.title, goal: calm.goal, link: calm.link, cover: calm.cover } : items[0];
    Care.addPractice({ activity: "low-energy-day", result: "not-today", lowEnergy: true }).catch(function () {});
    if (one) startRun([one], true); else goChild();
  }

  var RELOADING = false, STARTED = false;   // STARTED: the first load has finished
  var RETRY = null;
  function offlineCard() {
    var p = $("tab-progress"); p.textContent = "";
    card(p, L("Progress", "Fremgang"), L("Progress shows here when you are online.", "Fremgang vises her når du er på nett."));
    var b = el("button", "g-btn", L("Try again", "Prøv igjen")); b.type = "button";
    b.addEventListener("click", function () { if (CUR === "progress") renderProgress(); });
    p.lastChild.appendChild(b);
    // keep trying quietly while this page is open, so it fills in as soon as the app is back
    clearTimeout(RETRY); RETRY = setTimeout(function () { if (CUR === "progress" && (!D || !D.care)) renderProgress(); }, 5000);
  }
  function renderProgress() {
    var p = $("tab-progress"); p.textContent = "";
    var head = $("gTopTitle"); head.textContent = ""; head.hidden = CUR !== "progress";
    head.appendChild(el("h1", "", L("Progress", "Fremgang")));
    if (!D || !D.care) {
      // the data may have been missed when the page opened (server down for a moment): try again now
      if (window.Care && STARTED && CUR === "progress" && !RELOADING) {
        RELOADING = true;
        card(p, L("Progress", "Fremgang"), L("Loading progress…", "Laster fremgang…"));
        Care.load(true).then(function (d) {
          RELOADING = false;
          if (d && d.care) { D = d; ME = d.me; renderAll(); }
          else if (CUR === "progress") offlineCard();
        }).catch(function () { RELOADING = false; if (CUR === "progress") offlineCard(); });
        return;
      }
      offlineCard(); return;
    }
    if (!D.care.consent) { card(p, L("Progress", "Fremgang"), L("Progress needs check-ins, which a parent turns on from the account page.", "Fremgang krever kartlegging, som en forelder slår på fra kontosiden.")); return; }
    if (!can("seeProgress")) { card(p, L("Progress", "Fremgang"), L("A parent can let you see progress from their account page.", "En forelder kan gi deg tilgang til fremgang fra kontosiden sin.")); return; }
    var rows = Care.dimScores(D.fw, D.care.checkins), last = Care.lastCheckin(D);
    if (!last) {
      var c0 = card(p, L("Progress over time", "Fremgang over tid"), L("After the first check-in, a chart of your child across ten areas shows here, and how it changes from one check-in to the next.",
        "Etter den første kartleggingen vises et diagram over barnet innen ti områder her, og hvordan det endrer seg fra gang til gang."));
      if (can("checkIn")) linkBtn(c0, "checkin", L("Start the check-in", "Start kartleggingen"));
      return;
    }
    var nChecked = rows.filter(function (r) { return r.now !== null; }).length;
    head.appendChild(el("p", "", L("Last check-in " + Care.fmtDate(last.completedAt) + " · " + nChecked + " of " + rows.length + " pillars checked",
      "Siste kartlegging " + Care.fmtDate(last.completedAt) + " · " + nChecked + " av " + rows.length + " områder kartlagt")));
    var c = el("div", "g-prog"); p.appendChild(c);
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "spider");
    var grid = el("div", "g-prog-grid"), chart = el("div", "g-prog-chart");
    var checked = rows.filter(function (r) { return r.now !== null; }).length;
    var ch = el("div", "g-map-head"), cht = el("div");
    cht.appendChild(el("h2", "", L("Strengths map", "Styrkekart")));
    cht.appendChild(el("p", "", L("Updates live as you answer", "Oppdateres mens du svarer")));
    ch.appendChild(cht);
    chart.appendChild(ch);
    chart.appendChild(svg); grid.appendChild(chart); c.appendChild(grid);
    Care.spider(svg, rows, { dotsOnly: true });
    if (!checked) chart.appendChild(el("p", "g-map-empty", L("Your child's strengths shape will appear here as soon as you check your first pillar.",
      "Barnets styrkeprofil vises her så snart du har kartlagt det første området.")));
    var legend = el("ul", "g-legend");
    rows.forEach(function (r, i) {
      var li = el("li"), dot = el("span", "g-dot"); dot.style.background = Care.pillarColor(i);
      li.appendChild(dot); var nm = el("span", "g-legend-name", tx(r.dim.title)); nm.title = tx(r.dim.title); li.appendChild(nm);
      legend.appendChild(li);
    });
    chart.appendChild(legend);
    // each area: tap for its skills and their history
    var list = el("div", "g-dims");
    rows.forEach(function (r, i) {
      var det = el("details", "g-dim"), sum = el("summary"), col = Care.pillarColor(i);
      det.style.setProperty("--pc", col);
      var ic = el("span", "g-dim-ic"); ic.setAttribute("aria-hidden", "true"); sum.appendChild(ic);
      var nm = el("span", "g-dim-name"); nm.appendChild(el("b", "", tx(r.dim.title)));
      var bar = el("span", "g-dim-bar"), fill = el("span"); fill.style.width = (r.now === null ? 0 : Math.round(r.now / 3 * 100)) + "%";
      bar.appendChild(fill); nm.appendChild(bar); sum.appendChild(nm);
      var w = Care.word(r.now); if (r.prev !== null && Care.step(r.prev) !== Care.step(r.now)) w = Care.word(r.prev) + " → " + w;
      sum.appendChild(el("span", "g-muted", w));
      if (can("checkIn")) {   // arrow: straight to this pillar's questions
        var go = el("a", "g-dim-go"); go.href = "checkin?dim=" + encodeURIComponent(r.dim.id);
        go.setAttribute("aria-label", L("Go to the questions for ", "Gå til spørsmålene for ") + tx(r.dim.title));
        go.title = L("Go to the questions", "Gå til spørsmålene");
        go.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
        go.addEventListener("click", function (e) { e.stopPropagation(); });
        sum.appendChild(go);
      }
      det.appendChild(sum);
      var ul = el("ul", "g-skills");
      r.dim.skills.forEach(function (s) {
        var h = Care.skillHistory(D.care.checkins, s);
        var li = el("li"); li.appendChild(el("span", "", tx(s.title)));
        li.appendChild(el("span", "g-muted", h.length ? h.map(function (x) { return Care.word(x.score); }).join(" → ") : L("Not checked yet", "Ikke kartlagt ennå")));
        ul.appendChild(li);
      });
      det.appendChild(ul);
      list.appendChild(det);
    });
    grid.appendChild(list);
    // the plan and practice since the last check-in
    if (D.care.plan) {
      var cp = card(p, L("Practice since the last check-in", "Øving siden forrige kartlegging"), null);
      var ul2 = el("ul", "g-skills");
      D.care.plan.focus.forEach(function (f) {
        var sk = D.skills[f.skill]; if (!sk) return;
        var n = Care.practiceCounts(D, f.skill, last.completedAt);
        var li = el("li"); li.appendChild(el("span", "", tx(sk.skill.title)));
        li.appendChild(el("span", "g-muted", L("alone " + n.alone + " · with help " + n.help + " · not today " + n["not-today"], "selv " + n.alone + " · med hjelp " + n.help + " · ikke i dag " + n["not-today"])));
        ul2.appendChild(li);
      });
      cp.appendChild(ul2);
    }
    var row = el("div", "g-row g-prog-foot");
    if (can("checkIn")) { linkBtn(row, "checkin", L("New check-in", "Ny kartlegging"), true); linkBtn(row, "checkin?view=plan", L("Change the plan", "Endre planen"), true); }
    linkBtn(row, "summary", L("Summary for a meeting", "Sammendrag til et møte"), true);
    p.appendChild(row);
  }

  function renderActivities() {
    var p = $("tab-activities"); p.textContent = "";
    if (!D) { p.appendChild(el("p", "g-lead", L("Loading…", "Laster…"))); return; }
    actCards(p, function (id) { return !HOME_ONLY[id]; });
  }

  function renderPinCard(p) {
    if (!Lock) return;
    var has = Lock.hasPin();
    var c = card(p, L("Grown-up PIN", "PIN-kode for voksne"), has
      ? L("A " + Lock.pinLength() + "-digit PIN is set on this device. It is needed to leave the activities. After 30 minutes without use, these pages go back to the activities.",
          "En PIN-kode med " + Lock.pinLength() + " sifre er lagret på denne enheten. Den trengs for å gå ut av aktivitetene. Etter 30 minutter uten bruk går disse sidene tilbake til aktivitetene.")
      : L("Set a 4 or 6 digit PIN so only grown-ups can leave the activities. It is kept on this device only.",
          "Lag en PIN-kode med 4 eller 6 sifre, så bare voksne kan gå ut av aktivitetene. Den lagres bare på denne enheten."));
    c.id = "pinCard";
    var row = el("div", "g-row");
    var redraw = function () { renderFamily(); var n = $("pinStatus"); if (n) n.textContent = L("Saved", "Lagret"); };
    if (!Lock.canHash) c.appendChild(el("p", "g-muted", L("This browser cannot save a PIN.", "Denne nettleseren kan ikke lagre en PIN-kode.")));
    else if (!has) {
      button(row, L("Set a 4-digit PIN", "Lag en PIN-kode med 4 sifre"), "small", function () { setupPin(4, redraw); });
      button(row, L("Set a 6-digit PIN", "Lag en PIN-kode med 6 sifre"), "plain small", function () { setupPin(6, redraw); });
    } else {
      button(row, L("Change PIN", "Endre PIN-kode"), "plain small", function () {
        withPin(L("Enter the current PIN", "Skriv inn PIN-koden du har nå"), function () {
          chooseLen(L("Change PIN", "Endre PIN-kode"), L("How many digits?", "Hvor mange sifre?"), "", L("Cancel", "Avbryt"), null, redraw);
        });
      });
      button(row, L("Remove PIN", "Fjern PIN-kode"), "plain small", function () {
        withPin(L("Enter the PIN to remove it", "Skriv inn PIN-koden for å fjerne den"), function () { Lock.clearPin(); renderFamily(); });
      });
    }
    c.appendChild(row);
    var st = el("p", "g-muted"); st.id = "pinStatus"; st.setAttribute("role", "status"); c.appendChild(st);
  }

  /* ---------- settings: a side menu of sections (a row of chips on phones) and one section at a time ---------- */
  var SKEY = "ab.set";
  var SET = "home"; try { SET = sessionStorage.getItem(SKEY) || "home"; } catch (e) {}
  function setSections() {
    var out = [["home", "overview", "#E4EEE8", L("Overview", "Oversikt")],
      ["pin", "pin", "#E3ECF7", L("Grown-up PIN", "PIN-kode")],
      ["people", "people", "#F3E6F1", L("Account and people", "Konto og personer")]];
    if (ME && ME.family && can("editChild")) out.push(["checkins", "checkins", "#FBEFD9", L("Check-in rhythm", "Kartleggingsrytme")]);
    out.push(["voice", "voice", "#E6F1EE", L("Voice", "Stemme")],
      ["language", "language", "#E8E6F5", L("Language", "Språk")],
      ["ipad", "ipad", "#F5E7E1", L("Locking the iPad", "Låse iPaden")]);
    return out;
  }
  function openSet(id) { SET = id; try { sessionStorage.setItem(SKEY, id); } catch (e) {} renderFamily(); window.scrollTo(0, 0); }
  function renderFamily() {
    var p = $("tab-family"); p.textContent = "";
    var secs = setSections();
    var cur = secs.some(function (x) { return x[0] === SET; }) ? SET : "home";   // e.g. check-ins before the account has loaded
    var wrap = el("div", "s-wrap"), nav = el("nav", "s-nav"), main = el("div", "s-main");
    nav.setAttribute("aria-label", L("Settings sections", "Innstillinger"));
    secs.forEach(function (x) {
      var b = el("button", "s-item"); b.type = "button";
      if (x[0] === cur) b.setAttribute("aria-current", "page");
      var ic = el("span", "s-ic"); ic.style.background = x[2]; ic.setAttribute("aria-hidden", "true");
      var im = el("img"); im.src = "icons/settings/" + x[1] + ".svg"; im.alt = ""; ic.appendChild(im);
      b.appendChild(ic); b.appendChild(el("span", "", x[3]));
      b.addEventListener("click", function () { openSet(x[0]); });
      nav.appendChild(b);
    });
    wrap.appendChild(nav); wrap.appendChild(main); p.appendChild(wrap);
    requestAnimationFrame(function () {                 // phones: keep the chosen chip in view in the scrolling row
      var on = nav.querySelector("[aria-current=page]");
      if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
    });
    ({ home: setHome, pin: renderPinCard, people: setPeople, checkins: setCheckins, voice: setVoice, language: setLanguage, ipad: setIpad })[cur](main, secs);
  }
  function setHome(m, secs) {
    var who = el("div", "s-who");
    var name = child || L("Your family", "Familien din");
    who.appendChild(el("div", "s-avatar", (child || "A").charAt(0).toUpperCase()));
    who.appendChild(el("h2", "", name));
    if (ME && ME.email) who.appendChild(el("p", "g-muted", ME.email));
    m.appendChild(who);
    var out = el("p", "s-signout"), so = el("a", "", L("Sign out", "Logg ut"));
    so.href = "/cdn-cgi/access/logout";                 // ends the Cloudflare Access sign-in on this device
    out.appendChild(so); m.appendChild(out);
    var chips = el("div", "s-chips");
    secs.slice(1).forEach(function (x) {
      var b = el("button", "s-chip", x[3]); b.type = "button";
      b.addEventListener("click", function () { openSet(x[0]); });
      chips.appendChild(b);
    });
    m.appendChild(chips);
    if (Lock && Lock.canHash && !Lock.hasPin()) {      // the one thing worth nudging about
      var c = card(m, L("No grown-up PIN yet", "Ingen PIN-kode ennå"),
        L("With a PIN, only grown-ups can leave the activities and open these pages.", "Med en PIN-kode kan bare voksne gå ut av aktivitetene og åpne disse sidene."));
      c.classList.add("s-nudge");
      var r = el("div", "g-row end");
      button(r, L("Set a PIN", "Lag en PIN-kode"), "", function () { openSet("pin"); });
      c.appendChild(r);
    } else {
      card(m, L("All set", "Alt klart"), L("A grown-up PIN is set on this device.", "En PIN-kode er lagret på denne enheten."));
    }
    var f = el("p", "s-foot");
    f.appendChild(document.createTextNode(L("Only your family can see these settings. Some are kept on this device only (PIN, voice, language). ", "Bare familien din ser disse innstillingene. Noen lagres bare på denne enheten (PIN, stemme, språk). ")));
    var a = el("a", "", L("Privacy notice", "Personvernerklæring")); a.href = "privacy"; f.appendChild(a);
    m.appendChild(f);
  }
  function setPeople(m) {
    var c = card(m, L("Account and people", "Konto og personer"),
      can("managePeople") ? L("Invite the other parent or a caregiver, and choose what they can see.", "Inviter den andre forelderen eller en omsorgsperson, og velg hva de kan se.")
        : L("Your account, consent and data.", "Kontoen din, samtykke og data."));
    var r = el("div", "g-row");
    linkBtn(r, "account", L("Open account", "Åpne konto"), true);
    linkBtn(r, "/cdn-cgi/access/logout", L("Sign out", "Logg ut"), true);
    c.appendChild(r);
  }
  function setCheckins(m) {
    var c = card(m, L("Check-in rhythm", "Hvor ofte kartlegging"), L("How often AutiBoard suggests a check-in.", "Hvor ofte AutiBoard foreslår en kartlegging."));
    var sel = el("select", "g-select"); sel.id = "weeks"; sel.setAttribute("aria-label", L("Weeks between check-ins", "Uker mellom kartlegginger"));
    [4, 6, 8, 12].forEach(function (w) { var o = el("option", "", L("Every " + w + " weeks", "Hver " + w + ". uke")); o.value = w; sel.appendChild(o); });
    sel.value = String(ME.family.checkinWeeks || 8);
    var msg = el("p", "g-muted");
    sel.addEventListener("change", function () {
      Care.api("family", { method: "PATCH", json: { checkinWeeks: Number(sel.value) } }).then(function (d) {
        ME = d; msg.textContent = L("Saved", "Lagret"); if (D && D.care) { D.care.weeks = d.family.checkinWeeks; renderToday(); }
      }).catch(function () { msg.textContent = L("Could not save. Check the connection.", "Kunne ikke lagre. Sjekk nettet."); });
    });
    c.appendChild(sel); c.appendChild(msg);
  }
  function setVoice(m) {
    var c = card(m, L("Voice", "Stemme"), L("Choose the reading voice and speed on this device.", "Velg opplesningsstemme og hastighet på denne enheten."));
    linkBtn(c, "voice.html", L("Voice settings", "Stemmeinnstillinger"), true);
  }
  function setLanguage(m) {
    var c = card(m, L("Language", "Språk"), null);
    var row = el("div", "g-row");
    [["en", "English"], ["no", "Norsk"]].forEach(function (l) {
      var b = el("button", "g-btn plain", l[1]); b.type = "button";
      b.setAttribute("aria-pressed", String((window.LANG || "en") === l[0]));
      b.addEventListener("click", function () { put("rc.lang2", l[0]); location.reload(); });
      row.appendChild(b);
    });
    c.appendChild(row);
  }
  function setIpad(m) {
    card(m, L("Locking the iPad to AutiBoard", "Låse iPaden til AutiBoard"),
      L("For extra safety, turn on Guided Access (Settings, Accessibility, Guided Access) and triple-click the side button while AutiBoard is open.",
        "For ekstra trygghet kan du slå på Veiledet tilgang (Innstillinger, Tilgjengelighet, Veiledet tilgang) og trykke tre ganger på sideknappen mens AutiBoard er åpen."));
  }

  function renderHello() {
    var t = TABS.filter(function (x) { return x[0] === CUR; })[0];
    $("gPage").hidden = CUR === "today";
    $("gPage").textContent = CUR === "today" ? "" : t[1];
    $("gHello").hidden = true;                          // no "Grown-up home · name" line (removed on request)
    if ($("gTopTitle")) $("gTopTitle").hidden = CUR !== "progress" || !$("gTopTitle").firstChild;
    document.querySelector("#grown .g-head").hidden = CUR === "today" || CUR === "family" || CUR === "progress";
    $("grown").classList.toggle("g-wide", CUR === "family" || CUR === "today" || CUR === "progress");
    $("grown").classList.toggle("g-full", CUR === "progress" || CUR === "today" || CUR === "activities");
    $("gActs").classList.toggle("on", CUR === "activities");
    $("gBack").hidden = CUR !== "progress";
    $("grown").classList.toggle("g-on-progress", CUR === "progress");
    $("gHello").textContent = ME && ME.role === "caregiver"
      ? L("Caregiver", "Omsorgsperson") + (child ? " · " + child : "")
      : (child ? L("Grown-up home · " + child, "Voksensiden · " + child) : L("Grown-up home", "Voksensiden"));
  }
  function renderAll() { renderTiles(); renderToday(); renderProgress(); renderActivities(); renderFamily(); renderHello(); }

  /* ---------- start ---------- */
  // left on the grown-up home for 30 minutes (or reopened later): back to the activities
  var startMode = get(KEY, "grown");
  if (startMode !== "child" && Lock && Lock.idleTooLong()) startMode = "child";
  setMode(startMode);
  if (Lock) {
    Lock.touch();
    Lock.watchIdle(function () {
      if (!document.body.classList.contains("mode-grown")) { Lock.touch(); return; }
      closeGate(); setMode("child");
    });
  }
  var startTab = "today"; try { startTab = sessionStorage.getItem(TAB) || "today"; } catch (e) {}
  showTab(startTab);
  renderAll();
  maybeNote();

  var profP = window.loadProfile ? window.loadProfile() : Promise.resolve({});
  Promise.all([window.Care ? Care.load() : Promise.resolve(null), profP]).then(function (r) {
    D = r[0]; ME = D && D.me; child = (r[1] && r[1].child && r[1].child.name) || "";
    STARTED = true;
    renderAll();
    renderStrip();
  }).catch(function () {
    STARTED = true;
    profP.then(function (pr) { child = (pr && pr.child && pr.child.name) || ""; renderAll(); });
  });
})();
