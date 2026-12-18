// Araragi Project — Minimalist Multi-Author Library & Tactile Reader

const CATALOG_URL = "./data/catalog.json";
const API_BASE =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? ""
    : "https://araragi-sync.vercel.app";

const STORAGE = {
  theme: "ap_theme",
  font: "ap_font",
  fontSize: "ap_font_size",
  autoFootnotes: "ap_auto_footnotes",
  syncCode: "ap_sync_code",
  deviceId: "ap_device_id",
  positions: "ap_positions_v1",
  highlights: "ap_highlights_v1",
};

const state = {
  catalog: null,
  view: "authors", // "authors" | "author" | "marks" | "reader"
  activeAuthor: null,
  activeBookMeta: null,
  activeBook: null,
  paraDataMap: new Map(),
  paraIndexMap: new Map(),
  totalParas: 0,
  visibleParas: new Set(),
  paraObserver: null,
  pendingJumpLoc: null,
  syncCode: localStorage.getItem(STORAGE.syncCode) || localStorage.getItem("nr_sync_code") || "",
  deviceId: getOrCreateDeviceId(),
  positions: loadJsonStorage(STORAGE.positions, {}),
  highlights: loadJsonStorage(STORAGE.highlights, {}), // { [bookId]: [ { id, chapterId, chapterTitle, aphLabel, pId, startW, endW, text, createdAt } ] }
  autoFootnotes: localStorage.getItem(STORAGE.autoFootnotes) !== "0",
  currentLoc: null,
  lastSyncedAt: 0,
  pendingRemotePos: null,
  pendingSelection: null,
  pendingRemoveMarkId: null,
  autoSyncTimer: null,
  pollTimer: null,
  isProgrammaticScroll: false,
  zenMode: false,
};

const $ = (id) => document.getElementById(id);
const els = {
  readingLine: $("readingLine"),
  readingLineFill: $("readingLineFill"),
  libraryHeader: $("libraryHeader"),
  authorBackBtn: $("authorBackBtn"),
  siteWordmark: $("siteWordmark"),
  librarySyncBtn: $("librarySyncBtn"),
  librarySyncDot: $("librarySyncDot"),
  readerHeader: $("readerHeader"),
  readerBackBtn: $("readerBackBtn"),
  tocBtn: $("tocBtn"),
  readerHeaderTitle: $("readerHeaderTitle"),
  readerPdfBtn: $("readerPdfBtn"),
  appearanceBtn: $("appearanceBtn"),
  appearancePopover: $("appearancePopover"),
  fontOptions: $("fontOptions"),
  themeOptions: $("themeOptions"),
  footnoteOptions: $("footnoteOptions"),
  fontDecBtn: $("fontDecBtn"),
  fontIncBtn: $("fontIncBtn"),
  fontSizeValue: $("fontSizeValue"),
  readerSyncBtn: $("readerSyncBtn"),
  readerSyncDot: $("readerSyncDot"),
  readerSyncLabel: $("readerSyncLabel"),
  jumpSavedBtn: $("jumpSavedBtn"),
  authorsView: $("authorsView"),
  authorsGrid: $("authorsGrid"),
  authorView: $("authorView"),
  authorHeading: $("authorHeading"),
  booksGrid: $("booksGrid"),
  marksView: $("marksView"),
  marksPageList: $("marksPageList"),
  readerView: $("readerView"),
  titlepageAuthor: $("titlepageAuthor"),
  titlepageTitle: $("titlepageTitle"),
  titlepageSub: $("titlepageSub"),
  titlepageOrig: $("titlepageOrig"),
  bookContent: $("bookContent"),
  zenToggleBtn: $("zenToggleBtn"),
  tocScrim: $("tocScrim"),
  tocDrawer: $("tocDrawer"),
  tocBookTitle: $("tocBookTitle"),
  tocCloseBtn: $("tocCloseBtn"),
  tocList: $("tocList"),
  ctxMenu: $("ctxMenu"),
  ctxHighlightBtn: $("ctxHighlightBtn"),
  ctxRemoveBtn: $("ctxRemoveBtn"),
  selBar: $("selBar"),
  selHighlightBtn: $("selHighlightBtn"),
  remoteNotice: $("remoteNotice"),
  remoteText: $("remoteText"),
  remoteJumpBtn: $("remoteJumpBtn"),
  remoteDismissBtn: $("remoteDismissBtn"),
  syncModal: $("syncModal"),
  syncCloseBtn: $("syncCloseBtn"),
  qrBox: $("qrBox"),
  syncCodeDisplay: $("syncCodeDisplay"),
  copyCodeBtn: $("copyCodeBtn"),
  copyLinkBtn: $("copyLinkBtn"),
  newCodeBtn: $("newCodeBtn"),
  syncSavedInfo: $("syncSavedInfo"),
  joinForm: $("joinForm"),
  joinCodeInput: $("joinCodeInput"),
  joinFeedback: $("joinFeedback"),
  toast: $("toast"),
};

// ---------- Tactile Paper-Rustle Sound (Web Audio API) ----------
let audioCtx = null;
function playPaperFoldSound(folding = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const duration = folding ? 0.14 : 0.1;
    const sampleRate = audioCtx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Subtle organic paper-fiber noise with crisp crease envelope
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      last = (last + 0.35 * white) / 1.35; // warm papery texture
      const env = Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - 0.35 * t);
      const crease = folding && t > 0.45 && t < 0.7 ? 1.35 : 1.0;
      data[i] = last * env * crease;
    }

    const src = audioCtx.createBufferSource();
    src.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(folding ? 2400 : 1700, now);
    filter.frequency.exponentialRampToValueAtTime(folding ? 1050 : 2300, now + duration);
    filter.Q.value = 1.1;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(folding ? 0.14 : 0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  } catch {
    // Audio optional
  }
}

// ---------- Storage & Helpers ----------
function getOrCreateDeviceId() {
  let id = localStorage.getItem(STORAGE.deviceId) || localStorage.getItem("nr_device_id");
  if (!id) {
    id = "dev-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }
  localStorage.setItem(STORAGE.deviceId, id);
  return id;
}

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return fallback;
}

function persistPositions() {
  try {
    localStorage.setItem(STORAGE.positions, JSON.stringify(state.positions));
  } catch {}
}

function persistHighlights() {
  try {
    localStorage.setItem(STORAGE.highlights, JSON.stringify(state.highlights));
  } catch {}
}

function computeParaRatio(locId) {
  if (!state.totalParas || !locId) return null;
  const parts = String(locId).split(":");
  if (parts.length < 3) return null;
  const paraKey = `${parts[0]}:${parts[1]}:${parts[2]}`;
  const idx = state.paraIndexMap.get(paraKey);
  if (idx === undefined) return null;
  return Math.max(0.03, Math.min(1, (idx + 1) / state.totalParas));
}

function saveBookPosition(bookId, pos) {
  if (!bookId || !pos || !pos.locId) return;
  const ratio = computeParaRatio(pos.locId);
  const existing = state.positions[bookId];
  state.positions[bookId] = {
    ...pos,
    bookId,
    ratio: ratio !== null ? ratio : (existing?.ratio ?? 0.08),
  };
  persistPositions();
  updateSavedControls();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderSimpleMarkdown(md) {
  return escapeHtml(md || "")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

function tokenizeParagraphToHtml(mdText, bookId, chapterId, pId) {
  const src = String(mdText || "");
  const runs = [];
  const regex = /\*([^*]+)\*/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(src)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: src.slice(lastIdx, match.index), em: false });
    }
    runs.push({ text: match[1], em: true });
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < src.length) {
    runs.push({ text: src.slice(lastIdx), em: false });
  }

  let wordCounter = 0;
  const parts = [];

  for (const run of runs) {
    const tokens = run.text.split(/(\s+)/);
    const rendered = tokens
      .map((tok) => {
        if (!tok) return "";
        if (/^\s+$/.test(tok)) {
          return tok.includes("\n") ? "<br>" : " ";
        }
        wordCounter += 1;
        const loc = `${bookId}:${chapterId}:${pId}:${wordCounter}`;
        return `<span class="w" data-loc="${loc}" data-w="${wordCounter}">${escapeHtml(tok)}</span>`;
      })
      .join("");
    parts.push(run.em ? `<em>${rendered}</em>` : rendered);
  }

  return parts.join("");
}

function ensureParagraphTokenized(unitEl) {
  if (!unitEl || unitEl.dataset.tokenized === "1") return;
  const paraKey = unitEl.dataset.paraKey;
  const meta = state.paraDataMap.get(paraKey);
  const pEl = unitEl.querySelector(".para-text");
  if (!meta || !pEl) return;
  pEl.innerHTML = tokenizeParagraphToHtml(meta.bodyMd, meta.bookId, meta.chapterId, meta.pId);
  unitEl.dataset.tokenized = "1";
}

let toastTimer = null;
function showToast(msg, ms = 1900) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, ms);
}

// ---------- Appearance (Themes, Fonts, Size, Auto-Footnotes, Zen) ----------
function applyTheme(theme) {
  const valid = ["paper", "sepia", "night"].includes(theme) ? theme : "paper";
  document.documentElement.setAttribute("data-theme", valid);
  localStorage.setItem(STORAGE.theme, valid);
  els.themeOptions.querySelectorAll(".pop-opt").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === valid);
  });
}

function applyFont(font) {
  const valid = ["literata", "garamond", "newsreader", "inter"].includes(font) ? font : "literata";
  document.documentElement.setAttribute("data-font", valid);
  localStorage.setItem(STORAGE.font, valid);
  els.fontOptions.querySelectorAll(".pop-opt").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === valid);
  });
}

function applyFontSize(size) {
  const clamped = Math.min(26, Math.max(15, parseInt(size, 10) || 19));
  document.documentElement.style.setProperty("--reader-size", `${clamped}px`);
  els.fontSizeValue.textContent = String(clamped);
  localStorage.setItem(STORAGE.fontSize, String(clamped));
}

function applyAutoFootnotes(enabled) {
  state.autoFootnotes = Boolean(enabled);
  document.body.classList.toggle("hide-auto-footnotes", !state.autoFootnotes);
  localStorage.setItem(STORAGE.autoFootnotes, state.autoFootnotes ? "1" : "0");
  els.footnoteOptions.querySelectorAll(".seg-btn").forEach((btn) => {
    const isOn = btn.dataset.fn === "on";
    btn.classList.toggle("active", isOn === state.autoFootnotes);
  });
}

function initAppearance() {
  applyTheme(localStorage.getItem(STORAGE.theme) || "paper");
  applyFont(localStorage.getItem(STORAGE.font) || "literata");
  applyFontSize(localStorage.getItem(STORAGE.fontSize) || 19);
  applyAutoFootnotes(localStorage.getItem(STORAGE.autoFootnotes) !== "0");
}

function setZenMode(enabled) {
  state.zenMode = Boolean(enabled);
  document.body.classList.toggle("zen-mode", state.zenMode);
  if (state.zenMode) {
    closeAppearancePopover();
    hideContextMenu();
  }
}

function toggleAppearancePopover() {
  const willOpen = els.appearancePopover.hidden;
  els.appearancePopover.hidden = !willOpen;
  els.appearanceBtn.setAttribute("aria-expanded", String(willOpen));
}

function closeAppearancePopover() {
  els.appearancePopover.hidden = true;
  els.appearanceBtn.setAttribute("aria-expanded", "false");
}

// ---------- Navigation & Views ----------
function findAuthorById(id) {
  return state.catalog?.authors?.find((a) => a.id === id) || null;
}

function findBookById(bookId) {
  for (const author of state.catalog?.authors || []) {
    const book = author.books.find((b) => b.id === bookId);
    if (book) return { author, book };
  }
  return null;
}

function navigateTo(hash) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  } else {
    handleRoute();
  }
}

async function handleRoute() {
  closeAppearancePopover();
  closeToc();
  hideContextMenu();
  hideSelectionBar();
  if (state.paraObserver) {
    state.paraObserver.disconnect();
    state.paraObserver = null;
  }
  state.visibleParas.clear();
  els.remoteNotice.hidden = true;

  const rawHash = window.location.hash || "#/";
  const parts = rawHash.replace(/^#\/?/, "").split("/").filter(Boolean);

  if (parts[0] === "marks") {
    showMarksView();
    return;
  }

  if (parts[0] === "author" && parts[1]) {
    const author = findAuthorById(parts[1]);
    if (author) {
      showAuthorView(author);
      return;
    }
  }

  if (parts[0] === "read" && parts[1]) {
    const found = findBookById(parts[1]);
    if (found) {
      await showReaderView(found.author, found.book);
      return;
    }
  }

  showAuthorsView();
}

function showAuthorsView() {
  state.view = "authors";
  state.activeAuthor = null;
  state.activeBookMeta = null;
  state.activeBook = null;
  setZenMode(false);

  document.title = "Araragi Project";
  els.readingLine.hidden = true;
  els.libraryHeader.hidden = false;
  els.authorBackBtn.hidden = true;
  els.readerHeader.hidden = true;
  els.zenToggleBtn.hidden = true;

  els.authorsView.hidden = false;
  els.authorView.hidden = true;
  els.marksView.hidden = true;
  els.readerView.hidden = true;

  renderAuthorsGrid();
  window.scrollTo(0, 0);
}

const MARKS_CARD_SVG = `
  <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M14 10H40L50 20V54H14V10Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M40 10V20H50" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <line x1="21" y1="29" x2="43" y2="29" stroke="currentColor" stroke-width="1.5"/>
    <line x1="21" y1="36" x2="43" y2="36" stroke="currentColor" stroke-width="1.5"/>
    <line x1="21" y1="43" x2="34" y2="43" stroke="currentColor" stroke-width="1.5"/>
  </svg>
`;

function renderAuthorsGrid() {
  els.authorsGrid.innerHTML = "";
  for (const author of state.catalog?.authors || []) {
    const btn = document.createElement("button");
    btn.className = "author-card";
    btn.innerHTML = `
      <div class="author-photo-wrap">
        <img src="${escapeHtml(author.portrait)}" alt="${escapeHtml(author.name)}" loading="lazy" />
      </div>
      <span class="author-name">${escapeHtml(author.name)}</span>
    `;
    btn.addEventListener("click", () => navigateTo(`#/author/${author.id}`));
    els.authorsGrid.appendChild(btn);
  }

  // Category Card: İşaretlerim (sits alongside author cards in the same editorial grid)
  const marksCard = document.createElement("button");
  marksCard.className = "author-card";
  marksCard.id = "marksCategoryCard";
  marksCard.innerHTML = `
    <div class="author-photo-wrap marks-tile">
      ${MARKS_CARD_SVG}
    </div>
    <span class="author-name">İşaretlerim</span>
  `;
  marksCard.addEventListener("click", () => navigateTo("#/marks"));
  els.authorsGrid.appendChild(marksCard);
}

function showMarksView() {
  state.view = "marks";
  state.activeAuthor = null;
  state.activeBookMeta = null;
  state.activeBook = null;
  setZenMode(false);

  document.title = "İşaretlerim — Araragi Project";
  els.readingLine.hidden = true;
  els.libraryHeader.hidden = false;
  els.authorBackBtn.hidden = false;
  els.readerHeader.hidden = true;
  els.zenToggleBtn.hidden = true;

  els.authorsView.hidden = true;
  els.authorView.hidden = true;
  els.marksView.hidden = false;
  els.readerView.hidden = true;

  renderMarksPage();
  window.scrollTo(0, 0);
}

function showAuthorView(author) {
  state.view = "author";
  state.activeAuthor = author;
  state.activeBookMeta = null;
  state.activeBook = null;
  setZenMode(false);

  document.title = `${author.name} — Araragi Project`;
  els.readingLine.hidden = true;
  els.libraryHeader.hidden = false;
  els.authorBackBtn.hidden = false;
  els.readerHeader.hidden = true;
  els.zenToggleBtn.hidden = true;

  els.authorsView.hidden = true;
  els.authorView.hidden = false;
  els.marksView.hidden = true;
  els.readerView.hidden = true;

  els.authorHeading.textContent = author.name;
  renderBooksGrid(author);
  window.scrollTo(0, 0);

  if (state.syncCode) {
    pullAllPositionsFromServer().then(() => {
      if (state.view === "author" && state.activeAuthor?.id === author.id) {
        renderBooksGrid(author);
      }
    });
  }
}

function renderBooksGrid(author) {
  els.booksGrid.innerHTML = "";
  const sortedBooks = [...(author.books || [])].sort(
    (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
  );
  for (const book of sortedBooks) {
    const saved = state.positions[book.id];
    const hasProgress = Boolean(saved && saved.locId);
    const pct = hasProgress ? Math.round(Math.max(4, Math.min(100, (saved.ratio || 0.12) * 100))) : 0;

    const card = document.createElement("article");
    card.className = "book-card";
    const pdfHref = book.pdfUrl || `./pdfs/${book.id}.pdf`;
    const pdfName = book.pdfFilename || `${book.id}.pdf`;
    card.innerHTML = `
      <div class="book-cover-wrap">
        <img src="${escapeHtml(book.cover)}" alt="${escapeHtml(book.title)}" loading="lazy" />
        ${hasProgress ? `<div class="cover-progress"><div class="cover-progress-fill" style="width:${pct}%"></div></div>` : ""}
      </div>
      <span class="book-card-title">${escapeHtml(book.title)}</span>
      <div class="book-card-meta">
        ${book.year ? `<span class="book-card-year">${escapeHtml(String(book.year))}</span>` : "<span></span>"}
        <a class="book-card-pdf" href="${escapeHtml(pdfHref)}" download="${escapeHtml(pdfName)}" title="PDF olarak indir">PDF</a>
      </div>
    `;
    card.addEventListener("click", (e) => {
      if (e.target.closest(".book-card-pdf")) return;
      navigateTo(`#/read/${book.id}`);
    });
    els.booksGrid.appendChild(card);
  }
}

async function showReaderView(author, bookMeta) {
  state.view = "reader";
  state.activeAuthor = author;
  state.activeBookMeta = bookMeta;
  state.currentLoc = null;
  state.pendingRemotePos = null;
  setZenMode(false);

  document.title = `${bookMeta.title} — Araragi Project`;
  els.readingLine.hidden = false;
  els.readingLineFill.style.transform = "scaleX(0)";
  els.libraryHeader.hidden = true;
  els.readerHeader.hidden = false;
  els.zenToggleBtn.hidden = false;
  els.readerHeaderTitle.textContent = bookMeta.title;
  const pdfHref = bookMeta.pdfUrl || `./pdfs/${bookMeta.id}.pdf`;
  const pdfName = bookMeta.pdfFilename || `${bookMeta.id}.pdf`;
  els.readerPdfBtn.href = pdfHref;
  els.readerPdfBtn.setAttribute("download", pdfName);
  els.readerPdfBtn.hidden = false;

  els.authorsView.hidden = true;
  els.authorView.hidden = true;
  els.marksView.hidden = true;
  els.readerView.hidden = false;

  els.bookContent.innerHTML = "";
  window.scrollTo(0, 0);

  try {
    const res = await fetch(bookMeta.dataUrl, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const book = await res.json();
    state.activeBook = book;
    renderBookContent(author, book);
    renderToc(book);
    applyBookHighlights(book.book_id);
    updateSavedControls();

    // If arriving from İşaretlerim, jump straight to that highlighted passage
    const jumpTarget = state.pendingJumpLoc;
    state.pendingJumpLoc = null;

    let resumed = false;
    if (state.syncCode) {
      const remoteData = await pullBookPositionFromServer(book.book_id, !jumpTarget);
      if (remoteData?.position?.locId) {
        if (jumpTarget) applyDogEarVisualFromPos(remoteData.position);
        else resumed = true;
      }
    }
    if (!resumed) {
      const localPos = state.positions[book.book_id];
      if (localPos?.locId) {
        applyDogEarVisualFromPos(localPos);
        if (!jumpTarget) scrollToLoc(localPos.locId, false);
      } else {
        const firstUnit = els.bookContent.querySelector(".para-unit");
        if (firstUnit) state.currentLoc = `${firstUnit.dataset.paraKey}:1`;
      }
    }
    if (jumpTarget) {
      scrollToLoc(jumpTarget, false);
    }
    updateTopReadingLine();
  } catch (err) {
    els.bookContent.innerHTML = `<p class="de-original">Metin yüklenemedi (${escapeHtml(err.message)}).</p>`;
  }
}

function setupParaObserver() {
  if (state.paraObserver) {
    state.paraObserver.disconnect();
    state.paraObserver = null;
  }
  state.visibleParas.clear();
  if (typeof IntersectionObserver === "undefined") return;

  state.paraObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) state.visibleParas.add(entry.target);
        else state.visibleParas.delete(entry.target);
      }
    },
    { rootMargin: "0px 0px -15% 0px", threshold: 0.01 }
  );

  els.bookContent.querySelectorAll(".para-unit").forEach((u) => state.paraObserver.observe(u));
}

function renderBookContent(author, book) {
  els.titlepageAuthor.textContent = author.name;
  els.titlepageTitle.textContent = book.title_tr;
  els.titlepageSub.textContent = book.subtitle_tr || "";
  els.titlepageOrig.textContent = book.title_de ? `${book.title_de}${book.year ? ` · ${book.year}` : ""}` : "";

  state.paraDataMap.clear();
  state.paraIndexMap.clear();
  let paraIdx = 0;

  const htmlParts = [];

  for (const chapter of book.chapters) {
    htmlParts.push(
      `<section class="chapter-block" id="chap-${escapeHtml(chapter.id)}">` +
        `<header class="chapter-head">` +
          `<h2 class="chapter-title-tr">${escapeHtml(chapter.title_tr)}</h2>` +
          `<p class="chapter-title-de">${escapeHtml(chapter.title_de)}</p>` +
        `</header>`
    );

    for (const aph of chapter.aphorisms) {
      const aphDomId = `aph-${aph.id.replace(":", "-")}`;
      const aphLabel = aph.number === 0 ? chapter.title_tr : `§ ${aph.label}`;
      htmlParts.push(`<div class="aphorism-block" id="${escapeHtml(aphDomId)}">`);
      if (aph.number !== 0) {
        htmlParts.push(`<div class="aphorism-num">${escapeHtml(aphLabel)}</div>`);
      }

      for (const p of aph.paragraphs) {
        const paraKey = `${book.book_id}:${chapter.id}:${p.p_id}`;
        const bodyMd = p.tr_md || p.de_md || "";
        const notes = Array.isArray(p.notes) ? p.notes : [];

        state.paraIndexMap.set(paraKey, paraIdx++);
        state.paraDataMap.set(paraKey, {
          bookId: book.book_id,
          chapterId: chapter.id,
          chapterTitle: chapter.title_tr,
          aphLabel,
          pId: p.p_id,
          bodyMd,
          deMd: p.de_md || p.de || "",
          notes,
        });

        let fnHtml = "";
        if (notes.length > 0) {
          const items = notes
            .map(
              (n) =>
                `<li class="note-item"><span class="note-term">${escapeHtml(n.term)}</span> — ${escapeHtml(n.note)}</li>`
            )
            .join("");
          fnHtml = `<div class="para-footnotes"><ul class="notes-list">${items}</ul></div>`;
        }

        htmlParts.push(
          `<div class="para-unit" data-para-key="${escapeHtml(paraKey)}">` +
            `<button class="dogear-btn" type="button" title="Köşeyi kıvır (kaldığım yer)" aria-label="Köşeyi kıvır"></button>` +
            `<p class="para-text">${renderSimpleMarkdown(bodyMd)}</p>` +
            fnHtml +
          `</div>`
        );
      }

      htmlParts.push(`</div>`);
    }

    htmlParts.push(`</section>`);
  }

  state.totalParas = paraIdx;
  els.bookContent.innerHTML = htmlParts.join("");
  setupParaObserver();
}

function renderToc(book) {
  els.tocBookTitle.textContent = book.title_tr;
  els.tocList.innerHTML = "";

  for (const chap of book.chapters) {
    const btn = document.createElement("button");
    btn.className = "toc-chap-btn";
    btn.innerHTML = `
      <span class="toc-chap-tr">${escapeHtml(chap.title_tr)}</span>
      <span class="toc-chap-de">${escapeHtml(chap.title_de)}</span>
    `;
    btn.addEventListener("click", () => {
      closeToc();
      const target = document.getElementById(`chap-${chap.id}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    els.tocList.appendChild(btn);

    const numbered = chap.aphorisms.filter((a) => a.number !== 0);
    if (numbered.length > 0) {
      const row = document.createElement("div");
      row.className = "toc-aph-row";
      for (const aph of numbered) {
        const ab = document.createElement("button");
        ab.className = "toc-aph-btn";
        ab.textContent = aph.label;
        ab.addEventListener("click", () => {
          closeToc();
          const el = document.getElementById(`aph-${aph.id.replace(":", "-")}`);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        row.appendChild(ab);
      }
      els.tocList.appendChild(row);
    }
  }
}

// ---------- Dog-Ear Page Fold Bookmark ----------
function clearAllDogEars() {
  els.bookContent.querySelectorAll(".para-unit.folded").forEach((el) => {
    el.classList.remove("folded");
  });
}

function applyDogEarVisualFromPos(pos) {
  clearAllDogEars();
  if (!pos || pos.source !== "manual" || !pos.locId) return;
  const parts = pos.locId.split(":");
  if (parts.length < 3) return;
  const paraKey = `${parts[0]}:${parts[1]}:${parts[2]}`;
  const unit = els.bookContent.querySelector(`.para-unit[data-para-key="${CSS.escape(paraKey)}"]`);
  if (unit) unit.classList.add("folded");
}

function toggleDogEar(unitEl) {
  const bookId = state.activeBook?.book_id;
  if (!bookId || !unitEl) return;

  const isAlreadyFolded = unitEl.classList.contains("folded");
  clearAllDogEars();

  if (isAlreadyFolded) {
    // Unfold: clear manual dog-ear and fall back silently to auto position
    playPaperFoldSound(false);
    const paraKey = unitEl.dataset.paraKey;
    const locId = paraKey ? `${paraKey}:1` : state.currentLoc;
    if (locId) {
      const pos = {
        locId,
        excerpt: "",
        source: "auto",
        deviceId: state.deviceId,
        updatedAt: Date.now(),
      };
      saveBookPosition(bookId, pos);
      pushPositionToServer(pos);
    }
    return;
  }

  // Fold this corner (previous fold is already cleared above!)
  unitEl.classList.add("folded");
  playPaperFoldSound(true);

  const paraKey = unitEl.dataset.paraKey;
  if (!paraKey) return;
  const locId = `${paraKey}:1`;
  const excerpt = (unitEl.querySelector(".para-text")?.textContent || "").trim().slice(0, 80);

  const pos = {
    locId,
    excerpt,
    source: "manual",
    deviceId: state.deviceId,
    updatedAt: Date.now(),
  };

  state.currentLoc = locId;
  saveBookPosition(bookId, pos);
  pushPositionToServer(pos);
}

// ---------- Lazy Paragraph German Drawer ----------
function toggleParaDrawer(unitEl) {
  let drawer = unitEl.querySelector(".para-drawer");
  if (!drawer) {
    const meta = state.paraDataMap.get(unitEl.dataset.paraKey);
    if (!meta) return;
    const notesListHtml = meta.notes
      .map(
        (n) =>
          `<li class="note-item"><span class="note-term">${escapeHtml(n.term)}</span> — ${escapeHtml(n.note)}</li>`
      )
      .join("");
    drawer = document.createElement("div");
    drawer.className = "para-drawer";
    drawer.hidden = true;
    drawer.innerHTML = `
      <div class="drawer-block">
        <div class="drawer-label">Almanca Aslı</div>
        <p class="de-original">${renderSimpleMarkdown(meta.deMd)}</p>
      </div>
      ${
        meta.notes.length > 0
          ? `<div class="drawer-block drawer-notes-fallback">
               <div class="drawer-label">Dipnotlar</div>
               <ul class="notes-list">${notesListHtml}</ul>
             </div>`
          : ""
      }
    `;
    unitEl.appendChild(drawer);
  }
  const willOpen = drawer.hidden;
  drawer.hidden = !willOpen;
  unitEl.classList.toggle("open", willOpen);
}

// ---------- Passage Highlighting (On-Demand Word Tokenization + İşaretlerim) ----------
function getSelectionInBook() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const rawText = sel.toString().trim();
  if (rawText.length < 2) return null;

  const range = sel.getRangeAt(0);
  const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
  const endNode = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
  if (!startNode || !endNode) return null;

  const startUnit = startNode.closest(".para-unit");
  const endUnit = endNode.closest(".para-unit");
  if (!startUnit || !endUnit || startUnit !== endUnit) return null;
  const pEl = startNode.closest(".para-text");
  if (!pEl || !endNode.closest(".para-text")) return null;

  const meta = state.paraDataMap.get(startUnit.dataset.paraKey);
  if (!meta) return null;

  let startW = 1;
  let endW = 1;
  let cleanText = rawText;

  if (startUnit.dataset.tokenized === "1") {
    const allWords = Array.from(pEl.querySelectorAll(".w"));
    const matched = allWords.filter((w) => range.intersectsNode(w));
    if (!matched.length) return null;
    startW = parseInt(matched[0].dataset.w, 10);
    endW = parseInt(matched[matched.length - 1].dataset.w, 10);
    cleanText = matched.map((w) => w.textContent).join(" ").trim();
  } else {
    // Compute exact 1-based word range without pre-wrapping the entire book in spans
    const preRange = document.createRange();
    preRange.setStart(pEl, 0);
    preRange.setEnd(range.startContainer, range.startOffset);
    const preStr = preRange.toString();
    const preTrim = preStr.trim();
    const preCount = preTrim ? preTrim.split(/\s+/).length : 0;
    const midWordStart = /\S$/.test(preStr) && /^\S/.test(range.toString());
    startW = Math.max(1, midWordStart ? preCount : preCount + 1);

    const endRange = document.createRange();
    endRange.setStart(pEl, 0);
    endRange.setEnd(range.endContainer, range.endOffset);
    const endTrim = endRange.toString().trim();
    endW = Math.max(startW, endTrim ? endTrim.split(/\s+/).length : startW);

    const words = (pEl.textContent || "").trim().split(/\s+/);
    cleanText = words.slice(startW - 1, endW).join(" ").trim() || rawText;
  }

  return {
    bookId: meta.bookId,
    chapterId: meta.chapterId,
    chapterTitle: meta.chapterTitle,
    aphLabel: meta.aphLabel,
    pId: meta.pId,
    startW,
    endW,
    text: cleanText,
  };
}

function applyBookHighlights(bookId) {
  els.bookContent.querySelectorAll(".w.hl").forEach((el) => {
    el.classList.remove("hl");
    delete el.dataset.markId;
  });
  const list = state.highlights[bookId] || [];
  for (const mark of list) {
    const unit = els.bookContent.querySelector(
      `.para-unit[data-para-key="${CSS.escape(`${bookId}:${mark.chapterId}:${mark.pId}`)}"]`
    );
    if (!unit) continue;
    ensureParagraphTokenized(unit);
    unit.querySelectorAll(".para-text .w").forEach((w) => {
      const wn = parseInt(w.dataset.w, 10);
      if (wn >= mark.startW && wn <= mark.endW) {
        w.classList.add("hl");
        w.dataset.markId = mark.id;
      }
    });
  }
}

function addHighlight(selData) {
  if (!selData || !selData.bookId) return;
  const bookId = selData.bookId;
  if (!Array.isArray(state.highlights[bookId])) state.highlights[bookId] = [];

  const mark = {
    id: "hl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
    bookId,
    bookTitle: state.activeBook?.title_tr || state.activeBookMeta?.title || bookId,
    chapterId: selData.chapterId,
    chapterTitle: selData.chapterTitle,
    aphLabel: selData.aphLabel,
    pId: selData.pId,
    startW: selData.startW,
    endW: selData.endW,
    text: selData.text,
    createdAt: Date.now(),
  };

  state.highlights[bookId].unshift(mark);
  persistHighlights();
  applyBookHighlights(bookId);
  pushHighlightsToServer();
  window.getSelection()?.removeAllRanges();
  hideContextMenu();
  hideSelectionBar();
  showToast("Pasaj işaretlendi");
}

function removeHighlight(bookId, markId) {
  if (!bookId || !markId) return;
  const list = state.highlights[bookId] || [];
  state.highlights[bookId] = list.filter((m) => m.id !== markId);
  persistHighlights();
  pushHighlightsToServer();
  if (state.view === "reader" && state.activeBook?.book_id === bookId) {
    applyBookHighlights(bookId);
  }
  if (state.view === "marks") {
    renderMarksPage();
  }
  hideContextMenu();
  showToast("İşaret kaldırıldı");
}

function renderMarksPage() {
  els.marksPageList.innerHTML = "";
  const allMarks = [];
  for (const [bookId, list] of Object.entries(state.highlights || {})) {
    if (!Array.isArray(list)) continue;
    const found = findBookById(bookId);
    const fallbackTitle = found?.book?.title || bookId;
    for (const mark of list) {
      allMarks.push({
        ...mark,
        bookId,
        bookTitle: mark.bookTitle || fallbackTitle,
      });
    }
  }

  allMarks.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (!allMarks.length) {
    els.marksPageList.innerHTML =
      `<div class="marks-empty">Henüz işaretlenmiş pasaj yok. Okurken bir cümleyi seçip sağ tıklayarak işaretleyebilirsin.</div>`;
    return;
  }

  for (const mark of allMarks) {
    const item = document.createElement("article");
    item.className = "marks-page-item";
    const locMeta = mark.aphLabel && mark.aphLabel !== mark.chapterTitle
      ? `${mark.chapterTitle} · ${mark.aphLabel}`
      : mark.chapterTitle;

    item.innerHTML = `
      <div class="marks-page-top">
        <span class="marks-page-meta"><span class="marks-page-book">${escapeHtml(mark.bookTitle)}</span> · ${escapeHtml(locMeta)}</span>
        <button class="mark-del" type="button" aria-label="İşareti kaldır" title="Kaldır">×</button>
      </div>
      <button class="marks-page-quote" type="button">“${escapeHtml(mark.text)}”</button>
    `;

    item.querySelector(".marks-page-quote").addEventListener("click", () => {
      state.pendingJumpLoc = `${mark.bookId}:${mark.chapterId}:${mark.pId}:${mark.startW}`;
      navigateTo(`#/read/${mark.bookId}`);
    });

    item.querySelector(".mark-del").addEventListener("click", () => {
      removeHighlight(mark.bookId, mark.id);
    });

    els.marksPageList.appendChild(item);
  }
}

function showContextMenu(x, y, canAdd, removeMarkId) {
  els.ctxHighlightBtn.hidden = !canAdd;
  els.ctxRemoveBtn.hidden = !removeMarkId;
  state.pendingRemoveMarkId = removeMarkId || null;

  const menuW = 165;
  const menuH = 44;
  const left = Math.min(window.innerWidth - menuW - 10, Math.max(10, x));
  const top = Math.min(window.innerHeight - menuH - 10, Math.max(10, y));
  els.ctxMenu.style.left = `${left}px`;
  els.ctxMenu.style.top = `${top}px`;
  els.ctxMenu.hidden = false;
}

function hideContextMenu() {
  els.ctxMenu.hidden = true;
  state.pendingRemoveMarkId = null;
}

function hideSelectionBar() {
  els.selBar.hidden = true;
}

// ---------- Silent Scroll Tracking & Navigation ----------
let jumpReleaseTimer = null;
function scrollToLoc(locId, showFeedback = false) {
  if (!locId) return false;
  const parts = String(locId).split(":");
  if (parts.length < 3) return false;
  const paraKey = `${parts[0]}:${parts[1]}:${parts[2]}`;
  const unitEl = els.bookContent.querySelector(`.para-unit[data-para-key="${CSS.escape(paraKey)}"]`);
  if (!unitEl) return false;

  state.isProgrammaticScroll = true;
  clearTimeout(jumpReleaseTimer);

  // Temporarily disable content-visibility: auto so exact heights above unitEl are computed
  document.body.classList.add("loc-jumping");

  const snapToUnit = () => {
    const rect = unitEl.getBoundingClientRect();
    const targetTop = Math.max(0, window.scrollY + rect.top - window.innerHeight * 0.28);
    window.scrollTo({ top: targetTop, behavior: "auto" });
  };

  // Multi-step settle beats content-visibility & webfont reflow shifts
  snapToUnit();
  requestAnimationFrame(() => {
    snapToUnit();
    setTimeout(() => {
      snapToUnit();
      updateTopReadingLine();
      document.body.classList.remove("loc-jumping");
      state.isProgrammaticScroll = false;
    }, 180);
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (state.view === "reader" && state.currentLoc === locId && document.contains(unitEl)) {
        const r = unitEl.getBoundingClientRect();
        if (r.top < 40 || r.top > window.innerHeight * 0.75) {
          document.body.classList.add("loc-jumping");
          snapToUnit();
          requestAnimationFrame(() => {
            snapToUnit();
            document.body.classList.remove("loc-jumping");
            updateTopReadingLine();
          });
        }
      }
    });
  }

  state.currentLoc = locId;
  if (showFeedback) {
    const meta = state.paraDataMap.get(paraKey);
    const label = meta
      ? (meta.aphLabel && meta.aphLabel !== meta.chapterTitle ? `${meta.chapterTitle} · ${meta.aphLabel}` : meta.chapterTitle)
      : locId;
    showToast(`Kaldığın yer · ${label}`);
  }
  return true;
}

function findEyeLineParaLoc() {
  const eyeY = window.innerHeight * 0.27;
  let best = null;
  let bestDist = Infinity;

  // Only inspect the handful of currently visible paragraphs tracked by IntersectionObserver
  const candidates = state.visibleParas.size > 0
    ? state.visibleParas
    : els.bookContent.querySelectorAll(".para-unit");

  for (const u of candidates) {
    const r = u.getBoundingClientRect();
    if (r.bottom >= eyeY && r.top <= window.innerHeight * 0.85) {
      const dist = Math.abs(r.top - eyeY);
      if (dist < bestDist) {
        bestDist = dist;
        best = u;
      }
    }
  }
  return best?.dataset.paraKey ? `${best.dataset.paraKey}:1` : null;
}

function updateTopReadingLine() {
  if (state.view !== "reader") return;
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  const ratio = docHeight > 0 ? Math.max(0, Math.min(1, window.scrollY / docHeight)) : 0;
  els.readingLineFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
}

function updateSavedControls() {
  const bookId = state.activeBook?.book_id;
  const pos = bookId ? state.positions[bookId] : null;
  if (pos?.locId) {
    els.jumpSavedBtn.hidden = false;
    els.jumpSavedBtn.textContent = pos.source === "manual" ? "Kıvrılan sayfa" : "Kaldığım yer";
    els.syncSavedInfo.textContent = pos.locId;
  } else {
    els.jumpSavedBtn.hidden = true;
    els.syncSavedInfo.textContent = "";
  }
}

let scrollRaf = null;
function onScroll() {
  if (state.view !== "reader") return;
  if (!els.ctxMenu.hidden) hideContextMenu();
  if (scrollRaf) return;

  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = null;
    updateTopReadingLine();
    if (state.isProgrammaticScroll) return;

    const bookId = state.activeBook?.book_id;
    if (!bookId) return;

    // If user explicitly dog-eared a corner, NEVER overwrite that dog-ear via scroll!
    if (state.positions[bookId]?.source === "manual") return;

    // Defer eye-line measurement until scrolling settles so active scrolling causes ZERO reflow!
    clearTimeout(state.autoSyncTimer);
    state.autoSyncTimer = setTimeout(() => {
      if (state.view !== "reader" || state.positions[bookId]?.source === "manual") return;
      const locId = findEyeLineParaLoc();
      if (!locId || locId === state.currentLoc) return;
      state.currentLoc = locId;
      const pos = {
        locId,
        excerpt: "",
        source: "auto",
        deviceId: state.deviceId,
        updatedAt: Date.now(),
      };
      saveBookPosition(bookId, pos);
      pushPositionToServer(pos);
    }, 1200);
  });
}

// ---------- Cloudflare D1 Sync API ----------
function normalizeSyncCodeInput(raw) {
  return String(raw || "")
    .trim()
    .replace(/[İı]/g, "I")
    .replace(/[Şş]/g, "S")
    .replace(/[Çç]/g, "C")
    .replace(/[Ğğ]/g, "G")
    .replace(/[Öö]/g, "O")
    .replace(/[Üü]/g, "U")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, "")
    .toUpperCase();
}

async function fetchWithTimeout(url, options = {}, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function updateSyncIndicators(connected) {
  els.librarySyncDot.classList.toggle("connected", connected);
  els.readerSyncDot.classList.toggle("connected", connected);
  els.readerSyncLabel.textContent = connected && state.syncCode ? state.syncCode : "Eşleştir";
}

function captureCurrentReaderPositionIfMissing() {
  if (state.view !== "reader" || !state.activeBook) return;
  const bookId = state.activeBook.book_id;
  if (state.positions[bookId]?.locId) return;
  const locId = findEyeLineParaLoc() || state.currentLoc;
  if (!locId) return;
  saveBookPosition(bookId, {
    locId,
    excerpt: "",
    source: "auto",
    deviceId: state.deviceId,
    updatedAt: Date.now(),
  });
}

function mergeRemoteHighlights(remoteHl) {
  if (!remoteHl || typeof remoteHl !== "object") return;
  let changed = false;
  for (const [bId, list] of Object.entries(remoteHl)) {
    if (!Array.isArray(list)) continue;
    const localList = Array.isArray(state.highlights[bId]) ? state.highlights[bId] : [];
    const byId = new Map();
    for (const m of localList) if (m?.id) byId.set(m.id, m);
    for (const m of list) {
      if (m?.id && !byId.has(m.id)) {
        byId.set(m.id, m);
        changed = true;
      }
    }
    state.highlights[bId] = Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  if (changed) persistHighlights();
}

async function pushHighlightsToServer() {
  if (!state.syncCode) return false;
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/api/sync/${encodeURIComponent(state.syncCode)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ highlights: state.highlights }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function pushAllLocalStateToServer() {
  if (!state.syncCode) return;
  // Sort oldest -> newest and preserve real updatedAt so newest/folded book stays newest on server
  const sorted = Object.values(state.positions)
    .filter((p) => p && p.locId)
    .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
  for (const pos of sorted) {
    await pushPositionToServer(pos);
  }
  const hasAnyHl = Object.values(state.highlights || {}).some((arr) => Array.isArray(arr) && arr.length > 0);
  if (hasAnyHl) {
    await pushHighlightsToServer();
  }
}

async function createSyncSession() {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/api/sync/create`, { method: "POST" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.syncCode = data.syncCode;
    localStorage.setItem(STORAGE.syncCode, state.syncCode);
    captureCurrentReaderPositionIfMissing();
    renderSyncModal();
    updateSyncIndicators(true);

    await pushAllLocalStateToServer();
    startPolling();
    return state.syncCode;
  } catch {
    updateSyncIndicators(false);
    els.qrBox.textContent = "—";
    els.joinFeedback.textContent = "Eşleştirme sunucusuna ulaşılamadı (mobil ağ / ISP engeli olabilir).";
    els.joinFeedback.className = "join-status error";
    showToast("Sunucuya ulaşılamadı");
    return null;
  }
}

async function pushPositionToServer(pos, useKeepalive = false) {
  if (!state.syncCode || !pos?.locId) return false;
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/api/sync/${encodeURIComponent(state.syncCode)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        keepalive: useKeepalive,
        body: JSON.stringify({
          locId: pos.locId,
          excerpt: pos.excerpt || "",
          source: pos.source || "auto",
          deviceId: state.deviceId,
          updatedAt: pos.updatedAt || Date.now(),
        }),
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.lastSyncedAt = Math.max(state.lastSyncedAt, data.position?.updatedAt || Date.now());
    updateSyncIndicators(true);
    return true;
  } catch {
    updateSyncIndicators(false);
    return false;
  }
}

async function pullAllPositionsFromServer(overrideCode = null, forceOverwrite = false) {
  const code = overrideCode || state.syncCode;
  if (!code) return null;
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/api/sync/${encodeURIComponent(code)}?book=*`,
      { cache: "no-store" }
    );
    if (res.status === 404) return { notFound: true };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    updateSyncIndicators(true);

    for (const [bId, remote] of Object.entries(data.positions || {})) {
      const local = state.positions[bId];
      if (forceOverwrite || !local || remote.updatedAt >= (local.updatedAt || 0) || (remote.source === "manual" && local.source !== "manual")) {
        state.positions[bId] = {
          ...remote,
          ratio: local?.ratio ?? 0.14,
        };
      }
    }
    persistPositions();
    if (data.highlights) mergeRemoteHighlights(data.highlights);
    return data;
  } catch {
    updateSyncIndicators(false);
    return null;
  }
}

async function pullBookPositionFromServer(bookId, autoJump = false) {
  if (!state.syncCode || !bookId) return null;
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/api/sync/${encodeURIComponent(state.syncCode)}?book=${encodeURIComponent(bookId)}`,
      { cache: "no-store" }
    );
    if (res.status === 404) return { notFound: true };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    updateSyncIndicators(true);
    if (data.highlights) {
      mergeRemoteHighlights(data.highlights);
      if (state.view === "reader" && state.activeBook?.book_id === bookId) {
        applyBookHighlights(bookId);
      }
    }

    const remote = data.position;
    if (!remote?.locId) return data;

    const local = state.positions[bookId];
    const localUpdated = local?.updatedAt || 0;
    const isFromOtherDevice = remote.deviceId && remote.deviceId !== state.deviceId;
    const isNewer = remote.updatedAt > Math.max(localUpdated, state.lastSyncedAt);

    if (autoJump) {
      state.lastSyncedAt = remote.updatedAt;
      saveBookPosition(bookId, remote);
      applyDogEarVisualFromPos(remote);
      scrollToLoc(remote.locId, true);
      return data;
    }

    if (isFromOtherDevice && isNewer && remote.locId !== state.currentLoc && state.view === "reader") {
      state.lastSyncedAt = remote.updatedAt;
      state.pendingRemotePos = remote;
      saveBookPosition(bookId, remote);
      applyDogEarVisualFromPos(remote);
      els.remoteText.textContent = "Diğer cihazda konum güncellendi.";
      els.remoteNotice.hidden = false;
    }

    return data;
  } catch {
    return null;
  }
}

function startPolling() {
  clearInterval(state.pollTimer);
  if (!state.syncCode) return;
  state.pollTimer = setInterval(() => {
    if (document.visibilityState === "visible" && state.view === "reader" && state.activeBook) {
      pullBookPositionFromServer(state.activeBook.book_id, false);
    }
  }, 5000);
}

// ---------- Sync Modal & QR ----------
function getPairingUrl() {
  const base = window.location.href.split("#")[0].split("?")[0];
  return `${base}?sync=${encodeURIComponent(state.syncCode)}`;
}

function renderQrSvg(url) {
  if (typeof window.qrcode !== "function") {
    els.qrBox.textContent = "—";
    return;
  }
  const qr = window.qrcode(0, "M");
  qr.addData(url);
  qr.make();
  els.qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

function renderSyncModal() {
  if (!state.syncCode) {
    els.syncCodeDisplay.textContent = "———";
    els.qrBox.textContent = "…";
    return;
  }
  els.syncCodeDisplay.textContent = state.syncCode;
  renderQrSvg(getPairingUrl());
  updateSavedControls();
}

async function openSyncModal() {
  closeAppearancePopover();
  els.syncModal.hidden = false;
  els.joinFeedback.textContent = "";
  els.joinFeedback.className = "join-status";
  captureCurrentReaderPositionIfMissing();
  if (!state.syncCode) {
    await createSyncSession();
  } else {
    renderSyncModal();
    await pushAllLocalStateToServer();
    if (state.activeBook) pullBookPositionFromServer(state.activeBook.book_id, false);
  }
}

function closeSyncModal() {
  els.syncModal.hidden = true;
}

function pickBestSyncedBook(positionsObj) {
  const list = Object.values(positionsObj || {}).filter((p) => p && p.bookId && p.locId);
  if (!list.length) return null;
  // Prefer manual (folded dog-ear) positions over default :0.1:1 / :1.1:1 auto starts
  const score = (p) => {
    const isManual = p.source === "manual" ? 1 : 0;
    const isNonStart = !/:(?:0\.1|1\.1):1$/.test(p.locId) ? 1 : 0;
    return { isManual, isNonStart, ts: p.updatedAt || 0 };
  };
  list.sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    if (sb.isManual !== sa.isManual) return sb.isManual - sa.isManual;
    if (sb.isNonStart !== sa.isNonStart) return sb.isNonStart - sa.isNonStart;
    return sb.ts - sa.ts;
  });
  return list[0];
}

async function joinWithCode(rawCode, fromUrl = false) {
  const code = normalizeSyncCodeInput(rawCode);
  if (!/^[A-Z0-9]{3,12}-[A-Z0-9]{3,8}$/.test(code)) {
    if (!fromUrl) {
      els.joinFeedback.textContent = "Geçersiz kod biçimi (ör. ZIRVE-JTDK).";
      els.joinFeedback.className = "join-status error";
    }
    return;
  }

  if (!fromUrl) {
    els.joinFeedback.textContent = "Bağlanıyor…";
    els.joinFeedback.className = "join-status";
  }

  const allData = await pullAllPositionsFromServer(code, true);

  if (!allData) {
    if (!fromUrl) {
      els.joinFeedback.textContent = "Sunucuya ulaşılamadı (mobil ağ / ISP engeli olabilir).";
      els.joinFeedback.className = "join-status error";
    } else {
      showToast("Sunucuya ulaşılamadı");
    }
    return;
  }

  if (allData.notFound) {
    if (!fromUrl) {
      els.joinFeedback.textContent = "Kod bulunamadı.";
      els.joinFeedback.className = "join-status error";
    }
    return;
  }

  state.syncCode = code;
  localStorage.setItem(STORAGE.syncCode, code);

  renderSyncModal();
  updateSyncIndicators(true);
  startPolling();

  const remoteCount = Object.keys(allData.positions || {}).length;
  const bestRemote = pickBestSyncedBook(allData.positions);

  if (!fromUrl) {
    els.joinFeedback.textContent =
      remoteCount > 0
        ? `Bağlandı · ${code} (${remoteCount} kitap senkron)`
        : `Bağlandı · ${code} (henüz kayıtlı sayfa yok)`;
    els.joinFeedback.className = "join-status";
    els.joinCodeInput.value = "";
    setTimeout(closeSyncModal, 750);
  }

  if (state.view === "reader" && state.activeBook) {
    applyBookHighlights(state.activeBook.book_id);
    const pos = allData.positions?.[state.activeBook.book_id];
    if (pos?.locId) {
      applyDogEarVisualFromPos(pos);
      scrollToLoc(pos.locId, true);
    } else if (bestRemote?.bookId && bestRemote.bookId !== state.activeBook.book_id) {
      navigateTo(`#/read/${bestRemote.bookId}`);
    }
  } else if (bestRemote?.bookId) {
    navigateTo(`#/read/${bestRemote.bookId}`);
  } else if (state.view === "author" && state.activeAuthor) {
    renderBooksGrid(state.activeAuthor);
  } else if (state.view === "marks") {
    renderMarksPage();
  }
  showToast(`Eşleştirildi · ${code}`);
}

// ---------- TOC Drawer ----------
function openToc() {
  closeAppearancePopover();
  els.tocScrim.hidden = false;
  els.tocDrawer.classList.add("open");
  els.tocDrawer.setAttribute("aria-hidden", "false");
}

function closeToc() {
  els.tocScrim.hidden = true;
  els.tocDrawer.classList.remove("open");
  els.tocDrawer.setAttribute("aria-hidden", "true");
}

// ---------- Events ----------
function bindEvents() {
  window.addEventListener("hashchange", handleRoute);

  els.authorBackBtn.addEventListener("click", () => navigateTo("#/"));
  els.readerBackBtn.addEventListener("click", () => {
    if (state.activeAuthor) navigateTo(`#/author/${state.activeAuthor.id}`);
    else navigateTo("#/");
  });

  els.tocBtn.addEventListener("click", openToc);
  els.tocCloseBtn.addEventListener("click", closeToc);
  els.tocScrim.addEventListener("click", closeToc);

  els.appearanceBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAppearancePopover();
  });

  els.fontOptions.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-font]");
    if (btn) applyFont(btn.dataset.font);
  });

  els.themeOptions.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-theme]");
    if (btn) applyTheme(btn.dataset.theme);
  });

  els.footnoteOptions.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fn]");
    if (btn) applyAutoFootnotes(btn.dataset.fn === "on");
  });

  els.fontDecBtn.addEventListener("click", () => {
    const cur = parseInt(localStorage.getItem(STORAGE.fontSize) || "19", 10);
    applyFontSize(cur - 1);
  });

  els.fontIncBtn.addEventListener("click", () => {
    const cur = parseInt(localStorage.getItem(STORAGE.fontSize) || "19", 10);
    applyFontSize(cur + 1);
  });

  els.zenToggleBtn.addEventListener("click", () => setZenMode(!state.zenMode));

  els.librarySyncBtn.addEventListener("click", openSyncModal);
  els.readerSyncBtn.addEventListener("click", openSyncModal);
  els.syncCloseBtn.addEventListener("click", closeSyncModal);
  els.syncModal.addEventListener("click", (e) => {
    if (e.target === els.syncModal) closeSyncModal();
  });

  els.copyCodeBtn.addEventListener("click", async () => {
    if (!state.syncCode) return;
    await navigator.clipboard.writeText(state.syncCode);
    showToast("Kopyalandı");
  });

  els.copyLinkBtn.addEventListener("click", async () => {
    if (!state.syncCode) return;
    await navigator.clipboard.writeText(getPairingUrl());
    showToast("Link kopyalandı");
  });

  els.newCodeBtn.addEventListener("click", async () => {
    await createSyncSession();
    if (state.syncCode) showToast(`Yeni kod · ${state.syncCode}`);
  });

  els.joinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    joinWithCode(els.joinCodeInput.value, false);
  });

  els.jumpSavedBtn.addEventListener("click", () => {
    const bookId = state.activeBook?.book_id;
    const pos = bookId ? state.positions[bookId] : null;
    closeAppearancePopover();
    if (pos?.locId) scrollToLoc(pos.locId, false);
  });

  els.remoteJumpBtn.addEventListener("click", () => {
    if (state.pendingRemotePos?.locId) {
      applyDogEarVisualFromPos(state.pendingRemotePos);
      scrollToLoc(state.pendingRemotePos.locId, false);
    }
    els.remoteNotice.hidden = true;
  });

  els.remoteDismissBtn.addEventListener("click", () => {
    els.remoteNotice.hidden = true;
  });

  // Reader clicks: dog-ear corner OR paragraph German toggle (never paints words!)
  els.bookContent.addEventListener("click", (e) => {
    hideContextMenu();

    const dogBtn = e.target.closest(".dogear-btn");
    if (dogBtn) {
      e.stopPropagation();
      const unit = dogBtn.closest(".para-unit");
      if (unit) toggleDogEar(unit);
      return;
    }

    if (e.target.closest(".para-drawer") || e.target.closest(".para-footnotes")) return;

    // Don't toggle German drawer if the user just dragged a text selection
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

    const pEl = e.target.closest(".para-text");
    if (!pEl) return;
    const unit = pEl.closest(".para-unit");
    if (unit) toggleParaDrawer(unit);
  });

  // Right-click on selected passage OR existing highlighted passage
  els.bookContent.addEventListener("contextmenu", (e) => {
    const selData = getSelectionInBook();
    const hlWord = e.target.closest(".w.hl");
    const existingMarkId = hlWord?.dataset.markId || null;

    if (selData) {
      e.preventDefault();
      state.pendingSelection = selData;
      showContextMenu(e.clientX, e.clientY, true, existingMarkId);
    } else if (existingMarkId) {
      e.preventDefault();
      state.pendingSelection = null;
      showContextMenu(e.clientX, e.clientY, false, existingMarkId);
    } else {
      hideContextMenu();
    }
  });

  els.ctxHighlightBtn.addEventListener("click", () => {
    if (state.pendingSelection) {
      addHighlight(state.pendingSelection);
      state.pendingSelection = null;
    }
  });

  els.ctxRemoveBtn.addEventListener("click", () => {
    if (state.pendingRemoveMarkId && state.activeBook) {
      removeHighlight(state.activeBook.book_id, state.pendingRemoveMarkId);
    }
  });

  // Touch/mobile selection bar (no right-click on phones)
  const isTouch = window.matchMedia && window.matchMedia("(hover: none)").matches;
  if (isTouch) {
    document.addEventListener("selectionchange", () => {
      if (state.view !== "reader") {
        hideSelectionBar();
        return;
      }
      const selData = getSelectionInBook();
      if (selData) {
        state.pendingSelection = selData;
        els.selBar.hidden = false;
      } else {
        hideSelectionBar();
      }
    });
  }

  els.selHighlightBtn.addEventListener("click", () => {
    const selData = getSelectionInBook() || state.pendingSelection;
    if (selData) {
      addHighlight(selData);
      state.pendingSelection = null;
    }
  });

  // Global outside click & keyboard shortcuts
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#appearancePopover") && !e.target.closest("#appearanceBtn")) {
      closeAppearancePopover();
    }
    if (!e.target.closest("#ctxMenu")) {
      hideContextMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;

    if (e.key === "Escape") {
      hideContextMenu();
      closeAppearancePopover();
      closeSyncModal();
      closeToc();
      if (state.zenMode) setZenMode(false);
    } else if ((e.key === "z" || e.key === "Z") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (state.view === "reader") setZenMode(!state.zenMode);
    }
  });

  window.addEventListener("scroll", onScroll, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      const bookId = state.activeBook?.book_id;
      if (state.view === "reader" && bookId && state.syncCode && state.currentLoc) {
        if (state.positions[bookId]?.source !== "manual") {
          pushPositionToServer(
            {
              locId: state.currentLoc,
              excerpt: "",
              source: "auto",
              deviceId: state.deviceId,
              updatedAt: Date.now(),
            },
            true
          );
        }
      }
    } else if (document.visibilityState === "visible") {
      if (state.syncCode && state.view === "reader" && state.activeBook) {
        pullBookPositionFromServer(state.activeBook.book_id, false);
      }
    }
  });
}

// ---------- Boot ----------
async function boot() {
  initAppearance();
  bindEvents();

  try {
    const res = await fetch(CATALOG_URL, { cache: "no-cache" });
    state.catalog = await res.json();
  } catch {
    state.catalog = { siteTitle: "Araragi Project", authors: [] };
  }

  const params = new URLSearchParams(window.location.search);
  const urlSync = params.get("sync");
  if (urlSync) {
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    await joinWithCode(urlSync, true);
    if (!window.location.hash) await handleRoute();
    return;
  }

  if (state.syncCode) {
    updateSyncIndicators(true);
    await pullAllPositionsFromServer();
    startPolling();
  } else {
    updateSyncIndicators(false);
  }

  await handleRoute();
}

boot();
