/**
 * PromptForge – Frontend v2
 * Features: two-scene crossfade, forge-letter title animation,
 * mascot messages, spark particles, typewriter output reveal,
 * full error handling, offline detection.
 */

/* ─────────────────────────────────────────────────────────────
   Constants
───────────────────────────────────────────────────────────── */
const API_ENDPOINT  = "/enhance";
const MAX_CHARS     = 3000;
const CHAR_WARN_PCT = 0.85;
const COPY_RESET_MS = 2000;

/* ─────────────────────────────────────────────────────────────
   DOM References
───────────────────────────────────────────────────────────── */
const sceneLanding      = document.getElementById("sceneLanding");
const sceneForge        = document.getElementById("sceneForge");

const enhanceBtn        = document.getElementById("enhanceBtn");
const userPrompt        = document.getElementById("userPrompt");
const btnText           = document.getElementById("btnText");
const charCount         = document.getElementById("charCount");
const charNum           = document.getElementById("charNum");
const errorBanner       = document.getElementById("errorBanner");
const errorMessage      = document.getElementById("errorMessage");
const errorClose        = document.getElementById("errorClose");

const forgingState      = document.getElementById("forgingState");
const resultState       = document.getElementById("resultState");
const forgeStatusLabel  = document.getElementById("forgeStatusLabel");
const forgeProgressFill = document.getElementById("forgeProgressFill");
const forgeTip          = document.getElementById("forgeTip");

const outputText        = document.getElementById("outputText");
const modelBadge        = document.getElementById("modelUsedBadge");
const latencyBadge      = document.getElementById("latencyBadge");
const copyBtn           = document.getElementById("copyBtn");
const copyLabel         = document.getElementById("copyLabel");
const backBtn           = document.getElementById("backBtn");
const forgeAnotherBtn   = document.getElementById("forgeAnotherBtn");

const sparksEl          = document.getElementById("sparks");
const mascotMsg         = document.getElementById("mascotMsg");
const sparkCanvas       = document.getElementById("sparkCanvas");

// Left panel elements
const currentPromptBox  = document.getElementById("currentPromptBox");
const historyList       = document.getElementById("historyList");
const historyEmpty      = document.getElementById("historyEmpty");
const clearHistoryBtn   = document.getElementById("clearHistoryBtn");
const resultOutputWrap  = document.getElementById("resultOutputWrap");

/* ─────────────────────────────────────────────────────────────
   State
───────────────────────────────────────────────────────────── */
let isProcessing = false;
let copyTimeout  = null;
let progressInterval = null;
let sparkInterval    = null;

// In-memory prompt history (persists for the session)
const promptHistory = []; // { prompt, timestamp }

/* ─────────────────────────────────────────────────────────────
   1. Ambient canvas (landing background orbs)
───────────────────────────────────────────────────────────── */
(function initAmbientCanvas() {
  const canvas = document.getElementById("ambientCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const ORBS = [
    { x: 0.15, y: 0.2,  r: 0.38, color: "rgba(214,163,74,0.07)",  speed: 0.00011 },
    { x: 0.82, y: 0.78, r: 0.30, color: "rgba(62,207,142,0.04)",   speed: 0.00008 },
    { x: 0.55, y: 0.42, r: 0.26, color: "rgba(214,163,74,0.04)",   speed: 0.00014 },
  ];

  let t = 0;

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    t++;
    ORBS.forEach((orb, i) => {
      const phase = t * orb.speed * Math.PI * 2;
      const ox = (orb.x + Math.sin(phase + i) * 0.09) * canvas.width;
      const oy = (orb.y + Math.cos(phase + i * 1.4) * 0.07) * canvas.height;
      const rad = orb.r * Math.min(canvas.width, canvas.height);
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, rad);
      g.addColorStop(0, orb.color);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }

  window.addEventListener("resize", resize, { passive: true });
  resize();
  draw();
})();

/* ─────────────────────────────────────────────────────────────
   2. Title forge animation — letters appear one by one with sparks
───────────────────────────────────────────────────────────── */
(function initTitleForge() {
  const w1el = document.getElementById("forgeWord1");
  const w2el = document.getElementById("forgeWord2");
  const r1el = document.getElementById("titleRest1");
  const r2el = document.getElementById("titleRest2");
  if (!w1el) return;

  const word1 = "Forge";
  const word2 = "perfect";

  // Build letter spans
  function buildLetterSpans(el, word) {
    el.innerHTML = "";
    return word.split("").map((ch, i) => {
      const span = document.createElement("span");
      span.className = "forge-letter";
      span.textContent = ch;
      span.style.transitionDelay = `${i * 40}ms`;
      el.appendChild(span);
      return span;
    });
  }

  const letters1 = buildLetterSpans(w1el, word1);
  const letters2 = buildLetterSpans(w2el, word2);

  r1el.textContent = " the";
  r2el.textContent = " prompt";

  // Stagger reveal with a spark burst per letter
  let idx = 0;
  const allLetters = [...letters1, ...letters2];
  const boundary = letters1.length; // after this index, switch to word2 group

  function revealNext() {
    if (idx >= allLetters.length) {
      // Reveal the rest-of-line words
      setTimeout(() => {
        r1el.classList.add("visible");
        r2el.classList.add("visible");
      }, 80);
      return;
    }

    const span = allLetters[idx];
    span.classList.add("lit");
    emitMiniSpark(span);

    idx++;
    // Slight pause at word boundary for drama
    const delay = (idx === boundary) ? 200 : 80;
    setTimeout(revealNext, delay);
  }

  // Start after a short intro delay
  setTimeout(revealNext, 400);
})();

/**
 * Emit a tiny spark burst near a letter element.
 */
function emitMiniSpark(el) {
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top  + rect.height / 2;

  for (let i = 0; i < 3; i++) {
    const spark = document.createElement("div");
    spark.className = "spark";
    const angle  = (Math.random() * Math.PI * 2);
    const dist   = 16 + Math.random() * 20;
    spark.style.setProperty("--sx", `${Math.cos(angle) * dist}px`);
    spark.style.setProperty("--sy", `${Math.sin(angle) * dist}px`);
    spark.style.left = `${cx + window.scrollX}px`;
    spark.style.top  = `${cy + window.scrollY}px`;
    spark.style.position = "fixed";
    spark.style.zIndex = "9999";
    document.body.appendChild(spark);
    spark.addEventListener("animationend", () => spark.remove(), { once: true });
  }
}

/* ─────────────────────────────────────────────────────────────
   3. Mascot message rotation
───────────────────────────────────────────────────────────── */
const IDLE_MESSAGES = [
  "Ready to forge!",
  "Paste your idea ✦",
  "I'll make it precise!",
  "Let's engineer that prompt.",
  "Ctrl+Enter works too!",
];

let msgIdx = 0;
setInterval(() => {
  msgIdx = (msgIdx + 1) % IDLE_MESSAGES.length;
  const el = mascotMsg;
  if (!el) return;
  el.style.opacity = "0";
  setTimeout(() => {
    el.textContent = IDLE_MESSAGES[msgIdx];
    el.style.opacity = "1";
  }, 300);
}, 4000);

// React to typing
userPrompt.addEventListener("input", () => {
  const len = userPrompt.value.trim().length;
  if (mascotMsg) {
    mascotMsg.style.opacity = "0";
    setTimeout(() => {
      mascotMsg.textContent = len > 30
        ? "Looking good, keep going!"
        : len > 0
        ? "Tell me more…"
        : "Ready to forge!";
      mascotMsg.style.opacity = "1";
    }, 200);
  }
  updateCharCount();
});

/* ─────────────────────────────────────────────────────────────
   4. Char counter
───────────────────────────────────────────────────────────── */
function updateCharCount() {
  const len = userPrompt.value.length;
  charNum.textContent = len.toLocaleString();
  charCount.classList.toggle("warn", len > MAX_CHARS * CHAR_WARN_PCT);
}

/* ─────────────────────────────────────────────────────────────
   5. Keyboard shortcut
───────────────────────────────────────────────────────────── */
userPrompt.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault();
    if (!isProcessing) enhancePrompt();
  }
});

/* ─────────────────────────────────────────────────────────────
   6. Button / nav handlers
───────────────────────────────────────────────────────────── */
enhanceBtn.addEventListener("click", () => {
  if (!isProcessing) enhancePrompt();
});

backBtn.addEventListener("click", () => {
  goToScene("landing");
});

forgeAnotherBtn.addEventListener("click", () => {
  goToScene("landing");
  userPrompt.value = "";
  updateCharCount();
  outputText.textContent = "";
  resultOutputWrap.classList.add("hidden");
});

errorClose.addEventListener("click", hideError);

copyBtn.addEventListener("click", handleCopy);

/* ─────────────────────────────────────────────────────────────
   7. Scene transitions (cinematic crossfade)
───────────────────────────────────────────────────────────── */
function goToScene(name) {
  if (name === "forge") {
    sceneLanding.style.opacity = "0";
    sceneLanding.style.transform = "translateY(-16px)";
    sceneLanding.style.pointerEvents = "none";
    setTimeout(() => {
      sceneLanding.classList.add("scene--hidden");
      sceneLanding.style.opacity = "";
      sceneLanding.style.transform = "";

      sceneForge.classList.remove("scene--hidden");
      sceneForge.style.opacity = "0";
      sceneForge.style.transform = "translateY(16px)";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          sceneForge.style.transition = "opacity 0.5s ease, transform 0.5s ease";
          sceneForge.style.opacity = "1";
          sceneForge.style.transform = "translateY(0)";
          sceneForge.style.pointerEvents = "";
          setTimeout(() => { sceneForge.style.transition = ""; }, 550);
        });
      });
    }, 280);

  } else {
    // landing
    sceneForge.style.opacity = "0";
    sceneForge.style.transform = "translateY(12px)";
    sceneForge.style.pointerEvents = "none";
    setTimeout(() => {
      sceneForge.classList.add("scene--hidden");
      sceneForge.style.opacity = "";
      sceneForge.style.transform = "";
      stopSparks();

      sceneLanding.classList.remove("scene--hidden");
      sceneLanding.style.opacity = "0";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          sceneLanding.style.transition = "opacity 0.45s ease";
          sceneLanding.style.opacity = "1";
          sceneLanding.style.pointerEvents = "";
          setTimeout(() => { sceneLanding.style.transition = ""; }, 480);
        });
      });
    }, 260);
  }
}

/* ─────────────────────────────────────────────────────────────
   8. Forge status steps (simulated progress while API runs)
───────────────────────────────────────────────────────────── */
const FORGE_STEPS = [
  { label: "Analysing your prompt",          tip: "Identifying task type and constraints",     pct: 12 },
  { label: "Extracting intent & constraints", tip: "Preserving your original goal precisely",   pct: 28 },
  { label: "Applying prompt engineering",    tip: "Adding structure where it improves clarity", pct: 48 },
  { label: "Optimising for first-try execution", tip: "Removing ambiguity and contradictions", pct: 65 },
  { label: "Final pass — polishing output",  tip: "Verifying precision and conciseness",        pct: 82 },
  { label: "Almost there",                   tip: "Wrapping it all together…",                  pct: 94 },
];

function startForgeProgress() {
  let step = 0;

  function applyStep(s) {
    forgeStatusLabel.style.opacity = "0";
    forgeTip.style.opacity = "0";
    setTimeout(() => {
      forgeStatusLabel.textContent = s.label;
      forgeTip.textContent = s.tip;
      forgeProgressFill.style.width = `${s.pct}%`;
      const progressTrack = document.querySelector(".forge-progress-track");
      if (progressTrack) progressTrack.setAttribute("aria-valuenow", s.pct);
      forgeStatusLabel.style.opacity = "1";
      forgeTip.style.opacity = "1";
    }, 200);
  }

  applyStep(FORGE_STEPS[0]);
  progressInterval = setInterval(() => {
    step = Math.min(step + 1, FORGE_STEPS.length - 1);
    applyStep(FORGE_STEPS[step]);
    if (step === FORGE_STEPS.length - 1) clearInterval(progressInterval);
  }, 1800);
}

function stopForgeProgress() {
  clearInterval(progressInterval);
  forgeProgressFill.style.width = "100%";
}

/* ─────────────────────────────────────────────────────────────
   9. Spark particle emitter (forge page)
───────────────────────────────────────────────────────────── */
function startSparks() {
  sparkCanvas.classList.add("active");
  sparkInterval = setInterval(() => {
    if (!sparksEl) return;
    for (let i = 0; i < 2; i++) {
      const spark = document.createElement("div");
      spark.className = "spark";
      const angle = (Math.random() * Math.PI * 2);
      const dist  = 30 + Math.random() * 55;
      spark.style.setProperty("--sx", `${Math.cos(angle) * dist}px`);
      spark.style.setProperty("--sy", `${Math.sin(angle) * dist}px`);
      // Position relative to sparksEl container centre
      spark.style.left = "50%";
      spark.style.top  = "50%";
      sparksEl.appendChild(spark);
      spark.addEventListener("animationend", () => spark.remove(), { once: true });
    }
  }, 180);
}

function stopSparks() {
  clearInterval(sparkInterval);
  sparkCanvas.classList.remove("active");
  if (sparksEl) sparksEl.innerHTML = "";
}

/* ─────────────────────────────────────────────────────────────
   9b. History helpers
───────────────────────────────────────────────────────────── */

function addToHistory(prompt) {
  promptHistory.unshift({ prompt, timestamp: new Date() });
  renderHistory();
}

function renderHistory() {
  if (promptHistory.length === 0) {
    historyEmpty.style.display = "";
    return;
  }
  historyEmpty.style.display = "none";
  // Re-render all items
  // Remove existing items (keep the empty placeholder)
  Array.from(historyList.querySelectorAll(".history-item")).forEach(el => el.remove());

  promptHistory.forEach((entry, idx) => {
    const li = document.createElement("li");
    li.className = "history-item";
    li.title = entry.prompt;
    li.setAttribute("role", "button");
    li.setAttribute("tabindex", "0");
    li.setAttribute("aria-label", `History item ${idx + 1}: ${entry.prompt.slice(0, 60)}`);

    const timeStr = entry.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    li.innerHTML = `
      <span class="history-item-num">#${promptHistory.length - idx}</span>
      <span class="history-item-text">${escapeHtml(entry.prompt)}</span>
      <span class="history-item-time">${timeStr}</span>
    `;

    // Click to re-use prompt
    li.addEventListener("click", () => reuseHistoryItem(entry.prompt));
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") reuseHistoryItem(entry.prompt);
    });

    historyList.appendChild(li);
  });
}

function reuseHistoryItem(prompt) {
  goToScene("landing");
  setTimeout(() => {
    userPrompt.value = prompt;
    updateCharCount();
    userPrompt.focus();
  }, 500);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

clearHistoryBtn.addEventListener("click", () => {
  promptHistory.length = 0;
  Array.from(historyList.querySelectorAll(".history-item")).forEach(el => el.remove());
  historyEmpty.style.display = "";
});

/* ─────────────────────────────────────────────────────────────
   10. Main enhance function
───────────────────────────────────────────────────────────── */
async function enhancePrompt() {
  const prompt = userPrompt.value.trim();

  if (!prompt) {
    showError("Please enter a prompt before forging.");
    userPrompt.focus();
    return;
  }
  if (prompt.length > MAX_CHARS) {
    showError(`Prompt exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`);
    return;
  }

  hideError();
  isProcessing = true;
  enhanceBtn.disabled = true;
  btnText.textContent = "Forging…";

  // Populate left panel — current prompt
  currentPromptBox.textContent = prompt;
  resultOutputWrap.classList.add("hidden");
  outputText.textContent = "";

  // Add to history
  addToHistory(prompt);

  // Transition to forge scene
  goToScene("forge");

  // Show forging state, hide result
  forgingState.style.display = "";
  resultState.classList.add("hidden");

  // Start progress + sparks
  startForgeProgress();
  startSparks();

  try {
    const response = await fetch(API_ENDPOINT, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ prompt }),
      signal:  AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      let detail = `Server error (${response.status}).`;
      try {
        const err = await response.json();
        if (err?.detail) detail = err.detail;
      } catch { /* ignore */ }
      throw new Error(detail);
    }

    const data = await response.json();
    if (!data?.enhanced_prompt) throw new Error("Received an empty response from the server.");

    // Small pause so final step reads visually
    await delay(600);

    stopForgeProgress();
    stopSparks();

    // Swap states — robot goes happy on right, output appears on left
    forgingState.style.display = "none";
    resultState.classList.remove("hidden");

    // Populate badges
    if (data.model_used) {
      modelBadge.textContent = data.model_used.replace("deepseek-ai/", "");
    }
    latencyBadge.textContent = data.latency_ms ? `${(data.latency_ms / 1000).toFixed(1)}s` : "";

    // Show result output in left panel
    resultOutputWrap.classList.remove("hidden");

    // Typewriter reveal in left panel
    typewriterReveal(outputText, data.enhanced_prompt);

  } catch (err) {
    stopForgeProgress();
    stopSparks();

    // Go back to landing and show error
    goToScene("landing");
    await delay(500);

    if (err.name === "TimeoutError" || err.name === "AbortError") {
      showError("The request timed out. Please check your connection and try again.");
    } else if (!navigator.onLine) {
      showError("You appear to be offline. Please check your connection.");
    } else {
      showError(err.message || "An unexpected error occurred. Please try again.");
    }

  } finally {
    isProcessing = false;
    enhanceBtn.disabled = false;
    btnText.textContent = "Forge Prompt";
  }
}

/* ─────────────────────────────────────────────────────────────
   11. Typewriter reveal
───────────────────────────────────────────────────────────── */
function typewriterReveal(el, text) {
  el.textContent = "";
  el.classList.add("typing");

  const CHUNK = 5;
  let i = 0;

  function tick() {
    if (i < text.length) {
      el.textContent += text.slice(i, i + CHUNK);
      i += CHUNK;
      // Auto-scroll output as text grows
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(tick);
    } else {
      el.textContent = text;
      el.classList.remove("typing");
    }
  }
  requestAnimationFrame(tick);
}

/* ─────────────────────────────────────────────────────────────
   12. Copy
───────────────────────────────────────────────────────────── */
async function handleCopy() {
  const text = outputText.textContent;
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    setCopied();
  } catch {
    try {
      const range = document.createRange();
      range.selectNodeContents(outputText);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("copy");
      sel.removeAllRanges();
      setCopied();
    } catch { /* silent fail */ }
  }
}

function setCopied() {
  clearTimeout(copyTimeout);
  copyBtn.classList.add("copied");
  copyLabel.textContent = "Copied!";
  copyTimeout = setTimeout(() => {
    copyBtn.classList.remove("copied");
    copyLabel.textContent = "Copy";
  }, COPY_RESET_MS);
}

/* ─────────────────────────────────────────────────────────────
   13. Error helpers
───────────────────────────────────────────────────────────── */
function showError(msg) {
  errorMessage.textContent = msg;
  errorBanner.classList.add("visible");
  errorBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function hideError() {
  errorBanner.classList.remove("visible");
}

/* ─────────────────────────────────────────────────────────────
   14. Utility
───────────────────────────────────────────────────────────── */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ─────────────────────────────────────────────────────────────
   15. Offline / online detection
───────────────────────────────────────────────────────────── */
window.addEventListener("offline", () => {
  showError("You're offline. Please check your internet connection.");
});

window.addEventListener("online", () => {
  if (errorMessage.textContent.includes("offline")) hideError();
});
