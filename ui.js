/* The new interface (2026-12-17), built from the owner's "Wareef UI Boards" PDF: one guided player instead of the old
   menus, cards and buttons (owner: "remove and forget all the ui currently built and make the things that you see in the
   pdf"). The tour starts with one choice, the guide moves the visitor from scene to scene, and the visitor can take
   control at any moment:
     board 2   the descent with no controls, the front of the house held, one button: a tour round the villa,
     board 3   (its 360 tour is gone) the house at rest, turned by hand,
     board 4   the floor's plan in a card (floor tabs, zoom, whole plan, the tour starts by itself), plan -> front door,
     board 5   the guided rooms (floor picker, details, room name, caption, progress, next | pause | previous | plan),
     board 6   pause or a drag hands the camera to the visitor; play takes it back to the guide's way, same moment,
     board 7   the plan from a room: a dot and a view cone, "back to <room>" at the same angle; the floor list,
     board 8   another floor: its plan first, its start, the camera goes down to it,
     board 9   the end, a visit request, a welcome back on the next visit,
     board 10  a computer: the same, with the details beside the scene and full screen,
     board 12  the motion rules: saved places per floor, pause holds, failures keep the last picture, reduced motion.
   The films, the stops and the voice are the site's own (app.js, walkthrough.js, guide.js); this file only draws the
   controls and asks them for what happens (window.SiteGuideHooks, window.SiteGuide, window.Walkthrough). */
(() => {
  'use strict';
  const root = document.getElementById('wx');
  if (!root) return;
  const html = document.documentElement;
  const H = () => window.SiteGuideHooks || null;
  const G = () => window.SiteGuide || null;
  const W = () => window.Walkthrough || null;
  const ar = () => html.lang !== 'en';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = !!(window.SiteTouch && window.SiteTouch.touch);
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const frame = window.SiteFrame || (() => new Promise((done) => requestAnimationFrame(done)));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const DIGITS = '٠١٢٣٤٥٦٧٨٩';
  /* Numbers in Arabic-Indic digits in Arabic (board 10: "٤ × ٤٫٢ م", "نحو ١٧ م²"). */
  const num = (value) => (ar() ? String(value).replace(/\d/g, (d) => DIGITS[d]).replace(/\./g, '٫') : String(value));
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (error) { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* private window */ } },
    drop(key) { try { localStorage.removeItem(key); } catch (error) { /* private window */ } },
  };

  /* The guide's hints show once per visitor, ever (owner 12-18: "make the hint for playing the guide show once on the site"). */
  const hintsSeen = store.get('wareef-hints-seen') || {};
  const seenHint = (key) => { hintsSeen[key] = true; store.set('wareef-hints-seen', hintsSeen); };
  let planAutoNow = !hintsSeen.planAuto; /* shown through the first guided plan only */
  /* "Press play to continue the tour" by the play button: the first pause only, ever (owner 12-18). */
  /* No hint tooltips (owner 12-19: "remove the one tooltip, there's no need"); the guide's facts stay. */
  const pausedTip = () => {};

  /* ---------- Words (the boards' own, in Arabic; English beside them) ---------- */
  const TEXT = {
    brand: ['وريف', 'Wareef'],
    loading: ['جاري تجهيز الجولة', 'Getting the tour ready'],
    /* What is coming in on the loading page, by app.js's window.SiteLoadStage (owner 12-22: "make the loading say what its loading") */
    loadFilm: ['جارٍ تحميل الفيلم الافتتاحي', 'Loading the opening film'],
    loadStill: ['جارٍ تحميل صورة المنزل', 'Loading the view of the house'],
    startTour: ['ابدأ الجولة', 'Start the tour'],
    guided: ['ابدأ الجولة المرشدة', 'Start the guided tour'],
    restHint: ['مرّر على أي دور لتراه، واضغط لتدخله', 'Point at a floor to see it, click to go in'],
    restHintTouch: ['اضغط على دور لتراه، واضغط مرة أخرى لتدخله', 'Tap a floor to see it, tap again to go in'],
    restHintOrbit: ['اسحب لتدوير المنزل، ومرّر على أي دور لتراه، واضغط لتدخله', 'Drag to turn the house, point at a floor to see it, click to go in'],
    orbitLoading: ['جارٍ تحميل المنزل ثلاثي الأبعاد', 'Loading the 3D house'],
    orbitFailed: ['تعذّر تحميل المنزل ثلاثي الأبعاد', 'The 3D house could not load'],
    orbitAgain: ['إعادة المحاولة', 'Try again'],
    restHintOrbitTouch: ['اسحب لتدوير المنزل، واضغط على دور لتراه، ثم اضغط مرة أخرى لتدخله', 'Drag to turn the house, tap a floor to see it, tap again to go in'],
    freeNote: ['اختر غرفة لتدخلها، أو ابدأ جولة الدور', 'Pick a room to go in, or start the floor tour'],
    /* One line per loading page picture, in the order of SHOWS */
    landFacts: [['فيلا وريف A28 في الرياض', 'Wareef A28 villa, Riyadh'], ['٤ غرف نوم، بناء نحو ٣٦٤ م²', '4 bedrooms, about 364 m² built'], ['مجلس بنافذة عالية على المدخل', 'A majlis with a tall window to the entrance'], ['فناء داخلي تطل عليه غرفة الطعام', 'A courtyard, with the dining room looking onto it'], ['مطبخ بجزيرة من الحجر', 'A kitchen with a stone island']],
    mute: ['بدون صوت', 'Mute'],
    unmute: ['تشغيل الصوت', 'Turn sound on'],
    lang: ['English', 'العربية'],
    full: ['ملء الشاشة', 'Full screen'],
    fullOff: ['إنهاء ملء الشاشة', 'Exit full screen'],
    hintPause: [touch ? 'اضغط هنا لإيقاف الحركة' : 'اضغط هنا لإيقاف الحركة', touch ? 'Tap here to stop the movement' : 'Click here to stop the movement'],
    barTurn: ['دوران', 'Turning'],
    barStill: ['متوقف', 'Stopped'],
    rising: ['ترتفع الكاميرا وينكشف الدور', 'The camera rises and the floor opens up'],
    planAuto: ['الجولة تبدأ تلقائيا', 'The tour starts by itself'],
    planTouched: ['توقف التشغيل أثناء التكبير', 'Paused while you look at the plan'],
    planStart: ['بدء الجولة', 'Start the tour'],
    startFloor: (level) => [`بدء جولة ${FLOORS[level][0]}`, `Start the ${FLOORS[level][2].toLowerCase()} tour`],
    zoomIn: ['تكبير', 'Zoom in'],
    zoomOut: ['تصغير', 'Zoom out'],
    whole: ['كامل المخطط', 'Whole plan'],
    floorMat: ['الأرضية', 'Floor'],
    wallMat: ['الجدران', 'Walls'],
    aboutRoom: ['عن الغرفة', 'About the room'],
    houseView: ['خارج المنزل', 'House view'],
    planOf: (level) => [`مخطط ${FLOORS[level][1]}`, `${FLOORS[level][2]} plan`],
    startDoor: ['نبدأ من باب الفيلا', 'We start at the front door'],
    drag: ['اسحب لتشوف المكان بنفسك', 'Drag to look around'],
    nextHint: ['انتقل للغرفة التالية', 'Go to the next room'],
    pausedCaption: ['اضغط تشغيل لمتابعة الجولة', 'Press play to continue the tour'],
    pausedPill: ['توقف مؤقت', 'Paused'],
    plan: ['المخطط', 'Plan'],
    images: ['الصور', 'Images'],
    imagesOf: (room) => [`صور ${room}`, `Images of ${room}`],
    imageAt: (i, n) => [`${num(i)} من ${num(n)}`, `${i} of ${n}`],
    next: ['الغرفة التالية', 'Next room'],
    prev: ['الغرفة السابقة', 'Previous room'],
    pause: ['إيقاف مؤقت', 'Pause'],
    play: ['تشغيل', 'Play'],
    floorPick: ['اختيار الدور', 'Choose a floor'],
    details: ['تفاصيل المكان', 'Details'],
    youAreIn: (room) => [`أنت في ${room}`, `You are in: ${room}`],
    backTo: (room) => [`العودة إلى ${room}`, `Back to ${room}`],
    startMark: ['البداية', 'Start'],
    startFrom: (level) => [['البداية من باب الفيلا', 'البداية من أعلى الدرج', 'البداية من مجلس السطح'][level], ['Starts at the front door', 'Starts at the top of the stairs', 'Starts in the roof majlis'][level]],
    lastHere: (room) => [`آخر مكان زرته: ${room}`, `Where you left off: ${room}`],
    continueFrom: (room) => [`تابع من ${room}`, `Continue from ${room}`],
    restartFloor: ['ابدأ هذا الدور من البداية', 'Start this floor from the beginning'],
    dims: ['الأبعاد', 'Size'],
    area: ['المساحة', 'Area'],
    about: (n) => [`نحو ${n} م²`, `About ${n} m²`],
    metres: (a, b) => [`${a} × ${b} م`, `${a} × ${b} m`],
    finishes: ['التشطيبات', 'Finishes'],
    locate: (room) => [`موقع ${room} في المخطط`, `Show ${room} on the plan`],
    close: ['إغلاق', 'Close'],
    endTitle: ['انتهت جولة وريف', 'That was the Wareef tour'],
    endFacts: ['٤ غرف نوم، بناء نحو ٣٦٤ م²', '4 bedrooms · about 364 m² built'],
    visitBtn: ['احجز زيارة', 'Book a visit'],
    backToPlan: ['العودة للمخطط', 'Back to the plan'],
    visitTitle: ['احجز زيارة', 'Book a visit'],
    visitSub: ['نتواصل معك لتنسيق الموعد', 'We will contact you to arrange a time'],
    name: ['الاسم', 'Name'],
    phone: ['رقم الجوال', 'Mobile number'],
    whatsappNumber: ['رقم الواتساب', 'WhatsApp number'],
    optional: ['(اختياري)', '(optional)'],
    visitWhen: ['متى ترغب بالزيارة؟', 'When would you like to visit?'],
    whenDay: ['خلال يوم', 'Within a day'],
    whenWeek: ['خلال أسبوع', 'Within a week'],
    whenTwoWeeks: ['خلال أسبوعين', 'Within two weeks'],
    whenMonth: ['خلال شهر', 'Within a month'],
    needWhen: ['اختر موعد الزيارة', 'Please choose when to visit'],
    sendIn: (s) => [`يمكنك الإرسال بعد ${s} ث`, `You can send again in ${s} s`],
    send: ['إرسال الطلب', 'Send request'],
    cancel: ['إلغاء', 'Cancel'],
    sending: ['جاري الإرسال…', 'Sending…'],
    sent: ['وصل طلبك. سنتواصل معك لتنسيق الموعد.', 'Your request arrived. We will contact you to arrange a time.'],
    failed: ['تعذر إرسال الطلب حاليا. بياناتك محفوظة هنا، حاول مرة أخرى بعد قليل.', 'We could not send your request just now. Your details are kept here; please try again shortly.'],
    failedContact: ['تعذر إرسال الطلب حاليا. تواصل معنا مباشرة:', 'We could not send your request just now. Reach us directly:'],
    retry: ['إعادة المحاولة', 'Try again'],
    needName: ['اكتب اسمك', 'Please enter your name'],
    needPhone: ['اكتب رقم جوال صحيح', 'Please enter a valid mobile number'],
    needWhatsapp: ['اكتب رقم واتساب صحيح أو اتركه فارغا', 'Please enter a valid WhatsApp number, or leave it empty'],
    done: ['تم', 'Done'],
    welcome: ['أهلا بعودتك', 'Welcome back'],
    fromStart: ['شاهد الجولة من البداية', 'Watch the tour from the start'],
    trouble: ['تعذر تحميل هذا المشهد', 'This scene could not load'],
    nextShort: ['التالي', 'Next'],
    prevShort: ['السابق', 'Back'],
    skip: ['تخطي', 'Skip'],
    skipIntro: ['تخطي المقدمة إلى المنزل', 'Skip the intro to the house view'],
    goRoom: (room) => [`الذهاب إلى ${room}`, `Go to ${room}`],
    call: ['اتصال', 'Call'],
    whatsappUs: ['راسلنا على واتساب', 'Message us on WhatsApp'],
    whatsappSoon: ['واتساب متاح قريبا', 'WhatsApp is coming soon'],
  };
  /* [short Arabic, Arabic title, English] for each floor */
  /* Direct contact for visit requests (owner to fill in): shown when a request cannot be sent, and on the end sheet. */
  const CONTACT = { whatsapp: '', phone: '' };
  const FLOORS = [['الأرضي', 'الدور الأرضي', 'Ground floor'], ['الأول', 'الدور الأول', 'First floor'], ['الملحق', 'الملحق العلوي', 'Roof annex']];
  const t = (key, ...args) => { const v = TEXT[key]; const pair = typeof v === 'function' ? v(...args) : v; return ar() ? pair[0] : pair[1]; };
  const floorShort = (level) => (ar() ? FLOORS[level][0] : FLOORS[level][2].split(' ')[0]);
  const floorTitle = (level) => (ar() ? FLOORS[level][1] : FLOORS[level][2]);
  const ROOMS = {
    outside: ['أمام الفيلا', 'In front of the villa'],
    majlis: ['المجلس', 'Majlis'],
    dining: ['غرفة الطعام', 'Dining room'],
    courtyard: ['الفناء الداخلي', 'Inner courtyard'],
    living: ['صالة العائلة', 'Family living'],
    kitchen: ['المطبخ', 'Kitchen'],
    garden: ['الحديقة الخلفية', 'Rear garden'],
    sidepath: ['الممر الجانبي', 'Side path'],
    upperhall: ['البهو العلوي', 'Upper hall'],
    family: ['صالة العائلة العلوية', 'Family lounge'],
    primary: ['الجناح الرئيسي', 'Primary suite'],
    bed02: ['غرفة النوم ٢', 'Bedroom 2'],
    bed03: ['غرفة النوم ٣', 'Bedroom 3'],
    bed04: ['غرفة النوم ٤', 'Bedroom 4'],
    roofmajlis: ['مجلس السطح', 'Roof majlis'],
    roofterrace: ['التراس الأمامي', 'Front terrace'],
    sideterrace: ['التراس الجانبي', 'Side terrace'],
    serviceterrace: ['تراس الخدمة', 'Service terrace'],
  };
  const roomName = (key) => (ROOMS[key] ? ROOMS[key][ar() ? 0 : 1] : (key || ''));

  /* ---------- Icons ---------- */
  const ICON = {
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.4" y="5" width="3.7" height="14" rx="1.3" fill="currentColor"/><rect x="13.9" y="5" width="3.7" height="14" rx="1.3" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.3v13.4c0 .8.9 1.3 1.6.9l10.4-6.7c.6-.4.6-1.3 0-1.7L9.8 4.4c-.7-.4-1.6.1-1.6.9z" fill="currentColor"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.6 5.6v12.8c0 .8.9 1.2 1.5.8l8.6-6.4c.5-.4.5-1.2 0-1.6L7.1 4.8c-.6-.4-1.5 0-1.5.8z" fill="currentColor"/><rect x="16.9" y="5" width="2.5" height="14" rx="1.2" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.4 5.6v12.8c0 .8-.9 1.2-1.5.8l-8.6-6.4c-.5-.4-.5-1.2 0-1.6l8.6-6.4c.6-.4 1.5 0 1.5.8z" fill="currentColor"/><rect x="4.6" y="5" width="2.5" height="14" rx="1.2" fill="currentColor"/></svg>',
    plan: '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="20" height="20" rx="1.6"/><path d="M3 12.5h7.5M10.5 3v6.5M16 12.5h7M16 12.5V23"/></svg>',
    images: '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="20" height="20" rx="3.4"/><circle cx="9.2" cy="9.4" r="2.2"/><path d="m3.6 19.6 5.2-5 3.4 3.2 5.2-5.6 5.2 5.4"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.1 5.55a2 2 0 0 0 1.8 0l3.65-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.55 2.27a2 2 0 0 1-1.8 0l-4.2-2.1a2 2 0 0 0-1.8 0l-3.65 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9l4.55-2.27a2 2 0 0 1 1.8 0z"/><path d="M15 5.76v15M9 3.24v15"/></svg>',
    chevron: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>',
    close: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="m5.5 5.5 9 9m0-9-9 9"/></svg>',
    plus: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>',
    minus: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 10h12"/></svg>',
    soundOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.8a7.5 7.5 0 0 1 0 10.4"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="m15.5 9.5 5 5m0-5-5 5"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 20.5l1.3-4.2a8.6 8.6 0 1 1 3.2 3z"/><path d="M9 8.3c-.6 3.400 3.200 7.200 6.700 6.700l.5-1.900-2.100-1-.9.9c-1-.5-1.700-1.200-2.200-2.200l.9-.9-1-2.100z" fill="currentColor" stroke="none"/></svg>',
    visit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4m-7 8 2.2 2.2L15.2 13"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  };

  /* ---------- The pieces ---------- */
  root.innerHTML = `
    <div class="wx-load" data-el="load">
      <div class="wx-load-shows" data-el="loadShows" aria-hidden="true"></div>
      <div class="wx-load-brand"><b data-t="brand"></b><span>A28</span></div>
      <button class="wx-pill wx-load-lang" type="button" data-el="lang0"></button>
      <div class="wx-load-device" data-el="deviceRow" role="group"></div>
      <div class="wx-load-device wx-load-quality" data-el="qualityRow" role="group"></div>
      <div class="wx-load-track"><span class="wx-load-fill" data-el="loadFill"></span></div>
      <p data-el="loadText" role="status" aria-live="polite"></p>
      <p class="wx-load-fact" data-el="loadFact"></p>
      <button class="wx-cta wx-load-play" type="button" data-el="playBtn" data-t="startTour" hidden></button>
    </div>
    <div class="wx-fader" data-el="fader"></div>
    <button class="wx-pill wx-intro-skip" type="button" data-el="introSkip"></button>
    <header class="wx-top" data-el="top">
      <div class="wx-brand"><b data-t="brand"></b><span>A28</span></div>
      <div class="wx-tools">
        <button class="wx-iconbtn wx-langbtn" type="button" data-el="lang"></button>
        <button class="wx-iconbtn" type="button" data-el="full" hidden></button>
        <button class="wx-iconbtn" type="button" data-el="mute"></button>
        <button class="wx-iconbtn wx-gear" type="button" data-el="setBtn" aria-haspopup="true" aria-expanded="false"></button>
      </div>
    </header>
    <div class="wx-settings" data-el="settings" role="dialog" hidden></div>
    <div class="wx-rise-title" data-el="riseTitle" aria-live="polite"></div>
    <div class="wx-roomtop" data-el="roomTop">
      <div class="wx-roomtop-row">
        <button class="wx-pill wx-floorbtn" type="button" data-el="floorBtn" aria-haspopup="true" aria-expanded="false"><span data-el="floorBtnText"></span>${ICON.chevron}</button>
        <div style="display:flex;gap:8px;align-items:center;pointer-events:auto">
          <button class="wx-iconbtn" type="button" data-el="infoBtn">i</button>
          <button class="wx-iconbtn" type="button" data-el="full2" hidden></button>
          <button class="wx-iconbtn" type="button" data-el="muteRoom"></button>
          <button class="wx-iconbtn wx-gear" type="button" data-el="setBtn2" aria-haspopup="true" aria-expanded="false"></button>
        </div>
      </div>
      <div class="wx-roomline">
        <h1 class="wx-roomname" data-el="roomName" aria-live="polite"></h1>
        <button class="wx-book" type="button" data-el="bookRoom">${ICON.visit}<span data-t="visitBtn"></span></button>
      </div>
      <button class="wx-sizechip" type="button" data-el="sizeChip" hidden></button>
      <div class="wx-pausedpill" data-el="pausedPill" hidden></div>
      <div class="wx-menu" data-el="menu" role="menu" hidden></div>
    </div>
    <section class="wx-images" data-el="images" role="dialog" aria-labelledby="wx-images-title" hidden>
      <div class="wx-images-head">
        <h2 id="wx-images-title" data-el="imagesTitle"></h2>
        <span class="wx-images-count" data-el="imagesCount" aria-live="polite"></span>
        <button class="wx-iconbtn wx-images-close" type="button" data-el="imagesClose">${ICON.close}</button>
      </div>
      <div class="wx-images-track" data-el="imagesTrack"></div>
      <div class="wx-images-thumbs" data-el="imagesThumbs"></div>
    </section>
    <div class="wx-bottom" data-el="bottom">
      <div class="wx-caption" data-el="caption" role="status" aria-live="polite" hidden></div>
      <div class="wx-progress" data-el="progress" aria-hidden="true"><i data-el="progFill"></i></div>
      <div class="wx-bar wx-bar-room" data-el="barRoom">
        <button class="wx-planbtn" type="button" data-el="planBtn">${ICON.plan}<span data-t="plan"></span></button>
        <span class="wx-sep" aria-hidden="true"></span>
        <div class="wx-room-ctrls">
          <button class="wx-step wx-flip" type="button" data-el="prevBtn">${ICON.prev}<span data-t="prevShort"></span></button>
          <button class="wx-mid" type="button" data-el="midRoom"></button>
          <button class="wx-step wx-flip" type="button" data-el="nextBtn">${ICON.next}<span data-t="nextShort"></span></button>
        </div>
        <span class="wx-sep" aria-hidden="true"></span>
        <button class="wx-planbtn wx-imagesbtn" type="button" data-el="imagesBtn" aria-expanded="false" disabled>${ICON.images}<span data-t="images"></span></button>
      </div>
      <div class="wx-rest" data-el="rest">
        <p class="wx-rest-hint" data-el="restHint"></p>
        <div class="wx-house-load" data-el="houseLoad" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span data-el="houseText"></span><span class="wx-load-track"><i class="wx-load-fill" data-el="houseFill"></i></span><button class="wx-house-again" type="button" data-el="houseAgain"></button></div>
        <div class="wx-rest-floors" data-el="restFloors"></div>
        <div class="wx-rest-acts">
          <button class="wx-main wx-rest-go" type="button" data-el="guidedBtn" data-t="guided"></button>
          <button class="wx-book" type="button" data-el="bookRest">${ICON.visit}<span data-t="visitBtn"></span></button>
        </div>
      </div>
    </div>
    <div class="wx-hintline" data-el="hintLine"></div>
    <section class="wx-plan" data-el="plan" aria-labelledby="wx-plan-label">
      <h2 class="wx-sr" id="wx-plan-label" data-el="planLabel"></h2>
      <button class="wx-pill wx-housebtn" type="button" data-el="houseBtn" data-t="houseView"></button>
      <div class="wx-plan-head" data-el="planHead"><div class="wx-tabs" role="tablist" data-el="tabs"></div></div>
      <div class="wx-card" data-el="card"></div>
      <div class="wx-hit" data-el="hit" aria-hidden="true"></div>
      <svg class="wx-marks" data-el="marks" aria-hidden="true">
        <path data-el="cone" fill="#8fb3c4" fill-opacity="0.78" stroke="#4a7a91" stroke-width="1.2"></path>
        <circle data-el="ring" r="15" fill="rgba(36,52,60,0.18)" stroke="#24343c" stroke-width="2.5"></circle>
        <circle data-el="dot" r="8" fill="#24343c" stroke="#fff" stroke-width="3"></circle>
      </svg>
      <div class="wx-labels" data-el="labels"></div>
      <div class="wx-pill" data-el="markLabel" style="position:absolute;pointer-events:none;background:rgba(36,52,60,.9);min-height:32px;font-size:13px;padding:0 12px" hidden></div>
      <div class="wx-card-ui" data-el="cardUi">
        <div class="wx-here" data-el="here" hidden></div>
        <button class="wx-whole" type="button" data-el="whole" data-t="whole"></button>
        <div class="wx-zoom"><button type="button" data-el="zoomIn">${ICON.plus}</button><button type="button" data-el="zoomOut">${ICON.minus}</button></div>
      </div>
      <div class="wx-plan-foot" data-el="foot">
        <h2 class="wx-sheet-title" data-el="footTitle"></h2>
        <p class="wx-plan-note" data-el="footNote" role="status" aria-live="polite"></p>
        <div class="wx-foot-acts">
          <button class="wx-main" type="button" data-el="footMain"></button>
          <button class="wx-book" type="button" data-el="bookPlan">${ICON.visit}<span data-t="visitBtn"></span></button>
        </div>
        <button class="wx-text" type="button" data-el="footAlt" hidden></button>
      </div>
    </section>
    <div data-el="layer"></div>
    <div class="wx-wait" aria-hidden="true"><i></i></div>
    <div class="wx-trouble" data-el="trouble" hidden>
      <p data-t="trouble"></p>
      <div><button class="wx-retry" type="button" data-el="retry" data-t="retry"></button><button class="wx-retry" type="button" data-el="troublePlan" data-t="plan"></button></div>
    </div>
  `;
  const $ = {};
  root.querySelectorAll('[data-el]').forEach((node) => { $[node.dataset.el] = node; });

  /* ---------- Language, sound, full screen ---------- */
  /* A button's spoken name starts with the word it shows, so voice control finds it by that word. */
  const spoken = (shown, does) => `${shown}${ar() ? '، ' : ', '}${does}`;
  const nameFloorBtn = () => $.floorBtn.setAttribute('aria-label', spoken($.floorBtnText.textContent, t('floorPick')));
  const paint = () => {
    root.querySelectorAll('[data-t]').forEach((node) => { node.textContent = t(node.dataset.t); });
    if (window.__paintDevice) window.__paintDevice();
    /* a circle like the other top buttons (owner 12-18: "same size of the circle and the icon inside") */
    $.lang.textContent = ar() ? 'EN' : 'ع';
    $.lang.title = t('lang');
    $.lang.setAttribute('aria-label', t('lang'));
    $.lang.lang = ar() ? 'en' : 'ar';
    $.lang0.textContent = t('lang');
    $.lang0.lang = ar() ? 'en' : 'ar';
    $.introSkip.textContent = t('skip');
    $.introSkip.setAttribute('aria-label', t('skipIntro'));
    labelsLevel = -1;
    $.infoBtn.setAttribute('aria-label', t('details'));
    nameFloorBtn();
    $.prevBtn.setAttribute('aria-label', spoken(t('prevShort'), t('prev')));
    $.nextBtn.setAttribute('aria-label', spoken(t('nextShort'), t('next')));
    $.planBtn.setAttribute('aria-label', t('plan'));
    $.imagesBtn.setAttribute('aria-label', t('images'));
    $.imagesClose.setAttribute('aria-label', t('close'));
    $.zoomIn.setAttribute('aria-label', t('zoomIn'));
    $.zoomOut.setAttribute('aria-label', t('zoomOut'));
    $.tabs.setAttribute('aria-label', t('floorPick'));
    paintSound();
    paintFull();
    paintTabs();
    paintMid();
    paintRoom();
    if (screen === 'plan') renderFoot();
    if (sheet && sheet.paint) sheet.paint();
    if (detailsOpen) fillDetails();
    paintLoad();
    paintFact();
  };
  $.lang.addEventListener('click', () => switchLanguage());
  $.lang0.addEventListener('click', () => switchLanguage());
  const switchLanguage = () => {
    if (window.siteLanguage) window.siteLanguage.set(ar() ? 'en' : 'ar');
    paint();
    paintMoves();
    paintQuality();
  };

  const soundKey = 'site-sound';
  const muted = () => { try { return localStorage.getItem(soundKey) === 'off'; } catch (error) { return false; } };
  const paintSound = () => {
    const off = muted();
    /* Icons only, the same in every top row (owner 12-18: "remove the words, keep only the icons"; "the order of the top
       buttons changes from the outside and in"). */
    $.mute.innerHTML = off ? ICON.soundOff : ICON.soundOn;
    $.mute.setAttribute('aria-label', off ? t('unmute') : t('mute'));
    $.mute.title = off ? t('unmute') : t('mute');
    $.muteRoom.title = off ? t('unmute') : t('mute');
    $.mute.setAttribute('aria-pressed', String(off));
    $.muteRoom.innerHTML = off ? ICON.soundOff : ICON.soundOn;
    $.muteRoom.setAttribute('aria-label', off ? t('unmute') : t('mute'));
    $.muteRoom.setAttribute('aria-pressed', String(off));
  };
  const applyMute = () => { if (G()) G().muted = muted(); };
  const toggleSound = () => {
    const toggle = document.getElementById('sound-toggle');
    if (toggle) toggle.click();
    else store.set(soundKey, muted() ? 'on' : 'off');
    applyMute();
    paintSound();
  };
  $.mute.addEventListener('click', toggleSound);
  $.muteRoom.addEventListener('click', toggleSound);
  /* Settings (owner 12-18: "a settings button, put in it the skip transitions and skip images and the speed the guide
     talks"): one gear in the top corner and in the room's top row. Kept for the next visit. The moves switch is gone with
     the films between rooms (2026-12-23). */
  const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
  const SPEEDS = [0.75, 1, 1.25, 1.5];
  const switchRow = (key, label, on) => `<button type="button" class="wx-set-row" role="switch" aria-checked="${on}" data-set="${key}"><span>${label}</span><i class="wx-switch${on ? ' is-on' : ''}"><b></b></i></button>`;
  const paintMoves = () => {
    [$.setBtn, $.setBtn2].forEach((b) => { b.innerHTML = GEAR; b.title = ar() ? 'الإعدادات' : 'Settings'; b.setAttribute('aria-label', b.title); });
    if ($.settings.hidden) return;
    const g = G();
    const sp = g ? g.speed : 1;
    $.settings.innerHTML = `<h3>${ar() ? 'الإعدادات' : 'Settings'}</h3>`
      + switchRow('pics', ar() ? 'صور الغرف أثناء الجولة' : 'Pictures in the tour', !(g && g.skipPictures))
      + `<div class="wx-set-speed"><span>${ar() ? 'سرعة المرشد' : 'Guide speed'}</span><div>${SPEEDS.map((v) => `<button type="button" data-speed="${v}" class="${Math.abs(v - sp) < 0.01 ? 'is-on' : ''}" aria-pressed="${Math.abs(v - sp) < 0.01}">${ar() ? num(v) : v}×</button>`).join('')}</div></div>`
      + `<div class="wx-set-speed wx-set-quality"><span>${ar() ? 'الجودة' : 'Quality'}</span><div>${qualityButtons()}</div></div>`;
  };
  /* The quality (2026-12-24, owner: "add the adaptive quality", "also in the settings"): the same choice on the loading page
     and in the settings. Auto follows the line (touch.js SiteNet). */
  const qualityButtons = () => SiteNet.levels.map((v) => `<button type="button" data-quality="${v}" class="${v === SiteNet.choice ? 'is-on' : ''}" aria-pressed="${v === SiteNet.choice}">${v === 'auto' ? (ar() ? 'تلقائي' : 'Auto') : v === 'max' ? (ar() ? 'الأقصى' : 'Max') : ar() ? num(v) : v}</button>`).join('');
  const paintQuality = () => {
    $.qualityRow.setAttribute('aria-label', ar() ? 'الجودة' : 'Quality');
    $.qualityRow.innerHTML = qualityButtons();
  };
  $.qualityRow.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quality]');
    if (!b) return;
    SiteNet.choose(b.dataset.quality);
    paintQuality();
    $.qualityRow.querySelector('.is-on').focus({ preventScroll: true });
  });
  paintQuality();
  let setFrom = null;
  const closeSettings = () => { if ($.settings.hidden) return; $.settings.hidden = true; [$.setBtn, $.setBtn2].forEach((b) => b.setAttribute('aria-expanded', 'false')); };
  const openSettings = (from) => {
    if (!$.settings.hidden && setFrom === from) { closeSettings(); return; }
    setFrom = from;
    $.settings.hidden = false;
    from.setAttribute('aria-expanded', 'true');
    const r = from.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    $.settings.style.top = `${Math.round(r.bottom + 8)}px`;
    $.settings.style.left = rtl ? `${Math.round(Math.max(8, r.left))}px` : '';
    $.settings.style.right = rtl ? '' : `${Math.round(Math.max(8, innerWidth - r.right))}px`;
    paintMoves();
  };
  $.setBtn.addEventListener('click', (e) => { e.stopPropagation(); openSettings($.setBtn); });
  $.setBtn2.addEventListener('click', (e) => { e.stopPropagation(); openSettings($.setBtn2); });
  $.settings.addEventListener('click', (e) => {
    e.stopPropagation();
    const row = e.target.closest('[data-set]');
    const sp = e.target.closest('[data-speed]');
    const g = G();
    if (row && row.dataset.set === 'pics' && g) g.skipPictures = !g.skipPictures;
    if (sp && g) g.speed = Number(sp.dataset.speed);
    const quality = e.target.closest('[data-quality]');
    if (quality) { SiteNet.choose(quality.dataset.quality); paintQuality(); }
    paintMoves();
  });
  $.settings.addEventListener('pointerdown', (e) => e.stopPropagation());
  $.settings.addEventListener('wheel', (e) => e.stopPropagation());
  document.addEventListener('pointerdown', (e) => { if (!$.settings.hidden && !e.target.closest('.wx-gear, .wx-settings')) closeSettings(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$.settings.hidden) { closeSettings(); e.stopPropagation(); } }, true);
  paintMoves();

  const canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !touch;
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const paintFull = () => {
    [$.full, $.full2].forEach((b) => {
      b.hidden = !canFull;
      b.innerHTML = ICON.full;
      b.title = isFull() ? t('fullOff') : t('full');
      b.setAttribute('aria-label', b.title);
    });
  };
  const toggleFull = () => {
    if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
  };
  $.full.addEventListener('click', toggleFull);
  $.full2.addEventListener('click', toggleFull);
  document.addEventListener('fullscreenchange', () => { paintFull(); relayout(); });

  /* ---------- Screens ---------- */
  let screen = 'loading';
  /* The plan screens' light ground, the phone browser's own bars with it (they take the page's colour). */
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const planGround = (on) => {
    html.classList.toggle('wx-plan-on', on);
    if (themeColor) themeColor.content = on ? '#d2d5d5' : '#1d1915';
  };
  const setScreen = (name) => {
    if (screen === name) return;
    if (screen === 'plan' && hintsSeen.planAuto) planAutoNow = false;
    screen = name;
    root.dataset.screen = name;
    root.classList.remove('wx-going', 'wx-leaving');
    if (name !== 'rest' && name !== 'rise') root.classList.remove('wx-plan-early');
    try { paintPlanBar(); } catch (error) { /* set up below */ }
    planGround(name === 'plan' || name === 'rise-plan');
    if (name !== 'room') { root.classList.remove('wx-looking'); closeMenu(); closeImages({ resume: false }); }
    if (W()) W().waysOff = name !== 'room';
    if (name !== 'room') clearCaption();
    if (name === 'plan') { relayout(); renderFoot(); }
    paintMid();
    paintRoom();
    if (usingKeys) setTimeout(keepFocus, 420);
  };
  /* Keyboard users (visitor tests): when a screen changes, focus would be left on a hidden button; move it to the
     new screen's main control. Mouse and touch users are left alone (no rings appearing on their screen). */
  let usingKeys = false;
  addEventListener('keydown', (e) => { if (e.key === 'Tab') usingKeys = true; }, true);
  addEventListener('pointerdown', () => { usingKeys = false; }, true);
  const visible = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const keepFocus = () => {
    const now = document.activeElement;
    if (now && now !== document.body && root.contains(now) && visible(now)) return;
    if (now && now !== document.body && !root.contains(now)) return;
    const pick = {
      room: [$.midRoom],
      plan: [$.foot && $.foot.querySelector('.wx-main'), $.tabs && $.tabs.querySelector('[aria-selected="true"]')],
    }[screen] || [];
    const el = pick.find(visible);
    if (el) el.focus({ preventScroll: true });
  };
  root.dataset.screen = 'loading';
  const setBar = (on) => { root.dataset.bar = on ? 'on' : 'off'; };
  setBar(true);

  /* ---------- Caption and the hint's yellow line ---------- */
  let capTimer = 0;
  let capKind = '';
  let capTarget = null;
  const clearCaption = (kind = null) => {
    if (kind && capKind !== kind) return;
    clearTimeout(capTimer);
    capKind = '';
    $.caption.hidden = true;
    $.hintLine.classList.remove('is-on');
    if (capTarget) capTarget.classList.remove('is-call');
    capTarget = null;
    paintMid();
  };
  /* kind: hint | fact | paused | rise | intro; a fact is never covered by a hint. */
  const caption = (htmlText, { ms = 0, kind = 'hint', target = null } = {}) => {
    if (kind === 'hint' && capKind === 'fact') return;
    clearTimeout(capTimer);
    if (capTarget && capTarget !== target) capTarget.classList.remove('is-call');
    capKind = kind;
    capTarget = target;
    $.caption.setAttribute('aria-live', kind === 'fact' ? 'off' : 'polite');
    $.caption.innerHTML = htmlText;
    $.caption.hidden = false;
    if (target) { target.classList.add('is-call'); requestAnimationFrame(placeLine); } else $.hintLine.classList.remove('is-on');
    if (ms) capTimer = setTimeout(() => clearCaption(kind), ms);
    paintMid();
  };
  const placeLine = () => {
    if (!capTarget || $.caption.hidden) { $.hintLine.classList.remove('is-on'); return; }
    const a = $.caption.getBoundingClientRect();
    const b = capTarget.getBoundingClientRect();
    if (!a.width || !b.width) { $.hintLine.classList.remove('is-on'); return; }
    const x1 = a.left + a.width / 2 + (b.left + b.width / 2 - (a.left + a.width / 2)) * 0.35;
    const y1 = a.bottom;
    const x2 = b.left + b.width / 2;
    const y2 = b.top + 4;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const angle = Math.atan2(x1 - x2, y2 - y1);
    Object.assign($.hintLine.style, { left: `${x1 - 1}px`, top: `${y1}px`, height: `${len}px`, transform: `rotate(${angle}rad)` });
    $.hintLine.classList.add('is-on');
  };

  /* ---------- Landing page (owner 12-17: "the site starts at a landing page like before, this time with the new
     style"): the photoreal views drift and cross-fade with one fact each while the opening film loads; the Start button
     comes up once it is in. ---------- */
  $.load.style.backgroundImage = 'none';
  /* Try the phone or tablet layout on a computer (owner 12-18): opens device.html, which frames the site at that size. */
  (() => {
    const inFrame = window.SiteTouch && SiteTouch.forced;
    const now = inFrame || 'pc';
    const NAMES = { pc: ['حاسوب', 'Computer'], tablet: ['جهاز لوحي', 'Tablet'], phone: ['جوال', 'Phone'] };
    const paint = () => {
      $.deviceRow.innerHTML = ['pc', 'tablet', 'phone'].map((d) => `<button type="button" data-device="${d}" class="${d === now ? 'is-on' : ''}" aria-pressed="${d === now}">${NAMES[d][ar() ? 0 : 1]}</button>`).join('');
    };
    paint();
    window.__paintDevice = paint;
    $.deviceRow.addEventListener('click', (e) => {
      const b = e.target.closest('[data-device]');
      if (!b || b.dataset.device === now) return;
      const target = b.dataset.device === 'pc' ? 'index.html' : `device.html?d=${b.dataset.device}`;
      (window.top || window).location.href = new URL(target, location.href).href;
    });
  })();
  /* The newest ground floor renders (owner 12-22: "use the best renders that u have"): made from pictures/0-ground/, a wide
     and an upright copy of each. One at a time, the next fetched only once the last is showing, so they never crowd the
     downloads Start waits for. */
  const SHOWS = ['house', 'living', 'majlis', 'courtyard', 'kitchen'];
  const showEls = SHOWS.map(() => { const el = document.createElement('i'); $.loadShows.append(el); return el; });
  let showAt = 0;
  let showTimer = 0;
  let showsOver = false;
  const paintFact = () => { $.loadFact.textContent = TEXT.landFacts[showAt][ar() ? 0 : 1]; };
  const fetchShow = async (i) => {
    const file = `landing/${SHOWS[i]}${innerHeight > innerWidth ? '-tall' : ''}.webp`;
    const src = i ? SiteNet.picture(file) : file; /* the first is already asked for (index.html) */
    const img = new Image();
    img.src = src;
    await img.decode();
    showEls[i].style.backgroundImage = `url("${src}")`;
  };
  const playShows = async () => {
    for (let i = 0; !showsOver; i = (i + 1) % SHOWS.length) {
      const held = i || showEls[0].style.backgroundImage ? new Promise((done) => { showTimer = setTimeout(done, 4800); }) : null;
      const here = await fetchShow(i).then(() => true, () => false);
      await held;
      if (showsOver) return;
      if (here) {
        showAt = i;
        showEls.forEach((el, k) => el.classList.toggle('is-on', k === i));
        paintFact();
      }
      if (reduce) return;
    }
  };
  paintFact();
  playShows();
  const stopShows = () => { showsOver = true; clearTimeout(showTimer); };
  /* ---------- Loading ---------- */
  const paintLoad = () => {
    const p = clamp(window.SiteLoadProgress || 0, 0, 1);
    $.loadFill.style.width = `${Math.round(p * 100)}%`;
    const what = t(window.SiteLoadStage || 'loading');
    $.loadText.textContent = ar() ? `${what} ${num(Math.round(p * 100))}٪` : `${what} ${Math.round(p * 100)}%`;
  };
  window.addEventListener('site-load', paintLoad);

  /* ---------- Where the visitor is, kept for later (board 7: room, view, the guide's moment; board 12: per floor) ---------- */
  const savedPos = {};
  const snapshot = () => {
    const w = W();
    const g = G();
    const h = H();
    if (!w || !w.room || !h) return null;
    const part = g && g.running ? g.index : (g ? g.partOfStop(w.room) : -1);
    return { stop: w.room, view: w.view, part, step: g && g.running ? g.step : 0, level: h.levelOfStop(w.room), wasRunning: !!(g && g.running), wasPaused: !!(g && g.running && g.paused), at: Date.now() };
  };
  const remember = () => {
    const s = snapshot();
    if (!s || s.level == null) return;
    savedPos[s.level] = s;
    store.set('wareef-last', { ...s, ended: false });
  };
  let tourEnded = false;
  window.addEventListener('pagehide', () => { if (screen === 'room' && !tourEnded) remember(); });

  /* ---------- The control bar's middle button ---------- */
  const roomPaused = () => { const g = G(); return !g || !g.running || (g.paused && !g.resuming); };
  const paintMid = () => {
    const pausedR = roomPaused();
    $.midRoom.innerHTML = pausedR ? ICON.play : ICON.pause;
    $.midRoom.setAttribute('aria-label', pausedR ? t('play') : t('pause'));
    $.midRoom.classList.toggle('is-call', capTarget === $.midRoom || (pausedR && capKind === 'paused'));
    $.pausedPill.hidden = !(screen === 'room' && pausedR && capKind !== 'paused' && G() && G().running);
    $.pausedPill.textContent = t('pausedPill');
  };
  /* On a floor's plan, once its tour is running, the start button gives way to the tour's own bar (back | play/pause |
     next), as in the rooms; back on the plan with no tour running, the start button is there again (owner 12-18). */
  const paintPlanBar = () => {
    const g = G();
    const on = screen === 'plan' && !!(g && g.running) && !sheet;
    if (root.classList.contains('wx-plan-tour') !== on) { root.classList.toggle('wx-plan-tour', on); if (screen === 'plan') { try { renderFoot(); relayout(); } catch (error) { /* not set up yet */ } } }
  };
  window.addEventListener('guide', (event) => {
    const d = event.detail || {};
    if (d.type === 'state') { paintMid(); paintPlanBar(); }
    if (d.type === 'fact') {
      if (d.text) caption(d.value ? `<b>${d.value}</b> ${d.label}` : d.label, { kind: 'fact' });
      else clearCaption('fact');
    }
    if (d.type === 'part') onPart(d.index, d.part);
    if (d.type === 'arrived') onArrived(d.index, d.part);
    if (d.type === 'part-done') onPartDone(d.index, d.part);
    if (d.type === 'end') showEnd();
  });

  /* ---------- Start: loading, the descent, the front of the house ---------- */
  let started = false;
  /* Owner 12-17: landing page first; Start plays the landing film while the guide talks, it settles, then the lift
     stops at the rest view, where the floors light under the pointer and the choices show. No orbit. */
  const begin = () => {
    if (started) return;
    started = true;
    applyMute();
    window.SiteLoadProgress = 1;
    paintLoad();
    $.load.classList.add('is-ready');
    $.playBtn.hidden = false;
    window.SiteViewUp = true;
    window.dispatchEvent(new CustomEvent('site-view'));
  };
  let siteGo = false;
  const startSite = async () => {
    if (siteGo) return;
    siteGo = true;
    window.SiteStarted = true;
    window.dispatchEvent(new CustomEvent('site-start'));
    stopShows();
    unlockAll();
    applyMute();
    const h = H();
    const g = G();
    /* No "continue where you left off" (2026-12-17, owner: "remove the memory feature ... keep it on the side"): switched
       off, not deleted: every visit starts fresh. To bring it back, restore the two lines below (git 2017fb4) and the two
       "const saved = null" lines (savedPos[level]). */
    store.drop('wareef-last');
    const last = null;
    const fresh = false;
    if (fresh || reduce) {
      await h.opening.skip();
      toRest();
      if (fresh) welcomeBack(last);
      return;
    }
    setScreen('descent');
    const began = performance.now();
    /* The welcome starts 2.5 s into the landing film, so "on two floors and a roof annex" comes once the house is on
       screen still and its floors can light (2026-12-19, owner: "fix the timing on the highlights in the landing"). */
    let welcomed = false;
    const welcome = () => { if (welcomed || introSkipped || !g) return; welcomed = true; g.welcome(); };
    window.addEventListener('site-opening', () => setTimeout(welcome, 2500), { once: true });
    const ok = await h.opening.toFacade();
    if (introSkipped) return;
    welcome();
    if (!ok) { await h.opening.skip(); toRest(); return; }
    setScreen('facade');
    afterFacade();
    /* A brief stop at the street, then the lift (owner 12-17: "no pause at the ground, just a brief stop then rise"). */
    void began;
    await wait(600);
    if (screen !== 'facade' || introSkipped) return;
    await h.opening.rise();
    if (introSkipped) return;
    toRest();
  };
  $.playBtn.addEventListener('click', () => startSite());
  /* Skip the whole intro (owner 12-19: "add a skip to the whole intro sequence"): the landing film, the street stop and the
     rise, straight to the rest view. */
  let introSkipped = false;
  $.introSkip.addEventListener('click', async () => {
    if (introSkipped || (screen !== 'descent' && screen !== 'facade')) return;
    introSkipped = true;
    /* The guide's welcome stops with it (owner 12-19: "it doesn't skip the voice"). */
    const g = G();
    if (g && g.hush) g.hush();
    const h = H();
    await h.opening.skip();
    toRest();
  });
  /* A drag before the 3D house is in: the hint says it is on its way. */
  window.addEventListener('site-orbit-wanted', () => { if (screen === 'rest') { $.restHint.textContent = t('orbitLoading'); flashHint(); } });
  window.addEventListener('site-orbit-live', () => { if (screen === 'rest') $.restHint.textContent = t(touch ? 'restHintOrbitTouch' : 'restHintOrbit'); });
  /* The 3D house still on its way (2026-12-22, owner: "show a progress bar for it so the user nows there should be
     something"): a bar at the rest view until the house can be turned. If it cannot be shown, that is said there, with a
     button to try again (it used to leave the still picture without a word). */
  const paintHouse = () => {
    const k = window.SiteHouseProgress;
    $.houseLoad.classList.toggle('is-gone', !!window.SiteOrbitLive);
    $.houseLoad.classList.toggle('is-failed', k === null);
    if (k === null) {
      $.houseText.textContent = t('orbitFailed');
      $.houseAgain.textContent = t('orbitAgain');
      $.houseLoad.setAttribute('aria-label', t('orbitFailed'));
      $.houseLoad.removeAttribute('aria-valuenow');
      return;
    }
    const p = Math.round(clamp(k || 0, 0, 1) * 100);
    $.houseFill.style.width = `${p}%`;
    $.houseLoad.setAttribute('aria-valuenow', p);
    $.houseLoad.setAttribute('aria-label', t('orbitLoading'));
    $.houseText.textContent = ar() ? `${t('orbitLoading')} ${num(p)}٪` : `${t('orbitLoading')} ${p}%`;
  };
  window.addEventListener('site-house-load', paintHouse);
  $.houseAgain.addEventListener('click', () => window.dispatchEvent(new CustomEvent('site-house-again')));
  /* Fewer things on the rest view (owner 12-18: "too many UI elements"): the hint shows for a few seconds, then fades;
     the floors are picked on the house itself (the floor buttons stay in the page for keyboards and screen readers). */
  let hintTimer = 0;
  const flashHint = () => {
    $.restHint.classList.remove('is-gone');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => $.restHint.classList.add('is-gone'), 5000);
  };
  const paintRest = () => {
    paintHouse();
    flashHint();
    $.restHint.textContent = t(window.SiteOrbitLive ? (touch ? 'restHintOrbitTouch' : 'restHintOrbit') : (touch ? 'restHintTouch' : 'restHint'));
    $.restFloors.innerHTML = '';
    [0, 1, 2].forEach((level) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wx-pill wx-rest-floor';
      b.textContent = floorTitle(level);
      b.addEventListener('click', () => goFloor(level));
      $.restFloors.append(b);
    });
  };
  const toRest = () => {
    if (screen === 'rest') return;
    paintRest();
    setScreen('rest');
    window.dispatchEvent(new CustomEvent('site-rest'));
    setBar(true);
    afterFacade();
  };
  /* A floor picked at the rest view: into its plan, free (the guided tour is offered there, not started). */
  const goFloor = async (level) => {
    const h = H();
    if (!h || h.busy || h.mode !== 'building') return;
    freeFrom = true;
    root.classList.add('wx-going');
    /* The card laid out before the film, so the film lands exactly where the plan will sit (owner 12-18). */
    planCtx = { reason: 'free', level, touched: true, back: null };
    renderFoot();
    pv = makeView(level, relayout(true));
    pv.mix = 0;
    applyPlan();
    await h.enterFloor(level);
    if (screen === 'rest' && h.mode === 'building') root.classList.remove('wx-going');
  };
  let freeFrom = false;
  $.guidedBtn.addEventListener('click', () => { unlockAll(); goGround(); });
  const afterFacade = () => {
    const h = H();
    setTimeout(() => { try { h.keepRest(); } catch (error) { /* loading later is fine */ } }, 600);
  };
  /* PERFORMANCE PHASE 01 (owner 12-19 chose "Follow the new brief"): Start waits only for what the first view needs: the
     opening film and the house's pictures (window.SiteFirstView). The model for the floor lights comes right after
     (2026-12-23), the rest from the press on. */
  const beginWhenAll = () => {
    Promise.resolve(window.SiteFirstView).then(begin, begin);
  };
  if (window.SiteReady) beginWhenAll(); else window.addEventListener('site-ready', beginWhenAll, { once: true });

  const unlockAll = () => {
    const h = H();
    try { if (window.Sound && Sound.unlock) Sound.unlock(); } catch (error) { /* no sound card */ }
    try { if (h && h.unlockFilms) h.unlockFilms(); } catch (error) { /* films play anyway */ }
  };
  /* The camera rises over the ground floor and the plan settles into its card (boards 3 and 4). */
  let rising = false;
  /* A floor picked on the house (app.js 'orbit-floor'): into that floor's plan. */
  window.addEventListener('orbit-floor', (event) => { if (screen === 'rest') { unlockAll(); goFloor(event.detail || 0); return; } if (screen === 'facade') { unlockAll(); goGround(event.detail || 0); } });
  const goGround = async (level = 0) => {
    if (rising || screen === 'rise' || screen === 'plan') return;
    rising = true;
    const h = H();
    const g = G();
    setScreen('rise');
    $.riseTitle.textContent = floorTitle(level);
    setBar(false);
    /* no caption here (owner 12-18: remove the line that says what the camera does) */
    planCtx = { reason: 'guide', level, touched: false, back: null };
    userPlan = true;
    renderFoot();
    const box = relayout(true);
    pv = makeView(level, box);
    pv.mix = 0;
    applyPlan();
    /* "Come with me" starts with the film's first picture (2026-12-24, owner: "the guide starts talking before the
       transition load pause the voice to start with the video"); with no film, once the plan is up. */
    let line = null;
    const speak = () => { if (g && !line) line = g.comeWithMe(); };
    if (g) g.readyComeWithMe();
    for (let i = 0; i < 40 && (h.busy || h.mode !== 'building'); i += 1) await wait(100);
    window.addEventListener('site-floor-film', speak, { once: true });
    await h.enterFloor(level);
    window.removeEventListener('site-floor-film', speak);
    userPlan = false;
    if (h.mode !== 'floor') { rising = false; setBar(true); clearCaption('rise'); return; }
    speak();
    clearCaption('rise');
    setScreen('plan');
    setBar(true);
    await tweenView({ mix: 1 }, reduce ? 0 : 950, easeInOut);
    rising = false;
    if (line) await Promise.race([line, wait(3500)]);
    if (screen === 'plan' && planCtx.reason === 'guide' && !planCtx.touched && g && !g.running && !sheet) g.start(level ? Math.max(0, g.firstOfFloor(level)) : 0);
  };

  /* ---------- The plan card (boards 4, 7, 8) ---------- */
  let pv = null;
  let planCtx = { reason: 'guide', level: 0, touched: false, back: null };
  let userPlan = false;
  let switching = false;
  let focusStop = null;
  const planSize = () => (H() && H().planImageSize ? H().planImageSize() : { w: 1600, h: 900 });
  const boundsCache = {};
  const boundsOf = (level) => {
    if (boundsCache[level]) return boundsCache[level];
    const plans = H() && H().plans;
    const f = plans && plans.floors.find((x) => x.level === level);
    /* the home's own edges in the picture, wall tops included */
    if (f && f.bounds) { boundsCache[level] = { ...f.bounds }; return boundsCache[level]; }
    let x0 = 1; let y0 = 1; let x1 = 0; let y1 = 0;
    ((f && f.rooms) || []).forEach((room) => (room.outline || []).forEach(([u, v]) => { x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }));
    if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
    const px = 0.012;
    const py = 0.02;
    boundsCache[level] = { x0: Math.max(0, x0 - px), y0: Math.max(0, y0 - py), x1: Math.min(1, x1 + px), y1: Math.min(1, y1 + py) };
    return boundsCache[level];
  };
  const stageRect = () => { const s = document.getElementById('stage'); return s ? s.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }; };
  /* The card's box on the screen, the tabs above it and the buttons below (beside it on a short wide screen). */
  let cardBox = null;
  let lastPad = null;
  /* the middle of the part of the card the plan is fitted into (the card less the floating tabs and buttons) */
  const fitMid = (v) => { const pt = (v.pad && v.pad.t) || 0; const pb = (v.pad && v.pad.b) || 0; return [v.box.x + v.box.w / 2, v.box.y + pt + (v.box.h - pt - pb) / 2, Math.max(60, v.box.h - pt - pb)]; };
  let sideLayout = false;
  let planRot = 0;
  const relayout = (force = false) => {
    if (screen !== 'plan' && screen !== 'rise' && !force) return cardBox;
    const vw = innerWidth;
    const vh = innerHeight;
    const cs = getComputedStyle(root);
    const safeT = parseFloat(cs.getPropertyValue('--safe-t')) || 0;
    const safeB = parseFloat(cs.getPropertyValue('--safe-b')) || 0;
    const safeL = parseFloat(cs.getPropertyValue('--safe-l')) || 0;
    const safeR = parseFloat(cs.getPropertyValue('--safe-r')) || 0;
    /* A computer (2026-12-17, owner: "make them fill the screen more, i dont want all that side bar on the desktop"):
       the card fills the screen and the tabs and buttons float over its top and bottom. */
    const fill = !touch && matchMedia('(hover: hover) and (pointer: fine)').matches && vw >= 820;
    sideLayout = !fill && vw >= vh * 1.3 && vh < 620;
    $.plan.classList.toggle('is-side', sideLayout);
    $.plan.classList.toggle('is-fill', fill);
    let pad = null;
    const gap = sideLayout ? 12 : 14;
    let box;
    let refH = 0;
    const head = $.planHead;
    const foot = $.foot;
    if (sideLayout) {
      const colW = Math.min(320, Math.max(250, vw * 0.3));
      const start = ar() ? vw - safeR - 12 - colW : safeL + 12;
      Object.assign(head.style, { left: `${start}px`, right: 'auto', width: `${colW}px`, insetInline: 'auto' });
      Object.assign(foot.style, { left: `${start}px`, right: 'auto', width: `${colW}px`, insetInline: 'auto', bottom: '0px' });
      const x = ar() ? safeL + 12 : start + colW + 12;
      box = { x, y: safeT + 12, w: vw - colW - safeL - safeR - 36, h: vh - safeT - safeB - 24 };
    } else if (fill) {
      ['left', 'right', 'width', 'insetInline', 'bottom'].forEach((k) => { head.style[k] = ''; foot.style[k] = ''; });
      box = { x: safeL + 10, y: safeT + 10, w: vw - safeL - safeR - 20, h: vh - safeT - safeB - 20 };
      const footTop = foot.getBoundingClientRect().top || (vh - 120);
      pad = { t: Math.max(0, head.getBoundingClientRect().bottom - box.y + 6), b: Math.max(0, box.y + box.h - footTop + 4) };
      refH = Math.max(120, box.h - pad.t - pad.b);
    } else {
      ['left', 'right', 'width', 'insetInline', 'bottom'].forEach((k) => { head.style[k] = ''; foot.style[k] = ''; });
      const top = head.getBoundingClientRect().bottom + gap;
      let footH = foot.getBoundingClientRect().height || 120;
      /* the guide's bar and its captions sit under the card while the floor's tour runs (owner 12-19 "ui overlap") */
      if (root.classList.contains('wx-plan-tour')) footH = Math.max(footH, 178);
      const bottom = vh - footH - gap;
      const maxW = Math.min(vw - safeL - safeR - 24, 1400);
      const w = maxW;
      box = { x: (vw - w) / 2, y: top, w, h: Math.max(120, bottom - top) };
      /* The turn is chosen with a fixed foot height, so it does not flip when the foot grows into a sheet
         (tablet test: the first floor lay sideways on an upright tablet because its foot was taller). */
      refH = Math.max(120, vh - 150 - gap - top);
    }
    box.r = 28;
    /* Phones and tablets (owner 12-19: "the ui overlaps and i cant see the whole floor"): the card keeps a top strip for
       Outside the house and where you are, and a bottom strip for Whole plan and the zoom, so nothing sits on the plan. */
    const hb = $.houseBtn;
    if (!fill) {
      pad = { t: 54, b: 54 };
      Object.assign(hb.style, { top: `${box.y + 8}px`, bottom: 'auto', left: ar() ? 'auto' : `${box.x + 10}px`, right: ar() ? `${vw - box.x - box.w + 10}px` : 'auto' });
    } else ['top', 'bottom', 'left', 'right'].forEach((k) => { hb.style[k] = ''; });
    root.classList.toggle('wx-cardpad', !fill);
    root.classList.toggle('wx-side', sideLayout);
    if (sideLayout) {
      const colW = Math.min(320, Math.max(250, vw * 0.3));
      root.style.setProperty('--col-l', `${ar() ? vw - safeR - 12 - colW : safeL + 12}px`);
      root.style.setProperty('--col-w', `${colW}px`);
    }
    cardBox = box;
    lastPad = pad;
    [$.card, $.hit, $.cardUi].forEach((node) => Object.assign(node.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }));
    /* The plan turned upright when that shows it larger (a screen held upright). */
    const b = boundsOf(0);
    const S = planSize();
    const bw = (b.x1 - b.x0) * S.w;
    const bh = (b.y1 - b.y0) * S.h;
    const boxH = refH || box.h;
    const flat = Math.min(box.w / bw, boxH / bh);
    const turned = Math.min(box.w / bh, boxH / bw);
    planRot = turned > flat * 1.08 ? Math.PI / 2 : 0;
    /* Upright phones (owner 12-20: "sometimes the ui make the floor plan too small"): the strips above and below the plan
       are only kept where the plan would run under the card's buttons. */
    if (!fill && !sideLayout) {
      pad = cardPadFor(box, pv ? pv.level : planCtx.level, planRot);
      lastPad = pad;
    }
    if (pv) {
      const st = stageRect();
      pv.box = { x: box.x - st.left, y: box.y - st.top, w: box.w, h: box.h, r: box.r };
      pv.rot = planRot;
      pv.pad = pad;
      clampPan(pv);
      applyPlan();
    }
    $.marks.style.clipPath = `inset(${box.y}px ${vw - box.x - box.w}px ${vh - box.y - box.h}px ${box.x}px round ${box.r}px)`;
    return box;
  };
  const cardPad = () => (lastPad ? { ...lastPad } : null);
  /* The card's top and bottom strips for a floor (phones and tablets): 54 px each, for Outside the house at the top and
     Whole plan and the zoom at the bottom, unless the plan, drawn taller into them, still leaves room beside it in the
     card's corners for those buttons (a tall, narrow floor on an upright phone: it was drawn about a fifth smaller). */
  const PAD_FULL = 54;
  const cardPadFor = (box, level, rot) => {
    const full = { t: PAD_FULL, b: PAD_FULL };
    if (!box || level == null || (H() && !H().plans)) return full;
    const b = boundsOf(level);
    const S = planSize();
    const bw = (b.x1 - b.x0) * S.w;
    const bh = (b.y1 - b.y0) * S.h;
    const q = Math.abs(Math.sin(rot || 0)) > 0.5;
    const ew = q ? bh : bw;
    const eh = q ? bw : bh;
    const zoomEl = root.querySelector('.wx-zoom');
    const need = Math.max($.whole.offsetWidth || 110, (zoomEl && zoomEl.offsetWidth) || 90, $.houseBtn.offsetWidth ? 62 : 0) + 16;
    /* "you are in ..." sits in the top strip: kept there */
    const top = $.here.hidden ? 8 : PAD_FULL;
    const tight = Math.min((box.w - 2 * need) / ew, (box.h - top - 8) / eh);
    const wide = Math.min(box.w / ew, (box.h - 2 * PAD_FULL) / eh);
    if (!(tight > wide * 1.02)) return full;
    const spare = Math.max(0, box.h - top - 8 - eh * tight);
    return { t: top + spare / 2, b: 8 + spare / 2 };
  };
  const makeView = (level, box = cardBox || relayout(true)) => {
    const st = stageRect();
    const v = { level, box: { x: box.x - st.left, y: box.y - st.top, w: box.w, h: box.h, r: box.r || 28 }, bounds: { ...boundsOf(level) }, zoom: 1, panX: 0, panY: 0, mix: 1, rot: planRot, pad: cardPad() };
    if (cardBox && root.classList.contains('wx-cardpad') && !sideLayout) v.pad = cardPadFor(box, level, planRot);
    v.zoom = baseZoom(v);
    return v;
  };
  /* A phone held upright (owner 12-18: "look again at the reference PDF, notice the use of the side bars"): the boards'
     plan fills the card's width with no bars beside it, so the plan opens zoomed to the card's width (the tall floor
     can be dragged up and down); "Whole plan" still shows all of it. */
  const baseZoom = (v) => {
    /* Owner 12-18 after trying it: "I want to see the whole plan on one screen": the plan opens whole again. */
    if (true) return 1;
    try { const at = placeOf({ ...v, zoom: 1, panX: 0, panY: 0 }); const k = (v.box.w * 0.98) / Math.max(1, at.ew); return Number.isFinite(k) ? clamp(k, 1, 1.5) : 1; } catch (error) { return 1; }
  };
  const homeZoom = () => (pv ? baseZoom(pv) : 1);
  const applyPlan = () => { const h = H(); if (h && pv) h.setPlanView({ ...pv, box: { ...pv.box }, bounds: { ...pv.bounds } }); };
  /* The engine's own placing (app.js cardPlanPlace), repeated here to aim the zoom. */
  const placeOf = (v) => {
    const S = planSize();
    const b = v.bounds;
    const bw = (b.x1 - b.x0) * S.w;
    const bh = (b.y1 - b.y0) * S.h;
    const rot = v.rot || 0;
    const quarter = Math.abs(Math.sin(rot)) > 0.5;
    const [mx0, my0, fh] = fitMid(v);
    const fit = quarter ? Math.min(v.box.w / bh, fh / bw) : Math.min(v.box.w / bw, fh / bh);
    const scale = fit * (v.zoom || 1);
    const w = S.w * scale;
    const h = S.h * scale;
    const cx = mx0 + (v.panX || 0);
    const cy = my0 + (v.panY || 0);
    const dx = ((b.x0 + b.x1) / 2 - 0.5) * w;
    const dy = ((b.y0 + b.y1) / 2 - 0.5) * h;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const mx = cx - (dx * c - dy * s);
    const my = cy - (dx * s + dy * c);
    return { x: mx - w / 2, y: my - h / 2, w, h, rot, scale, fit, ew: (quarter ? bh : bw) * scale, eh: (quarter ? bw : bh) * scale };
  };
  const uvToStage = (v, [u, p]) => {
    const at = placeOf(v);
    const x = at.x + u * at.w;
    const y = at.y + p * at.h;
    if (!at.rot) return [x, y];
    const cx = at.x + at.w / 2;
    const cy = at.y + at.h / 2;
    const c = Math.cos(at.rot);
    const s = Math.sin(at.rot);
    return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
  };
  const ZOOM_MAX = 3.2;
  const clampPan = (v) => {
    v.zoom = clamp(v.zoom, 1, ZOOM_MAX);
    const at = placeOf(v);
    const mx = at.ew > v.box.w ? (at.ew - v.box.w) / 2 + 18 : 0;
    const my = at.eh > v.box.h ? (at.eh - v.box.h) / 2 + 18 : 0;
    v.panX = clamp(v.panX, -mx, mx);
    v.panY = clamp(v.panY, -my, my);
  };
  /* Zoom about a point of the stage (a pinch's middle, the mouse, or the card's centre). */
  const zoomAt = (v, factor, fx, fy) => {
    const z0 = v.zoom;
    const z1 = clamp(z0 * factor, 1, ZOOM_MAX);
    const [cx, cy] = fitMid(v);
    const qx = fx - cx - v.panX;
    const qy = fy - cy - v.panY;
    v.panX = fx - cx - qx * (z1 / z0);
    v.panY = fy - cy - qy * (z1 / z0);
    v.zoom = z1;
    clampPan(v);
  };
  /* A view that puts a plan point in the middle of the card at a zoom. */
  const centredOn = (v, uv, zoom) => {
    const probe = { ...v, zoom, panX: 0, panY: 0 };
    const [x, y] = uvToStage(probe, uv);
    const [mx, my] = fitMid(v);
    probe.panX = mx - x;
    probe.panY = my - y;
    clampPan(probe);
    return probe;
  };
  let tweenId = 0;
  /* Next pressed while the plan zooms: the zoom ends at once (guide.js, finishMove). */
  let hurryPlan = false;
  const planWait = async (ms) => { const until = performance.now() + ms; while (!hurryPlan && performance.now() < until) await wait(30); };
  const tweenView = (target, ms, ease = easeInOut) => new Promise((done) => {
    if (!pv) { done(); return; }
    const id = (tweenId += 1);
    const from = { zoom: pv.zoom, panX: pv.panX, panY: pv.panY, mix: pv.mix == null ? 1 : pv.mix, bounds: { ...pv.bounds } };
    const padFrom = pv.pad ? { ...pv.pad } : null;
    const padTo = target.pad && padFrom ? { ...target.pad } : null;
    const to = { zoom: target.zoom ?? from.zoom, panX: target.panX ?? from.panX, panY: target.panY ?? from.panY, mix: target.mix ?? from.mix, bounds: target.bounds || from.bounds };
    if (!ms) { Object.assign(pv, to, { bounds: { ...to.bounds } }); if (padTo) pv.pad = padTo; applyPlan(); done(); return; }
    const t0 = performance.now();
    const step = () => {
      if (id !== tweenId || !pv) { done(); return; }
      const k = hurryPlan ? 1 : clamp((performance.now() - t0) / ms, 0, 1);
      const e = ease(k);
      pv.zoom = from.zoom + (to.zoom - from.zoom) * e;
      pv.panX = from.panX + (to.panX - from.panX) * e;
      pv.panY = from.panY + (to.panY - from.panY) * e;
      pv.mix = from.mix + (to.mix - from.mix) * e;
      ['x0', 'y0', 'x1', 'y1'].forEach((key) => { pv.bounds[key] = from.bounds[key] + (to.bounds[key] - from.bounds[key]) * e; });
      if (padTo) pv.pad = { t: padFrom.t + (padTo.t - padFrom.t) * e, b: padFrom.b + (padTo.b - padFrom.b) * e };
      applyPlan();
      if (k < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });

  /* World place of a stop on its floor's plan picture (fitted from content.js rooms against plans.json outlines). */
  const PLAN_MAP = { 0: [0.03225, 0.5019, -0.0573, 0.5568], 1: [0.03692, 0.573, -0.0656, 0.5642], 2: [0.0398, 0.5384, -0.0708, 0.5694] };
  const stopUV = (key) => {
    const h = H();
    const stop = h && h.tour && h.tour.rooms[key];
    const level = h ? h.levelOfStop(key) : null;
    if (!stop || level == null) return null;
    const m = PLAN_MAP[level];
    const [x, , z] = stop.eye || [0, 0, 0];
    let uv = [m[0] * z + m[1], m[2] * x + m[3]];
    if (!(uv[0] > 0.02 && uv[0] < 0.98 && uv[1] > 0.02 && uv[1] < 0.98)) {
      const f = h.plans.floors.find((item) => item.level === level);
      const room = f && f.rooms.find((r) => r.stop === key || (key === 'outside' && r.name === 'Parking Court'));
      if (room && room.button) uv = room.button.slice();
      else uv = [clamp(uv[0], 0.04, 0.96), clamp(uv[1], 0.04, 0.96)];
    }
    return { uv, level, m };
  };
  let markBelow = false;
  /* The dot and its view cone (board 7), or the start ring (board 8). */
  const paintMarks = () => {
    const h = H();
    /* The room buttons come in WITH the plan (owner 12-18: "fix the timing on the icons in the plans"): the plan no
       longer moves while the card settles, so they fade in as it settles instead of popping in after it. */
    const show = screen === 'plan' && pv && h && h.mode === 'floor';
    /* style written only when it changes (PERFORMANCE PHASE 01: rewritten every frame, each forcing the layout read below) */
    const put = (el, prop, v) => { if (el.style[prop] !== v) el.style[prop] = v; };
    if (!show) { put($.marks, 'display', 'none'); if (!$.markLabel.hidden) $.markLabel.hidden = true; put($.labels, 'display', 'none'); return; }
    const fadeIn = pv.mix == null ? 1 : clamp(pv.mix / 0.6, 0, 1);
    put($.marks, 'display', '');
    put($.labels, 'display', '');
    put($.marks, 'opacity', fadeIn >= 1 ? '' : String(fadeIn));
    put($.labels, 'opacity', fadeIn >= 1 ? '' : String(fadeIn));
    const level = h.planLevel;
    const st = stageRect();
    paintLabels(level, st);
    let dotKey = null;
    let ringKey = null;
    let label = '';
    if (focusStop && h.levelOfStop(focusStop) === level) ringKey = focusStop;
    else if (planCtx.back && planCtx.back.level === level && planCtx.reason === 'where') dotKey = planCtx.back.stop;
    else {
      const saved = null; /* no remembered place (owner 12-17) */
      const g = G();
      const first = g ? g.PARTS[g.firstOfFloor(level, { skipPlan: true })] : null;
      ringKey = saved ? saved.stop : first && first.stop;
      label = saved ? roomName(saved.stop) : t('startMark');
    }
    const at = (key) => { const s = stopUV(key); if (!s) return null; const [x, y] = h.planToStage(s.uv); return { x: x + st.left, y: y + st.top, s }; };
    if (dotKey) {
      const p = at(dotKey);
      if (!p) { $.marks.style.display = 'none'; return; }
      const view = planCtx.back.view || { yaw: 0, fov: 62 };
      const yaw = (view.yaw * Math.PI) / 180;
      const { m } = p.s;
      const ahead = [p.s.uv[0] + m[0] * Math.cos(yaw) * 2, p.s.uv[1] + m[2] * Math.sin(yaw) * 2];
      const [ax, ay] = h.planToStage(ahead);
      const dir = Math.atan2(ay + st.top - p.y, ax + st.left - p.x);
      const aspect = planCtx.back.aspect || innerWidth / innerHeight;
      const half = Math.min(1.1, Math.atan(Math.tan(((view.fov || 62) * Math.PI) / 360) * aspect));
      const len = clamp(46 * Math.sqrt(pv.zoom || 1) + 26, 60, 120);
      const a1 = dir - half;
      const a2 = dir + half;
      $.cone.setAttribute('d', `M${p.x},${p.y} L${p.x + Math.cos(a1) * len},${p.y + Math.sin(a1) * len} A${len},${len} 0 0 1 ${p.x + Math.cos(a2) * len},${p.y + Math.sin(a2) * len} Z`);
      $.cone.style.display = '';
      $.dot.setAttribute('cx', p.x); $.dot.setAttribute('cy', p.y); $.dot.style.display = '';
      $.ring.style.display = 'none';
      $.markLabel.hidden = true;
    } else if (ringKey) {
      const p = at(ringKey);
      if (!p) { $.marks.style.display = 'none'; return; }
      $.cone.style.display = 'none';
      $.dot.setAttribute('cx', p.x); $.dot.setAttribute('cy', p.y); $.dot.style.display = '';
      $.ring.setAttribute('cx', p.x); $.ring.setAttribute('cy', p.y); $.ring.style.display = '';
      const showLabel = !!label && !focusStop;
      $.markLabel.hidden = !showLabel;
      if (showLabel) {
        $.markLabel.textContent = label;
        const r = $.markLabel.getBoundingClientRect();
        const lx = clamp(p.x - r.width / 2, cardBox.x + 8, cardBox.x + cardBox.w - r.width - 8);
        if (performance.now() >= movingUntil) markBelow = p.y - 22 - r.height < cardBox.y + 8;
        const ly = markBelow ? p.y + 22 : p.y - 22 - r.height;
        Object.assign($.markLabel.style, { left: `${lx}px`, top: `${ly}px` });
      }
    } else {
      $.marks.style.display = 'none';
      $.markLabel.hidden = true;
    }
  };

  /* Room names on the plan (visitor tests, 2026-12-17: "no room names, I can't find the kitchen"): every room with a
     stop is a button that takes the tour there; the other rooms are named when the plan is large or zoomed in. */
  let labelsLevel = -1;
  let labelItems = [];
  let labelsWidth = 0;
  /* the front court is the 'outside' stop: named and reachable from the ground floor plan (owner 12-17) */
  const NOT_LABELLED = ['Guard Room', 'Guard Bath'];
  const buildLabels = (level) => {
    labelsLevel = level;
    labelItems.forEach((i) => { i.w = 0; });
    $.labels.innerHTML = '';
    const h = H();
    const f = h && h.plans && h.plans.floors.find((x) => x.level === level);
    const tr = (text) => (ar() && window.siteLanguage ? window.siteLanguage.tr(text) : text);
    labelItems = ((f && f.rooms) || []).filter((r) => r.button && r.stop && ROOMS[r.stop] && !NOT_LABELLED.includes(r.name)).map((room) => {
      const go = !!(room.stop && ROOMS[room.stop]);
      const el = document.createElement(go ? 'button' : 'span');
      el.className = `wx-label${go ? ' is-go' : ''}`;
      el.textContent = go ? roomName(room.stop) : num(tr(room.name));
      const item = { el, uv: room.button, go, stop: room.stop, name: room.name };
      if (go) {
        el.type = 'button';
        el.setAttribute('aria-label', t('goRoom', roomName(room.stop)));
        /* the first tap opens its little window, the second (or the window) goes in */
        el.addEventListener('click', () => { if (popItem !== item) { openPop(item); litRoom(item.name); } else goToRoom(room.stop); });
      } else el.setAttribute('aria-hidden', 'true');
      $.labels.append(el);
      return item;
    });
    closePop();
  };
  /* Phones (owner 12-23: "look like the desktop while not making them too big"): the plan's room buttons are the computer's
     names, smaller; a name with no free place is a dot. A tap opens a small window with "Go in" over it. */
  const dotLabels = () => document.documentElement.classList.contains('small');
  let popItem = null;
  const pop = document.createElement('div');
  pop.className = 'wx-dotpop';
  pop.hidden = true;
  pop.addEventListener('click', (e) => { e.stopPropagation(); if (popItem) { const stop = popItem.stop; closePop(); goToRoom(stop); } });
  const openPop = (item) => {
    popItem = item;
    labelItems.forEach((i) => i.el.classList.toggle('is-picked', i === item));
    const size = sizeOf(item.stop);
    const sizeLine = size ? `${t('metres', fmt(size.small), fmt(size.big))}${ar() ? '، ' : ' · '}${t('about', num(size.area))}` : '';
    pop.innerHTML = `<b>${roomName(item.stop)}</b>${sizeLine ? `<small>${sizeLine}</small>` : ''}<span class="wx-dotpop-go">${ar() ? 'ادخل الغرفة' : 'Go in'}</span>`;
    if (popAnim) { popAnim.cancel(); popAnim = null; }
    pop.style.visibility = 'hidden';
    pop.style.pointerEvents = '';
    pop.hidden = false;
    if (!pop.parentNode) $.labels.append(pop);
    const h = H();
    if (h) paintLabels(h.planLevel, stageRect());
    pop.style.visibility = '';
    if (popItem === item) popMotion(item, true);
  };
  /* The window grows out of the pressed room's button to its place, and shrinks back into it (owner 12-22: "expand from
     the button, not come from the sides"). It starts at the button's own spot and size; its words come in on the way. */
  let popAnim = null;
  const popMotion = (item, opening) => {
    if (!pop.animate || item.x == null || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const k = (a, b) => Math.min(1, (a || 20) / (b || 1)).toFixed(3);
    const atButton = `translate(${item.x}px, ${item.y}px) translate(-50%, -50%) scale(${k(item.el.offsetWidth, pop.offsetWidth)}, ${k(item.el.offsetHeight, pop.offsetHeight)})`;
    const timing = opening ? { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' } : { duration: 190, easing: 'cubic-bezier(0.4, 0, 0.7, 0.2)' };
    const place = pop.style.transform;
    const steps = [{ transform: atButton }, { transform: place }];
    const words = [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }];
    if (!opening) { steps.reverse(); words.reverse(); words[1] = { opacity: 0, offset: 0.6 }; }
    [...pop.children].forEach((el) => el.animate(words, { duration: timing.duration, fill: opening ? 'none' : 'forwards' }));
    popAnim = pop.animate(steps, { ...timing, fill: opening ? 'none' : 'forwards' });
    return popAnim;
  };
  /* back: shrink into the button (a window put away); without it, gone at once (going into the room, leaving the floor) */
  const closePop = (back = false) => {
    const item = popItem;
    popItem = null;
    labelItems.forEach((i) => i.el.classList.remove('is-picked'));
    if (back && !item) return; /* already on its way back */
    if (popAnim) { popAnim.cancel(); popAnim = null; }
    const anim = back ? popMotion(item, false) : null;
    if (!anim) { pop.hidden = true; return; }
    pop.style.pointerEvents = 'none';
    anim.onfinish = () => { if (popAnim !== anim) return; pop.hidden = true; anim.cancel(); popAnim = null; };
  };
  /* A pressed room stays lit on touch screens (owner 12-20: a pressed room should show; its steel-blue highlight, ui.css)
     until another room or a spot off the rooms is pressed, or anything else on the screen. */
  const litRoom = (name) => { const h = H(); if (screen === 'plan' && h && h.hoverPlanRoom) h.hoverPlanRoom(name); };
  document.addEventListener('pointerdown', (e) => {
    const off = !e.target.closest('.wx-dotpop, .wx-label') && e.target !== $.hit;
    if (popItem && off) closePop(true);
    if (off && e.pointerType !== 'mouse') litRoom(null);
  }, true);
  /* Outside the house sits in the card's empty space (owner 12-19): sideways, at the top of the side column; upright,
     in the wider margin beside the plan; in the card's top strip only when neither has room. */
  let gutterSpot = null;
  const placeHouse = (st) => {
    const hb = $.houseBtn;
    if (!cardBox || !pv || !root.classList.contains('wx-cardpad')) { hb.classList.remove('is-gutter'); return; }
    let spot = null;
    if (sideLayout) {
      const hr = $.planHead.getBoundingClientRect();
      spot = { x: hr.left + hr.width / 2, y: hr.bottom + 14, w: hr.width - 16, top: true };
    } else {
      const at = placeOf(pv);
      const mid = fitMid(pv)[0] + st.left; /* without the drag, or a small one swaps its side */
      const gR = cardBox.x + cardBox.w - (mid + at.ew / 2);
      const gL = (mid - at.ew / 2) - cardBox.x;
      const g = Math.max(gR, gL);
      const pt = (pv.pad && pv.pad.t) || 0;
      const boxKey = [cardBox.x, cardBox.y, cardBox.w, cardBox.h, pv.level, ar()].join();
      /* Zoomed in, it keeps the place it had with the whole plan showing (owner 12-22: icons flicker while the plan is pinched). */
      if ((pv.zoom || 1) > 1.01) spot = gutterSpot && gutterSpot.key === boxKey ? gutterSpot.spot : null;
      else if (g >= 62) spot = { x: gR >= gL ? cardBox.x + cardBox.w - gR / 2 : cardBox.x + gL / 2, y: cardBox.y + pt + 4, w: g - 10 };
      if ((pv.zoom || 1) <= 1.01) gutterSpot = { key: boxKey, spot };
    }
    hb.classList.toggle('is-gutter', !!spot && !sideLayout);
    hb.classList.toggle('is-col', !!spot && sideLayout);
    if (!spot) {
      Object.assign(hb.style, { top: `${cardBox.y + 8}px`, bottom: 'auto', left: ar() ? 'auto' : `${cardBox.x + 10}px`, right: ar() ? `${innerWidth - cardBox.x - cardBox.w + 10}px` : 'auto', maxWidth: '' });
      return;
    }
    Object.assign(hb.style, { left: `${spot.x}px`, right: 'auto', top: `${spot.y}px`, bottom: 'auto', maxWidth: `${Math.max(56, spot.w)}px` });
  };
  /* While the plan is being zoomed or dragged (and for a moment after), a button that shows keeps its place over its
     room and none is taken away or moved aside for another: they are laid out again once the plan is still (owner 12-22:
     "icons flicker when I pinch the floor map"). */
  let lastView = '';
  let movingUntil = 0;
  const planMoving = () => {
    if (!pv || (pv.mix != null && pv.mix < 1)) { lastView = ''; movingUntil = 0; return false; }
    const now = performance.now();
    const view = [pv.zoom, pv.panX, pv.panY].map((n) => (n || 0).toFixed(3)).join();
    if (lastView && view !== lastView) movingUntil = now + 220;
    lastView = view;
    return now < movingUntil;
  };
  const paintLabels = (level, st) => {
    const h = H();
    const moving = planMoving() && labelsLevel === level;
    placeHouse(st);
    if (labelsLevel !== level) buildLabels(level);
    if (labelsWidth !== innerWidth) { labelsWidth = innerWidth; labelItems.forEach((i) => { i.w = 0; }); }
    /* Names never sit on each other: rooms the tour stops in are placed first, and a name that would cover one
       already placed moves a little up or down, or is left out if there is no room for it. */
    /* The dot, the start ring with its label and the "you are here" pill keep their place too. */
    const placed = [$.markLabel, $.here, $.ring, $.dot, $.foot.classList.contains('is-sheet') ? $.foot : $.footMain, $.tabs].filter((el) => el && !el.hidden && el.getClientRects().length).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }).filter((r) => r.w > 0);
    const dot = planCtx.back && planCtx.back.level === level ? planCtx.back.stop : null;
    labelItems.slice().sort((a, b) => b.go - a.go).forEach((item) => {
      const [x, y] = h.planToStage(item.uv);
      const px = x + st.left;
      let py = y + st.top;
      const inside = cardBox && px > cardBox.x + 10 && px < cardBox.x + cardBox.w - 10 && py > cardBox.y + 10 && py < cardBox.y + cardBox.h - 10;
      let on = inside && !focusStop && dot !== item.stop;
      if (on && moving && item.off != null) { py += item.off; placed.push({ x: px, y: py, w: item.w, h: item.h }); }
      else if (on) {
        const gap = 4;
        const findFree = (asDot) => {
          if (asDot !== !!item.dot) { item.dot = asDot; item.w = 0; item.el.classList.toggle('is-dot', asDot); }
          if (!item.w) { item.el.style.display = ''; item.w = item.el.offsetWidth; item.h = item.el.offsetHeight; }
          const hits = (cy) => placed.some((r) => Math.abs(r.x - px) * 2 < r.w + item.w + gap && Math.abs(r.y - cy) * 2 < r.h + item.h + gap);
          const tries = [0, 0.6, -0.6, 1.1, -1.1, ...(asDot ? [1.7, -1.7, 2.3, -2.3] : dotLabels() ? [1.35, -1.35] : [])].map((k) => k * item.h).map((d) => py + d);
          return tries.find((cy) => !hits(cy) && cy > cardBox.y + item.h / 2 && cy < cardBox.y + cardBox.h - item.h / 2);
        };
        let free = findFree(false);
        if (free === undefined && item.go && dotLabels()) free = findFree(true);
        if (free === undefined) on = false;
        else { item.off = free - py; py = free; placed.push({ x: px, y: py, w: item.w, h: item.h }); }
      }
      if (!on) item.off = null;
      item.el.style.display = on ? '' : 'none';
      if (on) { item.x = px; item.y = py; item.el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`; }
      if (item === popItem) {
        if (!on) closePop();
        else {
          /* In the card's empty space beside the plan when there is room for it, the right side first (owner 12-19:
             "make the window appear in the dead area on the right"); otherwise just above the room. */
          let side = null;
          if (sideLayout) {
            /* sideways phone: the empty side column between the floor tabs and the start button */
            const hr = $.planHead.getBoundingClientRect();
            const fr = ([$.footNote, $.footMain].map((el) => el && el.getBoundingClientRect()).find((r) => r && r.height > 0)) || { top: innerHeight, height: 1 };
            const hbr = $.houseBtn.classList.contains('is-col') ? $.houseBtn.getBoundingClientRect() : null;
            const top = (hbr && hbr.height ? hbr.bottom : hr.bottom) + 8;
            const bottom = (fr.height ? fr.top : innerHeight) - 8;
            if (bottom - top > 80) side = { x: hr.left + hr.width / 2, w: hr.width - 16, top, bottom };
          }
          if (!side && cardBox && pv) {
            const at = placeOf(pv);
            const mid = fitMid(pv)[0] + (pv.panX || 0) + st.left;
            const left = mid - at.ew / 2;
            const right = mid + at.ew / 2;
            const gR = cardBox.x + cardBox.w - right;
            const gL = left - cardBox.x;
            if (gR >= 132) side = { x: right + gR / 2, w: gR - 16 };
            else if (gL >= 132) side = { x: cardBox.x + gL / 2, w: gL - 16 };
          }
          pop.style.maxWidth = side ? `${Math.min(220, side.w)}px` : '';
          pop.style.minWidth = side ? `${Math.min(170, side.w)}px` : '';
          pop.classList.toggle('is-side', !!side);
          const pw = pop.offsetWidth || 160;
          const ph = pop.offsetHeight || 90;
          if (side) {
            const pad = (pv && pv.pad) || { t: 0, b: 0 };
            const y = side.top != null ? (side.top + side.bottom) / 2 : clamp(py, cardBox.y + (pad.t || 0) + ph / 2 + 6, cardBox.y + cardBox.h - (pad.b || 0) - ph / 2 - 6);
            pop.style.transform = `translate(${side.x}px, ${y}px) translate(-50%, -50%)`;
          } else {
            const x = clamp(px, (cardBox ? cardBox.x : 0) + pw / 2 + 6, (cardBox ? cardBox.x + cardBox.w : innerWidth) - pw / 2 - 6);
            pop.style.transform = `translate(${x}px, ${py - 22}px) translate(-50%, -100%)`;
          }
        }
      }
    });
  };
  /* A room picked on the plan: straight in, the guide stays quiet (owner 12-18: "make the guide only autostart during
     the guided walkthrough"); during a guided run on its own plan, the guide takes the tour there as before. */
  const goToRoom = (stop) => act(async () => {
    const g = G();
    const h = H();
    if (!g || !h) return;
    closeAll();
    const guided = planCtx.reason === 'guide' && g.running;
    planCtx.back = null;
    if (guided) {
      const index = g.partOfStop(stop);
      if (index < 0) return;
      g.start(index);
      await wait(50);
      return;
    }
    if (g.running) g.stop();
    await untilFree();
    await drawIn(stop);
    await h.enterTour(stop);
    focusStop = null;
    paintMid();
  });

  /* Tabs */
  const paintTabs = () => {
    const h = H();
    const level = h && h.planLevel != null ? h.planLevel : (planCtx && planCtx.level != null ? planCtx.level : (pv ? pv.level : 0));
    if (!$.tabs.children.length) {
      [0, 1, 2].forEach((lv) => {
        const b = Object.assign(document.createElement('button'), { type: 'button' });
        b.setAttribute('role', 'tab');
        b.dataset.level = lv;
        b.addEventListener('click', () => pickTab(lv));
        $.tabs.append(b);
      });
    }
    [...$.tabs.children].forEach((b) => {
      const lv = Number(b.dataset.level);
      b.textContent = floorShort(lv);
      b.setAttribute('aria-selected', String(lv === level));
      b.tabIndex = lv === level ? 0 : -1;
    });
    $.planLabel.textContent = t('planOf', level);
  };
  $.tabs.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const h = H();
    const by = (event.key === 'ArrowLeft') === ar() ? 1 : -1;
    const level = clamp((h.planLevel || 0) + by, 0, 2);
    pickTab(level).then(() => { const b = $.tabs.querySelector(`[data-level="${level}"]`); if (b) b.focus(); });
    event.preventDefault();
  });
  const touchedPlan = () => {
    if (planCtx.touched) return;
    planCtx.touched = true;
    const g = G();
    if (planCtx.reason === 'guide' && g && g.running && !g.paused) g.pause();
    renderFoot();
  };
  const pickTab = async (level) => {
    const h = H();
    if (!h || h.busy || switching || h.mode !== 'floor' || h.planLevel === level) return;
    touchedPlan();
    switching = true;
    focusStop = null;
    await tweenView({ zoom: homeZoom(), panX: 0, panY: 0 }, 250);
    await h.switchFloor(level);
    switching = false;
    if (pv && pv.level !== h.planLevel) {
      pv.level = h.planLevel;
      const pad = root.classList.contains('wx-cardpad') && !sideLayout ? cardPadFor(cardBox, h.planLevel, pv.rot) : null;
      await tweenView({ bounds: boundsOf(h.planLevel), zoom: homeZoom(), panX: 0, panY: 0, pad }, reduce ? 0 : 420);
      if (pad) lastPad = pad;
    }
    paintTabs();
    renderFoot();
  };
  let zoomFromStop = null;
  window.addEventListener('site-plan', (event) => {
    const level = event.detail;
    if (!['plan', 'rise', 'room'].includes(screen)) return;
    root.classList.remove('wx-leaving'); /* a floor opened again before the house was reached (the guide going to another floor) */
    if (!pv) { pv = makeView(level); applyPlan(); }
    else if (pv.level !== level) {
      if (switching) { pv.level = level; }
      else { const keep = pv.mix; pv = makeView(level); pv.mix = keep == null ? 1 : keep; applyPlan(); }
    }
    if (zoomFromStop && pv) {
      const s = stopUV(zoomFromStop);
      if (s && s.level === level) { const target = centredOn(pv, s.uv, 2.5); Object.assign(pv, { zoom: target.zoom, panX: target.panX, panY: target.panY }); applyPlan(); }
      zoomFromStop = null;
    }
    if (!userPlan && !switching) planCtx = { reason: 'guide', level, touched: false, back: null };
    paintTabs();
    renderFoot();
  });

  /* Gestures on the card: drag pans, pinch and wheel zoom, all within the floor (board 4); the first stops the tour. */
  const pointers = new Map();
  let gesture = null;
  const stagePoint = (event) => { const st = stageRect(); return [event.clientX - st.left, event.clientY - st.top]; };
  $.hit.addEventListener('pointerdown', (event) => {
    if (!pv || screen !== 'plan') return;
    $.hit.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, stagePoint(event));
    tweenId += 1;
    gesture = { moved: false, start: stagePoint(event), pan: [pv.panX, pv.panY], pinch: null };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: pv.zoom, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], pan: [pv.panX, pv.panY] };
    }
  });
  $.hit.addEventListener('pointermove', (event) => {
    if (!gesture || !pointers.has(event.pointerId) || !pv) return;
    pointers.set(event.pointerId, stagePoint(event));
    if (pointers.size >= 2 && gesture.pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (gesture.pinch.zoom <= 1.01 && (d < gesture.pinch.d || pull > 0) && d / Math.max(10, gesture.pinch.d) < 1.02) {
        gesture.moved = true;
        gesture.pulling = true;
        pullSet((gesture.pinch.d - d) * 0.9);
        return;
      }
      pv.zoom = gesture.pinch.zoom;
      pv.panX = gesture.pinch.pan[0] + (mid[0] - gesture.pinch.mid[0]);
      pv.panY = gesture.pinch.pan[1] + (mid[1] - gesture.pinch.mid[1]);
      zoomAt(pv, d / Math.max(10, gesture.pinch.d), mid[0], mid[1]);
      gesture.moved = true;
      touchedPlan();
      applyPlan();
      return;
    }
    const p = stagePoint(event);
    const dx = p[0] - gesture.start[0];
    const dy = p[1] - gesture.start[1];
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    if (!gesture.moved) { gesture.moved = true; $.hit.classList.add('is-dragging'); }
    pv.panX = gesture.pan[0] + dx;
    pv.panY = gesture.pan[1] + dy;
    clampPan(pv);
    if (pv.zoom > 1.01 || Math.hypot(dx, dy) > 12) touchedPlan();
    applyPlan();
  });
  const endPointer = (event) => {
    pointers.delete(event.pointerId);
    if (gesture && gesture.pulling) { gesture.pulling = false; pullRelease(); }
    if (pointers.size === 1 && gesture) {
      const [p] = [...pointers.values()];
      gesture = { moved: true, start: p, pan: [pv.panX, pv.panY], pinch: null };
    } else if (!pointers.size) { gesture = null; $.hit.classList.remove('is-dragging'); }
  };
  /* Pointing at a room lights it with the old plan's gold mist, and a click on a room with a stop goes in
     (2026-12-17, owner: "keep the floor plan fog over rooms when i hover"; the old plan's free moving). */
  let hoverStop = null;
  $.hit.addEventListener('pointermove', (event) => {
    if (screen !== 'plan' || gesture || event.pointerType !== 'mouse' || !H() || !H().hoverPlanAt) return;
    hoverStop = H().hoverPlanAt(event.clientX, event.clientY);
    $.hit.style.cursor = hoverStop ? 'pointer' : '';
    labelItems.forEach((i) => i.el.classList.toggle('is-hot', !!hoverStop && i.stop === hoverStop));
  });
  $.hit.addEventListener('pointerleave', () => { labelItems.forEach((i) => i.el.classList.remove('is-hot')); hoverStop = null; $.hit.style.cursor = ''; if (H() && H().hoverPlanAt) H().hoverPlanAt(null); });
  $.hit.addEventListener('pointerup', (event) => {
    if (screen !== 'plan' || !gesture || gesture.moved || pointers.size > 1 || !H() || !H().hoverPlanAt) return;
    const stop = H().hoverPlanAt(event.clientX, event.clientY); /* lights the pressed room; on touch it stays lit (litRoom) */
    /* A room pressed anywhere opens its window (owner 12-18: "when I press the room, anywhere in the room, open a window
       similar to the one before the UI revamp"); a second press on it, a double click, or the window's button goes in. */
    if (!stop) { closePop(true); return; }
    unlockAll();
    const item = labelItems.find((i) => i.stop === stop);
    if (!item || (popItem && popItem.stop === stop)) { closePop(); goToRoom(stop); return; }
    openPop(item);
  });
  $.hit.addEventListener('dblclick', (event) => {
    if (screen !== 'plan' || !H() || !H().hoverPlanAt) return;
    const stop = H().hoverPlanAt(event.clientX, event.clientY);
    if (stop && !(acting)) { closePop(); goToRoom(stop); }
  });
  $.hit.addEventListener('pointerup', endPointer);
  $.hit.addEventListener('pointercancel', endPointer);
  /* The card's own wheel zoom is off: wheel and pinch step in and out like everywhere else (owner 12-17); the + and -
     buttons and two fingers on a touch screen still zoom. */
  $.hit.addEventListener('wheel', (event) => {
    /* a trackpad pinch (ctrl + wheel) zooms the plan, strongly: its steps are small (owner 12-17: "pinch doesnt work ... the floor plan") */
    if (!pv || screen !== 'plan' || !event.ctrlKey) return;
    event.preventDefault();
    tweenId += 1;
    const [x, y] = stagePoint(event);
    zoomAt(pv, Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.3 : 0.025)), x, y);
    touchedPlan();
    applyPlan();
  }, { passive: false });
  const zoomBy = (factor) => {
    if (!pv) return;
    touchedPlan();
    const probe = { ...pv, box: { ...pv.box }, bounds: { ...pv.bounds } };
    zoomAt(probe, factor, pv.box.x + pv.box.w / 2, pv.box.y + pv.box.h / 2);
    tweenView({ zoom: probe.zoom, panX: probe.panX, panY: probe.panY }, 260, easeOut);
  };
  $.zoomIn.addEventListener('click', () => zoomBy(1.6));
  $.zoomOut.addEventListener('click', () => zoomBy(1 / 1.6));
  /* Back outside, to the house (2026-12-17, owner: "cant go back outside from the floor plan"). */
  $.houseBtn.addEventListener('click', () => {
    const h = H();
    if (!h || h.busy || h.mode !== 'floor' || acting) return;
    unlockAll();
    const g = G();
    if (g && g.running) g.stop();
    planCtx.back = null;
    h.exitFloor();
  });
  /* Out to the house (owner 12-20): the plan screen fades away as the film starts and the film opens out of the card. */
  window.addEventListener('site-floor-leave', () => {
    if (screen !== 'plan') return;
    /* the light ground stays round the film until it fills the screen (setScreen takes it away at the house) */
    root.classList.add('wx-leaving');
    closePop();
  });
  $.whole.addEventListener('click', () => { touchedPlan(); tweenView({ zoom: 1, panX: 0, panY: 0 }, 320, easeOut); });

  /* What the plan offers below the card. */
  let footAction = null;
  let footAltAction = null;
  const renderFoot = () => {
    const h = H();
    const g = G();
    if (!h) return;
    /* Before the floor is open (its film still flying) the floor being gone to, so the buttons written for the card's
       size are the ones it will have (they were the other floor's tall sheet, and the plan grew once it landed). */
    const level = h.planLevel != null ? h.planLevel : (planCtx && planCtx.level != null ? planCtx.level : (pv ? pv.level : 0));
    const back = planCtx.back;
    let sheetStyle = false;
    let title = '';
    let note = '';
    let main = '';
    let alt = '';
    footAction = null;
    footAltAction = null;
    $.here.hidden = true;
    if (planCtx.reason === 'free' && level === planCtx.level) {
      note = t('freeNote');
      main = t('startFloor', level);
      footAction = () => startFloor(level);
    } else if (planCtx.reason === 'guide' && level === planCtx.level) {
      note = planCtx.touched ? t('planTouched') : (planAutoNow ? t('planAuto') : '');
      if (planAutoNow) seenHint('planAuto');
      main = planCtx.touched ? t('planStart') : t('startFloor', level);
      footAction = () => startFloor(level);
    } else if (back && level === back.level) {
      $.here.hidden = false;
      $.here.textContent = t('youAreIn', roomName(back.stop));
      main = t('backTo', roomName(back.stop));
      footAction = () => returnBack();
    } else {
      /* not while the tour's own bar is there: its buttons are hidden then, and the sheet was an empty white card over
         the plan (visitor test, 2026-12-23) */
      sheetStyle = !(g && g.running);
      title = floorTitle(level);
      const saved = null; /* no "continue from" (owner 12-17: "remove the memory feature") */
      note = saved ? t('lastHere', roomName(saved.stop)) : t('startFrom', level);
      main = saved ? t('continueFrom', roomName(saved.stop)) : t('startFloor', level);
      footAction = saved ? () => continueFloor(level) : () => startFloor(level);
      if (saved) { alt = t('restartFloor'); footAltAction = () => startFloor(level); }
      else if (back) { alt = t('backTo', roomName(back.stop)); footAltAction = () => returnBack(); }
    }
    $.foot.classList.toggle('is-sheet', sheetStyle);
    $.footTitle.textContent = title;
    $.footNote.textContent = note;
    $.footNote.hidden = !note;
    $.footMain.textContent = main;
    $.footAlt.textContent = alt;
    $.footAlt.hidden = !alt;
    paintTabs();
    if (screen === 'plan') requestAnimationFrame(() => relayout());
  };
  $.footMain.addEventListener('click', () => { unlockAll(); if (footAction) footAction(); });
  $.footAlt.addEventListener('click', () => { unlockAll(); if (footAltAction) footAltAction(); });

  /* From the plan to the door: the camera is drawn in over the plan before the scene opens (board 4, board 8). */
  const drawIn = async (stop) => {
    const h = H();
    if (!pv || screen !== 'plan' || !h || h.mode !== 'floor') return;
    const s = stopUV(stop);
    if (!s || s.level !== h.planLevel) return;
    focusStop = stop;
    const target = centredOn(pv, s.uv, 2.7);
    await tweenView({ zoom: target.zoom, panX: target.panX, panY: target.panY }, reduce ? 0 : 900, (k) => k * k * (3 - 2 * k));
    await planWait(reduce ? 0 : 120);
  };
  const untilFree = async (ms = 15000) => {
    const t0 = performance.now();
    for (;;) {
      const h = H();
      const w = W();
      if (h && !h.busy && !(w && w.busy) && h.mode !== 'moving') return true;
      if (performance.now() - t0 > ms) return false;
      await wait(60);
    }
  };
  let acting = false;
  const act = async (job) => {
    if (acting) return;
    acting = true;
    try { await job(); } finally { acting = false; }
  };
  const startFloor = (level) => act(async () => {
    const g = G();
    if (!g) return;
    closeAll();
    /* The floor's tour starts with its plan talk, on the plan (owner 12-18: "the bottom middle button should start with
       the floor plan guide, not into the first room"). */
    const index = g.firstOfFloor(level);
    if (index < 0) return;
    const onPlan = g.PARTS[index].plan !== undefined;
    planCtx = onPlan ? { reason: 'guide', level, touched: false, back: null } : { ...planCtx, back: null };
    if (onPlan) renderFoot();
    g.start(index);
    await wait(50);
  });
  const continueFloor = (level) => act(async () => {
    const saved = savedPos[level];
    const h = H();
    const g = G();
    if (!saved || !h || !g) return;
    closeAll();
    await untilFree();
    await drawIn(saved.stop);
    await h.enterTour(saved.stop, saved.view);
    focusStop = null;
    planCtx.back = null;
    g.start(saved.part >= 0 ? saved.part : g.partOfStop(saved.stop), { fromStep: saved.step, keepView: true });
    if (saved.wasPaused) setTimeout(() => G() && G().pause(), 30);
  });
  const returnBack = () => act(async () => {
    const back = planCtx.back;
    const h = H();
    const g = G();
    if (!back || !h || !g) return;
    closeAll();
    await untilFree();
    await drawIn(back.stop);
    await h.enterTour(back.stop, back.view);
    focusStop = null;
    planCtx = { reason: 'guide', level: back.level, touched: false, back: null };
    if (g.running && g.index === back.part) { if (!back.wasPaused) g.resume(); }
    else if (back.part >= 0 && back.wasRunning) {
      g.start(back.part, { fromStep: back.step, keepView: true });
      if (back.wasPaused) setTimeout(() => G() && G().pause(), 30);
    }
    paintMid();
  });

  /* The plan from a room (board 7), or another floor's plan from the floor list (boards 7 and 8). */
  const openPlanFromRoom = (level = null) => act(async () => {
    const h = H();
    const g = G();
    if (!h || screen !== 'room') return;
    closeAll();
    if (!(await untilFree(8000))) return;
    const back = snapshot();
    if (!back) return;
    back.aspect = innerWidth / innerHeight;
    if (g && g.running && !g.paused) g.pause();
    savedPos[back.level] = back;
    store.set('wareef-last', { ...back, ended: false });
    const lv = level == null ? back.level : level;
    planCtx = { reason: 'where', level: lv, touched: false, back };
    userPlan = true;
    focusStop = null;
    renderFoot();
    setScreen('plan');
    pv = makeView(lv, relayout(true));
    const s = lv === back.level ? stopUV(back.stop) : null;
    if (s && !reduce) { const target = centredOn(pv, s.uv, 2.5); Object.assign(pv, { zoom: target.zoom, panX: target.panX, panY: target.panY }); }
    applyPlan();
    renderFoot();
    await h.planFromStop(lv);
    userPlan = false;
    renderFoot();
    if (s && !reduce) await tweenView({ zoom: homeZoom(), panX: 0, panY: 0 }, 1000, easeInOut);
  });
  /* The plan button opens the whole floor plan on every screen; any room is picked there (2026-12-22, owner: "im
     removing the minimap"). */
  $.planBtn.addEventListener('click', async () => { await closeImages(); openPlanFromRoom(); });
  $.troublePlan.addEventListener('click', () => { $.trouble.hidden = true; openPlanFromRoom(); });
  $.retry.addEventListener('click', () => { remember(); location.reload(); });

  /* ---------- Rooms (boards 5 and 6) ---------- */
  let firstRoomShown = false;
  let dragHinted = false;
  let nextHinted = !!hintsSeen.next;
  const currentLevel = () => { const h = H(); const w = W(); return h && w && w.room ? h.levelOfStop(w.room) : (pv ? pv.level : 0); };
  const shownRoom = () => {
    const w = W();
    const g = G();
    /* On the way to a stop the room still on screen, so its name changes with the picture (visitor test, 2026-12-23). */
    if (g && g.running && !g.onWay && g.part && g.part.stop) return g.part.stop;
    return w && w.room;
  };
  const sizeOf = (key) => {
    if (!key || !H()) return null;
    const { space } = roomFacts(key);
    if (!space || !space.rect || space.noSize) return null;
    const a = Math.abs(space.rect[2] - space.rect[0]);
    const b = Math.abs(space.rect[3] - space.rect[1]);
    return { small: Math.min(a, b), big: Math.max(a, b), area: Math.round(a * b * 2) / 2 };
  };
  const paintRoom = () => {
    const room = shownRoom();
    $.roomName.textContent = room ? roomName(room) : '';
    paintImagesButton(room);
    const level = room && H() ? H().levelOfStop(room) : currentLevel();
    $.floorBtnText.textContent = floorShort(level || 0);
    nameFloorBtn();
    const size = screen === 'room' ? sizeOf(room) : null;
    $.sizeChip.hidden = true; /* one info button only, the "i" (owner 12-18: "there are two infographic buttons, make only one, the icon") */
    if (size) $.sizeChip.textContent = `${t('metres', fmt(size.small), fmt(size.big))}${ar() ? '، ' : ' · '}${t('about', num(size.area))}`;
    $.sizeChip.setAttribute('aria-label', `${t('details')}: ${$.sizeChip.textContent}`);
  };
  /* Outside the guided walkthrough the guide waits: the play button glows for a few moments to offer him, and keeps
     its own colour until the visitor first presses it (owner 12-18). */
  let invitedAt = 0;
  const invitePlay = () => {
    const g = G();
    $.midRoom.classList.toggle('is-first', !store.get('wareef-played'));
    if (g && g.running) return;
    $.midRoom.classList.remove('is-invite');
    void $.midRoom.offsetWidth;
    $.midRoom.classList.add('is-invite');
    invitedAt = performance.now();
    setTimeout(() => { if (performance.now() - invitedAt >= 4400) $.midRoom.classList.remove('is-invite'); }, 4500);
  };
  $.midRoom.addEventListener('click', () => { store.set('wareef-played', true); $.midRoom.classList.remove('is-first', 'is-invite'); });
  const enterRoomScreen = () => {
    setScreen('room');
    /* The plan's zoom to this room's door is over: left set by the guided tour, it hid every room name on the next plan
       (visitor test, 2026-12-23). */
    focusStop = null;
    paintRoom();
    setTimeout(invitePlay, 600);
    const w = W();
    /* No "we start at the front door" tooltip outside (owner 12-19: "in the outside remove the tooltip"). */
    if (false && !firstRoomShown && w && w.room === 'outside') {
      firstRoomShown = true;
      setBar(false);
      caption(t('startDoor'), { kind: 'intro', ms: 3200 });
      setTimeout(() => {
        setBar(true);
        if (!dragHinted && screen === 'room') { dragHinted = true; void 0 /* drag hint removed (owner 12-19: it covered a doorway button) */; }
      }, 3300);
    } else {
      firstRoomShown = true;
      setBar(true);
      if (!dragHinted) { dragHinted = true; setTimeout(() => { if (screen === 'room') void 0 /* drag hint removed (owner 12-19: it covered a doorway button) */; }, 900); }
    }
  };
  const onPart = () => { paintMid(); paintRoom(); };
  const onArrived = (index, part) => {
    tourEnded = false;
    paintRoom();
    if (part && part.stop) remember();
  };
  const onPartDone = (index, part) => {
    const g = G();
    if (!part || !part.stop || nextHinted || screen !== 'room') return;
    if (g && index === g.firstOfFloor(0, { skipPlan: true })) {
      nextHinted = true;
      seenHint('next');
      void 0; /* next hint removed (owner 12-19) */
    }
  };
  const toggleRoom = () => {
    const g = G();
    const w = W();
    if (!g) return;
    /* over the images, play goes back to the room and carries on */
    if (imagesOpen) { const carriesOn = imagesResume; closeImages(); if (carriesOn) return; }
    if (!g.running) {
      const index = g.partOfStop(w && w.room);
      if (index >= 0) g.start(index, { keepView: true });
      clearCaption('paused');
      return;
    }
    if (g.paused && !g.resuming) { g.resume(); clearCaption('paused'); }
    else { g.pause(); remember(); pausedTip( { kind: 'paused', ms: 4000, target: $.midRoom }); }
    paintMid();
  };
  $.midRoom.addEventListener('click', toggleRoom);
  const stepRoom = (by) => {
    const g = G();
    const w = W();
    if (!g) return;
    if (capTarget === $.nextBtn) clearCaption('hint');
    if (g.running) {
      if (by > 0 && g.index >= g.PARTS.length - 1 && !g.onWay) { showEnd(); return; }
      g.step(by);
      return;
    }
    /* on a walk of the visitor's own: Next ends it at the stop it leads to, as in the guided tour */
    if (by > 0 && w && w.busy && w.finishMove && w.finishMove()) return;
    const at = g.partOfStop(w && w.room);
    const to = clamp((at < 0 ? 0 : at) + by, 0, g.PARTS.length - 1);
    if (by > 0 && at >= g.PARTS.length - 1) { showEnd(); return; }
    g.start(to, { continuing: by === 1 && g.PARTS[to].from === (w && w.room) });
  };
  $.nextBtn.addEventListener('click', async () => { await closeImages(); stepRoom(1); });
  $.prevBtn.addEventListener('click', async () => { await closeImages(); stepRoom(-1); });
  window.addEventListener('walk-drag', () => {
    if (screen !== 'room') return;
    const g = G();
    if (g && g.running && !g.paused) {
      g.pause();
      remember();
      pausedTip( { kind: 'paused', ms: 4000, target: $.midRoom });
    }
    if (capKind === 'hint' && !capTarget) clearCaption('hint');
    paintMid();
  });

  /* The bottom bar draws small while the visitor looks around a room, and comes back once they are still (2026-12-23, owner:
     "when the user is looking around make the hotbar smaller return it when they are idle"). A finger or button still held
     down is still looking; a mouse that goes to the bar brings it back at once; a press on it never moves it. */
  const LOOK_IDLE = 400; /* 1100 until 2026-12-24, owner: "make the hot bar go back faster" */
  let lookTimer = 0;
  const lookEnd = () => { clearTimeout(lookTimer); root.classList.remove('wx-looking'); };
  const lookWait = () => {
    clearTimeout(lookTimer);
    lookTimer = setTimeout(() => { if (screen === 'room' && (pinch || document.querySelector('.dragging'))) lookWait(); else lookEnd(); }, LOOK_IDLE);
  };
  const isLooking = () => root.classList.contains('wx-looking');
  window.addEventListener('walk-drag', () => {
    if (screen !== 'room') return;
    root.classList.add('wx-looking');
    lookWait();
  });
  ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, () => { if (isLooking()) lookWait(); }, true));
  $.barRoom.addEventListener('pointerdown', () => clearTimeout(lookTimer));
  $.barRoom.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse' && !event.buttons) lookEnd(); });
  $.barRoom.addEventListener('focusin', () => { if (usingKeys) lookEnd(); });

  /* The floor list from the floor's name (board 7). */
  let menuOpen = false;
  const openMenu = () => {
    menuOpen = true;
    const level = currentLevel();
    $.menu.innerHTML = '';
    [0, 1, 2].forEach((lv) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: floorShort(lv) });
      b.setAttribute('role', 'menuitem');
      b.setAttribute('aria-current', String(lv === level));
      b.addEventListener('click', () => { closeMenu(); openPlanFromRoom(lv); });
      $.menu.append(b);
    });
    $.menu.hidden = false;
    $.floorBtn.setAttribute('aria-expanded', 'true');
    const current = $.menu.querySelector('[aria-current="true"]') || $.menu.firstChild;
    if (current) current.focus({ preventScroll: true });
  };
  const closeMenu = (focusBack = false) => {
    if (!menuOpen) return;
    menuOpen = false;
    $.menu.hidden = true;
    $.floorBtn.setAttribute('aria-expanded', 'false');
    if (focusBack) $.floorBtn.focus({ preventScroll: true });
  };
  $.floorBtn.addEventListener('click', (event) => { event.stopPropagation(); if (menuOpen) closeMenu(); else openMenu(); });
  $.menu.addEventListener('keydown', (event) => {
    const items = [...$.menu.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { items[(i + 1) % items.length].focus(); event.preventDefault(); }
    if (event.key === 'ArrowUp') { items[(i - 1 + items.length) % items.length].focus(); event.preventDefault(); }
  });
  document.addEventListener('pointerdown', (event) => { if (menuOpen && !$.menu.contains(event.target) && !$.floorBtn.contains(event.target)) closeMenu(); }, true);

  /* ---------- Details of the place (board 10: a side card on a computer, a closable card from the bottom on a phone) ---------- */
  let detailsOpen = false;
  let detailsResume = false;
  let detailsEl = null;
  /* The grey handle on top of a sheet works (owner 12-23: "is this slidable, if not make it so"): the sheet follows the
     finger down, from the handle or from anywhere on it while it is not scrolled; let go far enough or fast enough and it
     closes, else it goes back up. A mouse can pull the handle. Sheets without a handle (large screens) stay put. */
  const slideToClose = (el, close, scrim = null) => {
    let from = null;
    let pulling = false;
    let closing = false;
    let last = null;
    const hasHandle = () => getComputedStyle(el, '::before').display !== 'none';
    const place = (y, ms) => {
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none';
      el.style.transform = y ? `translateY(${y}px)` : '';
      if (scrim) { scrim.style.transition = ms ? `opacity ${ms}ms ease` : 'none'; scrim.style.opacity = String(1 - Math.min(1, y / el.offsetHeight)); }
    };
    const begin = (x, y, at) => { from = closing || el.scrollTop > 0 || !hasHandle() ? null : { x, y }; pulling = false; last = { y, at, speed: 0 }; };
    const move = (x, y, at) => {
      if (!from) return false;
      const dy = y - from.y;
      if (!pulling) {
        if (Math.hypot(dy, x - from.x) < 4) return false;
        if (dy < Math.abs(x - from.x)) { from = null; return false; }
        pulling = true;
        el.style.animation = 'none';
        if (scrim) scrim.style.animation = 'none';
      }
      if (at > last.at) last = { y, at, speed: (y - last.y) / (at - last.at) };
      place(Math.max(0, dy), 0);
      return true;
    };
    const end = (y, cancelled, at = 0) => {
      if (!from || !pulling) { from = null; return; }
      const dy = y - from.y;
      from = null;
      pulling = false;
      const fast = at - last.at < 80 && last.speed > 0.5 && dy > 24;
      if (cancelled || !(fast || dy > Math.min(130, el.offsetHeight * 0.3))) { place(0, 240); return; }
      closing = true;
      place(el.offsetHeight + 40, 220);
      setTimeout(() => { if (el.isConnected) close(); }, 200);
    };
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp); else end(0, true); }, { passive: true });
    el.addEventListener('touchmove', (e) => { if ((move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) || (!from && el.scrollHeight <= el.clientHeight)) && e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', (e) => end(e.changedTouches[0].clientY, false, e.timeStamp));
    el.addEventListener('touchcancel', () => end(0, true));
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.clientY - el.getBoundingClientRect().top > 32) return;
      begin(e.clientX, e.clientY, e.timeStamp);
      if (!from) return;
      e.preventDefault();
      const drag = (m) => move(m.clientX, m.clientY, m.timeStamp);
      const up = (m) => { removeEventListener('pointermove', drag); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); end(m.clientY, m.type === 'pointercancel', m.timeStamp); };
      addEventListener('pointermove', drag);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });
  };
  const roomFacts = (key) => {
    const h = H();
    const level = h.levelOfStop(key);
    const f = h.plans.floors.find((item) => item.level === level);
    const planRoom = f && f.rooms.find((r) => r.stop === key);
    const site = window.SITE || (typeof SITE !== 'undefined' ? SITE : null);
    const floor = site && site.floors && site.floors[level];
    const spaces = floor ? [...(floor.rooms || []), ...(floor.spaces || [])] : [];
    const space = planRoom ? spaces.find((s) => s.name === planRoom.name) : null;
    return { level, space };
  };
  const fmt = (v) => num((Math.round(v * 10) / 10).toString());
  const desk = () => !touch && matchMedia('(hover: hover) and (pointer: fine)').matches && innerWidth >= 1000 && innerHeight >= 520;
  const fillDetails = () => {
    if (!detailsEl) return;
    const w = W();
    const key = w && w.room;
    const { level, space } = roomFacts(key);
    const tr = (text) => (ar() && window.siteLanguage ? window.siteLanguage.tr(text) : text);
    let dims = '';
    if (space && space.rect && !space.noSize) {
      const a = Math.abs(space.rect[2] - space.rect[0]);
      const b = Math.abs(space.rect[3] - space.rect[1]);
      const big = Math.max(a, b);
      const small = Math.min(a, b);
      dims = `<div class="wx-dims"><div><span>${t('dims')}</span><b>${t('metres', fmt(small), fmt(big))}</b></div><div><span>${t('area')}</span><b>${t('about', num(Math.round(a * b * 2) / 2))}</b></div></div><div class="wx-rule"></div>`;
    }
    /* A computer (2026-12-17, owner: "the infographic on the desktop ... suits a phone"): a panel docked at the side, the
       room's facts as tiles (size, area, floor, walls), its note, and the actions side by side. */
    if (desk()) {
      let tiles = '';
      if (space && space.rect && !space.noSize) {
        const a = Math.abs(space.rect[2] - space.rect[0]);
        const b = Math.abs(space.rect[3] - space.rect[1]);
        tiles += `<div class="wx-tile"><span>${t('dims')}</span><b>${t('metres', fmt(Math.min(a, b)), fmt(Math.max(a, b)))}</b></div><div class="wx-tile"><span>${t('area')}</span><b>${t('about', num(Math.round(a * b * 2) / 2))}</b></div>`;
      }
      if (space && typeof space.floor === 'string') tiles += `<div class="wx-tile"><span>${t('floorMat')}</span><b>${tr(space.floor)}</b></div>`;
      if (space && typeof space.walls === 'string') tiles += `<div class="wx-tile"><span>${t('wallMat')}</span><b>${tr(space.walls)}</b></div>`;
      const about = space && space.note ? num(tr(space.note)) : '';
      detailsEl.classList.add('is-desk');
      detailsEl.innerHTML = `
        <div class="wx-details-head"><span class="wx-details-floor">${floorTitle(level || 0)}</span><button class="wx-close" type="button" data-x="close" aria-label="${t('close')}">${ICON.close}</button></div>
        <h2 id="wx-details-title">${roomName(key)}</h2>
        ${tiles ? `<div class="wx-tiles">${tiles}</div>` : ''}
        ${about ? `<h3>${t('aboutRoom')}</h3><p class="wx-details-text">${about}</p>` : ''}
        <div class="wx-details-acts"><button class="wx-main" type="button" data-x="locate">${t('locate', roomName(key))}</button><button class="wx-second" type="button" data-x="visit">${t('visitBtn')}</button></div>
        <div class="wx-details-lang"><span class="wx-details-brand">${t('brand')} A28</span><button class="wx-text" type="button" data-x="lang" lang="${ar() ? 'en' : 'ar'}">${t('lang')}</button></div>`;
      detailsEl.querySelector('[data-x="visit"]').addEventListener('click', () => { closeDetails(false); showVisit(); });
      detailsEl.querySelector('[data-x="close"]').addEventListener('click', () => closeDetails(true));
      detailsEl.querySelector('[data-x="locate"]').addEventListener('click', () => { closeDetails(false); openPlanFromRoom(); });
      detailsEl.querySelector('[data-x="lang"]').addEventListener('click', () => { switchLanguage(); const btn = detailsEl && detailsEl.querySelector('[data-x="lang"]'); if (btn) btn.focus(); });
      return;
    }
    detailsEl.classList.remove('is-desk');
    const finishes = space ? [space.floor, space.walls].filter((v) => typeof v === 'string').map(tr) : [];
    const note = space && space.note ? tr(space.note) : '';
    const text = num([finishes.join(ar() ? '، ' : ', '), note].filter(Boolean).join('. '));
    detailsEl.innerHTML = `
      <div class="wx-details-head"><span class="wx-details-brand">${t('brand')} A28</span><button class="wx-close" type="button" data-x="close" aria-label="${t('close')}">${ICON.close}</button></div>
      <h2 id="wx-details-title">${roomName(key)}</h2>
      <p class="wx-details-floor">${floorTitle(level || 0)}</p>
      <div class="wx-rule"></div>
      ${dims}
      ${text ? `<h3>${t('finishes')}</h3><p class="wx-details-text">${text}</p>` : ''}
      <button class="wx-main" type="button" data-x="locate">${t('locate', roomName(key))}</button>
      <div class="wx-details-lang"><button class="wx-text" type="button" data-x="visit">${t('visitBtn')}</button><button class="wx-text" type="button" data-x="lang" lang="${ar() ? 'en' : 'ar'}">${t('lang')}</button></div>`;
    detailsEl.querySelector('[data-x="visit"]').addEventListener('click', () => { closeDetails(false); showVisit(); });
    detailsEl.querySelector('[data-x="close"]').addEventListener('click', () => closeDetails(true));
    detailsEl.querySelector('[data-x="locate"]').addEventListener('click', () => { closeDetails(false); openPlanFromRoom(); });
    detailsEl.querySelector('[data-x="lang"]').addEventListener('click', () => { switchLanguage(); const b = detailsEl && detailsEl.querySelector('[data-x="lang"]'); if (b) b.focus(); });
  };
  const openDetails = () => {
    if (screen !== 'room' || detailsOpen) return;
    closeMenu();
    const g = G();
    detailsResume = !!(g && g.running && !g.paused);
    if (detailsResume) g.pause();
    detailsOpen = true;
    root.classList.add('wx-details-open');
    detailsEl = Object.assign(document.createElement('section'), { className: 'wx-details' });
    detailsEl.setAttribute('role', 'dialog');
    detailsEl.setAttribute('aria-labelledby', 'wx-details-title');
    $.layer.append(detailsEl);
    slideToClose(detailsEl, () => closeDetails(true));
    fillDetails();
    detailsEl.querySelector('[data-x="close"]').focus({ preventScroll: true });
    paintMid();
  };
  const closeDetails = (focusBack = true) => {
    if (!detailsOpen) return;
    detailsOpen = false;
    root.classList.remove('wx-details-open');
    if (detailsEl) detailsEl.remove();
    detailsEl = null;
    const g = G();
    if (detailsResume && g && g.running && g.paused && screen === 'room') g.resume();
    detailsResume = false;
    if (focusBack) $.infoBtn.focus({ preventScroll: true });
    paintMid();
  };
  $.infoBtn.addEventListener('click', () => (detailsOpen ? closeDetails(true) : openDetails()));
  $.sizeChip.addEventListener('click', () => (detailsOpen ? closeDetails(true) : openDetails()));

  /* ---------- The room's images (2026-12-22, owner): the bar's الصور button opens them over a blurred view of the room; a
     swipe or a small picture changes the image; the cross or the button goes back to the same view. The button shows only
     in rooms with new renders: the pictures marked "new": true in tour.json (rooms.<stop>.pictures). ---------- */
  let imagesOpen = false;
  let imagesResume = false;
  let imagesRoom = null;
  let imageAt = 0;
  const imagesOf = (key) => {
    const h = H();
    const stop = key && h && h.tour && h.tour.rooms[key];
    return ((stop && stop.pictures) || []).filter((p) => p && p.file && p.new);
  };
  const paintImagesButton = (key) => {
    /* A room without new renders keeps the button, greyed out, so the bar's other buttons never move (visitor test,
       2026-12-23: Next slid aside upstairs and Pause was pressed instead). */
    $.imagesBtn.disabled = !imagesOf(key).length;
    if (imagesOpen && key !== imagesRoom) closeImages({ resume: false });
  };
  const paintImageAt = () => {
    const thumbs = [...$.imagesThumbs.children];
    $.imagesCount.textContent = t('imageAt', imageAt + 1, thumbs.length);
    thumbs.forEach((b, i) => { b.classList.toggle('is-on', i === imageAt); b.setAttribute('aria-current', String(i === imageAt)); });
    const b = thumbs[imageAt];
    const strip = $.imagesThumbs;
    if (b) strip.scrollBy({ left: b.getBoundingClientRect().left + b.offsetWidth / 2 - strip.getBoundingClientRect().left - strip.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
  };
  /* a right-to-left page scrolls to negative places */
  const goImage = (i, behavior = reduce ? 'instant' : 'smooth') => {
    if ($.imagesTrack.children[i]) $.imagesTrack.scrollTo({ left: (html.dir === 'rtl' ? -1 : 1) * i * $.imagesTrack.clientWidth, behavior });
  };
  $.imagesTrack.addEventListener('scroll', () => {
    if (!imagesOpen) return;
    const i = Math.round(Math.abs($.imagesTrack.scrollLeft) / Math.max(1, $.imagesTrack.clientWidth));
    if (i !== imageAt && $.imagesTrack.children[i]) { imageAt = i; paintImageAt(); }
  }, { passive: true });
  /* the screen turned or resized: the same image stays */
  window.addEventListener('resize', () => {
    if (!imagesOpen) return;
    const i = imageAt;
    requestAnimationFrame(() => goImage(i, 'instant'));
  });
  const openImages = () => {
    const key = shownRoom();
    const list = imagesOf(key);
    const g = G();
    const w = W();
    if (screen !== 'room' || imagesOpen || !list.length) return;
    /* on a walk of the visitor's own there is no room to show yet */
    if (w && w.busy && !(g && g.running)) return;
    closeMenu();
    closeDetails(false);
    imagesResume = !!(g && g.running && (!g.paused || g.resuming));
    if (imagesResume) g.pause();
    imagesOpen = true;
    imagesRoom = key;
    imageAt = 0;
    $.imagesTitle.textContent = roomName(key);
    $.imagesTrack.replaceChildren(...list.map((p, i) => {
      const slide = Object.assign(document.createElement('div'), { className: 'wx-images-slide' });
      const img = Object.assign(document.createElement('img'), { alt: `${t('imagesOf', roomName(key))}, ${t('imageAt', i + 1, list.length)}`, draggable: false });
      img.addEventListener('load', () => img.style.setProperty('--shape', img.naturalWidth / img.naturalHeight));
      SiteNet.show(img, p.file, false);
      slide.append(img);
      return slide;
    }));
    $.imagesThumbs.replaceChildren(...list.map((p, i) => {
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      b.setAttribute('aria-label', t('imageAt', i + 1, list.length));
      b.append(Object.assign(document.createElement('img'), { src: SiteNet.picture(p.file), alt: '', draggable: false }));
      b.addEventListener('click', () => goImage(i));
      return b;
    }));
    [...$.imagesTrack.querySelectorAll('img')].forEach(SiteNet.sharpen);
    $.images.hidden = false;
    $.imagesTrack.scrollLeft = 0;
    root.classList.add('wx-images-open');
    $.imagesBtn.setAttribute('aria-expanded', 'true');
    paintImageAt();
    paintMid();
    if (usingKeys) $.imagesClose.focus({ preventScroll: true });
  };
  const closeImages = ({ resume = true } = {}) => {
    if (!imagesOpen) return null;
    imagesOpen = false;
    imagesRoom = null;
    root.classList.remove('wx-images-open');
    $.images.hidden = true;
    $.imagesTrack.replaceChildren();
    $.imagesThumbs.replaceChildren();
    $.imagesBtn.setAttribute('aria-expanded', 'false');
    if (usingKeys) $.imagesBtn.focus({ preventScroll: true });
    const g = G();
    const carriesOn = resume && imagesResume && g && g.running && g.paused && screen === 'room';
    imagesResume = false;
    const done = carriesOn ? g.resume() : null;
    paintMid();
    return done;
  };
  $.imagesBtn.addEventListener('click', () => (imagesOpen ? closeImages() : openImages()));
  $.imagesClose.addEventListener('click', () => closeImages());
  /* A click beside the image closes them too (2026-12-22, owner); not one between the small pictures, a near miss. */
  $.images.addEventListener('click', (event) => { if (!event.target.closest('img, button, h2, .wx-images-thumbs')) closeImages(); });

  /* ---------- Sheets: the end, the visit request, the welcome back (board 9) ---------- */
  let sheet = null;
  /* While a sheet is open everything behind it is out of the keyboard's and screen readers' reach, except the "could not
     load" box, which shows over the sheet. */
  const holdBehind = (on) => {
    [...document.body.children, ...root.children].forEach((node) => {
      if (![root, $.layer, $.trouble].includes(node)) node.inert = on;
    });
  };
  const openSheet = (build, { scrim = true } = {}) => {
    const opener = sheet ? sheet.opener : document.activeElement;
    closeSheet();
    const wrap = document.createElement('div');
    if (scrim) { const s = Object.assign(document.createElement('div'), { className: 'wx-scrim' }); wrap.append(s); }
    const el = Object.assign(document.createElement('section'), { className: 'wx-sheet' });
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    wrap.append(el);
    $.layer.append(wrap);
    const mine = { wrap, el, opener, paint: () => build(el) };
    sheet = mine;
    holdBehind(true);
    build(el);
    slideToClose(el, () => { if (sheet === mine) (mine.leave || closeSheet)(); }, wrap.querySelector('.wx-scrim'));
    /* Keyboard users land on the first control; others on the sheet itself (no ring, no phone keyboard popping up). */
    const first = usingKeys ? el.querySelector('input, .wx-main') : null;
    if (!first) { el.tabIndex = -1; el.style.outline = 'none'; }
    setTimeout(() => (first || el).focus({ preventScroll: true }), 60);
    return sheet;
  };
  const closeSheet = () => { if (!sheet) return; sheet.wrap.remove(); sheet = null; holdBehind(false); };
  const showEnd = () => {
    const g = G();
    if (g && g.running) g.pause();
    tourEnded = true;
    store.set('wareef-last', { ...(snapshot() || {}), ended: true, at: Date.now() });
    openSheet((el) => {
      el.setAttribute('aria-labelledby', 'wx-end-title');
      el.innerHTML = `<h2 id="wx-end-title">${t('endTitle')}</h2><p>${t('endFacts')}</p>
        <button class="wx-main" type="button" data-x="visit">${t('visitBtn')}</button>
        <button class="wx-text" type="button" data-x="plan">${t('backToPlan')}</button>`;
      el.querySelector('[data-x="visit"]').addEventListener('click', () => showVisit({ fromEnd: true }));
      el.querySelector('[data-x="plan"]').addEventListener('click', () => { closeSheet(); openPlanFromRoom(); });
    });
  };
  /* Visit requests (owner 12-22: "make the book visit functional"): name, mobile number and when to visit, all needed, one
     request every ten seconds, sent on to the owner's inbox by Web3Forms (the site has no server of its own; FormSubmit was
     tried first and did not answer). VISIT_KEY is made to be public; the owner's address is not in the page. */
  const VISIT_KEY = '9ef09ade-b918-4102-b6b1-bb92e147551d';
  const VISIT_EVERY_MS = 10000;
  const VISIT_WHEN = [['day', 'whenDay', 'Within a day'], ['week', 'whenWeek', 'Within a week'], ['two-weeks', 'whenTwoWeeks', 'Within two weeks'], ['month', 'whenMonth', 'Within a month']];
  let visitAt = 0;
  let visitDraft = null; /* what was typed, kept while the page is open, so a form slid away by accident loses nothing */
  const visitWait = () => clamp(VISIT_EVERY_MS - (Date.now() - (visitAt || Number(store.get('wareef-visit-at')) || 0)), 0, VISIT_EVERY_MS);
  const plainDigits = (text) => text.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
  const sendVisit = async (state) => {
    if (state.honey) return true; // a robot filled the hidden box: nothing is sent
    const site = window.SITE || (typeof SITE !== 'undefined' ? SITE : null);
    const when = VISIT_WHEN.find(([key]) => key === state.when)[2];
    const response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: VISIT_KEY, subject: `Visit request: ${state.name}, ${when.toLowerCase()}`, from_name: 'Wareef website', Name: state.name, Phone: state.phone, WhatsApp: state.whatsapp || 'Not given', 'Wants to visit': when, Home: site && site.name ? site.name : 'Wareef A28', Language: ar() ? 'Arabic' : 'English' }),
    });
    const answer = await response.json().catch(() => null);
    return response.ok && !!answer && String(answer.success) === 'true';
  };
  const hasContact = () => !!(CONTACT.whatsapp || CONTACT.phone);
  const callLink = () => (CONTACT.phone ? `<a class="wx-main" style="text-decoration:none;background:#dce6e9;color:#1c2a31 !important" href="tel:${CONTACT.phone}">${t('call')}</a>` : '');
  /* PLACEHOLDER (owner 12-23: "make the whats app a place holder for now"): with no number in CONTACT.whatsapp the button
     only says it is coming; fill the number in (digits with the country code, no +) and it opens the chat. */
  const whatsappButton = () => (CONTACT.whatsapp
    ? `<a class="wx-second wx-wa" data-x="wa" href="https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(`${t('visitTitle')} – ${t('brand')} A28`)}" target="_blank" rel="noopener">${ICON.whatsapp}<span>${t('whatsappUs')}</span></a>`
    : `<button class="wx-second wx-wa" type="button" data-x="wa">${ICON.whatsapp}<span aria-live="polite">${t('whatsappUs')}</span></button>`);
  const whatsappSoon = (button) => {
    if (CONTACT.whatsapp) return;
    let timer = 0;
    button.addEventListener('click', () => {
      const label = button.querySelector('span');
      label.textContent = t('whatsappSoon');
      clearTimeout(timer);
      timer = setTimeout(() => { label.textContent = t('whatsappUs'); }, 2500);
    });
  };
  /* Opened from any screen (owner 12-23: "make a contact us or book a visit button clear on the ui and add a whatsapp
     field"): the guide waits, and closing the form goes back to where the visitor was, the guide going on if it was. */
  const showVisit = ({ fromEnd = false } = {}) => {
    const g = G();
    const goOn = !fromEnd && !!(g && g.running && (!g.paused || g.resuming));
    if (goOn) g.pause();
    const leave = () => {
      const opener = sheet && sheet.opener;
      closeSheet();
      if (fromEnd) { showEnd(); return; }
      if (usingKeys) { if (visible(opener)) opener.focus({ preventScroll: true }); else keepFocus(); }
      if (goOn && g.running && g.paused) g.resume();
      paintMid();
      paintPlanBar();
    };
    const state = { name: '', phone: '', whatsapp: '', when: '', ...visitDraft, honey: '', status: '', error: '' };
    let mine = null;
    mine = openSheet((el) => {
      el.setAttribute('aria-labelledby', 'wx-visit-title');
      if (state.status === 'sent') {
        el.innerHTML = `<h2 id="wx-visit-title">${t('visitTitle')}</h2><p class="wx-msg is-good" role="status">${t('sent')}</p>
          <button class="wx-main" type="button" data-x="done">${t('done')}</button>`;
        el.querySelector('[data-x="done"]').addEventListener('click', leave);
        return;
      }
      el.innerHTML = `<h2 id="wx-visit-title">${t('visitTitle')}</h2><p>${t('visitSub')}</p>
        <form data-x="form" novalidate style="display:flex;flex-direction:column;gap:12px">
          <label class="wx-field">${t('name')}<input name="name" autocomplete="name" required maxlength="80" value=""></label>
          <div class="wx-numbers">
          <label class="wx-field">${t('phone')}<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="20" dir="ltr" value=""></label>
          <label class="wx-field"><span>${t('whatsappNumber')} <small>${t('optional')}</small></span><input name="whatsapp" type="tel" inputmode="tel" autocomplete="off" maxlength="20" dir="ltr" value=""></label>
          </div>
          <fieldset class="wx-field wx-when" aria-describedby="wx-visit-msg"><legend>${t('visitWhen')}</legend>
            <div class="wx-when-row">${VISIT_WHEN.map(([key, label]) => `<label><input type="radio" name="when" value="${key}" required><span>${t(label)}</span></label>`).join('')}</div>
          </fieldset>
          <input name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" class="wx-trap">
          <p id="wx-visit-msg" class="wx-msg${state.status === 'failed' || state.error ? ' is-bad' : ''}" data-x="msg" role="status" aria-live="polite" tabindex="-1">${state.error || (state.status === 'failed' ? (hasContact() ? t('failedContact') : t('failed')) : '')}</p>
          ${state.status === 'failed' ? callLink() : ''}
          <button class="wx-main" type="submit" data-x="send">${state.status === 'failed' ? t('retry') : t('send')}</button>
          ${whatsappButton()}
          <button class="wx-text" type="button" data-x="cancel">${t('cancel')}</button>
        </form>`;
      whatsappSoon(el.querySelector('[data-x="wa"]'));
      const form = el.querySelector('[data-x="form"]');
      form.elements.name.value = state.name;
      form.elements.phone.value = state.phone;
      form.elements.whatsapp.value = state.whatsapp;
      form.elements.when.value = state.when;
      const sendBtn = el.querySelector('[data-x="send"]');
      const sendText = sendBtn.textContent;
      const countDown = () => {
        if (!sendBtn.isConnected || sending) return;
        const left = Math.ceil(visitWait() / 1000);
        sendBtn.disabled = left > 0;
        sendBtn.textContent = left > 0 ? t('sendIn', num(left)) : sendText;
        if (left > 0) setTimeout(countDown, 250);
      };
      let sending = false;
      countDown();
      form.addEventListener('input', (event) => {
        /* English digits as they are typed or filled in, on an Arabic keyboard too (owner 12-23: "force english numbers") */
        const box = event.target;
        if (box.type === 'tel' && plainDigits(box.value) !== box.value) {
          const at = box.selectionStart;
          box.value = plainDigits(box.value);
          if (at != null) box.setSelectionRange(at, at);
        }
        visitDraft = { name: form.elements.name.value, phone: form.elements.phone.value, whatsapp: form.elements.whatsapp.value, when: form.elements.when.value };
      });
      form.addEventListener('change', () => { form.querySelector('.wx-when').removeAttribute('data-bad'); });
      if (state.status === 'failed') setTimeout(() => { const m = el.querySelector('[data-x="msg"]'); if (m) m.focus({ preventScroll: true }); }, 80);
      el.querySelector('[data-x="cancel"]').addEventListener('click', leave);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (sending || visitWait() > 0) return;
        state.name = form.elements.name.value.trim();
        state.phone = plainDigits(form.elements.phone.value.trim());
        state.whatsapp = plainDigits(form.elements.whatsapp.value.trim());
        state.when = form.elements.when.value;
        state.honey = form.elements.website.value;
        const isNumber = (text) => { const digits = text.replace(/\D/g, ''); return digits.length >= 8 && digits.length <= 15 && /^[+\d\s().-]+$/.test(text); };
        const phoneOk = isNumber(state.phone);
        const whatsappOk = !state.whatsapp || isNumber(state.whatsapp);
        form.elements.name.setAttribute('aria-invalid', String(!state.name));
        form.elements.phone.setAttribute('aria-invalid', String(!phoneOk));
        form.elements.whatsapp.setAttribute('aria-invalid', String(!whatsappOk));
        form.querySelector('.wx-when').toggleAttribute('data-bad', !state.when);
        const msg = el.querySelector('[data-x="msg"]');
        const wrong = (text, field) => { msg.textContent = text; msg.className = 'wx-msg is-bad'; field.focus(); };
        if (!state.name) { wrong(t('needName'), form.elements.name); return; }
        if (!phoneOk) { wrong(t('needPhone'), form.elements.phone); return; }
        if (!whatsappOk) { wrong(t('needWhatsapp'), form.elements.whatsapp); return; }
        if (!state.when) { wrong(t('needWhen'), form.elements.when[0]); return; }
        sending = true;
        visitAt = Date.now();
        store.set('wareef-visit-at', visitAt);
        sendBtn.disabled = true;
        sendBtn.textContent = t('sending');
        msg.textContent = '';
        let ok = false;
        try { ok = await sendVisit(state); } catch (error) { ok = false; }
        state.status = ok ? 'sent' : 'failed';
        if (ok) visitDraft = null;
        if (sheet === mine) {
          sheet.paint();
          if (ok) { el.tabIndex = -1; el.style.outline = 'none'; el.focus({ preventScroll: true }); }
        }
      });
    });
    mine.leave = leave;
  };
  [$.bookRest, $.bookPlan, $.bookRoom].forEach((b) => b.addEventListener('click', () => { closeMenu(); closeDetails(false); showVisit(); }));
  const welcomeBack = (last) => {
    openSheet((el) => {
      el.setAttribute('aria-labelledby', 'wx-welcome-title');
      el.innerHTML = `<h2 id="wx-welcome-title">${t('welcome')}</h2>
        <button class="wx-main" type="button" data-x="go">${t('continueFrom', roomName(last.stop))}</button>
        <button class="wx-text" type="button" data-x="start">${t('fromStart')}</button>`;
      el.querySelector('[data-x="go"]').addEventListener('click', () => { closeSheet(); resumeVisit(last); });
      el.querySelector('[data-x="start"]').addEventListener('click', () => { closeSheet(); store.drop('wareef-last'); });
    }, { scrim: false });
  };
  const resumeVisit = async (last) => {
    const h = H();
    const g = G();
    unlockAll();
    applyMute();
    setScreen('rise');
    $.riseTitle.textContent = floorTitle(last.level || 0);
    firstRoomShown = true;
    dragHinted = true;
    await h.opening.skip();
    await h.enterTour(last.stop, last.view);
    enterRoomScreen();
    if (g) {
      const index = last.part >= 0 ? last.part : g.partOfStop(last.stop);
      if (index >= 0) g.start(index, { fromStep: last.step || 0, keepView: true });
    }
  };
  const closeAll = () => { closeMenu(); closeDetails(false); closeImages({ resume: false }); closeSheet(); };

  /* ---------- Following the films: the screen matches where the camera is ---------- */
  let lastMode = '';
  let busySince = 0;
  const tick = () => {
    requestAnimationFrame(tick);
    const h = H();
    if (!h) return;
    const mode = h.mode;
    const inside = ['rise', 'plan', 'room'].includes(screen);
    /* Into a floor (owner 12-20): the rest view's buttons go as the film starts, and the plan screen (grey ground, tabs,
       card, buttons) comes in under the film's second half, so the film lands in a card that is already there instead
       of everything appearing at once after it. */
    const fl = window.SiteFlight;
    if (screen === 'rest' && (mode === 'moving' || (h.busy && fl && fl.toPlan))) root.classList.add('wx-going');
    /* The plan screen's light ground is put behind the film as it starts, while the film still covers the whole screen, so
       the sides are never dark round a shrinking film (2026-12-22, owner: "the sides are brown/black then the ui is white"). */
    if ((screen === 'rest' || screen === 'rise') && fl && fl.toPlan && !html.classList.contains('wx-plan-on')) planGround(true);
    /* The tabs, card and buttons come in as the film settles, not in its fastest part, where building them made an iPhone
       miss frames (2026-12-22; it was 0.6). */
    const early = (screen === 'rest' || screen === 'rise') && !!fl && fl.toPlan && fl.t > 0.88;
    if (early && !root.classList.contains('wx-plan-early')) { root.classList.add('wx-plan-early'); planGround(true); }
    /* From the rest view into a floor (a floor clicked on the house, or a floor button): its plan, free. */
    if (screen === 'rest' && mode === 'floor' && !rising) {
      const lv = h.planLevel != null ? h.planLevel : 0;
      planCtx = { reason: 'free', level: lv, touched: true, back: null };
      freeFrom = false;
      /* the buttons below are written first, so the card's size is final before the plan eases into it (owner 12-17:
         "starts somewhere then clips to normal place") */
      renderFoot();
      const box = relayout(true);
      pv = makeView(lv, box);
      pv.mix = 0;
      applyPlan();
      setScreen('plan');
      tweenView({ mix: 1 }, reduce ? 0 : 950, easeInOut);
      paintTabs();
      renderFoot();
    }
    /* Back out to the house (wheel down, Esc, the floor menu): the rest view. */
    if (inside && !rising && mode === 'building' && !h.busy) { closeAll(); toRest(); }
    if (inside && !rising) {
      if (mode === 'show' && screen !== 'room') enterRoomScreen();
      else if (mode === 'floor' && screen !== 'plan') { setScreen('plan'); }
    }
    if (mode !== lastMode) { lastMode = mode; if (mode === 'floor') { paintTabs(); renderFoot(); } }
    /* progress */
    let p = 0;
    if (screen === 'room') { const g = G(); p = g && g.running ? g.floorProgress() : p; }
    /* written only when changed (PERFORMANCE PHASE 01: the same values were written every frame) */
    const width = `${(clamp(p, 0, 1) * 100).toFixed(2)}%`;
    if (width !== lastProg) { lastProg = width; $.progFill.style.width = width; }
    if (screen === 'plan') paintMarksIfChanged();
    else { if ($.marks.style.display !== 'none') $.marks.style.display = 'none'; if (!$.markLabel.hidden) $.markLabel.hidden = true; }
    if (capTarget && !$.caption.hidden) placeLine();
    if (screen === 'room') {
      const w = W();
      const key = shownRoom();
      const name = key ? roomName(key) : '';
      if ($.roomName.textContent !== name) paintRoom();
    }
    /* A scene that does not come (board 12): the last picture stays, with a way to try again or go to the plan. */
    const stuck = (h.busy || (W() && W().busy)) && ['room', 'plan', 'rise'].includes(screen);
    if (stuck) { if (!busySince) busySince = performance.now(); } else busySince = 0;
    const troubleOff = !(busySince && performance.now() - busySince > 25000);
    if ($.trouble.hidden !== troubleOff) { $.trouble.hidden = troubleOff; root.classList.toggle('wx-in-trouble', !troubleOff); }
  };
  let lastProg = '';
  /* The plan's marks and room names laid out only when something they depend on changes (PERFORMANCE PHASE 01: the
     names' overlap check measured ~10 boxes every frame on a still plan, ~74 layouts a second), and at least every
     half second in case of a change not listed here. */
  let marksSig = '';
  let marksAt = 0;
  const paintMarksIfChanged = () => {
    const h = H();
    const r = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
    const b = pv && pv.box;
    const sig = [h && h.mode, h && h.planLevel, pv && [r(pv.mix), r(pv.zoom), r(pv.panX), r(pv.panY), r(pv.rot)], b && [r(b.x), r(b.y), r(b.w), r(b.h)],
      cardBox && [r(cardBox.x), r(cardBox.y), r(cardBox.w), r(cardBox.h)], focusStop, planCtx && planCtx.reason, planCtx && planCtx.back && planCtx.back.stop,
      popItem && popItem.stop, innerWidth, innerHeight, document.documentElement.lang, $.foot.className, $.tabs && $.tabs.className].map((v) => JSON.stringify(v ?? null)).join('|');
    const now = performance.now();
    if (sig === marksSig && now - marksAt < 500) return;
    marksSig = sig;
    marksAt = now;
    paintMarks();
  };
  requestAnimationFrame(tick);
  window.addEventListener('resize', () => relayout());
  /* Safari's toolbar shows and hides as you scroll or tap (owner 12-19 "ui overlap"): lay the plan out again when the
     visible area changes, and once more after the toolbar's slide has settled. */
  let vvTimer = 0;
  const onViewport = () => { relayout(); clearTimeout(vvTimer); vvTimer = setTimeout(() => relayout(), 380); };
  if (window.visualViewport) visualViewport.addEventListener('resize', onViewport);
  addEventListener('orientationchange', onViewport);
  window.addEventListener('orientationchange', () => setTimeout(() => relayout(), 300));

  /* ---------- Keys (board 10): Space pauses, Esc closes or goes back, the arrows step through the rooms ---------- */
  const back = () => {
    if (menuOpen) { closeMenu(true); return true; }
    if (detailsOpen) { closeDetails(true); return true; }
    if (imagesOpen) { closeImages(); return true; }
    if (sheet) { (sheet.leave || closeSheet)(); return true; }
    if (screen === 'plan' && planCtx.back) { returnBack(); return true; }
    /* Out of a floor's plan to the house at the rest view. */
    if (screen === 'plan' && !rising) { const h = H(); if (h && !h.busy && h.mode === 'floor') { const g = G(); if (g && g.running) g.stop(); h.exitFloor(); return true; } }
    return false;
  };
  window.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const typing = event.target && event.target.closest && event.target.closest('input, textarea, select');
    if (event.key === 'Escape') { if (back()) event.preventDefault(); return; }
    if (typing || sheet) return;
    if (event.key === ' ' || event.code === 'Space') {
      const onButton = event.target && event.target.closest && event.target.closest('button');
      if (onButton && onButton !== $.midRoom) return;
      if (screen === 'room' && !detailsOpen) { toggleRoom(); event.preventDefault(); }
      return;
    }
    if (screen === 'room' && !detailsOpen && !menuOpen && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const forward = (event.key === 'ArrowLeft') === ar();
      if (imagesOpen) { goImage(imageAt + (forward ? 1 : -1)); event.preventDefault(); return; }
      stepRoom(forward ? 1 : -1);
      event.preventDefault();
    }
  });

  /* The mouse wheel steps in and out, everywhere (owner, 2026-12-17: "bring back the scroll in and out functions"; wheel
     up = in, down = out): on the plan, up goes into the room pointed at (or starts the floor), down goes back to the room
     the visitor came from; in a room, down opens this floor's plan.  A trackpad's pinch does the same (no plan zoom by wheel or pinch since 12-17). */
  let wheelSum = 0;
  let wheelUntil = 0;
  let pinchSum = 0;
  /* Pinch to leave the plan (2026-12-17, owner: "make sure the second pinch is at maximum zoom out and that it is a big
     one; give an indication that if I keep pinching it will leave the house, just like Instagram when I refresh chats;
     use the first bit of the animation out of the house"): with the plan at its smallest, pinching closed draws the way-out
     film's first moments along with the fingers; a big pinch (PULL) leaves, letting go before that springs back. */
  /* 12-18 owner ("the pull out by scroll or pinching isn't good: first, it should work only when the zoom is completely
     out; then it should make you feel that a big pinch/scroll will take you out; if it's small it doesn't complete"): a
     longer pull (PULL), the film follows with growing resistance, a gesture that began zoomed in never pulls, and the
     wheel pulls the same way as the pinch. */
  /* 12-19 owner ("it looks like a glitch, not something intentional; add a vibration and/or a sound", with a video of
     Instagram's pull-to-turn-on): the plan gives a little under the pull, a ring fills with "keep going to leave the
     house"; once full it turns yellow, the phone ticks (vibration + tap sound) and reads "let go to leave"; letting go
     then leaves the floor the normal way, letting go early springs back. The wheel and the trackpad "let go" when they
     stop for a moment. */
  /* 12-23 owner ("make a threshold for zooming out of the rooms just like the one in the floor plan; add to both vibration
     and sound"): a room is left for its plan by the same pull, ring and "let go", and both give a tap that can be heard and,
     where the phone allows it, felt. pullOn is the screen the pull began on. */
  const PULL = 120;
  let pullOn = null;
  /* iPhones have no navigator.vibrate; flipping a hidden switch taps there on iOS 17.4 to 26.4 (Apple closed it to scripts in
     26.5, where this does nothing). */
  const buzz = () => {
    try {
      if (navigator.vibrate) { navigator.vibrate(30); return; }
      if (!(window.SiteTouch && SiteTouch.touch) || !('switch' in HTMLInputElement.prototype)) return;
      const label = document.createElement('label');
      label.style.display = 'none';
      label.innerHTML = '<input type="checkbox" switch>';
      label.addEventListener('click', (event) => event.stopPropagation());
      document.head.append(label);
      label.click();
      label.remove();
    } catch (error) { /* not on this device */ }
  };
  let pull = 0;
  let pullTimer = 0;
  let pullAnim = 0;
  let pullArmed = false;
  const pullEl = document.createElement('div');
  pullEl.className = 'wx-pullout';
  pullEl.hidden = true;
  pullEl.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" class="wx-pull-track"/><circle cx="20" cy="20" r="16" class="wx-pull-fill" pathLength="100"/><path d="M14 20h12M20 14l-6 6 6 6" class="wx-pull-arrow"/></svg><span></span>';
  $.plan.append(pullEl);
  const paintPull = () => {
    const k = Math.min(1, pull / PULL);
    const inRoom = pullOn === 'room';
    if (pull <= 0.5) {
      pullEl.hidden = true;
      pullArmed = false;
      pullEl.classList.remove('is-armed');
      if (inRoom) { if (W()) W().pullBack(0); } else if (pv && pv.zoom < 1) { pv.zoom = 1; applyPlan(); }
      return;
    }
    if (pullEl.hidden) {
      pullEl.hidden = false;
      const home = inRoom ? root : $.plan;
      if (pullEl.parentNode !== home) home.append(pullEl);
      if (inRoom) {
        /* over the room's bottom bar, and over the guide's words when they show */
        const st = stageRect();
        pullEl.style.left = `${st.width / 2}px`;
        pullEl.style.top = `${$.bottom.getBoundingClientRect().top - st.top - 12}px`;
      }
    }
    if (!inRoom && cardBox) {
      const pb = (pv && pv.pad && pv.pad.b) || 0;
      pullEl.style.left = `${cardBox.x + cardBox.w / 2}px`;
      pullEl.style.top = `${cardBox.y + cardBox.h - pb - 16}px`;
    }
    pullEl.style.setProperty('--k', k.toFixed(3));
    const armed = k >= 1;
    if (armed !== pullArmed) {
      pullArmed = armed;
      pullEl.classList.toggle('is-armed', armed);
      if (armed) {
        buzz();
        if (window.Sound) Sound.play('pull');
      }
    }
    if (inRoom) {
      pullEl.querySelector('span').textContent = armed ? (ar() ? 'اترك لفتح المخطط' : 'Let go to open the floor plan') : (ar() ? 'واصل لفتح المخطط' : 'Keep going to open the floor plan');
      if (W()) W().pullBack(k);
      return;
    }
    pullEl.querySelector('span').textContent = armed ? (ar() ? 'اترك للخروج من المنزل' : 'Let go to leave the house') : (ar() ? 'واصل للخروج من المنزل' : 'Keep going to leave the house');
    /* the plan gives a little, more slowly the further it goes */
    if (pv) { pv.zoom = 1 - 0.06 * k * (2 - k); applyPlan(); }
  };
  const canPull = () => (screen === 'room' ? !acting && !imagesOpen && !detailsOpen && !menuOpen && !sheet : !!H() && !H().busy && H().mode === 'floor');
  const pullRelease = (leave = true) => {
    clearTimeout(pullTimer);
    cancelAnimationFrame(pullAnim);
    const h = H();
    /* the guide moved on to another screen during the pull */
    if (pullOn !== screen) { pull = 0; paintPull(); return; }
    if (leave && pullArmed && pullOn === 'room' && canPull()) {
      /* the room stays drawn back while it fades to the plan */
      pull = 0;
      pullArmed = false;
      pullEl.classList.remove('is-armed');
      pullEl.hidden = true;
      wheelUntil = performance.now() + 100000;
      unlockAll();
      openPlanFromRoom().finally(() => { if (W()) W().pullBack(0); });
      return;
    }
    if (leave && pullArmed && pullOn === 'plan' && h && !h.busy && h.mode === 'floor') {
      pull = 0;
      pullArmed = false;
      pullEl.classList.remove('is-armed');
      paintPull();
      const g = G();
      if (g && g.running) g.stop();
      planCtx.back = null;
      wheelUntil = performance.now() + 100000;
      unlockAll();
      if (window.Sound) Sound.play('leave');
      h.exitFloor();
      return;
    }
    const from = pull;
    const t0 = performance.now();
    const back = () => {
      const k = Math.min(1, (performance.now() - t0) / 240);
      pull = from * (1 - easeOut(k));
      paintPull();
      if (k < 1) pullAnim = requestAnimationFrame(back); else { pull = 0; paintPull(); }
    };
    pullAnim = requestAnimationFrame(back);
  };
  const pullSet = (v) => {
    if (!canPull()) return;
    cancelAnimationFrame(pullAnim);
    if (pullOn !== screen) { pull = 0; paintPull(); pullOn = screen; }
    pull = clamp(v, 0, PULL * 1.1);
    paintPull();
  };
  const pullBy = (dy) => {
    pullSet(pull + dy);
    clearTimeout(pullTimer);
    pullTimer = setTimeout(pullRelease, 280);
  };
  let gestureZoom = 1;
  const wheelStep = (into) => {
    const h = H();
    if (!h) return;
    /* Going in by pinch or scroll is off (owner 12-19: "remove pinch or scroll to go in"): only out remains. */
    if (into) return;
    unlockAll();
    if (screen === 'rest') {
      if (into && !h.busy) goFloor(h.hoverLevel != null ? h.hoverLevel : 0);
    } else if (screen === 'plan') {
      if (h.busy || h.mode !== 'floor') return;
      if (into) { if (hoverStop) goToRoom(hoverStop); else if (footAction) footAction(); }
      /* out of a plan is always out to the house (owner 12-17: "pinching moves the user from the room to the plan, another
         pinch should take me outside"); the way back to the room is the plan's own button */
      else { const g = G(); if (g && g.running) g.stop(); planCtx.back = null; h.exitFloor(); }
    } else if (screen === 'room') {
      if (into) { if (W() && W().takeHot) W().takeHot(); }
      else openPlanFromRoom();
    }
  };
  /* Two-finger scroll on a trackpad sends many small steps and then a long glide: each step in or out needs a clear push
     (36 px), and nothing more counts until the glide has stopped for 250 ms (owner 12-17: "the scroll/pinch (mouse pad)
     doesn't work"). A trackpad pinch comes as ctrl + wheel: pinch open = in, pinch closed = out, everywhere (the plan's own zoom is its + and - buttons). Was: on the plan it zoomed until the plan was at its
     smallest, then a further pinch closed steps out; anywhere else, pinch open = in, pinch closed = out. The browser's own
     page zoom is kept off. */
  /* In a room: up (or pinched open) zooms into the picture at the pointer, down zooms back out; once it is at its own size, a
     new scroll down pulls the way out to the plan (2026-12-23). A scroll that began zoomed in never pulls. */
  const roomWheel = (event, dy, rate, pullDy) => {
    if (pull > 0) { pullBy(pullDy); return; }
    if (!W() || !canPull()) return;
    if (dy < 0 || gestureZoom > 1.01 || W().zoom > 1.01) {
      if (dy < 0) gestureZoom = 2;
      W().zoomBy(Math.exp(-dy * rate), event.clientX, event.clientY);
      return;
    }
    if (dy > 0) pullBy(pullDy);
  };
  let lastWheel = 0;
  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
    if (sheet || detailsOpen || menuOpen || imagesOpen) return;
    if (event.target.closest && event.target.closest('.wx-sheet, .wx-details, .wx-menu')) return;
    const now = performance.now();
    const gap = now - lastWheel;
    lastWheel = now;
    const dy = event.deltaY * (event.deltaMode === 1 ? 33 : 1);
    if (gap > 250) gestureZoom = pv && screen === 'plan' ? pv.zoom : (screen === 'room' && W() && W().zoom) || 1;
    if (acting || now < wheelUntil) { if (gap > 250) wheelUntil = 0; else { wheelSum = 0; pinchSum = 0; return; } }
    if (event.ctrlKey) {
      /* a trackpad pinch is small in wheel terms (a gentle pinch is under 10), so a little is enough (owner 12-17: "pinch
         doesnt work" in a room and on the plan) */
      /* on the plan the pinch zooms it (the card's wheel handler); pinched closed at the smallest, it pulls the way out */
      if (screen === 'plan' && pv) {
        if (gestureZoom > 1.01 || pv.zoom > 1.01 || (dy < 0 && pull <= 0)) { pinchSum = 0; return; }
        pullBy(dy);
        return;
      }
      /* in a room the pinch zooms the picture; pinched closed at its own size, it pulls the way out to the plan */
      if (screen === 'room') { roomWheel(event, clamp(dy, -40, 40), 0.015, dy); return; }
      pinchSum += dy;
      if (Math.abs(pinchSum) < 4) return;
      const into = pinchSum < 0;
      pinchSum = 0;
      wheelUntil = now + 100000;
      wheelStep(into);
      return;
    }
    /* the wheel down on the plan pulls the way out like the pinch (only with the plan fully zoomed out) */
    if (screen === 'plan' && pv && (dy > 0 || pull > 0)) {
      if (gestureZoom > 1.01 || pv.zoom > 1.01) { wheelSum = 0; return; }
      pullBy(dy * 0.8);
      return;
    }
    if (screen === 'room') { roomWheel(event, clamp(dy, -120, 120), 0.0022, dy * 0.8); return; }
    wheelSum += dy;
    if (Math.abs(wheelSum) < 36) return;
    const into = wheelSum < 0;
    wheelSum = 0;
    wheelUntil = now + 100000;
    wheelStep(into);
  }, { passive: false });
  /* Two fingers in a room: spread, they zoom into the picture, and together they zoom back out (2026-12-23, owner: "restore the
     zoom on all platforms in the panoramas"). With the picture at its own size, fingers drawn together pull the way out to
     the floor's plan, as on the plan itself: let go once the ring is full to leave, before that it springs back; a pinch
     that has zoomed never pulls. Fingers that began close together need less travel. */
  let pinch = null;
  const pinchBegin = (gap, x, y) => {
    pinch = null;
    if (screen !== 'room' || !canPull() || !W()) return;
    const start = W().zoomStart(x, y);
    if (!start) return;
    pinch = { gap: Math.max(10, gap), start, zoomed: start.zoom > 1.01 };
    W().pullBack(0);
  };
  const pinchMove = (gap, x, y) => {
    if (!pinch || screen !== 'room' || !canPull()) return;
    const scale = gap / pinch.gap;
    if (pinch.zoomed || scale >= 1) {
      if (pull > 0) pullSet(0);
      if (pinch.start.zoom * scale > 1.08) pinch.zoomed = true;
      W().zoomMove(pinch.start, scale, x, y);
      return;
    }
    if (W().zoom > 1) W().zoomMove(pinch.start, 1, x, y);
    pullSet((pinch.gap - gap) * Math.max(0.9, PULL / (0.6 * pinch.gap)));
  };
  const pinchDone = (leave) => {
    if (!pinch) return;
    pinch = null;
    if (pull > 0) pullRelease(leave);
  };
  const fingers = (list) => [
    Math.hypot(list[0].clientX - list[1].clientX, list[0].clientY - list[1].clientY),
    (list[0].clientX + list[1].clientX) / 2,
    (list[0].clientY + list[1].clientY) / 2,
  ];
  document.addEventListener('touchstart', (event) => {
    pinchDone(false);
    if (event.touches.length === 2) pinchBegin(...fingers(event.touches));
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', (event) => {
    if (event.touches.length === 2) pinchMove(...fingers(event.touches));
  }, { capture: true, passive: true });
  const pinchEnd = (event) => { if (event.touches.length < 2) pinchDone(event.type === 'touchend'); };
  document.addEventListener('touchend', pinchEnd, { capture: true, passive: true });
  document.addEventListener('touchcancel', pinchEnd, { capture: true, passive: true });
  /* Safari on a Mac sends a trackpad pinch as gesture events, not as ctrl + wheel (an iPhone sends them beside its touches,
     where they are not needed). */
  if (!(window.SiteTouch && SiteTouch.touch)) {
    const GAP = 300;
    document.addEventListener('gesturestart', (event) => { if (screen !== 'room') return; event.preventDefault(); pinchDone(false); pinchBegin(GAP, event.clientX, event.clientY); }, { passive: false });
    document.addEventListener('gesturechange', (event) => { if (!pinch) return; event.preventDefault(); pinchMove(GAP * event.scale, event.clientX, event.clientY); }, { passive: false });
    document.addEventListener('gestureend', (event) => { if (!pinch) return; event.preventDefault(); pinchDone(true); }, { passive: false });
  }

  /* The doorways between stops are back (2026-12-17, owner: "keep the way i could move in the site"): in a room the
     visitor can go through any doorway; doing so ends the guide's run, and Next picks it up from the room reached. */
  window.addEventListener('walk-door', () => {
    const g = G();
    if (g && g.running) g.stop();
    /* a paused guide holds the move films (walkthrough paused): the visitor's own move always plays */
    if (W()) W().paused = false;
    clearCaption();
    paintMid();
  });

  /* The guide's way to the next floor (owner 12-18: "from the kitchen to the other floor it didn't zoom out fully first"):
     the plan comes in close on the room he leaves, then zooms out to the whole floor before the switch. */
  const guideZoomFrom = (stop) => { zoomFromStop = stop; };
  const guideZoomOut = async () => {
    if (!pv || screen !== 'plan') return;
    await tweenView({ zoom: homeZoom(), panX: 0, panY: 0 }, reduce ? 0 : 1700, (k) => k * k * (3 - 2 * k));
    await planWait(reduce ? 0 : 500);
  };
  window.SiteUIHooks = { hurry: (on) => { hurryPlan = on; }, beforeEnterFromPlan: (stop) => drawIn(stop), back, guideZoomFrom, guideZoomOut };
  paint();
})();
