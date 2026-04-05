const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"];
const INITIAL_VISIBLE_STEPS = 3;
const LAST_IMAGE_COOKIE = "barReplayLastImage";
const VISITED_IMAGES_COOKIE = "barReplayVisitedImages";
const TREE_EXPANDED_COOKIE = "barReplayExpandedFolders";
const COLUMN_WIDTH_COOKIE = "barReplayColumnWidth";
const CUT_OFFSET_COOKIE = "barReplayCutOffset";
const DEFAULT_COLUMN_WIDTH = 32;

const state = {
  playlist: [],
  currentIndex: -1,
  image: null,
  speedMs: 1000,
  isPlaying: false,
  timer: null,
  animationFrame: null,
  columnWidth: DEFAULT_COLUMN_WIDTH,
  estimatedColumnWidth: DEFAULT_COLUMN_WIDTH,
  currentStep: 0,
  totalSteps: 0,
  segments: [],
  showGuides: false,
  cutOffset: 0,
  sampleMode: false,
  sampleDrag: null,
  displayFrame: null,
  treeNodes: [],
  treeFilter: "",
  visitedImages: [],
  visitedFilter: "all",
  progressMap: {},
  expandedFolders: [],
  flashPath: "",
  flashTimer: null,
  playFinishFlash: false,
  playFinishTimer: null,
  shouldScrollTreeToActive: false,
  zoom: 1,
  isPanning: false,
  panStart: null,
  panVelocity: { x: 0, y: 0 },
  panLastPoint: null,
  panLastTime: 0,
  panInertiaFrame: null,
};

const elements = {
  replayCanvas: document.getElementById("replayCanvas"),
  canvasViewport: document.getElementById("canvasViewport"),
  imageName: document.getElementById("imageName"),
  progressText: document.getElementById("progressText"),
  playlistInfo: document.getElementById("playlistInfo"),
  statusBadge: document.getElementById("statusBadge"),
  columnWidthText: document.getElementById("columnWidthText"),
  offsetText: document.getElementById("offsetText"),
  progressSlider: document.getElementById("progressSlider"),
  speedSelect: document.getElementById("speedSelect"),
  speedTrigger: document.getElementById("speedTrigger"),
  speedLabel: document.getElementById("speedLabel"),
  speedMenu: document.getElementById("speedMenu"),
  speedRange: document.getElementById("speedRange"),
  guideToggle: document.getElementById("guideToggle"),
  fileInput: document.getElementById("fileInput"),
  prevImageButton: document.getElementById("prevImageButton"),
  nextImageButton: document.getElementById("nextImageButton"),
  locateCurrentButton: document.getElementById("locateCurrentButton"),
  zoomOutButton: document.getElementById("zoomOutButton"),
  zoomResetButton: document.getElementById("zoomResetButton"),
  zoomInButton: document.getElementById("zoomInButton"),
  resetButton: document.getElementById("resetButton"),
  prevStepButton: document.getElementById("prevStepButton"),
  playPauseButton: document.getElementById("playPauseButton"),
  nextStepButton: document.getElementById("nextStepButton"),
  endButton: document.getElementById("endButton"),
  useEstimatedButton: document.getElementById("useEstimatedButton"),
  widthDecreaseButton: document.getElementById("widthDecreaseButton"),
  widthIncreaseButton: document.getElementById("widthIncreaseButton"),
  offsetDecreaseButton: document.getElementById("offsetDecreaseButton"),
  offsetIncreaseButton: document.getElementById("offsetIncreaseButton"),
  sampleWidthButton: document.getElementById("sampleWidthButton"),
  sampleOverlay: document.getElementById("sampleOverlay"),
  treeRoot: document.getElementById("treeRoot"),
  treeSearchInput: document.getElementById("treeSearchInput"),
  allStatsButton: document.getElementById("allStatsButton"),
  visitedStatsButton: document.getElementById("visitedStatsButton"),
  pendingStatsButton: document.getElementById("pendingStatsButton"),
  allCount: document.getElementById("allCount"),
  visitedCount: document.getElementById("visitedCount"),
  pendingCount: document.getElementById("pendingCount"),
  stepJumpInput: document.getElementById("stepJumpInput"),
  stepJumpDecreaseButton: document.getElementById("stepJumpDecreaseButton"),
  stepJumpIncreaseButton: document.getElementById("stepJumpIncreaseButton"),
  stepJumpButton: document.getElementById("stepJumpButton"),
  stepJumpTotal: document.getElementById("stepJumpTotal"),
  playIcon: document.getElementById("playIcon"),
  pauseIcon: document.getElementById("pauseIcon"),
};

const replayCtx = elements.replayCanvas.getContext("2d");
const analysisCanvas = document.createElement("canvas");
const analysisCtx = analysisCanvas.getContext("2d", { willReadFrequently: true });
const SPEED_OPTIONS = [2000, 1500, 1000, 700, 500, 250];

function getSpeedLabel(speedMs) {
  const ratio = 1000 / speedMs;
  return `${ratio.toFixed(ratio % 1 === 0 ? 1 : 2)}x`;
}

function stopPanInertia() {
  if (state.panInertiaFrame) {
    window.cancelAnimationFrame(state.panInertiaFrame);
    state.panInertiaFrame = null;
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function setCookie(name, value, days = 30) {
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name) {
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

function getVisitedImages() {
  const raw = getCookie(VISITED_IMAGES_COOKIE);
  if (!raw) {
    return [];
  }

  return raw
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function getSavedColumnWidth() {
  const raw = getCookie(COLUMN_WIDTH_COOKIE);
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_COLUMN_WIDTH;
}

function getSavedCutOffset() {
  const raw = getCookie(CUT_OFFSET_COOKIE);
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

function markVisitedImage(path) {
  if (!path) {
    return;
  }

  const deduped = [path, ...state.visitedImages.filter((item) => item !== path)].slice(0, 120);
  state.visitedImages = deduped;
  setCookie(VISITED_IMAGES_COOKIE, deduped.join("|"), 60);
}

function unmarkVisitedImage(path) {
  if (!path) {
    return;
  }
  state.visitedImages = state.visitedImages.filter((item) => item !== path);
  setCookie(VISITED_IMAGES_COOKIE, state.visitedImages.join("|"), 60);
}

function getExpandedFolders() {
  const raw = getCookie(TREE_EXPANDED_COOKIE);
  if (!raw) {
    return [];
  }

  return raw
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function saveExpandedFolders() {
  setCookie(TREE_EXPANDED_COOKIE, state.expandedFolders.join("|"), 60);
}

function markExpandedFolder(path, expanded) {
  if (!path) {
    return;
  }

  if (expanded) {
    if (!state.expandedFolders.includes(path)) {
      state.expandedFolders.push(path);
    }
  } else {
    state.expandedFolders = state.expandedFolders.filter((item) => item !== path);
  }
  saveExpandedFolders();
}

function getProgressCookieName(path) {
  return `barReplayProgress_${btoa(unescape(encodeURIComponent(path))).replace(/=+$/g, "")}`;
}

function saveProgress(path, step) {
  if (!path) {
    return;
  }
  state.progressMap[path] = step;
  setCookie(getProgressCookieName(path), String(step), 60);

  const current = getCurrentItem();
  if (current && current.path === path && current.source === "origin") {
    const ratio = state.totalSteps > 0 ? step / state.totalSteps : 0;
    if (ratio >= 0.8) {
      markVisitedImage(path);
    } else {
      unmarkVisitedImage(path);
    }
  }
}

function getProgress(path) {
  if (!path) {
    return 0;
  }
  if (path in state.progressMap) {
    return state.progressMap[path];
  }
  const raw = getCookie(getProgressCookieName(path));
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return {
    width: canvas.width / dpr,
    height: canvas.height / dpr,
    dpr,
  };
}

function fitRect(contentWidth, contentHeight, frameWidth, frameHeight, padding = 10) {
  const maxWidth = Math.max(1, frameWidth - padding * 2);
  const maxHeight = Math.max(1, frameHeight - padding * 2);
  const scale = Math.min(maxWidth / contentWidth, maxHeight / contentHeight);
  const width = contentWidth * scale;
  const height = contentHeight * scale;

  return {
    x: (frameWidth - width) / 2,
    y: (frameHeight - height) / 2,
    width,
    height,
    scale,
  };
}

function getCurrentItem() {
  return state.playlist[state.currentIndex] || null;
}

function updateStatusBadge() {
  elements.statusBadge.textContent = state.isPlaying ? "Playing" : "Paused";
  elements.playPauseButton.setAttribute("aria-label", state.isPlaying ? "暂停播放" : "开始播放");
  elements.playPauseButton.setAttribute("title", state.isPlaying ? "暂停播放" : "开始播放");
  elements.playIcon.hidden = !state.isPlaying;
  elements.pauseIcon.hidden = state.isPlaying;
  elements.playPauseButton.classList.toggle("playing", state.isPlaying);
  elements.playPauseButton.classList.toggle("paused", !state.isPlaying);
  elements.playPauseButton.classList.toggle("finished", state.playFinishFlash);
}

function updateMeta() {
  const current = getCurrentItem();
  elements.imageName.textContent = current ? current.name : "-";
  elements.imageName.title = current ? current.name : "";
  elements.playlistInfo.textContent = state.playlist.length
    ? `${state.currentIndex + 1} / ${state.playlist.length}`
    : "没有图片";
  elements.progressText.textContent = `${state.currentStep} / ${state.totalSteps}`;
  elements.columnWidthText.textContent = `${state.columnWidth}px`;
  elements.offsetText.textContent = `${state.cutOffset}`;
  elements.speedLabel.textContent = getSpeedLabel(state.speedMs);
  elements.speedRange.value = String(Math.max(0, SPEED_OPTIONS.indexOf(state.speedMs)));
  elements.progressSlider.max = String(state.totalSteps);
  elements.progressSlider.value = String(clamp(state.currentStep, 0, state.totalSteps));
  elements.guideToggle.checked = state.showGuides;
  const totalOriginFiles = state.playlist.filter((item) => item.source === "origin").length;
  const visitedCount = state.visitedImages.filter((item) => !item.startsWith("upload/")).length;
  elements.allCount.textContent = String(totalOriginFiles);
  elements.visitedCount.textContent = String(visitedCount);
  elements.pendingCount.textContent = String(Math.max(totalOriginFiles - visitedCount, 0));
  elements.stepJumpTotal.textContent = `/ ${state.totalSteps}`;
  elements.allStatsButton.classList.toggle("active", state.visitedFilter === "all");
  elements.visitedStatsButton.classList.toggle("active", state.visitedFilter === "visited");
  elements.pendingStatsButton.classList.toggle("active", state.visitedFilter === "pending");
  elements.sampleOverlay.hidden = !state.sampleMode;
  document.querySelectorAll(".speed-option").forEach((option) => {
    option.classList.toggle("active", Number(option.dataset.speed) === state.speedMs);
  });
  updateStatusBadge();
}

function setSpeedMenuOpen(open) {
  elements.speedMenu.hidden = !open;
  elements.speedTrigger.setAttribute("aria-expanded", open ? "true" : "false");
}

function triggerPlayFinishFlash() {
  state.playFinishFlash = true;
  if (state.playFinishTimer) {
    window.clearTimeout(state.playFinishTimer);
  }
  state.playFinishTimer = window.setTimeout(() => {
    state.playFinishFlash = false;
    renderAll();
  }, 950);
  renderAll();
}

function drawEmpty(ctx, width, height, title, subtitle) {
  ctx.fillStyle = "#060a06";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "rgba(247,239,255,0.92)";
  ctx.textAlign = "center";
  ctx.font = "700 24px Bahnschrift, sans-serif";
  ctx.fillText(title, width / 2, height / 2 - 10);
  ctx.fillStyle = "rgba(159,187,154,0.9)";
  ctx.font = "15px Bahnschrift, sans-serif";
  ctx.fillText(subtitle, width / 2, height / 2 + 20);
}

function drawSampleSelection(frame) {
  if (!state.sampleDrag) {
    return;
  }

  const start = Math.min(state.sampleDrag.startX, state.sampleDrag.endX);
  const end = Math.max(state.sampleDrag.startX, state.sampleDrag.endX);
  const x = frame.x + start * frame.scale;
  const width = Math.max((end - start) * frame.scale, 2);

  replayCtx.fillStyle = "rgba(149,255,100,0.16)";
  replayCtx.fillRect(x, frame.y, width, frame.height);
  replayCtx.strokeStyle = "rgba(149,255,100,0.98)";
  replayCtx.lineWidth = 2;
  replayCtx.strokeRect(x, frame.y, width, frame.height);
}

function renderReplay() {
  const viewportWidth = Math.max(1, Math.floor(elements.canvasViewport.clientWidth));
  const viewportHeight = Math.max(1, Math.floor(elements.canvasViewport.clientHeight));

  if (state.image) {
    const baseFrame = fitRect(state.image.width, state.image.height, viewportWidth, viewportHeight, 10);
    const displayWidth = Math.max(viewportWidth, Math.ceil(baseFrame.width * state.zoom + 20));
    const displayHeight = Math.max(viewportHeight, Math.ceil(baseFrame.height * state.zoom + 20));
    elements.replayCanvas.style.width = `${displayWidth}px`;
    elements.replayCanvas.style.height = `${displayHeight}px`;
  } else {
    elements.replayCanvas.style.width = `${viewportWidth}px`;
    elements.replayCanvas.style.height = `${viewportHeight}px`;
  }

  elements.canvasViewport.classList.toggle("zoomed", state.zoom > 1.001);
  elements.canvasViewport.classList.toggle("panning", state.isPanning);

  const metrics = resizeCanvas(elements.replayCanvas);
  replayCtx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
  replayCtx.clearRect(0, 0, metrics.width, metrics.height);

  if (!state.image) {
    state.displayFrame = null;
    drawEmpty(replayCtx, metrics.width, metrics.height, "等待播放", "在左侧目录中选择图片或上传文件");
    return;
  }

  const frame = fitRect(state.image.width, state.image.height, metrics.width, metrics.height, 10);
  state.displayFrame = frame;

  replayCtx.fillStyle = "#060a06";
  replayCtx.fillRect(0, 0, metrics.width, metrics.height);

  const revealedColumns = state.currentStep > 0
    ? state.segments[Math.min(state.currentStep, state.segments.length) - 1]?.end ?? 0
    : 0;
  const revealedWidth = frame.width * (revealedColumns / state.image.width);

  if (revealedColumns > 0) {
    replayCtx.drawImage(
      state.image,
      0,
      0,
      revealedColumns,
      state.image.height,
      frame.x,
      frame.y,
      revealedWidth,
      frame.height,
    );
  }

  replayCtx.fillStyle = "rgba(10,7,18,0.98)";
  replayCtx.fillRect(frame.x + revealedWidth, frame.y, Math.max(frame.width - revealedWidth, 0), frame.height);

  replayCtx.strokeStyle = "rgba(149,255,100,0.24)";
  replayCtx.lineWidth = 1;
  replayCtx.strokeRect(frame.x, frame.y, frame.width, frame.height);

  if (revealedWidth > 0 && revealedWidth < frame.width) {
    if (state.isPlaying) {
      replayCtx.strokeStyle = "rgba(213,255,100,0.92)";
      replayCtx.lineWidth = 2;
      replayCtx.beginPath();
      replayCtx.moveTo(frame.x + revealedWidth, frame.y);
      replayCtx.lineTo(frame.x + revealedWidth, frame.y + frame.height);
      replayCtx.stroke();
    } else {
      replayCtx.strokeStyle = "rgba(213,255,100,0.82)";
      replayCtx.lineWidth = 2;
      replayCtx.setLineDash([6, 5]);
      replayCtx.beginPath();
      replayCtx.moveTo(frame.x + revealedWidth, frame.y);
      replayCtx.lineTo(frame.x + revealedWidth, frame.y + frame.height);
      replayCtx.stroke();
      replayCtx.setLineDash([]);
    }
  }

  if (state.showGuides && state.segments.length) {
    replayCtx.strokeStyle = "rgba(83,255,26,0.2)";
    replayCtx.lineWidth = 1;
    state.segments.forEach((segment) => {
      const x = frame.x + frame.width * (segment.end / state.image.width);
      replayCtx.beginPath();
      replayCtx.moveTo(x, frame.y);
      replayCtx.lineTo(x, frame.y + frame.height);
      replayCtx.stroke();
    });
  }

  drawSampleSelection(frame);
}

function filterNode(node, keyword) {
  if (node.type === "file") {
    const isVisited = state.visitedImages.includes(node.path);
    if (state.visitedFilter === "visited" && !isVisited) {
      return false;
    }
    if (state.visitedFilter === "pending" && isVisited) {
      return false;
    }
  }

  if (node.type === "dir" && state.visitedFilter !== "all") {
    const prefix = `${node.path}/`;
    const hasVisitedDescendant = state.visitedImages.some((item) => item.startsWith(prefix));

    if (node.loaded) {
      const hasMatchingChild = node.children.some((child) => filterNode(child, keyword));
      if (!hasMatchingChild && state.visitedFilter === "visited") {
        return false;
      }
      if (!hasMatchingChild && state.visitedFilter === "pending" && hasVisitedDescendant) {
        return false;
      }
    } else if (state.visitedFilter === "visited" && !hasVisitedDescendant) {
      return false;
    }
  }

  if (!keyword) {
    return true;
  }
  const hitSelf = node.name.toLowerCase().includes(keyword);
  if (hitSelf) {
    return true;
  }
  if (node.type === "dir" && node.loaded) {
    return node.children.some((child) => filterNode(child, keyword));
  }
  return false;
}

function renderTree() {
  elements.treeRoot.innerHTML = "";

  if (!state.treeNodes.length) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.textContent = "未发现目录或图片";
    elements.treeRoot.appendChild(empty);
    return;
  }

  const current = getCurrentItem();
  const keyword = state.treeFilter.trim().toLowerCase();

  function renderNodes(nodes, container) {
    nodes.forEach((node) => {
      if (!filterNode(node, keyword)) {
        return;
      }

      const wrapper = document.createElement("div");
      wrapper.className = `tree-node${node.type === "dir" && node.expanded ? " sticky-folder" : ""}`;

      const button = document.createElement("button");
      button.type = "button";
      button.className = `tree-row${current && current.path === node.path ? " active" : ""}${state.flashPath === node.path ? " flash" : ""}`;
      if (current && current.path === node.path) {
        button.dataset.active = "true";
      }

      const caret = document.createElement("span");
      caret.className = "tree-caret";
      caret.textContent = node.type === "dir" ? (node.expanded ? "▾" : "▸") : "•";

      const name = document.createElement("span");
      name.className = "tree-name";
      name.textContent = node.name;

      const visited = document.createElement("span");
      visited.className = `tree-visited${state.visitedImages.includes(node.path) ? " seen" : ""}`;
      visited.textContent = node.type === "file" ? "●" : "";

      button.appendChild(caret);
      button.appendChild(name);
      button.appendChild(visited);

      if (node.type === "dir") {
        button.addEventListener("click", async () => {
          if (!node.loaded) {
            node.children = await fetchDirectoryEntries(node.url);
            node.loaded = true;
            mergePlaylist(extractFiles(node.children));
          }
          node.expanded = !node.expanded;
          markExpandedFolder(node.path, node.expanded);
          renderAll();
        });
      } else {
        button.addEventListener("click", () => {
          selectPlaylistItem(node);
        });
      }

      wrapper.appendChild(button);

      const shouldShowChildren = node.type === "dir" && (node.expanded || keyword);
      if (shouldShowChildren && node.loaded) {
        const children = document.createElement("div");
        children.className = "tree-children";
        if (node.children.length) {
          renderNodes(node.children, children);
        } else {
          const empty = document.createElement("div");
          empty.className = "tree-empty";
          empty.textContent = "空文件夹";
          children.appendChild(empty);
        }
        wrapper.appendChild(children);
      }

      container.appendChild(wrapper);
    });
  }

  renderNodes(state.treeNodes, elements.treeRoot);

  const active = elements.treeRoot.querySelector("[data-active='true']");
  if (active && state.shouldScrollTreeToActive) {
    active.scrollIntoView({ block: "start" });
    elements.treeRoot.scrollTop = Math.max(elements.treeRoot.scrollTop - 40, 0);
    state.shouldScrollTreeToActive = false;
  }
}

function renderAll() {
  updateMeta();
  renderReplay();
  renderTree();
}

function startVisualLoop() {
  if (state.animationFrame) {
    window.cancelAnimationFrame(state.animationFrame);
  }

  const tick = () => {
    if (!state.isPlaying) {
      state.animationFrame = null;
      return;
    }
    renderReplay();
    state.animationFrame = window.requestAnimationFrame(tick);
  };

  state.animationFrame = window.requestAnimationFrame(tick);
}

function persistCurrentProgress() {
  const current = getCurrentItem();
  if (current && current.source !== "upload") {
    saveProgress(current.path, state.currentStep);
  }
}

function stopPlayback() {
  state.isPlaying = false;
  if (state.timer) {
    window.clearInterval(state.timer);
    state.timer = null;
  }
  if (state.animationFrame) {
    window.cancelAnimationFrame(state.animationFrame);
    state.animationFrame = null;
  }
  renderAll();
}

function startPlayback() {
  if (!state.image || state.totalSteps <= 0) {
    return;
  }

  if (state.currentStep >= state.totalSteps) {
    state.currentStep = clamp(INITIAL_VISIBLE_STEPS, 0, state.totalSteps);
  }

  stopPlayback();
  state.isPlaying = true;
  state.timer = window.setInterval(() => {
    if (state.currentStep >= state.totalSteps) {
      stopPlayback();
      triggerPlayFinishFlash();
      return;
    }
    state.currentStep += 1;
    renderAll();
  }, state.speedMs);

  startVisualLoop();
  renderAll();
}

function togglePlayback() {
  if (state.isPlaying) {
    stopPlayback();
  } else {
    state.playFinishFlash = false;
    startPlayback();
  }
}

function isImagePath(pathname) {
  const lower = pathname.toLowerCase();
  return IMAGE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

function smooth(values, radius) {
  const output = [];
  for (let index = 0; index < values.length; index += 1) {
    let total = 0;
    let count = 0;
    for (let offset = -radius; offset <= radius; offset += 1) {
      const position = index + offset;
      if (position >= 0 && position < values.length) {
        total += values[position];
        count += 1;
      }
    }
    output.push(total / count);
  }
  return output;
}

function buildInkProfile(image) {
  const targetWidth = Math.min(1800, image.width);
  const scale = targetWidth / image.width;
  const sampleWidth = Math.max(1, Math.round(image.width * scale));
  const sampleHeight = Math.max(1, Math.round(image.height * scale));
  analysisCanvas.width = sampleWidth;
  analysisCanvas.height = sampleHeight;
  analysisCtx.clearRect(0, 0, sampleWidth, sampleHeight);
  analysisCtx.drawImage(image, 0, 0, sampleWidth, sampleHeight);

  const bandTop = Math.floor(sampleHeight * 0.12);
  const bandBottom = Math.ceil(sampleHeight * 0.9);
  const bandHeight = Math.max(1, bandBottom - bandTop);
  const pixels = analysisCtx.getImageData(0, bandTop, sampleWidth, bandHeight).data;
  const profile = new Array(sampleWidth).fill(0);

  for (let y = 0; y < bandHeight; y += 1) {
    for (let x = 0; x < sampleWidth; x += 1) {
      const offset = (y * sampleWidth + x) * 4;
      const r = pixels[offset];
      const g = pixels[offset + 1];
      const b = pixels[offset + 2];
      const darkness = 255 - (0.2126 * r + 0.7152 * g + 0.0722 * b);
      if (darkness > 58) {
        profile[x] += darkness;
      }
    }
  }

  return { profile: smooth(profile, 2), scale };
}

function buildCandidateCuts(image, targetWidth, offset = 0) {
  if (!image || targetWidth <= 0) {
    return [];
  }

  const { profile, scale } = buildInkProfile(image);
  const sampleWidth = profile.length;
  const targetSampleWidth = Math.max(1, Math.round(targetWidth * scale));
  const sampleOffset = Math.round(offset * scale);
  const searchRadius = Math.max(2, Math.round(targetSampleWidth * 0.18));
  const minStep = Math.max(1, Math.round(targetSampleWidth * 0.82));
  const softened = smooth(profile, Math.max(1, Math.round(targetSampleWidth * 0.06)));
  const cuts = [];
  let start = 0;

  while (start < sampleWidth) {
    const nominal = start + targetSampleWidth + sampleOffset;
    if (nominal >= sampleWidth) {
      cuts.push(sampleWidth);
      break;
    }

    const from = Math.max(start + minStep, nominal - searchRadius);
    const to = Math.min(sampleWidth - 1, nominal + searchRadius);
    let best = nominal;
    let bestValue = Number.POSITIVE_INFINITY;

    for (let x = from; x <= to; x += 1) {
      const value = softened[x];
      if (value < bestValue || (value === bestValue && Math.abs(x - nominal) < Math.abs(best - nominal))) {
        best = x;
        bestValue = value;
      }
    }

    if (best <= start) {
      best = Math.min(sampleWidth, start + targetSampleWidth);
    }

    cuts.push(best);
    start = best;
  }

  return cuts.map((cut) => Math.min(image.width, Math.max(1, Math.round(cut / scale))));
}

function buildSegments(image, targetWidth, offset = 0) {
  const cuts = buildCandidateCuts(image, targetWidth, offset);
  const segments = [];
  let start = 0;

  cuts.forEach((cut) => {
    const end = Math.max(start + 1, Math.min(image.width, cut));
    segments.push({ start, end });
    start = end;
  });

  if (!segments.length || segments[segments.length - 1].end < image.width) {
    segments.push({ start, end: image.width });
  }

  return segments.filter((segment) => segment.end > segment.start);
}

function autoSnapWidth(image, baseWidth) {
  if (!image) {
    return clamp(baseWidth || DEFAULT_COLUMN_WIDTH, 1, 9999);
  }

  const base = clamp(Math.round(baseWidth || DEFAULT_COLUMN_WIDTH), 1, Math.max(1, image.width));
  const minWidth = Math.max(3, Math.floor(base * 0.7));
  const maxWidth = Math.min(image.width, Math.max(base + 12, Math.ceil(base * 1.35)));
  let bestWidth = base;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let width = minWidth; width <= maxWidth; width += 1) {
    const cuts = buildCandidateCuts(image, width, state.cutOffset);
    if (cuts.length < 2) {
      continue;
    }

    let drift = 0;
    let prev = 0;
    cuts.forEach((cut) => {
      drift += Math.abs((cut - prev) - width);
      prev = cut;
    });

    const score = drift / cuts.length + Math.abs(width - base) * 0.2;
    if (score < bestScore) {
      bestScore = score;
      bestWidth = width;
    }
  }

  return bestWidth;
}

function rebuildSegments(preserveProgress = true) {
  const previousStep = state.currentStep;
  if (state.image) {
    state.segments = buildSegments(state.image, state.columnWidth, state.cutOffset);
    state.totalSteps = state.segments.length;
    state.currentStep = preserveProgress
      ? clamp(previousStep, 0, state.totalSteps)
      : clamp(INITIAL_VISIBLE_STEPS, 0, state.totalSteps);
  } else {
    state.segments = [];
    state.totalSteps = 0;
    state.currentStep = 0;
  }
  renderAll();
}

function updateColumnWidth(newWidth, preserveProgress = true) {
  state.columnWidth = clamp(Math.round(newWidth || DEFAULT_COLUMN_WIDTH), 1, Math.max(1, state.image ? state.image.width : 9999));
  setCookie(COLUMN_WIDTH_COOKIE, String(state.columnWidth), 90);
  rebuildSegments(preserveProgress);
}

function updateCutOffset(newOffset, preserveProgress = true) {
  state.cutOffset = clamp(
    Math.round(newOffset || 0),
    -Math.max(1, Math.floor(state.columnWidth / 2)),
    Math.max(1, Math.floor(state.columnWidth / 2)),
  );
  setCookie(CUT_OFFSET_COOKIE, String(state.cutOffset), 90);
  rebuildSegments(preserveProgress);
}

function selectPlaylistItem(item) {
  state.flashPath = item.path;
  if (state.flashTimer) {
    window.clearTimeout(state.flashTimer);
  }
  state.flashTimer = window.setTimeout(() => {
    state.flashPath = "";
    renderTree();
  }, 900);

  const existing = state.playlist.findIndex((entry) => entry.path === item.path);
  if (existing >= 0) {
    state.currentIndex = existing;
  } else {
    mergePlaylist([item]);
    state.currentIndex = state.playlist.findIndex((entry) => entry.path === item.path);
  }
  loadCurrentImage();
}

function mergePlaylist(additions) {
  const byPath = new Map(state.playlist.map((item) => [item.path, item]));
  additions.forEach((item) => {
    byPath.set(item.path, item);
  });
  state.playlist = Array.from(byPath.values()).sort((left, right) => left.sortKey.localeCompare(right.sortKey));
}

function extractFiles(nodes) {
  const files = [];
  nodes.forEach((node) => {
    if (node.type === "file") {
      files.push(node);
      return;
    }
    if (node.loaded && node.children.length) {
      files.push(...extractFiles(node.children));
    }
  });
  return files;
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

async function loadCurrentImage() {
  const item = getCurrentItem();
  stopPlayback();

  if (!item) {
    state.image = null;
    renderAll();
    return;
  }

  if (item.source !== "upload") {
    setCookie(LAST_IMAGE_COOKIE, item.path);
  }

  try {
    state.image = await loadImageElement(item.url);
    state.estimatedColumnWidth = getSavedColumnWidth();
    state.columnWidth = getSavedColumnWidth();
    state.cutOffset = getSavedCutOffset();
    state.zoom = 1;
    elements.canvasViewport.scrollLeft = 0;
    elements.canvasViewport.scrollTop = 0;
    rebuildSegments(false);
    const savedProgress = getProgress(item.path);
    state.currentStep = savedProgress > 0
      ? clamp(savedProgress, 0, state.totalSteps)
      : clamp(INITIAL_VISIBLE_STEPS, 0, state.totalSteps);
    persistCurrentProgress();
    renderAll();
  } catch {
    state.image = null;
    state.segments = [];
    state.currentStep = 0;
    state.totalSteps = 0;
    renderAll();
  }
}

function nextImage(step) {
  if (!state.playlist.length) {
    return;
  }
  state.currentIndex = (state.currentIndex + step + state.playlist.length) % state.playlist.length;
  loadCurrentImage();
}

function stepForward() {
  state.currentStep = clamp(state.currentStep + 1, 0, state.totalSteps);
  renderAll();
}

function stepBackward() {
  state.currentStep = clamp(state.currentStep - 1, 0, state.totalSteps);
  renderAll();
}

function resetReplay() {
  stopPlayback();
  state.currentStep = clamp(INITIAL_VISIBLE_STEPS, 0, state.totalSteps);
  renderAll();
}

function endReplay() {
  stopPlayback();
  state.currentStep = state.totalSteps;
  renderAll();
}

function canvasPointToImageX(clientX) {
  if (!state.displayFrame || !state.image) {
    return null;
  }
  const rect = elements.replayCanvas.getBoundingClientRect();
  const localX = clientX - rect.left;
  const imageX = (localX - state.displayFrame.x) / state.displayFrame.scale;
  return clamp(Math.round(imageX), 0, state.image.width);
}

function beginSampleSelection(clientX) {
  if (!state.sampleMode || !state.image) {
    return;
  }
  const imageX = canvasPointToImageX(clientX);
  if (imageX === null) {
    return;
  }
  state.sampleDrag = { startX: imageX, endX: imageX };
  renderReplay();
}

function updateSampleSelection(clientX) {
  if (!state.sampleMode || !state.sampleDrag) {
    return;
  }
  const imageX = canvasPointToImageX(clientX);
  if (imageX === null) {
    return;
  }
  state.sampleDrag.endX = imageX;
  renderReplay();
}

function endSampleSelection() {
  if (!state.sampleMode || !state.sampleDrag) {
    return;
  }

  const width = Math.abs(state.sampleDrag.endX - state.sampleDrag.startX);
  state.sampleMode = false;
  elements.sampleOverlay.hidden = true;
  state.sampleDrag = null;

  if (width >= 2) {
    updateColumnWidth(width, false);
  } else {
    renderAll();
  }
}

async function fetchDirectoryEntries(directoryUrl) {
  const response = await fetch(directoryUrl);
  if (!response.ok) {
    throw new Error(`无法读取目录: ${directoryUrl}`);
  }

  const html = await response.text();
  const parser = new DOMParser();
  const documentNode = parser.parseFromString(html, "text/html");
  const anchors = Array.from(documentNode.querySelectorAll("a[href]"));
  const items = [];

  anchors.forEach((anchor) => {
    const href = anchor.getAttribute("href");
    if (!href || href === "../" || href === "./" || href.startsWith("?")) {
      return;
    }

    const childUrl = new URL(href, directoryUrl);
    const pathname = decodeURIComponent(childUrl.pathname.replace(new URL(".", window.location.href).pathname, "")).replace(/^\/+/, "");

    if (childUrl.pathname.endsWith("/")) {
      items.push({
        type: "dir",
        name: pathname.split("/").filter(Boolean).pop() || pathname,
        path: pathname.replace(/\/$/, ""),
        url: childUrl.href,
        loaded: false,
        expanded: state.expandedFolders.includes(pathname.replace(/\/$/, "")),
        children: [],
        sortKey: pathname.toLowerCase(),
      });
      return;
    }

    if (!isImagePath(childUrl.pathname)) {
      return;
    }

    items.push({
      type: "file",
      name: pathname.split("/").pop(),
      path: pathname,
      url: childUrl.href,
      source: "origin",
      sortKey: pathname.toLowerCase(),
    });
  });

  return items.sort((left, right) => {
    if (left.type !== right.type) {
      return left.type === "dir" ? -1 : 1;
    }
    return left.sortKey.localeCompare(right.sortKey);
  });
}

function findNodeByPath(nodes, path) {
  for (const node of nodes) {
    if (node.path === path) {
      return node;
    }
    if (node.type === "dir" && node.loaded) {
      const nested = findNodeByPath(node.children, path);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

async function revealPath(targetPath) {
  if (!targetPath) {
    return null;
  }

  const normalizedPath = targetPath.replace(/^origin\//, "");
  const segments = normalizedPath.split("/");
  let nodes = state.treeNodes;
  let currentPath = targetPath.startsWith("origin/") ? "origin" : "";

  for (let index = 0; index < segments.length - 1; index += 1) {
    currentPath = currentPath ? `${currentPath}/${segments[index]}` : segments[index];
    const directory = nodes.find((node) => node.type === "dir" && node.path === currentPath);
    if (!directory) {
      return null;
    }
    if (!directory.loaded) {
      directory.children = await fetchDirectoryEntries(directory.url);
      directory.loaded = true;
      mergePlaylist(extractFiles(directory.children));
    }
    directory.expanded = true;
    nodes = directory.children;
  }

  return findNodeByPath(state.treeNodes, targetPath);
}

async function locateCurrentImageInTree() {
  const current = getCurrentItem();
  if (!current || current.source !== "origin") {
    return;
  }

  await revealPath(current.path);
  state.shouldScrollTreeToActive = true;
  state.flashPath = current.path;
  if (state.flashTimer) {
    window.clearTimeout(state.flashTimer);
  }
  state.flashTimer = window.setTimeout(() => {
    state.flashPath = "";
    renderTree();
  }, 1100);
  renderAll();
}

async function loadRootTree() {
  try {
    const rootUrl = new URL("origin/", window.location.href).href;
    state.expandedFolders = getExpandedFolders();
    state.treeNodes = await fetchDirectoryEntries(rootUrl);
    state.visitedImages = getVisitedImages();
    mergePlaylist(extractFiles(state.treeNodes));

    const rememberedPath = getCookie(LAST_IMAGE_COOKIE);
    let preferredNode = null;
    if (rememberedPath) {
      preferredNode = await revealPath(rememberedPath);
    }

    if (preferredNode && preferredNode.type === "file") {
      selectPlaylistItem(preferredNode);
      return;
    }

    if (!state.playlist.length) {
      renderAll();
      return;
    }

    state.currentIndex = 0;
    loadCurrentImage();
  } catch {
    renderAll();
  }
}

function handleUploads(fileList) {
  const files = Array.from(fileList || []).filter((file) => isImagePath(file.name));
  if (!files.length) {
    return;
  }

  const uploaded = files.map((file) => ({
    type: "file",
    path: `upload/${file.name}-${file.lastModified}-${file.size}`,
    name: file.name,
    source: "upload",
    url: URL.createObjectURL(file),
    sortKey: `zz-upload-${file.name.toLowerCase()}`,
  }));

  mergePlaylist(uploaded);
  const preferred = uploaded[0].path;
  state.currentIndex = state.playlist.findIndex((item) => item.path === preferred);
  loadCurrentImage();
}

elements.fileInput.addEventListener("change", (event) => {
  handleUploads(event.target.files);
  event.target.value = "";
});

elements.treeSearchInput.addEventListener("input", (event) => {
  state.treeFilter = event.target.value;
  renderTree();
});

elements.allStatsButton.addEventListener("click", () => {
  state.visitedFilter = "all";
  renderAll();
});

elements.visitedStatsButton.addEventListener("click", () => {
  state.visitedFilter = "visited";
  renderAll();
});

elements.pendingStatsButton.addEventListener("click", () => {
  state.visitedFilter = "pending";
  renderAll();
});

elements.stepJumpDecreaseButton.addEventListener("click", () => {
  const current = Number(elements.stepJumpInput.value || state.currentStep || 0);
  elements.stepJumpInput.value = String(clamp(current - 1, 0, state.totalSteps));
});

elements.stepJumpIncreaseButton.addEventListener("click", () => {
  const current = Number(elements.stepJumpInput.value || state.currentStep || 0);
  elements.stepJumpInput.value = String(clamp(current + 1, 0, state.totalSteps));
});

elements.stepJumpButton.addEventListener("click", () => {
  stopPlayback();
  const target = Number(elements.stepJumpInput.value);
  if (!Number.isFinite(target)) {
    return;
  }
  state.currentStep = clamp(Math.round(target), 0, state.totalSteps);
  persistCurrentProgress();
  renderAll();
});

elements.stepJumpInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    elements.stepJumpButton.click();
  }
});

elements.prevImageButton.addEventListener("click", () => nextImage(-1));
elements.nextImageButton.addEventListener("click", () => nextImage(1));
elements.locateCurrentButton.addEventListener("click", () => {
  locateCurrentImageInTree();
});
elements.zoomOutButton.addEventListener("click", () => {
  stopPanInertia();
  state.zoom = Math.max(1, Number((state.zoom - 0.25).toFixed(2)));
  if (state.zoom <= 1.001) {
    state.zoom = 1;
    elements.canvasViewport.scrollLeft = 0;
    elements.canvasViewport.scrollTop = 0;
  }
  renderReplay();
});
elements.zoomResetButton.addEventListener("click", () => {
  stopPanInertia();
  state.zoom = 1;
  elements.canvasViewport.scrollLeft = 0;
  elements.canvasViewport.scrollTop = 0;
  renderReplay();
});
elements.zoomInButton.addEventListener("click", () => {
  stopPanInertia();
  state.zoom = Math.min(4, Number((state.zoom + 0.25).toFixed(2)));
  renderReplay();
});
elements.canvasViewport.addEventListener("wheel", (event) => {
  if (!event.ctrlKey) {
    return;
  }

  event.preventDefault();
  stopPanInertia();
  const rect = elements.canvasViewport.getBoundingClientRect();
  const pointerX = event.clientX - rect.left + elements.canvasViewport.scrollLeft;
  const pointerY = event.clientY - rect.top + elements.canvasViewport.scrollTop;
  const oldZoom = state.zoom;
  const nextZoom = clamp(Number((oldZoom + (event.deltaY < 0 ? 0.15 : -0.15)).toFixed(2)), 1, 4);

  if (nextZoom === oldZoom) {
    return;
  }

  state.zoom = nextZoom;
  renderReplay();

  const ratio = nextZoom / oldZoom;
  elements.canvasViewport.scrollLeft = Math.max(0, pointerX * ratio - (event.clientX - rect.left));
  elements.canvasViewport.scrollTop = Math.max(0, pointerY * ratio - (event.clientY - rect.top));
});
elements.canvasViewport.addEventListener("dblclick", (event) => {
  if (state.sampleMode) {
    return;
  }

  stopPanInertia();
  const rect = elements.canvasViewport.getBoundingClientRect();
  const pointerX = event.clientX - rect.left + elements.canvasViewport.scrollLeft;
  const pointerY = event.clientY - rect.top + elements.canvasViewport.scrollTop;
  const oldZoom = state.zoom;
  const nextZoom = oldZoom > 1.01 ? 1 : 2;

  state.zoom = nextZoom;
  renderReplay();

  if (nextZoom === 1) {
    elements.canvasViewport.scrollLeft = 0;
    elements.canvasViewport.scrollTop = 0;
    return;
  }

  const ratio = nextZoom / oldZoom;
  elements.canvasViewport.scrollLeft = Math.max(0, pointerX * ratio - (event.clientX - rect.left));
  elements.canvasViewport.scrollTop = Math.max(0, pointerY * ratio - (event.clientY - rect.top));
});
elements.canvasViewport.addEventListener("mousedown", (event) => {
  if (state.zoom <= 1.001 || state.sampleMode) {
    return;
  }

  stopPanInertia();
  state.isPanning = true;
  state.panStart = {
    x: event.clientX,
    y: event.clientY,
    left: elements.canvasViewport.scrollLeft,
    top: elements.canvasViewport.scrollTop,
  };
  state.panVelocity = { x: 0, y: 0 };
  state.panLastPoint = { x: event.clientX, y: event.clientY };
  state.panLastTime = performance.now();
  renderReplay();
});
elements.resetButton.addEventListener("click", resetReplay);
elements.prevStepButton.addEventListener("click", () => {
  stopPlayback();
  stepBackward();
});
elements.nextStepButton.addEventListener("click", () => {
  stopPlayback();
  stepForward();
});
elements.endButton.addEventListener("click", endReplay);
elements.playPauseButton.addEventListener("click", togglePlayback);

elements.progressSlider.addEventListener("input", (event) => {
  stopPlayback();
  state.currentStep = Number(event.target.value);
  persistCurrentProgress();
  renderAll();
});

elements.progressSlider.addEventListener("pointerdown", () => {
  stopPlayback();
});

elements.progressSlider.addEventListener("change", () => {
  persistCurrentProgress();
});

elements.widthDecreaseButton.addEventListener("click", () => {
  stopPlayback();
  updateColumnWidth(state.columnWidth - 1);
});

elements.widthIncreaseButton.addEventListener("click", () => {
  stopPlayback();
  updateColumnWidth(state.columnWidth + 1);
});

elements.offsetDecreaseButton.addEventListener("click", () => {
  stopPlayback();
  updateCutOffset(state.cutOffset - 1);
});

elements.offsetIncreaseButton.addEventListener("click", () => {
  stopPlayback();
  updateCutOffset(state.cutOffset + 1);
});

elements.speedTrigger.addEventListener("click", () => {
  setSpeedMenuOpen(elements.speedMenu.hidden);
});

document.querySelectorAll(".speed-option").forEach((option) => {
  option.addEventListener("click", () => {
    state.speedMs = Number(option.dataset.speed);
    setSpeedMenuOpen(false);
    renderAll();
    if (state.isPlaying) {
      startPlayback();
    }
  });
});

elements.speedRange.addEventListener("input", (event) => {
  const index = clamp(Number(event.target.value), 0, SPEED_OPTIONS.length - 1);
  state.speedMs = SPEED_OPTIONS[index];
  renderAll();
  if (state.isPlaying) {
    startPlayback();
  }
});

window.addEventListener("click", (event) => {
  if (elements.speedMenu.hidden) {
    return;
  }
  if (!elements.speedMenu.contains(event.target) && !elements.speedTrigger.contains(event.target)) {
    setSpeedMenuOpen(false);
  }
});

elements.speedSelect?.addEventListener("change", (event) => {
  state.speedMs = Number(event.target.value);
  if (state.isPlaying) {
    startPlayback();
  }
});

elements.guideToggle.addEventListener("change", (event) => {
  state.showGuides = event.target.checked;
  renderReplay();
});

elements.useEstimatedButton.addEventListener("click", () => {
  stopPlayback();
  updateColumnWidth(autoSnapWidth(state.image, state.columnWidth || state.estimatedColumnWidth), false);
});

elements.sampleWidthButton.addEventListener("click", () => {
  state.sampleMode = !state.sampleMode;
  state.sampleDrag = null;
  renderAll();
});

elements.replayCanvas.addEventListener("mousedown", (event) => {
  beginSampleSelection(event.clientX);
});

window.addEventListener("mousemove", (event) => {
  updateSampleSelection(event.clientX);

  if (state.isPanning && state.panStart) {
    const deltaX = event.clientX - state.panStart.x;
    const deltaY = event.clientY - state.panStart.y;
    elements.canvasViewport.scrollLeft = state.panStart.left - deltaX;
    elements.canvasViewport.scrollTop = state.panStart.top - deltaY;

    const now = performance.now();
    const elapsed = Math.max(now - state.panLastTime, 1);
    state.panVelocity = {
      x: (event.clientX - state.panLastPoint.x) / elapsed,
      y: (event.clientY - state.panLastPoint.y) / elapsed,
    };
    state.panLastPoint = { x: event.clientX, y: event.clientY };
    state.panLastTime = now;
  }
});

window.addEventListener("mouseup", () => {
  endSampleSelection();
  if (state.isPanning) {
    state.isPanning = false;
    state.panStart = null;
    const velocityX = state.panVelocity.x;
    const velocityY = state.panVelocity.y;
    const threshold = 0.08;

    if (Math.abs(velocityX) > threshold || Math.abs(velocityY) > threshold) {
      let vx = velocityX * 22;
      let vy = velocityY * 22;

      const glide = () => {
        vx *= 0.92;
        vy *= 0.92;

        elements.canvasViewport.scrollLeft -= vx;
        elements.canvasViewport.scrollTop -= vy;

        if (Math.abs(vx) < 0.2 && Math.abs(vy) < 0.2) {
          state.panInertiaFrame = null;
          return;
        }

        state.panInertiaFrame = window.requestAnimationFrame(glide);
      };

      state.panInertiaFrame = window.requestAnimationFrame(glide);
    }

    state.panLastPoint = null;
    renderReplay();
  }
});

window.addEventListener("pointerup", () => {
  persistCurrentProgress();
});

window.addEventListener("keydown", (event) => {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    return;
  }

  if (event.code === "Space") {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    stopPlayback();
    stepForward();
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    stopPlayback();
    stepBackward();
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    nextImage(-1);
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    nextImage(1);
  } else if (event.key === "Home") {
    event.preventDefault();
    resetReplay();
  } else if (event.key === "End") {
    event.preventDefault();
    endReplay();
  }
});

window.addEventListener("resize", renderAll);

renderAll();
loadRootTree();
