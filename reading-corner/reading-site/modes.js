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
    ["sleep", L("Sleep & Bedtime Wind-Down", "Søvn og leggetid")],
    ["everyday", L("Activity", "Aktivitet")],
  ];
  $("gHome").addEventListener("click", function (e) { e.preventDefault(); showTab("today"); });
  $("gHome").setAttribute("aria-label", L("AutiBoard, home", "AutiBoard, hjem"));
  $("gSettings").setAttribute("aria-label", L("Settings", "Innstillinger"));
  $("gKid").setAttribute("aria-label", L("Kid zone", "Barnesonen")); $("gKid").title = L("Kid zone", "Barnesonen");
  $("gKid").addEventListener("click", function () { goChild(); });
  $("gBack").setAttribute("aria-label", L("Back to home", "Tilbake til hjem"));
  $("gBack").addEventListener("click", function () {
    if (CUR === "everyday" && EVERY_CUR && EVERY_CUR[4]) { openEveryday(EVERY_CUR[4]); return; }   // a routine goes back to its page
    showTab("today");
  });
  $("gActs").setAttribute("aria-label", L("More activities", "Flere aktiviteter")); $("gActs").title = L("More activities", "Flere aktiviteter");
  $("gActs").addEventListener("click", function () { showTab("activities"); });
  // the gear opens settings; on the settings page it turns into a close (X) that goes back to the page before
  var GEAR = $("gSettings").innerHTML, PREV = "today";
  var CLOSE = '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $("gSettings").addEventListener("click", function () {
    if (CUR === "family") { showTab(PREV); return; }
    if (CUR === "progress") { showTab("today"); return; }
    if (CUR === "sleep") { if (SLEEP_SETTINGS) SLEEP_SETTINGS(); return; }   // this page's own grown-up settings
    if (CUR === "everyday" && EVERY_CUR && /^out(:|$)/.test(EVERY_CUR[3] || "")) { showTab("today"); return; }
    if (CUR === "everyday") { everydaySettings(); return; }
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
    if (name === "everyday" && !EVERY_CUR) name = "today";
    CUR = name;
    TABS.forEach(function (t) { $("tab-" + t[0]).hidden = t[0] !== name; });
    $("homeCards").hidden = true;   // home now shows the activities and progress directly (homeLayout)
    // on settings and on Progress the gear becomes a close (X)
    var outPg = name === "everyday" && EVERY_CUR && /^out(:|$)/.test(EVERY_CUR[3] || "");   // Out & About: a close (X) instead of the gear
    var closes = name === "family" || name === "progress" || outPg;
    $("gSettings").innerHTML = closes ? CLOSE : GEAR;
    $("gSettings").setAttribute("aria-label", name === "family" ? L("Close settings", "Lukk innstillinger") : closes ? L("Close", "Lukk") : name === "sleep" ? L("Bedtime settings", "Innstillinger for leggetid") : name === "everyday" ? (EVERY_CUR && EVERY_CUR[3] === "w:planner" ? L("Planner settings", "Innstillinger for ukeplanen") : EVERY_CUR && /^r:/.test(EVERY_CUR[3] || "") ? L("Routine settings", "Innstillinger for rutinen") : L("Activity settings", "Innstillinger for aktiviteten")) : L("Settings", "Innstillinger"));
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
    // and the Progress page has New check-in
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
        if (e[3] === "sleep") { showTab("sleep"); if (SLEEP_GO) setTimeout(function () { SLEEP_GO(0, true); }, 30); }
        else openEveryday(e);
      });
      var top = el("span", "g-actcard-top", e[3] ? null : e[0]); top.setAttribute("aria-hidden", "true");
      if (e[3]) { var im = el("img"); im.src = "images/home-acts/" + e[3] + ".svg"; im.alt = ""; top.appendChild(im); top.classList.add("pic"); }
      var body = el("span", "g-actcard-body"); body.appendChild(el("b", "", L(e[1], e[2]))); body.appendChild(el("span", "g-muted", e[3] === "sleep" ? L("Bedtime routine", "Leggerutine") : e[3] === "daily" ? L("Weekly planner and routines", "Ukeplan og rutiner") : e[3] === "out" ? L("Preview trips before you go", "Forbered turer før dere drar") : L("Coming soon", "Kommer snart")));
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
    // Kids Activity: opens the Kid zone (replaces the smiley in the header)
    var kid = el("button", "g-side-card g-kid-card"); kid.type = "button";
    var kic = el("span", "g-kid-card-ic", "😊"); kic.setAttribute("aria-hidden", "true"); kid.appendChild(kic);
    var ktx = el("span", "g-kid-card-tx"); ktx.appendChild(el("b", "", L("Kids Activity", "Barneaktiviteter")));
    ktx.appendChild(el("span", "g-muted", L("Picture activities for your child", "Bildeaktiviteter for barnet"))); kid.appendChild(ktx);
    var kgo = el("span", "g-side-more", "›"); kgo.setAttribute("aria-hidden", "true"); kid.appendChild(kgo);
    kid.addEventListener("click", function () { goChild(); });
    side.appendChild(kid);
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
    var sub = CUR === "sleep" || CUR === "everyday";
    var head = sub ? el("div") : $("gTopTitle"); head.textContent = ""; if (!sub) head.hidden = CUR !== "progress";
    head.appendChild(el("h1", "", L("Progress", "Fremgang")));
    if (!sub) head.appendChild(el("span", "g-top-center", L("Strengths map", "Styrkekart")));   // centred in the header on Progress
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
    var openCi = (D.care.checkins || []).filter(function (x) { return !x.completedAt; })[0];
    var openN = openCi ? Object.keys(openCi.answers || {}).length : 0;
    if (!last && !openN) {
      var c0 = card(p, L("Progress over time", "Fremgang over tid"), L("After the first check-in, a chart of your child across ten areas shows here, and how it changes from one check-in to the next.",
        "Etter den første kartleggingen vises et diagram over barnet innen ti områder her, og hvordan det endrer seg fra gang til gang."));
      if (can("checkIn")) linkBtn(c0, "checkin", L("Start the check-in", "Start kartleggingen"));
      return;
    }
    var nChecked = rows.filter(function (r) { return r.now !== null; }).length;
    head.appendChild(el("p", "", (openN ? L("Check-in in progress (" + openN + " answers so far)", "Kartlegging pågår (" + openN + " svar så langt)")
      : L("Last check-in " + Care.fmtDate(last.completedAt), "Siste kartlegging " + Care.fmtDate(last.completedAt))) + " · " +
      L(nChecked + " of " + rows.length + " pillars checked", nChecked + " av " + rows.length + " områder kartlagt")));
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
    Care.spider(svg, rows, { dotsOnly: true, big: true });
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
    var list = el("div", "g-dims g-dims-table");
    // table header: Pillar · Answered · Progress
    var th = el("div", "g-dims-head"); th.setAttribute("aria-hidden", "true");
    th.appendChild(el("span", "", "")); th.appendChild(el("span", "", L("Pillar", "Område")));
    th.appendChild(el("span", "", L("Answered", "Besvart"))); th.appendChild(el("span", "", L("Progress", "Fremgang")));
    list.appendChild(th);
    var ALLCI = Care.withOpen(D.care.checkins);
    function answeredIn(dim) {   // answers in the latest check-in that has any for this pillar
      var qs = []; dim.skills.forEach(function (s) { qs = qs.concat(s.questions); });
      for (var k = ALLCI.length - 1; k >= 0; k--) {
        var n = qs.filter(function (q) { return q.id in (ALLCI[k].answers || {}); }).length;
        if (n) return [n, qs.length];
      }
      return [0, qs.length];
    }
    rows.forEach(function (r, i) {
      var det = el("details", "g-dim"), sum = el("summary"), col = Care.pillarColor(i);
      det.style.setProperty("--pc", col);
      var ic = el("span", "g-dim-ic"); ic.setAttribute("aria-hidden", "true"); sum.appendChild(ic);
      var nm = el("span", "g-dim-name"); nm.appendChild(el("b", "", tx(r.dim.title))); sum.appendChild(nm);
      var an = answeredIn(r.dim); sum.appendChild(el("span", "g-dim-ans", an[0] + " / " + an[1]));
      var pct = r.now === null ? 0 : Math.round(r.now / 3 * 100);
      var pc = el("span", "g-dim-prog");
      var bar = el("span", "g-dim-bar"), fill = el("span"); fill.style.width = pct + "%";
      bar.appendChild(fill); pc.appendChild(bar); pc.appendChild(el("span", "g-dim-pct", r.now === null ? "–" : pct + "%")); sum.appendChild(pc);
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
    // when the answers behind this page last changed (the newest answer, or the last check-in finished)
    var upd = 0, ts = ""; (D.care.checkins || []).forEach(function (c) { upd = Math.max(upd, c.updatedAt || 0, c.completedAt || 0); });
    if (upd) {
      var when = new Date(upd), loc = window.LANG === "no" ? "nb-NO" : "en-GB";
      try { ts = when.toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) + ", " + when.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }); } catch (e) { ts = when.toString(); }
    }
    var updP = el("p", "g-dims-upd");
    if (ts) updP.appendChild(el("span", "", L("Last updated " + ts, "Sist oppdatert " + ts)));
    // Update now: continues the open check-in, or starts a new one (checkin.html decides)
    if (can("checkIn")) { var upA = el("a", "g-dims-upd-go", L("Update now", "Oppdater nå")); upA.href = "checkin?go=1"; updP.appendChild(upA); }
    if (updP.childNodes.length) list.appendChild(updP);
    grid.appendChild(list);
    // the plan and practice since the last check-in
    if (D.care.plan) {
      var cp = card(p, L("Practice since the last check-in", "Øving siden forrige kartlegging"), null);
      var ul2 = el("ul", "g-skills");
      D.care.plan.focus.forEach(function (f) {
        var sk = D.skills[f.skill]; if (!sk) return;
        var n = Care.practiceCounts(D, f.skill, last ? last.completedAt : 0);
        var li = el("li"); li.appendChild(el("span", "", tx(sk.skill.title)));
        li.appendChild(el("span", "g-muted", L("alone " + n.alone + " · with help " + n.help + " · not today " + n["not-today"], "selv " + n.alone + " · med hjelp " + n.help + " · ikke i dag " + n["not-today"])));
        ul2.appendChild(li);
      });
      cp.appendChild(ul2);
    }
  }

  function renderActivities() {
    var p = $("tab-activities"); p.textContent = "";
    if (!D) { p.appendChild(el("p", "g-lead", L("Loading…", "Laster…"))); return; }
    actCards(p, function (id) { return !HOME_ONLY[id]; });
  }

  /* Sleep & Bedtime Wind-Down: the bedtime routine as a picture slideshow the child uses.
     The current step sits large in the centre with a glimpse of the one before and after.
     The child taps "I did it!", calm praise shows, then the next step. All done ends in a quiet good night.
     The gear in the header opens grown-up settings for this page (kept on this device). */
  /* Step-by-step picture routines the child uses (bedtime, morning, home from school).
     Each routine: steps [en, no, emoji placeholder, picture file or null], its own keys, texts and settings. */
  var ROUTINES = {
    sleep: { steps: [
        ["Change into night clothes", "Ta på nattøy", "👕", "images/bedtime/step-1.svg"], ["Go to the bathroom", "Gå på badet", "🚪", "images/bedtime/step-2.svg"],
        ["Use the toilet", "Gå på do", "🚽", "images/bedtime/step-3.svg"], ["Brush teeth", "Puss tennene", "🪥", "images/bedtime/step-4.svg"],
        ["Get into bed", "Legg deg i senga", "🛏️", "images/bedtime/step-5.svg"], ["Read a book", "Les en bok", "📚", "images/bedtime/step-6.svg"],
        ["Say good night, lights off", "Si god natt, lyset av", "🌙", "images/bedtime/step-7.svg"]],
      doneKey: "ab.bedtime", setKey: "ab.bedSettings", label: ["Bedtime picture routine", "Leggerutine i bilder"],
      settingsTitle: ["Bedtime settings", "Innstillinger for leggetid"], stepsTitle: ["Steps in tonight's routine", "Steg i kveldens rutine"],
      clear: ["Clear tonight's ticks", "Fjern kveldens haker"],
      finale: ["All done!", "Ferdig!", "Good night. Sleep well.", "God natt. Sov godt."], finaleImg: "images/bedtime/cloud.svg",
      decos: ["moon", "cloud"] },
    morning: { steps: [
        ["Wake up and stretch", "Våkne og strekk deg", "🌅", null], ["Use the toilet", "Gå på do", "🚽", null],
        ["Wash face and hands", "Vask ansikt og hender", "🧼", null], ["Get dressed", "Kle på deg", "👕", null],
        ["Eat breakfast", "Spis frokost", "🥣", null], ["Brush teeth", "Puss tennene", "🪥", null],
        ["Pack your bag", "Pakk sekken", "🎒", null], ["Shoes and jacket on", "Sko og jakke på", "👟", null]],
      doneKey: "ab.morning", setKey: "ab.morningSettings", label: ["Morning picture routine", "Morgenrutine i bilder"],
      settingsTitle: ["Morning routine settings", "Innstillinger for morgenrutinen"], stepsTitle: ["Steps in the morning routine", "Steg i morgenrutinen"],
      clear: ["Clear today's ticks", "Fjern dagens haker"],
      finale: ["All ready!", "Klar!", "Have a good day.", "Ha en fin dag."], finaleEmoji: "☀️" },
    home: { steps: [
        ["Shoes and jacket off", "Sko og jakke av", "👟", null], ["Hang up your bag", "Heng opp sekken", "🎒", null],
        ["Wash hands", "Vask hendene", "🧼", null], ["Snack and a drink", "Mellommåltid og drikke", "🍎", null],
        ["Quiet rest time", "Rolig hvilestund", "😌", null], ["Tell a grown-up about your day", "Fortell en voksen om dagen", "💬", null],
        ["Play time", "Lekestund", "🧸", null]],
      doneKey: "ab.homeRoutine", setKey: "ab.homeSettings", label: ["Home from school picture routine", "Hjem fra skolen i bilder"],
      settingsTitle: ["Home from school settings", "Innstillinger for hjem fra skolen"], stepsTitle: ["Steps in the routine", "Steg i rutinen"],
      clear: ["Clear today's ticks", "Fjern dagens haker"],
      finale: ["All done!", "Ferdig!", "Welcome home. Time to relax.", "Velkommen hjem. Nå kan du slappe av."], finaleEmoji: "🏠" }
  };
  function routineSettings(R) {
    var d = { sound: true, words: true, auto: true, hide: [] };
    try { var sv = JSON.parse(localStorage.getItem(R.setKey)); if (sv) for (var k in d) if (k in sv) d[k] = sv[k]; } catch (x) {}
    if (R.setKey === "ab.bedSettings" && localStorage.getItem("ab.bedSound") === "off" && !localStorage.getItem(R.setKey)) d.sound = false;
    return d;
  }
  // a step's picture: the file when there is one, else a soft tile with the emoji (placeholder)
  function stepPic(st, cls) {
    if (st[3]) { var im = el("img", cls || ""); im.src = st[3]; im.alt = ""; im.draggable = false; return im; }
    var t = el("span", "g-bed-ph " + (cls || ""), st[2]); t.setAttribute("aria-hidden", "true"); return t;
  }

  function renderSleep() {
    var api = renderRoutine($("tab-sleep"), "sleep", renderSleep);
    SLEEP_GO = api.go; SLEEP_SETTINGS = api.settings;
    return api;
  }
  // draws routine `rid` into panel p; returns { go, settings }. redraw() re-renders after a settings change.
  function renderRoutine(p, rid, redraw) {
    var R = ROUTINES[rid], STEPS_ALL = R.steps, API = {};
    p.textContent = ""; p.classList.remove("g-bed-finished"); p.classList.add("g-routine");
    var S = routineSettings(R);
    // the steps to use, by their number in the routine (done is kept by that number too)
    var IDS = STEPS_ALL.map(function (x, i) { return i; }).filter(function (i) { return S.hide.indexOf(i) < 0; });
    if (!IDS.length) IDS = [0];
    var N = IDS.length, name = function (id) { return L(STEPS_ALL[id][0], STEPS_ALL[id][1]); };

    var wrap = el("div", "g-bed-show");
    var track = el("ol", "g-bed-track"); track.setAttribute("aria-label", L(R.label[0], R.label[1]));
    var slides = IDS.map(function (id, i) {
      var li = el("li", "g-bed-slide");
      li.appendChild(stepPic(STEPS_ALL[id])); li.setAttribute("aria-label", name(id));
      var tick = el("span", "g-bed-tick", "✓"); tick.setAttribute("aria-hidden", "true"); li.appendChild(tick);
      li.addEventListener("click", function () { if (i !== cur) go(i); });
      track.appendChild(li); return li;
    });
    var prev = el("button", "g-bed-arrow prev", "‹"); prev.type = "button"; prev.setAttribute("aria-label", L("Previous step", "Forrige steg"));
    var next = el("button", "g-bed-arrow next", "›"); next.type = "button"; next.setAttribute("aria-label", L("Next step", "Neste steg"));
    wrap.appendChild(prev); wrap.appendChild(track); wrap.appendChild(next);
    var cap = el("div", "g-bed-cap");
    var num = el("span", "g-bed-count"), lab = el("p", "g-bed-title");
    cap.appendChild(num); cap.appendChild(lab);
    var doneBtn = el("button", "g-bed-done"); doneBtn.type = "button";
    var praise = el("div", "g-bed-praise"); praise.setAttribute("aria-live", "polite");
    var undo = el("button", "g-bed-undo", L("Not done yet", "Ikke ferdig ennå")); undo.type = "button";
    var dots = el("div", "g-bed-dots");
    var dotEls = IDS.map(function (id, i) {
      var d = el("button", "g-bed-dot"); d.type = "button"; d.setAttribute("aria-label", L("Step ", "Steg ") + (i + 1));
      d.addEventListener("click", function () { go(i); }); dots.appendChild(d); return d;
    });
    var finale = el("div", "g-bed-finale"); finale.hidden = true;
    if (R.finaleImg) { var fc = el("img"); fc.src = R.finaleImg; fc.alt = ""; finale.appendChild(fc); }
    else { var fe = el("span", "g-bed-finale-ic", R.finaleEmoji); fe.setAttribute("aria-hidden", "true"); finale.appendChild(fe); }
    finale.appendChild(el("h2", "", L(R.finale[0], R.finale[1])));
    finale.appendChild(el("p", "", L(R.finale[2], R.finale[3])));
    var stars = el("div", "g-bed-finale-stars", IDS.map(function () { return "★"; }).join(" ")); stars.setAttribute("aria-hidden", "true"); finale.appendChild(stars);
    var again = el("button", "g-bed-again", L("Start again", "Start på nytt")); again.type = "button"; finale.appendChild(again);
    (R.decos || []).forEach(function (n) {   // soft decorations, behind everything and not clickable
      var d = el("img", "g-bed-deco " + n); d.src = "images/bedtime/" + n + ".svg"; d.alt = ""; d.setAttribute("aria-hidden", "true"); p.appendChild(d);
    });
    var main = el("div", "g-bed-main");
    main.appendChild(wrap); main.appendChild(cap); main.appendChild(doneBtn); main.appendChild(praise); main.appendChild(undo); main.appendChild(dots);
    p.appendChild(main); p.appendChild(finale);

    // what is done is kept for tonight only (a new day starts fresh)
    var DONE_KEY = R.doneKey, today = new Date().toDateString(), done = [];
    try { var sv = JSON.parse(localStorage.getItem(DONE_KEY)); if (sv && sv.day === today) done = sv.done || []; } catch (x) {}
    function save() { try { localStorage.setItem(DONE_KEY, JSON.stringify({ day: today, done: done })); } catch (x) {} }
    function isDone(i) { return done.indexOf(IDS[i]) >= 0; }
    function allDone() { return IDS.every(function (id) { return done.indexOf(id) >= 0; }); }

    var actx = null;
    function chime(last) {   // two or three soft, low sine notes; quiet on purpose
      if (!S.sound) return;
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        (last ? [523.25, 659.25, 783.99] : [523.25, 659.25]).forEach(function (f, k) {
          var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + k * 0.18;
          o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.06, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
          o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.75);
        });
      } catch (x) {}
    }
    var PRAISE = [L("Well done!", "Bra jobba!"), L("Great job!", "Kjempebra!"), L("You did it!", "Du klarte det!"), L("Nice and calm!", "Fint og rolig!"), L("Super!", "Supert!"), L("So good!", "Så flinkt!")];
    var busy = false, timer = 0, cur = -1;
    function paintDone() {
      slides.forEach(function (sl, k) { sl.classList.toggle("done", isDone(k)); });
      dotEls.forEach(function (d, k) { d.classList.toggle("done", isDone(k)); });
      var dn = isDone(cur);
      doneBtn.classList.toggle("is-done", dn);
      doneBtn.textContent = "";
      doneBtn.appendChild(el("span", "g-bed-done-ic", "✓"));
      doneBtn.appendChild(document.createTextNode(dn ? L("Done", "Ferdig") : L("I did it!", "Jeg klarte det!")));
      doneBtn.setAttribute("aria-pressed", dn ? "true" : "false");
      undo.hidden = !dn || busy;
    }
    function show(i) {
      if (i === cur) return; cur = i;
      slides.forEach(function (sl, k) { sl.classList.toggle("on", k === i); sl.setAttribute("aria-current", k === i ? "step" : "false"); });
      dotEls.forEach(function (d, k) { d.classList.toggle("on", k === i); });
      num.textContent = L("Step ", "Steg ") + (i + 1) + L(" of ", " av ") + N;
      lab.textContent = name(IDS[i]);
      prev.disabled = i === 0; next.disabled = i === N - 1;
      paintDone();
    }
    var lockTo = -1, lockT = 0;   // while the app itself scrolls, the scroll handler must not change the step
    function go(i, instant) {
      i = Math.max(0, Math.min(N - 1, i)); show(i);
      lockTo = i; clearTimeout(lockT); lockT = setTimeout(function () { lockTo = -1; }, instant ? 50 : 900);
      var sl = slides[i]; track.scrollTo({ left: sl.offsetLeft - (track.clientWidth - sl.offsetWidth) / 2, behavior: instant ? "auto" : "smooth" });
    }
    var raf = 0;
    track.addEventListener("scroll", function () {   // follow a swipe: the slide nearest the centre is current
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        if (lockTo >= 0) return;
        var mid = track.scrollLeft + track.clientWidth / 2, best = 0, bd = 1e9;
        slides.forEach(function (sl, k) { var d = Math.abs(sl.offsetLeft + sl.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = k; } });
        show(best);
      });
    });
    prev.addEventListener("click", function () { go(cur - 1); });
    next.addEventListener("click", function () { go(cur + 1); });
    p.onkeydown = function (e) {
      if (e.target.closest && e.target.closest(".g-bed-sheet")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
    };
    doneBtn.addEventListener("click", function () {
      if (busy || isDone(cur)) return;   // a second tap does nothing (undo is the small link below)
      done.push(IDS[cur]); save(); paintDone();
      var all = allDone();
      slides[cur].classList.remove("cheer"); void slides[cur].offsetWidth; slides[cur].classList.add("cheer");
      praise.textContent = ""; praise.appendChild(el("span", "g-bed-star", "★"));
      if (S.words) praise.appendChild(el("span", "g-bed-praise-txt", PRAISE[done.length % PRAISE.length]));
      praise.classList.add("show");
      chime(all);
      busy = true; undo.hidden = true; clearTimeout(timer);
      timer = setTimeout(function () {
        busy = false; praise.classList.remove("show"); paintDone();
        if (all) { finish(); return; }
        if (!S.auto) return;
        for (var k = 1; k <= N; k++) { var n = (cur + k) % N; if (!isDone(n)) { go(n); return; } }
      }, 1700);
    });
    undo.addEventListener("click", function () { var k = done.indexOf(IDS[cur]); if (k >= 0) { done.splice(k, 1); save(); paintDone(); } });
    function finish() { main.hidden = true; finale.hidden = false; p.classList.add("g-bed-finished"); }
    function restart() { done = []; save(); finale.hidden = true; main.hidden = false; p.classList.remove("g-bed-finished"); cur = -1; go(0, true); }
    again.addEventListener("click", restart);
    show(0);
    if (allDone()) finish();
    API.go = function (i, instant) {   // opening the page: first step not done yet
      if (allDone()) { finish(); return; }
      for (var k = 0; k < N; k++) if (!isDone(k)) { go(k, instant); return; }
    };

    /* grown-up settings for this page (the gear in the header) */
    API.settings = function () {
      var old = p.querySelector(".g-bed-sheet-bg"); if (old) old.remove();
      var bg = el("div", "g-bed-sheet-bg"), sh = el("div", "g-bed-sheet");
      sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", L(R.settingsTitle[0], R.settingsTitle[1]));
      var hd = el("div", "g-bed-sheet-head");
      hd.appendChild(el("h2", "", L(R.settingsTitle[0], R.settingsTitle[1])));
      var x = el("button", "g-icon-btn g-bed-sheet-x"); x.type = "button"; x.innerHTML = CLOSE; x.setAttribute("aria-label", L("Close", "Lukk")); hd.appendChild(x);
      sh.appendChild(hd);
      var draft = JSON.parse(JSON.stringify(S));
      function toggle(key, title, help) {
        var row = el("label", "g-bed-opt");
        var tx = el("span", "g-bed-opt-tx"); tx.appendChild(el("b", "", title)); tx.appendChild(el("span", "g-muted", help)); row.appendChild(tx);
        var cb = el("input"); cb.type = "checkbox"; cb.className = "g-bed-switch"; cb.checked = !!draft[key];
        cb.addEventListener("change", function () { draft[key] = cb.checked; });
        row.appendChild(cb); sh.appendChild(row);
      }
      sh.appendChild(el("h3", "", L("After each step", "Etter hvert steg")));
      toggle("sound", L("Soft sound", "Myk lyd"), L("A quiet two-note chime when a step is done.", "En stille tone når et steg er ferdig."));
      toggle("words", L("Praise words", "Rosende ord"), L("Show words like “Well done!” next to the star. Off shows the star only.", "Vis ord som “Bra jobba!” ved stjernen. Av viser bare stjernen."));
      toggle("auto", L("Go to the next step by itself", "Gå videre av seg selv"), L("Off: your child stays on the step and swipes on when ready.", "Av: barnet blir på steget og blar videre selv."));
      sh.appendChild(el("h3", "", L(R.stepsTitle[0], R.stepsTitle[1])));
      var list = el("div", "g-bed-steps-opt");
      STEPS_ALL.forEach(function (st, id) {
        var row = el("label", "g-bed-stepopt");
        var cb = el("input"); cb.type = "checkbox"; cb.checked = draft.hide.indexOf(id) < 0;
        cb.addEventListener("change", function () {
          var k = draft.hide.indexOf(id);
          if (cb.checked && k >= 0) draft.hide.splice(k, 1);
          if (!cb.checked && k < 0) {
            if (draft.hide.length >= STEPS_ALL.length - 1) { cb.checked = true; return; }   // keep at least one step
            draft.hide.push(id);
          }
        });
        var im = stepPic(st, "g-bed-stepopt-pic");
        row.appendChild(cb); row.appendChild(im); row.appendChild(el("span", "", name(id)));
        list.appendChild(row);
      });
      sh.appendChild(list);
      var acts = el("div", "g-bed-sheet-acts");
      var reset = el("button", "g-bed-reset", L(R.clear[0], R.clear[1])); reset.type = "button";
      var ok = el("button", "g-bed-save", L("Save", "Lagre")); ok.type = "button";
      acts.appendChild(reset); acts.appendChild(ok); sh.appendChild(acts);
      bg.appendChild(sh); p.appendChild(bg);
      function closeSheet() { bg.remove(); $("gSettings").focus(); }
      x.addEventListener("click", closeSheet);
      bg.addEventListener("click", function (e) { if (e.target === bg) closeSheet(); });
      sh.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
      reset.addEventListener("click", function () { try { localStorage.removeItem(DONE_KEY); } catch (e) {} reset.textContent = L("Cleared", "Fjernet"); reset.disabled = true; });
      ok.addEventListener("click", function () {
        try { localStorage.setItem(R.setKey, JSON.stringify(draft)); } catch (e) {}
        var api = redraw(); if (api && api.go) api.go(0, true);
        $("gSettings").focus();
      });
      x.focus();
    };
    return API;
  }
  var SLEEP_GO = null, SLEEP_SETTINGS = null;

  /* The other everyday activities (home page cards): one page each, same header as Sleep.
     For now the page shows the card's picture and "Coming soon"; the gear says settings will come. */
  var EVERY_CUR = null;
  try { EVERY_CUR = JSON.parse(sessionStorage.getItem("ab.every")); } catch (x) {}
  function everydayName() { return EVERY_CUR ? L(EVERY_CUR[1], EVERY_CUR[2]) : L("Activity", "Aktivitet"); }
  function openEveryday(e) {
    EVERY_CUR = e; try { sessionStorage.setItem("ab.every", JSON.stringify(e)); } catch (x) {}
    renderEveryday(); showTab("everyday");
  }
  function renderEveryday() {
    var p = $("tab-everyday"); p.textContent = "";
    if (!EVERY_CUR) return;
    p.classList.remove("g-routine", "g-bed-finished"); p.onkeydown = null; EVERY_API = null;
    if (/^r:/.test(EVERY_CUR[3] || "")) { EVERY_API = renderRoutine(p, EVERY_CUR[3].slice(2), renderEveryday); return EVERY_API; }
    if (EVERY_CUR[3] === "w:planner") { renderWeek(p); return; }
    if (EVERY_CUR[3] === "daily") { renderRoutineCards(p); return; }
    if (EVERY_CUR[3] === "out") { renderOutWelcome(p); return; }
    if (EVERY_CUR[3] === "out:places") { renderOutPlaces(p); return; }
    var box = el("div", "g-every");
    if (EVERY_CUR[3]) { var im = el("img"); im.src = "images/home-acts/" + EVERY_CUR[3] + ".svg"; im.alt = ""; box.appendChild(im); }
    else box.appendChild(el("span", "g-every-ic", EVERY_CUR[0]));
    box.appendChild(el("h2", "", L("Coming soon", "Kommer snart")));
    box.appendChild(el("p", "", L("We are building this activity. It will open here.", "Vi lager denne aktiviteten. Den åpnes her.")));
    p.appendChild(box);
  }
  /* Weekly planner (inside Daily activity/routines).
     A plan for each weekday that repeats every week, kept on this device.
     Today's column is highlighted; on a phone the days scroll sideways and it opens at today. */
  var WEEK_KEY = "ab.week";
  // "img:name" is a picture in images/planner/, anything else is an emoji
  function weekIcon(ic, cls) {
    if (ic && ic.indexOf("img:") === 0) { var im = el("img", cls + " is-pic"); im.src = "images/planner/" + ic.slice(4) + ".svg"; im.alt = ""; return im; }
    return el("span", cls, ic || "⭐");
  }
  var WEEK_ICONS = ["img:school", "img:home", "🍳", "🥣", "🍎", "🥪", "🍝", "🪥", "👕", "🚽", "🛁", "🏫", "🚌", "🚗", "🛒", "🛝", "⚽", "🏊", "🎨", "🧩", "📚", "🎵", "📺", "🧸", "🩺", "👵", "🐶", "🌳", "😌", "🌙"];
  function weekData() {
    // days[0] = Monday. A new planner starts with School (Mon–Fri) and Home (Sat, Sun) in the first row.
    var d = { days: [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      return [i < 5 ? { id: "def-school-" + i, name: L("School", "Skole"), time: "", icon: "img:school", slot: 0 }
                    : { id: "def-home-" + i, name: L("Home", "Hjemme"), time: "", icon: "img:home", slot: 0 }];
    }), times: true, sunday: false };
    try { var sv = JSON.parse(localStorage.getItem(WEEK_KEY)); if (sv) { if (sv.days && sv.days.length === 7) d.days = sv.days; if ("times" in sv) d.times = sv.times; if ("sunday" in sv) d.sunday = sv.sunday; } } catch (x) {}
    return d;
  }
  weekData.fresh = function () { var keep = localStorage.getItem(WEEK_KEY); localStorage.removeItem(WEEK_KEY); var f = weekData().days; if (keep) localStorage.setItem(WEEK_KEY, keep); return f; };
  function saveWeek(d) { try { localStorage.setItem(WEEK_KEY, JSON.stringify(d)); } catch (x) {} }
  var DAY_NAMES = [["Monday", "Mandag"], ["Tuesday", "Tirsdag"], ["Wednesday", "Onsdag"], ["Thursday", "Torsdag"], ["Friday", "Fredag"], ["Saturday", "Lørdag"], ["Sunday", "Søndag"]];
  function dayName(i, short) { var n = L(DAY_NAMES[i][0], DAY_NAMES[i][1]); return short ? n.slice(0, 3) : n; }
  function todayIdx() { return (new Date().getDay() + 6) % 7; }   // Monday = 0
  function sortDay(list) {
    return list.slice().sort(function (a, b) {
      if (a.time && b.time) return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
      if (a.time) return -1; if (b.time) return 1; return 0;
    });
  }
  // every activity sits in one of 5 rows (slot 0..4); older entries without a slot get the first free one
  var WEEK_ROWS = 5;
  var WEEK_COLORS = ["#8B3A1F", "#CF5B35", "#D9912A", "#6E9A4B", "#3F6B55", "#2F6C8E", "#74518E"];
  function slotted(list) {
    var used = {}, out = [];
    list.forEach(function (it) { if (typeof it.slot === "number" && it.slot < WEEK_ROWS && !used[it.slot]) { used[it.slot] = 1; out.push(it); } });
    sortDay(list).forEach(function (it) {
      if (out.indexOf(it) >= 0) return;
      for (var k = 0; k < WEEK_ROWS; k++) if (!used[k]) { used[k] = 1; it.slot = k; out.push(it); return; }
    });
    return out;
  }
  // this week's Oslo forecast by day (0 = Monday), cached for an hour; quietly nothing if offline
  function weekWeather(cb) {
    var KEY = "ab.wxWeek", now = new Date(), mon = new Date(now); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - todayIdx());
    function iso(dt) { return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0"); }
    function pick(daily) {
      var out = {};
      for (var k = 0; k < 7; k++) {
        var dt = new Date(mon); dt.setDate(mon.getDate() + k);
        var i = daily.time.indexOf(iso(dt));
        if (i >= 0 && daily.weather_code[i] != null) out[k] = { code: daily.weather_code[i], max: daily.temperature_2m_max[i] };
      }
      return out;
    }
    var c = null;
    try { c = JSON.parse(localStorage.getItem(KEY)); } catch (x) {}
    if (c && c.week === iso(mon) && Date.now() - c.at < 60 * 60 * 1000) { cb(pick(c.daily)); return; }
    if (c && c.daily) cb(pick(c.daily));
    if (!navigator.onLine) return;
    fetch("https://api.open-meteo.com/v1/forecast?latitude=59.91&longitude=10.75&daily=weather_code,temperature_2m_max&timezone=Europe%2FOslo&past_days=6&forecast_days=7")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.daily || !d.daily.time) return;
        try { localStorage.setItem(KEY, JSON.stringify({ week: iso(mon), at: Date.now(), daily: d.daily })); } catch (x) {}
        cb(pick(d.daily));
      })
      .catch(function () {});
  }
  function renderWeek(p) {
    var W = weekData(), T = todayIdx();
    var order = W.sunday ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
    var cells = {};   // cells[day][slot] = item
    order.forEach(function (d) { cells[d] = {}; slotted(W.days[d]).forEach(function (it) { cells[d][it.slot] = it; }); });
    var wrap = el("div", "g-wtable-wrap");
    var tb = el("table", "g-wtable");
    tb.appendChild(el("caption", "g-sr", L("Weekly planner", "Ukeplan")));
    var thead = el("thead"), hr = el("tr");
    order.forEach(function (d, ci) {
      var th = el("th", d === T ? "is-today" : ""); th.scope = "col";
      th.appendChild(el("span", "g-wday", dayName(d)));
      var wx = el("span", "g-wday-wx"); wx.dataset.day = d; th.appendChild(wx);
      th.style.setProperty("--wc", WEEK_COLORS[ci]);
      if (d === T) th.setAttribute("aria-current", "date");
      hr.appendChild(th);
    });
    thead.appendChild(hr); tb.appendChild(thead);
    weekWeather(function (byDay) {   // Oslo forecast icon next to each day name (this week's dates)
      [].forEach.call(hr.querySelectorAll(".g-wday-wx"), function (sp) {
        var w = byDay[+sp.dataset.day]; if (!w) return;
        sp.textContent = wxIcon(w.code, true);
        var t = wxText(w.code) + ", " + Math.round(w.max) + "°C";
        sp.title = t; sp.setAttribute("aria-label", t); sp.setAttribute("role", "img");
      });
    });
    var tbody = el("tbody");
    for (var r = 0; r < WEEK_ROWS; r++) {
      var tr = el("tr");
      order.forEach(function (d, ci) {
        var td = el("td", d === T ? "is-today" : ""); td.style.setProperty("--wc", WEEK_COLORS[ci]);
        var it = cells[d][r], slot = r;
        var b = el("button", it ? "g-wcell" : "g-wcell g-wcell-add"); b.type = "button";
        if (it) {
          b.appendChild(weekIcon(it.icon, "g-wcell-ic"));
          if (W.times && it.time) b.appendChild(el("span", "g-wcell-time", it.time));
          b.appendChild(el("span", "g-wcell-name", it.name));
          b.setAttribute("aria-label", dayName(d) + ": " + (W.times && it.time ? it.time + " " : "") + it.name + ". " + L("Edit", "Endre"));
          b.addEventListener("click", function () { weekEdit(d, it, slot); });
        } else {
          var plus = el("span", "g-wcell-plus", "+"); plus.setAttribute("aria-hidden", "true"); b.appendChild(plus);
          b.setAttribute("aria-label", L("Add to ", "Legg til på ") + dayName(d) + ", " + L("row ", "rad ") + (slot + 1));
          b.addEventListener("click", function () { weekEdit(d, null, slot); });
        }
        td.appendChild(b); tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    tb.appendChild(tbody); wrap.appendChild(tb); p.appendChild(wrap);
    setTimeout(function () {   // on a narrow screen, open at today's column
      if (wrap.scrollWidth <= wrap.clientWidth) return;
      var th = hr.children[order.indexOf(T)]; wrap.scrollLeft = Math.max(0, th.offsetLeft - 8);
    }, 30);
  }
  // add or change one activity; "Also on" copies a new one to other days
  function weekEdit(day, item, slot) {
    var p = $("tab-everyday"), old = p.querySelector(".g-bed-sheet-bg"); if (old) old.remove();
    var W = weekData();
    var bg = el("div", "g-bed-sheet-bg"), sh = el("div", "g-bed-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true");
    var title = item ? L("Change activity", "Endre aktivitet") : L("Add to ", "Legg til på ") + dayName(day);
    sh.setAttribute("aria-label", title);
    var hd = el("div", "g-bed-sheet-head"); hd.appendChild(el("h2", "", title));
    var x = el("button", "g-icon-btn g-bed-sheet-x"); x.type = "button"; x.innerHTML = CLOSE; x.setAttribute("aria-label", L("Close", "Lukk")); hd.appendChild(x);
    sh.appendChild(hd);
    var f = el("div", "g-week-form");
    var nl = el("label", "g-week-field"); nl.appendChild(el("span", "", L("What", "Hva")));
    var name = el("input"); name.type = "text"; name.maxLength = 40; name.placeholder = L("For example: Swimming", "For eksempel: Svømming"); name.value = item ? item.name : "";
    nl.appendChild(name); f.appendChild(nl);
    var tl = el("label", "g-week-field"); tl.appendChild(el("span", "", L("Time (if you like)", "Tid (valgfritt)")));
    var time = el("input"); time.type = "time"; time.value = item && item.time ? item.time : ""; tl.appendChild(time); f.appendChild(tl);
    f.appendChild(el("span", "g-week-flabel", L("Picture", "Bilde")));
    var icons = el("div", "g-week-icons"); icons.setAttribute("role", "radiogroup"); icons.setAttribute("aria-label", L("Picture", "Bilde"));
    var pick = item ? item.icon : WEEK_ICONS[0];
    WEEK_ICONS.forEach(function (ic) {
      var b = el("button", "g-week-icbtn"); b.appendChild(weekIcon(ic, "g-week-icpic")); b.type = "button"; b.setAttribute("role", "radio");
      b.setAttribute("aria-label", ic === "img:school" ? L("School", "Skole") : ic === "img:home" ? L("Home", "Hjemme") : ic);
      var sel = function () { [].forEach.call(icons.children, function (c) { c.setAttribute("aria-checked", String(c === b)); }); pick = ic; };
      b.setAttribute("aria-checked", String(ic === pick));
      b.addEventListener("click", sel); icons.appendChild(b);
    });
    f.appendChild(icons);
    var also = [];
    if (!item) {
      f.appendChild(el("span", "g-week-flabel", L("Also on", "Også på")));
      var dl = el("div", "g-week-also");
      [0, 1, 2, 3, 4, 5, 6].forEach(function (d) {
        if (d === day) return;
        var lb = el("label", "g-week-chip"); var cb = el("input"); cb.type = "checkbox";
        cb.addEventListener("change", function () { var k = also.indexOf(d); if (cb.checked && k < 0) also.push(d); if (!cb.checked && k >= 0) also.splice(k, 1); });
        lb.appendChild(cb); lb.appendChild(el("span", "", dayName(d, true))); dl.appendChild(lb);
      });
      f.appendChild(dl);
    }
    var err = el("p", "g-week-err"); err.hidden = true; f.appendChild(err);
    sh.appendChild(f);
    var acts = el("div", "g-bed-sheet-acts");
    if (item) { var del = el("button", "g-bed-reset", L("Remove", "Fjern")); del.type = "button"; acts.appendChild(del); }
    else acts.appendChild(el("span"));
    var ok = el("button", "g-bed-save", L("Save", "Lagre")); ok.type = "button"; acts.appendChild(ok);
    sh.appendChild(acts);
    bg.appendChild(sh); p.appendChild(bg);
    function closeSheet() { bg.remove(); }
    function redraw() { renderEveryday(); }
    x.addEventListener("click", closeSheet);
    bg.addEventListener("click", function (e) { if (e.target === bg) closeSheet(); });
    sh.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    ok.addEventListener("click", function () {
      var n = name.value.trim();
      if (!n) { err.textContent = L("Please write what the activity is.", "Skriv hva aktiviteten er."); err.hidden = false; name.focus(); return; }
      if (item) {
        W.days[day].forEach(function (it) { if (it.id === item.id) { it.name = n; it.time = time.value; it.icon = pick; } });
      } else {
        var skipped = [];
        [day].concat(also).forEach(function (d) {
          var taken = {}; slotted(W.days[d]).forEach(function (it) { taken[it.slot] = 1; });
          var at = d === day ? slot : (!taken[slot] ? slot : -1);
          if (at < 0) for (var k = 0; k < WEEK_ROWS; k++) if (!taken[k]) { at = k; break; }
          if (at < 0 || at === undefined) { skipped.push(dayName(d)); return; }   // that day is full
          W.days[d].push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, time: time.value, icon: pick, slot: at });
        });
      }
      saveWeek(W); redraw();
    });
    if (del) del.addEventListener("click", function () {
      W.days[day] = W.days[day].filter(function (it) { return it.id !== item.id; }); saveWeek(W); redraw();
    });
    name.focus();
  }
  function weekSettings() {
    var p = $("tab-everyday"), old = p.querySelector(".g-bed-sheet-bg"); if (old) old.remove();
    var W = weekData();
    var bg = el("div", "g-bed-sheet-bg"), sh = el("div", "g-bed-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", L("Planner settings", "Innstillinger for ukeplanen"));
    var hd = el("div", "g-bed-sheet-head"); hd.appendChild(el("h2", "", L("Planner settings", "Innstillinger for ukeplanen")));
    var x = el("button", "g-icon-btn g-bed-sheet-x"); x.type = "button"; x.innerHTML = CLOSE; x.setAttribute("aria-label", L("Close", "Lukk")); hd.appendChild(x);
    sh.appendChild(hd);
    function toggle(key, t, help) {
      var row = el("label", "g-bed-opt");
      var tx = el("span", "g-bed-opt-tx"); tx.appendChild(el("b", "", t)); tx.appendChild(el("span", "g-muted", help)); row.appendChild(tx);
      var cb = el("input"); cb.type = "checkbox"; cb.className = "g-bed-switch"; cb.checked = !!W[key];
      cb.addEventListener("change", function () { W[key] = cb.checked; });
      row.appendChild(cb); sh.appendChild(row);
    }
    toggle("times", L("Show times", "Vis klokkeslett"), L("Off shows only the pictures and names, in the same order.", "Av viser bare bilder og navn, i samme rekkefølge."));
    toggle("sunday", L("Week starts on Sunday", "Uken starter på søndag"), L("Off starts the week on Monday.", "Av starter uken på mandag."));
    var acts = el("div", "g-bed-sheet-acts");
    var clr = el("button", "g-bed-reset", L("Start the week again", "Start uken på nytt")); clr.type = "button";
    var ok = el("button", "g-bed-save", L("Save", "Lagre")); ok.type = "button";
    acts.appendChild(clr); acts.appendChild(ok); sh.appendChild(acts);
    bg.appendChild(sh); p.appendChild(bg);
    function closeSheet() { bg.remove(); $("gSettings").focus(); }
    x.addEventListener("click", closeSheet);
    bg.addEventListener("click", function (e) { if (e.target === bg) closeSheet(); });
    sh.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    var sure = false;
    clr.addEventListener("click", function () {
      if (!sure) { sure = true; clr.textContent = L("Tap again: keeps only School and Home", "Trykk igjen: beholder bare Skole og Hjemme"); return; }
      // back to a fresh planner: only School (Mon–Fri) and Home (weekend) in the first row
      W.days = weekData.fresh(); clr.textContent = L("Cleared. Press Save.", "Tømt. Trykk Lagre."); clr.disabled = true;
    });
    ok.addEventListener("click", function () { saveWeek(W); renderEveryday(); $("gSettings").focus(); });
    x.focus();
  }

  /* Daily activity/routines landing page.
     First visit: a short welcome that explains picture strips with an example, the weekly planner ready to use,
     and example routines a parent adds with one tap. Added routines move up into "Your routines".
     Which routines are added is kept on this device (ab.myRoutines); a routine already used counts as added. */
  var ROUTINE_EXAMPLES = [
    ["morning", "🌅", "Morning routine", "Morgenrutine", "Every school day, from waking up to leaving the house", "Hver skoledag, fra du våkner til du går ut døra"],
    ["home", "🏠", "Getting home from school", "Hjem fra skolen", "Every school day, from the front door to play time", "Hver skoledag, fra ytterdøra til lekestund"]];
  function myRoutines() {
    var a = null; try { a = JSON.parse(localStorage.getItem("ab.myRoutines")); } catch (x) {}
    if (Array.isArray(a)) return a;
    // families who used a routine before this page existed keep it
    return ROUTINE_EXAMPLES.filter(function (r) { return localStorage.getItem(ROUTINES[r[0]].doneKey) || localStorage.getItem(ROUTINES[r[0]].setKey); }).map(function (r) { return r[0]; });
  }
  function saveMyRoutines(a) { try { localStorage.setItem("ab.myRoutines", JSON.stringify(a)); } catch (x) {} }
  function routineStrip(steps, n) {
    var s = el("div", "g-strip"); s.setAttribute("aria-hidden", "true");
    steps.slice(0, n).forEach(function (st, i) {
      if (i) s.appendChild(el("span", "g-strip-arrow", "›"));
      if (i === n - 1 && steps.length > n) { s.appendChild(el("span", "g-strip-more", "+" + (steps.length - i))); return; }
      var c = el("span", "g-strip-step"); c.appendChild(el("span", "g-strip-pic", st[2])); c.appendChild(el("span", "g-strip-word", L(st[0], st[1]))); s.appendChild(c);
    });
    return s;
  }
  function renderRoutineCards(p) {
    var mine = myRoutines(), first = !mine.length, parent = EVERY_CUR;
    function open(r) {
      openEveryday([r[0], r[1], r[2], r[3], parent]);
      setTimeout(function () { if (EVERY_API && EVERY_API.go) EVERY_API.go(0, true); }, 30);
    }
    function openCard(r, sub, badge) {
      var b = el("button", "g-routine-card"); b.type = "button";
      var ic = el("span", "g-routine-ic", r[0]); ic.setAttribute("aria-hidden", "true"); b.appendChild(ic);
      var tx = el("span"); var t = el("b", "", L(r[1], r[2])); tx.appendChild(t);
      if (badge) t.appendChild(el("span", "g-routine-badge", badge));
      tx.appendChild(el("span", "g-muted", sub)); b.appendChild(tx);
      var go = el("span", "g-routine-go", "›"); go.setAttribute("aria-hidden", "true"); b.appendChild(go);
      b.addEventListener("click", function () { open(r); });
      return b;
    }
    var planner = ["🗓️", "Weekly planner", "Ukeplan", "w:planner"];

    if (first) {
      var w = el("section", "g-routine-intro");
      w.appendChild(el("h2", "", L("Picture strips for your child's day", "Bildestriper for barnets dag")));
      w.appendChild(el("p", "", L("A picture strip shows the steps of a routine one picture at a time, so your child can see what comes next. Make strips for things you do every day, like the morning, and plan the whole week in the weekly planner.",
        "En bildestripe viser stegene i en rutine, ett bilde om gangen, så barnet ser hva som kommer etterpå. Lag striper for ting dere gjør hver dag, som morgenen, og planlegg hele uka i ukeplanen.")));
      var ex = el("div", "g-routine-example");
      ex.appendChild(el("span", "g-routine-example-label", L("For example, a morning strip:", "For eksempel en morgenstripe:")));
      ex.appendChild(routineStrip(ROUTINES.morning.steps, 6));
      w.appendChild(ex);
      var how = el("ol", "g-routine-how");
      [["Pick an example below, or start with the weekly planner.", "Velg et eksempel under, eller begynn med ukeplanen."],
       ["Change the steps so they fit your child, using the gear.", "Endre stegene så de passer barnet, med tannhjulet."],
       ["Open it with your child and tap \"I did it!\" after each step.", "Åpne den sammen med barnet og trykk «Jeg klarte det!» etter hvert steg."]].forEach(function (h) { how.appendChild(el("li", "", L(h[0], h[1]))); });
      w.appendChild(how);
      p.appendChild(w);
    }

    // ready to use: the weekly planner, plus any routines the family added
    p.appendChild(el("h3", "g-routine-h", first ? L("Ready to use", "Klar til bruk") : L("Your routines", "Rutinene dine")));
    var box = el("div", "g-routine-cards");
    box.appendChild(openCard(planner, L("Plan the week, day by day", "Planlegg uka, dag for dag"), first ? L("Ready", "Klar") : null));
    ROUTINE_EXAMPLES.forEach(function (e) {
      if (mine.indexOf(e[0]) < 0) return;
      box.appendChild(openCard([e[1], e[2], e[3], "r:" + e[0]], ROUTINES[e[0]].steps.length + L(" picture steps", " bildesteg")));
    });
    p.appendChild(box);

    // examples not added yet
    var left = ROUTINE_EXAMPLES.filter(function (e) { return mine.indexOf(e[0]) < 0; });
    if (!left.length) return;
    p.appendChild(el("h3", "g-routine-h", first ? L("Start from an example", "Begynn med et eksempel") : L("Add another routine", "Legg til en rutine til")));
    p.appendChild(el("p", "g-muted g-routine-sub", L("Add one, then change the steps to fit your child.", "Legg til en, og endre stegene så de passer barnet.")));
    var exs = el("div", "g-routine-cards");
    left.forEach(function (e) {
      var c = el("div", "g-routine-excard");
      var hd = el("div", "g-routine-exhead");
      var ic = el("span", "g-routine-ic", e[1]); ic.setAttribute("aria-hidden", "true"); hd.appendChild(ic);
      var tx = el("span"); tx.appendChild(el("b", "", L(e[2], e[3]))); tx.appendChild(el("span", "g-muted", L(e[4], e[5]))); hd.appendChild(tx);
      c.appendChild(hd);
      c.appendChild(routineStrip(ROUTINES[e[0]].steps, 4));
      var add = el("button", "g-btn small", L("+ Add", "+ Legg til")); add.type = "button";
      add.setAttribute("aria-label", L("Add " + e[2], "Legg til " + e[3].toLowerCase()));
      add.addEventListener("click", function () {
        var m = myRoutines(); if (m.indexOf(e[0]) < 0) m.push(e[0]); saveMyRoutines(m);
        renderEveryday();
        var nb = $("tab-everyday").querySelectorAll(".g-routine-card"); if (nb.length) nb[nb.length - 1].focus();
      });
      c.appendChild(add);
      exs.appendChild(c);
    });
    p.appendChild(exs);
  }
  /* Out & About / Community Trips: first page (welcome), from Ashlesha's mockup.
     A short welcome and the button to add the first trip.
     The trip templates and the trip builder come next; for now the chips and the button say so. */
  var OUT_ICONS = {
    arrow: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };
  function renderOutWelcome(p) {
    var w = el("div", "g-out");
    var hero = el("section", "g-out-hero");
    var pic = el("img", "g-out-pic"); pic.src = "images/home-acts/out.svg"; pic.alt = ""; hero.appendChild(pic);
    var ht = el("div", "g-out-hero-tx");
    ht.appendChild(el("p", "g-out-eyebrow", L("Your Out & About Library", "Ditt bibliotek for turer")));
    ht.appendChild(el("h2", "g-out-title", L("Build a personal library of everyday trips", "Lag ditt eget bibliotek med hverdagsturer")));
    ht.appendChild(el("p", "g-out-lead", L("Save the places your family visits most\u2014especially spots with waiting, bright lights, loud sounds, or tough transitions.",
      "Lagre stedene familien besøker oftest, særlig steder med venting, sterkt lys, høye lyder eller vanskelige overganger.")));
    hero.appendChild(ht); w.appendChild(hero);

    var foot = el("div", "g-out-foot");
    var add = el("button", "g-btn g-out-add"); add.type = "button";
    add.appendChild(el("span", "", L("Add your first trip", "Legg til din første tur")));
    var ar = el("span", "g-out-arrow"); ar.innerHTML = OUT_ICONS.arrow; ar.setAttribute("aria-hidden", "true"); add.appendChild(ar);
    add.addEventListener("click", openOutPlaces);
    foot.appendChild(add);
    w.appendChild(foot);
    p.appendChild(w);
  }
  /* Out & About: "Which places do you visit most?" (opened by "Add your first trip"), from Ashlesha's mockup.
     Tap a place to add it to the family's library; picks save at once on this device (ab.outPlaces). No back arrow, only the close (X).
     The trip library itself comes next. */
  var OUT_CATS = [["all", "All places", "Alle steder"], ["med", "Medical & Care", "Helse og omsorg"], ["errand", "Errands & Food", "Ærender og mat"],
    ["play", "Play & Social", "Lek og sosialt"], ["travel", "Travel & Commuting", "Reise og transport"]];
  var OUT_PLACES = [["doctor", "med", "Doctor / Clinic", "Lege / legekontor"], ["dentist", "med", "Dentist", "Tannlege"], ["haircut", "med", "Haircuts", "Frisør"], ["pharmacy", "med", "Pharmacy", "Apotek"],
    ["grocery", "errand", "Grocery store", "Matbutikk"], ["restaurant", "errand", "Restaurants & Cafés", "Restauranter og kafeer"], ["carwash", "errand", "Car wash & Gas", "Bilvask og bensinstasjon"], ["post", "errand", "Post office / Bank", "Post / bank"],
    ["playground", "play", "Playgrounds", "Lekeplasser"], ["library", "play", "Public library", "Bibliotek"], ["pool", "play", "Pool / Play center", "Svømmehall / lekeland"], ["relatives", "play", "Relatives' homes", "Hjemme hos familie"],
    ["party", "play", "Birthday parties", "Bursdager"], ["bus", "travel", "Bus & Train", "Buss og tog"], ["car", "travel", "Car rides", "Biltur"], ["school", "travel", "School drop-off", "Levering på skolen"]];
  var OUT_KEY = "ab.outPlaces", OUT_CAT = "all";
  function outPlaces() { var a = null; try { a = JSON.parse(localStorage.getItem(OUT_KEY)); } catch (x) {} return Array.isArray(a) ? a : []; }
  function openOutPlaces() {
    openEveryday(["🚌", "Out & About / Community Trips", "Ute og på tur", "out:places", EVERY_CUR]);
  }
  function renderOutPlaces(p) {
    var w = el("div", "g-places");
    w.appendChild(el("h2", "g-places-title", L("Which places do you visit most?", "Hvilke steder besøker dere oftest?")));
    w.appendChild(el("p", "g-places-lead", L("Tap any place to add it to your personal visual preview library.", "Trykk på et sted for å legge det til i ditt eget bibliotek med bildeforberedelser.")));
    var tabs = el("div", "g-places-tabs"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", L("Show places", "Vis steder"));
    var grid = el("div", "g-places-grid");
    var count = el("p", "g-places-count"); count.setAttribute("aria-live", "polite");
    var go = el("button", "g-btn g-out-add"); go.type = "button";
    var note = el("p", "g-out-note g-muted"); note.setAttribute("role", "status");
    function sync() {
      var n = outPlaces().length;
      count.textContent = n === 1 ? L("1 place selected", "1 sted valgt") : L(n + " places selected", n + " steder valgt");
      go.disabled = !n;
    }
    function draw() {
      grid.textContent = "";
      var mine = outPlaces();
      OUT_PLACES.forEach(function (pl) {
        if (OUT_CAT !== "all" && pl[1] !== OUT_CAT) return;
        var on = mine.indexOf(pl[0]) >= 0;
        var b = el("button", "g-place" + (on ? " on" : "")); b.type = "button"; b.setAttribute("aria-pressed", on ? "true" : "false");
        var chk = el("span", "g-place-check"); chk.setAttribute("aria-hidden", "true");
        chk.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5l4 4 8-9"/></svg>';
        b.appendChild(chk);
        var im = el("img", "g-place-pic"); im.src = "images/places/" + pl[0] + ".svg"; im.alt = ""; b.appendChild(im);
        b.appendChild(el("span", "g-place-name", L(pl[2], pl[3])));
        b.addEventListener("click", function () {
          var m = outPlaces(), i = m.indexOf(pl[0]);
          if (i >= 0) m.splice(i, 1); else m.push(pl[0]);
          try { localStorage.setItem(OUT_KEY, JSON.stringify(m)); } catch (x) {}
          var now = i < 0; b.classList.toggle("on", now); b.setAttribute("aria-pressed", now ? "true" : "false");
          note.textContent = ""; sync();
        });
        grid.appendChild(b);
      });
    }
    OUT_CATS.forEach(function (c) {
      var t = el("button", "g-places-tab" + (OUT_CAT === c[0] ? " on" : ""), L(c[1], c[2])); t.type = "button";
      t.setAttribute("aria-pressed", OUT_CAT === c[0] ? "true" : "false");
      t.addEventListener("click", function () {
        OUT_CAT = c[0];
        [].forEach.call(tabs.children, function (x) { var on = x === t; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
        draw();
      });
      tabs.appendChild(t);
    });
    w.appendChild(tabs); w.appendChild(grid);
    var foot = el("div", "g-places-foot");
    foot.appendChild(count);
    go.appendChild(el("span", "", L("Open my trip library", "Åpne turbiblioteket")));
    var ar = el("span", "g-out-arrow"); ar.innerHTML = OUT_ICONS.arrow; ar.setAttribute("aria-hidden", "true"); go.appendChild(ar);
    go.addEventListener("click", function () { note.textContent = L("Your trip library is coming next. It will open here.", "Turbiblioteket kommer snart. Det åpnes her."); });
    foot.appendChild(go);
    w.appendChild(foot); w.appendChild(note);
    draw(); sync();
    p.appendChild(w);
  }
  var EVERY_API = null;
  function everydaySettings() {
    if (EVERY_CUR && /^r:/.test(EVERY_CUR[3] || "")) { if (EVERY_API) EVERY_API.settings(); return; }
    if (EVERY_CUR && EVERY_CUR[3] === "w:planner") { weekSettings(); return; }
    var p = $("tab-everyday"), old = p.querySelector(".g-bed-sheet-bg"); if (old) old.remove();
    var bg = el("div", "g-bed-sheet-bg"), sh = el("div", "g-bed-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", L("Activity settings", "Innstillinger for aktiviteten"));
    var hd = el("div", "g-bed-sheet-head"); hd.appendChild(el("h2", "", everydayName()));
    var x = el("button", "g-icon-btn g-bed-sheet-x"); x.type = "button"; x.innerHTML = CLOSE; x.setAttribute("aria-label", L("Close", "Lukk")); hd.appendChild(x);
    sh.appendChild(hd);
    sh.appendChild(el("p", "g-muted", L("Settings for this activity will be here once the activity is ready.", "Innstillinger for denne aktiviteten kommer når aktiviteten er klar.")));
    bg.appendChild(sh); p.appendChild(bg);
    function closeSheet() { bg.remove(); $("gSettings").focus(); }
    x.addEventListener("click", closeSheet);
    bg.addEventListener("click", function (e) { if (e.target === bg) closeSheet(); });
    sh.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    x.focus();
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

  /* Home header: "Hey, <name>" · Oslo weather (Open-Meteo, no key; quietly left out when it can't be reached) */
  function greetName() {
    var e = ME && ME.email ? String(ME.email).split("@")[0] : "";
    var n = e.split(/[._\-+0-9]+/).filter(Boolean)[0] || "";
    return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "";
  }
  function renderGreet() {
    var n = greetName();
    $("gGreetHi").textContent = n ? L("Hey, ", "Hei, ") + n : L("Hey there", "Hei");
    loadWeather();
  }
  var WX_KEY = "ab.wxOslo", wxBusy = false;
  function wxIcon(code, day) {
    if (code === 0) return day ? "☀️" : "🌙";
    if (code <= 2) return day ? "🌤️" : "☁️";
    if (code === 3) return "☁️";
    if (code === 45 || code === 48) return "🌫️";
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "🌧️";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "❄️";   // a clear snowflake: the snow cloud looks too much like rain when small
    if (code >= 95) return "⛈️";
    return "🌡️";
  }
  function wxText(code) {
    if (code === 0) return L("Clear", "Klart");
    if (code <= 3) return L("Cloudy", "Skyet");
    if (code === 45 || code === 48) return L("Fog", "Tåke");
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return L("Rain", "Regn");
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return L("Snow", "Snø");
    if (code >= 95) return L("Thunder", "Torden");
    return "";
  }
  function showWeather(w) {
    var box = $("gGreetWx"); box.textContent = "";
    if (!w) { box.hidden = true; $("gGreet").classList.remove("has-wx"); return; }
    var ic = el("span", "g-greet-wx-ic", wxIcon(w.code, w.day)); ic.setAttribute("aria-hidden", "true");
    box.appendChild(ic);
    box.appendChild(el("span", "", Math.round(w.t) + "°C " + L("in Oslo", "i Oslo")));
    box.setAttribute("aria-label", Math.round(w.t) + " °C, " + wxText(w.code) + ", Oslo");
    box.hidden = false; $("gGreet").classList.add("has-wx");
  }
  function loadWeather() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(WX_KEY)); } catch (x) {}
    if (c && Date.now() - c.at < 30 * 60 * 1000) { showWeather(c); return; }   // fresh enough: at most one call per half hour
    if (c) showWeather(c);
    if (wxBusy || !navigator.onLine) return;
    wxBusy = true;
    fetch("https://api.open-meteo.com/v1/forecast?latitude=59.91&longitude=10.75&current=temperature_2m,weather_code,is_day&timezone=Europe%2FOslo")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var cu = d && d.current; if (!cu || typeof cu.temperature_2m !== "number") return;
        var w = { t: cu.temperature_2m, code: cu.weather_code, day: !!cu.is_day, at: Date.now() };
        try { localStorage.setItem(WX_KEY, JSON.stringify(w)); } catch (x) {}
        showWeather(w);
      })
      .catch(function () {})
      .then(function () { wxBusy = false; });
  }

  function renderHello() {
    var t = TABS.filter(function (x) { return x[0] === CUR; })[0];
    $("gPage").hidden = CUR === "today";
    $("gPage").textContent = CUR === "today" ? "" : t[1];
    $("gHello").hidden = true;                          // no "Grown-up home · name" line (removed on request)
    var sub = CUR === "sleep" || CUR === "everyday";   // activity pages: back arrow, own title, gear
    if (sub) {
      var tt = $("gTopTitle"); tt.textContent = "";
      // Out & About shows no title in the header (on request); it stays for screen readers
      var noTitle = CUR === "everyday" && EVERY_CUR && /^out(:|$)/.test(EVERY_CUR[3] || "");
      tt.appendChild(el("h1", noTitle ? "g-sr" : "", CUR === "sleep" ? L("Sleep & Bedtime Wind-Down", "Søvn og leggetid") : everydayName()));
    }
    if ($("gTopTitle")) $("gTopTitle").hidden = (CUR !== "progress" && !sub) || !$("gTopTitle").firstChild;
    document.querySelector("#grown .g-head").hidden = CUR === "today" || CUR === "family" || CUR === "progress" || sub;
    $("grown").classList.toggle("g-wide", CUR === "family" || CUR === "today" || CUR === "progress");
    $("grown").classList.toggle("g-full", CUR === "progress" || CUR === "today" || CUR === "activities" || sub);
    $("gActs").classList.toggle("on", CUR === "activities");
    $("gBack").hidden = (CUR !== "progress" && !sub) || (CUR === "everyday" && EVERY_CUR && /^out(:|$)/.test(EVERY_CUR[3] || ""));   // Out & About pages: close only
    $("gGreet").hidden = CUR !== "today"; $("gHome").classList.toggle("g-brand-off", CUR === "today");
    if (CUR === "today") renderGreet();
    $("grown").classList.toggle("g-on-progress", CUR === "progress" || sub);   // sub-page header style
    $("gHello").textContent = ME && ME.role === "caregiver"
      ? L("Caregiver", "Omsorgsperson") + (child ? " · " + child : "")
      : (child ? L("Grown-up home · " + child, "Voksensiden · " + child) : L("Grown-up home", "Voksensiden"));
  }
  function renderAll() { renderTiles(); renderToday(); renderProgress(); renderActivities(); renderSleep(); renderEveryday(); renderFamily(); renderHello(); }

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
