// --- MinHash & LSH Engine Constants ---
const NUM_HASHES = 128;
const SHINGLE_SIZE = 3;
const BANDS = 16;
const ROWS_PER_BAND = 8;
const PRIME = 4294967311;
const SIMILARITY_THRESHOLD = 0.40;

// Seed-aligned Hashing Coefficients LCG
const HASH_PARAMS = (() => {
  let seed = 42;
  const lcg = () => {
    seed = (1664525 * seed + 1013904223) & 0xffffffff;
    return seed >>> 0;
  };
  return Array.from({ length: NUM_HASHES }, () => [lcg() | 1, lcg()]);
})();

// djb2 hash function for string hashing
function hashString(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) & 0xffffffff;
  }
  return h >>> 0;
}

// Universal Hashing calculation
function universalHash(s, a, b) {
  const av = BigInt(a) * BigInt(s);
  const bv = BigInt(b);
  return Number((av + bv) % BigInt(PRIME));
}

// String Normalization
function normalize(text) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')     // strip URLs
    .replace(/[^a-z0-9\s]/g, ' ')       // strip punctuation
    .replace(/\s+/g, ' ')
    .trim();
}

// Word Shingling (trigrams)
function getShingles(normalizedText) {
  const words = normalizedText.split(' ').filter(Boolean);
  const shingles = new Set();
  
  for (let i = 0; i <= words.length - SHINGLE_SIZE; i++) {
    const gram = words.slice(i, i + SHINGLE_SIZE).join(' ');
    shingles.add(hashString(gram));
  }
  
  // Fallback: single words if text is too short
  if (shingles.size === 0) {
    for (const w of words) shingles.add(hashString(w));
  }
  
  return shingles;
}

// Signature Generation
function computeSignature(shinglesSet) {
  if (shinglesSet.size === 0) return new Array(NUM_HASHES).fill(0);
  
  return HASH_PARAMS.map(([a, b]) => {
    let minVal = Infinity;
    for (const s of shinglesSet) {
      const h = universalHash(s, a, b);
      if (h < minVal) minVal = h;
    }
    return minVal;
  });
}

// Band hashing for LSH
function hashBand(bandArray) {
  let h = 1000003;
  for (const v of bandArray) {
    h = ((h * 1000003) ^ v) & 0x7fffffff;
  }
  return h;
}

// --- Locality-Sensitive Hashing Index Class ---
class LSHIndex {
  constructor() {
    this.posts = new Map(); // id -> post object
    this.buckets = Array.from({ length: BANDS }, () => new Map()); // band -> bucketHash -> list of postIds
  }

  insert(post) {
    this.posts.set(post.id, post);
    
    for (let b = 0; b < BANDS; b++) {
      const start = b * ROWS_PER_BAND;
      const bandSig = post.signature.slice(start, start + ROWS_PER_BAND);
      const bHash = hashBand(bandSig);
      
      const bucket = this.buckets[b];
      if (!bucket.has(bHash)) {
        bucket.set(bHash, []);
      }
      bucket.get(bHash).push(post.id);
    }
  }

  query(signature) {
    const candidates = new Set();
    const bandMatches = new Array(BANDS).fill(null);

    for (let b = 0; b < BANDS; b++) {
      const start = b * ROWS_PER_BAND;
      const bandSig = signature.slice(start, start + ROWS_PER_BAND);
      const bHash = hashBand(bandSig);
      
      const bucket = this.buckets[b];
      if (bucket.has(bHash)) {
        const postIds = bucket.get(bHash);
        bandMatches[b] = { hash: bHash, count: postIds.length };
        for (const id of postIds) {
          candidates.add(id);
        }
      }
    }

    return { candidates: Array.from(candidates), bandMatches };
  }
}

// --- Preloaded Mock Database (Rich Feed Style) ---
const MOCK_POSTS = [
  {
    id: "post_1",
    subreddit: "r/Vanderbilt",
    title: "Vanderbilt MS CS Fall 2026 Admissions Megathread",
    body: "Welcome to the official admissions thread for Vanderbilt's MS CS program! Post your GPA, GRE, letters of recommendation, and when you heard back. Let's keep all admissions discussion in this thread.",
    author: "u/VandyGradMod",
    score: 184,
    createdAt: Date.now() - 3600000 * 48 // 2 days ago
  },
  {
    id: "post_2",
    subreddit: "r/Vanderbilt",
    title: "Official Vanderbilt MS CS 2026 Fall Admissions Thread",
    body: "This is the official thread for Vanderbilt MS in Computer Science graduate admissions for Fall 2026. Share your profile details like GPA, GRE scores, recommendation letters, and updates on your decision. Keep all discussions here.",
    author: "u/CSApplicant26",
    score: 12,
    createdAt: Date.now() - 3600000 * 24 // 1 day ago
  },
  {
    id: "post_3",
    subreddit: "r/Nashville",
    title: "Best restaurants near Vanderbilt campus in Nashville?",
    body: "Hey everyone, I'm visiting the Vanderbilt campus next week and wanted to get food recommendations. Looking for good hot chicken spots or nice dinner places in Midtown or downtown Nashville.",
    author: "u/FoodieTraveler",
    score: 45,
    createdAt: Date.now() - 3600000 * 12 // 12 hrs ago
  },
  {
    id: "post_4",
    subreddit: "r/programming",
    title: "AVX2 SIMD Hashing benchmarks for text processing",
    body: "I wrote a fast MinHash signature compiler in C++20. I noticed that compiling with -mavx2 on my x86 instance gives a massive throughput increase, processing thousands of documents concurrently.",
    author: "u/SystemsEngineer",
    score: 320,
    createdAt: Date.now() - 3600000 * 6 // 6 hrs ago
  },
  {
    id: "post_5",
    subreddit: "r/programming",
    title: "AVX2 SIMD Hashing benchmarks for documents",
    body: "I created a highly optimized MinHash compiler in C++20. Utilizing -mavx2 compilation on my x86 server yielded a huge increase in throughput, indexing several thousand streams simultaneously.",
    author: "u/CodeOptimiser",
    score: 8,
    createdAt: Date.now() - 3600000 * 2 // 2 hrs ago
  }
];

// Initialize Index and pre-load posts
const index = new LSHIndex();
MOCK_POSTS.forEach(p => {
  const norm = normalize(`${p.title} ${p.body}`);
  p.shingles = getShingles(norm);
  p.signature = computeSignature(p.shingles);
  index.insert(p);
});

// --- UI Logic & Event Handlers ---
document.addEventListener("DOMContentLoaded", () => {
  const dbList = document.getElementById("db-list");
  const dbCount = document.getElementById("db-count");
  const scanForm = document.getElementById("scan-form");
  const postTitleInput = document.getElementById("post-title");
  const postBodyInput = document.getElementById("post-body");
  
  // Results UI
  const resultsPanel = document.getElementById("results-panel");
  const statusBadge = document.getElementById("status-badge");
  const progressDial = document.getElementById("progress-dial");
  const similarityText = document.getElementById("similarity-percentage");
  const reportMessage = document.getElementById("report-message");
  const reportDescription = document.getElementById("report-description");
  const subStatsBox = document.getElementById("sub-stats-box");
  const statBandsCount = document.getElementById("stat-bands-count");
  const statCandidatesCount = document.getElementById("stat-candidates-count");
  const vennContainer = document.getElementById("venn-container");
  const vennOverlapCount = document.getElementById("venn-overlap-count");
  
  // Comparison Panes
  const comparisonContainer = document.getElementById("comparison-container");
  const paneInputText = document.getElementById("pane-input-text");
  const paneMatchText = document.getElementById("pane-match-text");
  
  // Accordion Details
  const shinglesCount = document.getElementById("shingles-count");
  const shinglesList = document.getElementById("shingles-list");
  const signatureHex = document.getElementById("signature-hex");
  const lshBucketsTable = document.getElementById("lsh-buckets-table");
  
  // Modals
  const addModal = document.getElementById("add-modal");
  const btnAddMock = document.getElementById("btn-add-mock");
  const btnCloseModal = document.getElementById("btn-close-modal");
  const btnCancelModal = document.getElementById("btn-cancel-modal");
  const addPostForm = document.getElementById("add-post-form");

  // Threshold Slider
  const thresholdSlider = document.getElementById("threshold-slider");
  const thresholdVal = document.getElementById("threshold-val");
  let currentThreshold = SIMILARITY_THRESHOLD;

  thresholdSlider.addEventListener("input", (e) => {
    currentThreshold = parseFloat(e.target.value) / 100;
    thresholdVal.textContent = `${e.target.value}%`;
  });

  // Onboarding / First load welcome flow
  const onboardingModal = document.getElementById("onboarding-modal");
  const btnStartOnboarding = document.getElementById("btn-start-onboarding");
  const btnScan = document.getElementById("btn-scan");

  if (!localStorage.getItem("repost-radar-onboarded")) {
    if (onboardingModal) onboardingModal.style.display = "flex";
    
    postTitleInput.value = "Official Vanderbilt MS CS 2026 Fall Admissions Thread (Repost)";
    postBodyInput.value = "This is the official thread for Vanderbilt MS in Computer Science graduate admissions for Fall 2026. Share your profile details like GPA, GRE scores, recommendation letters, and updates on your decision. Keep all discussions here.";
    
    if (btnScan) btnScan.classList.add("btn-pulse");
  }

  if (btnStartOnboarding && onboardingModal) {
    btnStartOnboarding.addEventListener("click", () => {
      onboardingModal.style.display = "none";
      localStorage.setItem("repost-radar-onboarded", "true");
    });
  }

  scanForm.addEventListener("submit", () => {
    if (btnScan) btnScan.classList.remove("btn-pulse");
  });

  // Load Database sidebar (Reddit Feed Card style)
  function renderDbList() {
    dbList.innerHTML = "";
    dbCount.textContent = index.posts.size;
    
    index.posts.forEach(post => {
      const item = document.createElement("div");
      item.className = "db-item";
      item.innerHTML = `
        <div class="db-votes">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m18 15-6-6-6 6"/></svg>
          <span class="score">${post.score || 0}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m6 9 6 6 6-6"/></svg>
        </div>
        <div class="db-content">
          <div class="db-header-row">
            <span class="db-subreddit">${post.subreddit || "r/general"}</span>
            <span class="db-author">• Posted by ${post.author}</span>
          </div>
          <h4>${escapeHTML(post.title)}</h4>
        </div>
      `;
      item.addEventListener("click", () => {
        postTitleInput.value = post.title;
        postBodyInput.value = post.body;
        
        // Highlight active item
        document.querySelectorAll(".db-item").forEach(el => el.classList.remove("active"));
        item.classList.add("active");
        
        // Switch tab to Live Paste if clicked from presets
        document.querySelector('[data-tab="live"]').click();
      });
      dbList.appendChild(item);
    });
  }
  renderDbList();

  // Reset/Clear Forms
  const redditLinkInput = document.getElementById("reddit-link");
  const btnFetchLink = document.getElementById("btn-fetch-link");

  document.getElementById("btn-clear-fields").addEventListener("click", () => {
    postTitleInput.value = "";
    postBodyInput.value = "";
    if (redditLinkInput) redditLinkInput.value = "";
    document.querySelectorAll(".db-item").forEach(el => el.classList.remove("active"));
    resultsPanel.style.display = "none";
    document.getElementById("console-logs-panel").style.display = "none";
  });

  // Reddit URL Auto-Fetch Integration
  if (btnFetchLink && redditLinkInput) {
    btnFetchLink.addEventListener("click", async () => {
      let url = redditLinkInput.value.trim();
      if (!url) {
        alert("Please paste a Reddit link first.");
        return;
      }
      
      if (!url.includes("reddit.com")) {
        alert("Please enter a valid reddit.com URL.");
        return;
      }

      const originalText = btnFetchLink.textContent;
      btnFetchLink.textContent = "Fetching...";
      btnFetchLink.disabled = true;

      try {
        let cleanUrl = url.split("?")[0];
        if (cleanUrl.endsWith("/")) {
          cleanUrl = cleanUrl.slice(0, -1);
        }
        if (!cleanUrl.endsWith(".json")) {
          cleanUrl += ".json";
        }

        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(cleanUrl)}`;
        const response = await fetch(proxyUrl);
        if (!response.ok) throw new Error("CORS Proxy request failed");
        
        const data = await response.json();
        if (!data.contents) throw new Error("Invalid response content");

        const redditData = JSON.parse(data.contents);
        
        if (Array.isArray(redditData) && redditData[0] && redditData[0].data.children[0]) {
          const postInfo = redditData[0].data.children[0].data;
          postTitleInput.value = postInfo.title || "";
          postBodyInput.value = postInfo.selftext || "";
          
          document.querySelectorAll(".db-item").forEach(el => el.classList.remove("active"));
          alert("Reddit post successfully fetched!");
        } else {
          throw new Error("Could not parse Reddit JSON format.");
        }
      } catch (err) {
        console.error(err);
        alert("Failed to fetch the Reddit post automatically. Please copy and paste the title and body manually!");
      } finally {
        btnFetchLink.textContent = originalText;
        btnFetchLink.disabled = false;
      }
    });
  }

  // Modal Action Toggles
  btnAddMock.addEventListener("click", () => addModal.style.display = "flex");
  const closeModal = () => {
    addModal.style.display = "none";
    addPostForm.reset();
  };
  btnCloseModal.addEventListener("click", closeModal);
  btnCancelModal.addEventListener("click", closeModal);
  
  addPostForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = document.getElementById("new-title").value;
    const body = document.getElementById("new-body").value;
    const author = document.getElementById("new-author").value;
    const subreddit = document.getElementById("new-subreddit").value;
    const score = parseInt(document.getElementById("new-score").value) || 0;
    const newId = `post_${Date.now()}`;
    
    const newPost = {
      id: newId,
      subreddit,
      title,
      body,
      author,
      score,
      createdAt: Date.now()
    };
    
    const norm = normalize(`${title} ${body}`);
    newPost.shingles = getShingles(norm);
    newPost.signature = computeSignature(newPost.shingles);
    
    index.insert(newPost);
    renderDbList();
    closeModal();
  });

  // Theme Toggle
  const themeToggle = document.getElementById("theme-toggle");
  themeToggle.addEventListener("click", () => {
    const currentTheme = document.documentElement.getAttribute("data-theme") || "light";
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", nextTheme);
    localStorage.setItem("color-scheme-v2", nextTheme);
  });

  // Tab switching
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      tabBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      
      const tabId = btn.getAttribute("data-tab");
      document.querySelectorAll(".tab-content").forEach(tc => tc.style.display = "none");
      document.getElementById(`tab-${tabId}`).style.display = "block";
    });
  });

  // Presets select handlers
  const presetCards = document.querySelectorAll(".preset-card");
  presetCards.forEach(card => {
    card.addEventListener("click", () => {
      const type = card.getAttribute("data-preset");
      if (type === "repost") {
        postTitleInput.value = "Official Vanderbilt MS CS Fall 2026 Admissions Megathread (Repost)";
        postBodyInput.value = "This is the official thread for Vanderbilt MS in Computer Science graduate admissions for Fall 2026. Share your profile details like GPA, GRE scores, recommendation letters, and updates on your decision. Keep all discussions here.";
      } else if (type === "code") {
        postTitleInput.value = "AVX2 SIMD Hashing benchmarks for documents";
        postBodyInput.value = "I created a highly optimized MinHash compiler in C++20. Utilizing -mavx2 compilation on my x86 server yielded a huge increase in throughput, indexing several thousand streams simultaneously.";
      } else if (type === "clean") {
        postTitleInput.value = "Best restaurants near Vanderbilt campus in Nashville?";
        postBodyInput.value = "Hey everyone, I'm visiting the Vanderbilt campus next week and wanted to get food recommendations. Looking for good hot chicken spots or nice dinner places in Midtown or downtown Nashville.";
      }
      
      document.querySelector('[data-tab="live"]').click();
      scanForm.dispatchEvent(new Event("submit"));
    });
  });

  // Accordion Logic
  document.querySelectorAll(".accordion-trigger").forEach(trigger => {
    trigger.addEventListener("click", () => {
      const item = trigger.parentElement;
      item.classList.toggle("active");
    });
  });

  // Close Results
  document.getElementById("btn-dismiss-results").addEventListener("click", () => {
    resultsPanel.style.display = "none";
  });

  // Hover synchronization event triggers
  comparisonContainer.addEventListener("mouseover", (e) => {
    const mark = e.target.closest("mark.match-shingle");
    if (mark) {
      const hash = mark.getAttribute("data-hash");
      if (hash) {
        document.querySelectorAll(`mark[data-hash="${hash}"]`).forEach(el => {
          el.classList.add("highlight-hover");
        });
      }
    }
  });

  comparisonContainer.addEventListener("mouseout", (e) => {
    const mark = e.target.closest("mark.match-shingle");
    if (mark) {
      const hash = mark.getAttribute("data-hash");
      if (hash) {
        document.querySelectorAll(`mark[data-hash="${hash}"]`).forEach(el => {
          el.classList.remove("highlight-hover");
        });
      }
    }
  });

  // Form Submit (Deduplication Scan with Node graph pulse animation)
  scanForm.addEventListener("submit", (e) => {
    e.preventDefault();
    
    const title = postTitleInput.value;
    const body = postBodyInput.value;
    
    resultsPanel.style.display = "none";
    const consoleLogsPanel = document.getElementById("console-logs-panel");
    const consoleLogs = document.getElementById("console-logs");
    
    consoleLogsPanel.style.display = "block";
    consoleLogs.innerHTML = "";
    
    // Reset flowchart nodes
    const nodeIds = ["node-ingest", "node-shingle", "node-minhash", "node-lsh", "node-jaccard", "node-verdict"];
    nodeIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.className = "flow-node";
      }
    });

    const steps = [
      { nodeId: "node-ingest", log: `> [1/6] Ingesting text stream (Title + Body)...` },
      { nodeId: "node-shingle", log: `> [2/6] Extracting trigram word shingles and computing djb2 hashes...` },
      { nodeId: "node-minhash", log: `> [3/6] Generating 128 universal hash variants for MinHash signature...` },
      { nodeId: "node-lsh", log: `> [4/6] Partitioning signature into 16 bands x 8 rows LSH tables...` },
      { nodeId: "node-jaccard", log: `> [5/6] Filtering bucket candidates & evaluating exact Jaccard similarity...` },
      { nodeId: "node-verdict", log: `> [6/6] Pipeline completed. Fetching results...` }
    ];

    let logIdx = 0;
    const runLogger = setInterval(() => {
      if (logIdx < steps.length) {
        const step = steps[logIdx];
        
        // Update Node Visualizer Graph
        if (logIdx > 0) {
          const prevEl = document.getElementById(steps[logIdx - 1].nodeId);
          if (prevEl) prevEl.className = "flow-node completed";
        }
        const activeEl = document.getElementById(step.nodeId);
        if (activeEl) activeEl.className = "flow-node active";

        // Print Logs
        const line = document.createElement("div");
        line.textContent = step.log;
        consoleLogs.appendChild(line);
        consoleLogs.scrollTop = consoleLogs.scrollHeight;
        
        logIdx++;
      } else {
        clearInterval(runLogger);
        // Highlight the final verdict node as completed
        const finalEl = document.getElementById(steps[steps.length - 1].nodeId);
        if (finalEl) finalEl.className = "flow-node completed";
        
        setTimeout(() => {
          consoleLogsPanel.style.display = "none";
          renderResults(title, body);
        }, 300);
      }
    }, 150);
  });

  function renderResults(title, body) {
    const normText = normalize(`${title} ${body}`);
    const shingles = getShingles(normText);
    const signature = computeSignature(shingles);
    
    // Query LSH index
    const { candidates, bandMatches } = index.query(signature);
    
    let bestMatch = null;
    let maxSimilarity = 0;
    
    candidates.forEach(candId => {
      const candidatePost = index.posts.get(candId);
      if (candidatePost) {
        const sim = calculateJaccard(signature, candidatePost.signature);
        if (sim > maxSimilarity) {
          maxSimilarity = sim;
          bestMatch = candidatePost;
        }
      }
    });

    resultsPanel.style.display = "block";
    resultsPanel.scrollIntoView({ behavior: "smooth" });

    // Similarity Score UI update
    const simPercent = Math.round(maxSimilarity * 100);
    similarityText.textContent = `${simPercent}%`;
    progressDial.style.background = `conic-gradient(var(--primary-color) ${simPercent * 3.6}deg, var(--card-border) 0deg)`;

    // Check status
    if (maxSimilarity >= currentThreshold && bestMatch) {
      statusBadge.textContent = "FLAGGED REPOST";
      statusBadge.className = "status-indicator flagged";
      reportMessage.textContent = `Warning: Near-Duplicate Detected (${simPercent}% match)!`;
      reportDescription.innerHTML = `This submission shares high similarities with an existing post in <b>${bestMatch.subreddit}</b> by <b>${bestMatch.author}</b>. The MinHash signatures collision rate crossed the threshold of ${Math.round(currentThreshold * 100)}%.`;
      
      // Venn diagram overlap count calculation
      vennContainer.style.display = "flex";
      const overlapSet = new Set([...shingles].filter(x => bestMatch.shingles.has(x)));
      vennOverlapCount.textContent = overlapSet.size;

      // Show side by side view with highlights
      comparisonContainer.style.display = "block";
      paneInputText.innerHTML = highlightShingles(title + "\n\n" + body, bestMatch.shingles);
      paneMatchText.innerHTML = highlightShingles(bestMatch.title + "\n\n" + bestMatch.body, shingles);
      
      // Stats
      subStatsBox.style.display = "flex";
      const matchBands = bandMatches.filter(b => b !== null).length;
      statBandsCount.textContent = `${matchBands} / 16`;
      statCandidatesCount.textContent = candidates.length;
    } else {
      statusBadge.textContent = "CLEAN";
      statusBadge.className = "status-indicator clean";
      reportMessage.textContent = "No near-duplicates found.";
      if (bestMatch && maxSimilarity > 0) {
        reportDescription.innerHTML = `Your text shares a minor similarity of <b>${simPercent}%</b> with a post by <b>${bestMatch.author}</b> in <b>${bestMatch.subreddit}</b>, which is below the active detection threshold of ${Math.round(currentThreshold * 100)}%.`;
      } else {
        reportDescription.textContent = "Your text is unique compared to the indexed posts in the database. The signature did not cause any threshold LSH band collisions.";
      }
      comparisonContainer.style.display = "none";
      vennContainer.style.display = "none";
      subStatsBox.style.display = "flex";
      const matchBands = bandMatches.filter(b => b !== null).length;
      statBandsCount.textContent = `${matchBands} / 16`;
      statCandidatesCount.textContent = candidates.length;
    }

    // Populate Pipeline Internals
    shinglesCount.textContent = shingles.size;
    
    // Shingles Cloud
    shinglesList.innerHTML = "";
    let shinglesArr = Array.from(shingles);
    shinglesArr.slice(0, 80).forEach(sVal => {
      const tag = document.createElement("span");
      const matched = bestMatch && bestMatch.shingles.has(sVal);
      tag.className = `shingle-tag ${matched ? "matched" : ""}`;
      tag.textContent = `0x${sVal.toString(16).toUpperCase()}`;
      shinglesList.appendChild(tag);
    });
    if (shinglesArr.length > 80) {
      const tag = document.createElement("span");
      tag.className = "shingle-tag";
      tag.textContent = `+${shinglesArr.length - 80} more`;
      shinglesList.appendChild(tag);
    }

    // MinHash Hex Values
    signatureHex.innerHTML = "";
    signature.forEach((sigVal, idx) => {
      const cell = document.createElement("div");
      const inMatchingBand = bestMatch && isIndexInMatchingBand(idx, signature, bestMatch.signature);
      cell.className = `sig-cell ${inMatchingBand ? "active-band" : ""}`;
      cell.textContent = sigVal.toString(16).substring(0, 6).toUpperCase();
      cell.title = `Index: ${idx}, Value: 0x${sigVal.toString(16).toUpperCase()}`;
      signatureHex.appendChild(cell);
    });

    // LSH Buckets grid
    lshBucketsTable.innerHTML = "";
    bandMatches.forEach((match, bIdx) => {
      const cell = document.createElement("div");
      const hit = match !== null;
      cell.className = `bucket-cell ${hit ? "collision" : ""}`;
      
      const bHash = hit ? match.hash : hashBand(signature.slice(bIdx * ROWS_PER_BAND, (bIdx + 1) * ROWS_PER_BAND));
      const textVal = bHash.toString(16).substring(0, 5).toUpperCase();
      
      cell.innerHTML = `
        <span class="band">Band ${bIdx + 1}</span>
        <span class="val">${hit ? "COLLISION" : "0x" + textVal}</span>
      `;
      lshBucketsTable.appendChild(cell);
    });
  }

  // Calculate Jaccard similarity from two signature arrays
  function calculateJaccard(sigA, sigB) {
    let matches = 0;
    for (let i = 0; i < sigA.length; i++) {
      if (sigA[i] === sigB[i]) matches++;
    }
    return matches / sigA.length;
  }

  // Check if signature index is inside a matching band
  function isIndexInMatchingBand(idx, sigA, sigB) {
    const bandIdx = Math.floor(idx / ROWS_PER_BAND);
    const start = bandIdx * ROWS_PER_BAND;
    for (let i = 0; i < ROWS_PER_BAND; i++) {
      if (sigA[start + i] !== sigB[start + i]) return false;
    }
    return true;
  }

  // Highlight words belonging to matching trigram shingles
  function highlightShingles(originalText, targetShinglesSet) {
    const words = originalText.split(/(\s+)/);
    const displayWords = [];
    
    const wordIndices = [];
    for (let i = 0; i < words.length; i++) {
      if (/\S/.test(words[i])) wordIndices.push(i);
    }

    const matches = new Array(words.length).fill(null);

    for (let idx = 0; idx <= wordIndices.length - SHINGLE_SIZE; idx++) {
      const rawW1 = words[wordIndices[idx]];
      const rawW2 = words[wordIndices[idx + 1]];
      const rawW3 = words[wordIndices[idx + 2]];

      const clean1 = rawW1.toLowerCase().replace(/[^a-z0-9]/g, '');
      const clean2 = rawW2.toLowerCase().replace(/[^a-z0-9]/g, '');
      const clean3 = rawW3.toLowerCase().replace(/[^a-z0-9]/g, '');
      
      if (!clean1 && !clean2 && !clean3) continue;

      const gram = [clean1, clean2, clean3].filter(Boolean).join(' ');
      const h = hashString(gram);

      if (targetShinglesSet.has(h)) {
        matches[wordIndices[idx]] = h;
        matches[wordIndices[idx + 1]] = h;
        matches[wordIndices[idx + 2]] = h;
      }
    }

    let output = "";
    let inMark = false;
    let currentHash = null;

    for (let i = 0; i < words.length; i++) {
      const isWord = /\S/.test(words[i]);
      if (isWord) {
        const mHash = matches[i];
        if (mHash !== null && !inMark) {
          output += `<mark class="match-shingle" data-hash="shingle_${mHash}">`;
          inMark = true;
          currentHash = mHash;
        } else if (mHash !== currentHash && inMark) {
          output += '</mark>';
          if (mHash !== null) {
            output += `<mark class="match-shingle" data-hash="shingle_${mHash}">`;
            inMark = true;
            currentHash = mHash;
          } else {
            inMark = false;
            currentHash = null;
          }
        }
        output += escapeHTML(words[i]);
      } else {
        output += words[i]; // Just spacing
      }
    }
    if (inMark) output += "</mark>";

    return output;
  }

  function escapeHTML(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
});
