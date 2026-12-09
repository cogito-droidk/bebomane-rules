(() => {
  const COORDS = {
    HOME: { x: 0.50, y: 0.84 },
    FIRST: { x: 0.76, y: 0.58 },
    SECOND: { x: 0.50, y: 0.34 },
    THIRD: { x: 0.24, y: 0.58 },
    PITCHER_PLATE: { x: 0.50, y: 0.60 },
    FIRST_OVERRUN: { x: 0.84, y: 0.50 },
  };

  const COLORS = {
    fieldGrass: '#2E7D32',
    fieldGrassDark: '#388E3C',
    fieldDirt: '#C78D53',
    fieldDirtDark: '#B57C45',
    throwLine: '#FFD54F',
    runner: '#EF4444',
    pitcher: '#FF9800',
    fielder: '#2563EB',
    umpire: '#0F172A',
    scoreboardAccent: '#38BDF8',
    outRed: '#F44336',
    ballGreen: '#4CAF50',
    strikeAmber: '#FFC107',
  };

  let catalog = { categories: [], topics: [] };
  let selectedCategory = null;
  let searchQuery = '';
  let currentTopic = null;
  let currentCaseIdx = 0;
  let currentStepIdx = 0;
  let isPlaying = true;
  let animProgress = 0;
  let animFrameId = null;
  let stepDelayTimer = null;
  let animStartTime = 0;
  let animDuration = 1500;
  const SPEEDS = [1.0, 0.6, 1.5];
  let speedIdx = 0;
  const FAV_KEY = 'bebomane-favorites';
  const favorites = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));

  function saveFavorites() {
    localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(favorites)));
  }

  function toggleFavorite(topicId) {
    if (favorites.has(topicId)) {
      favorites.delete(topicId);
      showToast('お気に入りから外しました');
    } else {
      favorites.add(topicId);
      showToast('お気に入りに追加しました');
    }
    saveFavorites();
    renderCategoryChips();
    renderTopicList();
    if (currentTopic && currentTopic.id === topicId) {
      updateDetailFavButton();
    }
  }

  function updateDetailFavButton() {
    const btn = $('btn-fav-detail');
    if (!btn || !currentTopic) return;
    const isFav = favorites.has(currentTopic.id);
    btn.textContent = isFav ? '★' : '☆';
    btn.classList.toggle('active', isFav);
  }

  const $ = (id) => document.getElementById(id);

  // --- Theme Management (system default, cycles system -> light -> dark) ---
  const THEME_KEY = 'bebomane-theme';
  const THEME_MODES = ['system', 'light', 'dark'];

  function getSavedTheme() {
    const v = localStorage.getItem(THEME_KEY);
    return THEME_MODES.includes(v) ? v : 'system';
  }

  function applyTheme(mode) {
    if (mode === 'system') {
      document.documentElement.removeAttribute('data-theme');
      localStorage.removeItem(THEME_KEY);
    } else {
      document.documentElement.setAttribute('data-theme', mode);
      localStorage.setItem(THEME_KEY, mode);
    }
    const isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0b1117' : '#1B5E20');

    const icon = $('theme-icon');
    const label = $('theme-label');
    if (icon && label) {
      if (mode === 'system') { icon.textContent = '🌗'; label.textContent = '自動'; }
      else if (mode === 'light') { icon.textContent = '☀️'; label.textContent = 'ライト'; }
      else { icon.textContent = '🌙'; label.textContent = 'ダーク'; }
    }
  }

  function initTheme() {
    applyTheme(getSavedTheme());
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getSavedTheme() === 'system') applyTheme('system');
    });
    const btn = $('btn-theme');
    if (btn) {
      btn.addEventListener('click', () => {
        const cur = getSavedTheme();
        const next = THEME_MODES[(THEME_MODES.indexOf(cur) + 1) % THEME_MODES.length];
        applyTheme(next);
        const msg = next === 'system' ? 'テーマ：システム設定に連動' : next === 'light' ? 'テーマ：ライトモード' : 'テーマ：ダークモード';
        showToast(msg);
      });
    }
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function toneClass(tone) {
    switch (tone) {
      case 'GOOD': return 'tone-good';
      case 'DANGER': return 'tone-danger';
      case 'WARNING': return 'tone-warning';
      case 'INFO': return 'tone-info';
      default: return 'tone-neutral';
    }
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  // --- List View ---
  function getFilteredTopics() {
    const q = searchQuery.trim().toLowerCase();
    return catalog.topics.filter((t) => {
      const matchCat = selectedCategory === '__FAV__'
        ? favorites.has(t.id)
        : (!selectedCategory || t.category === selectedCategory);
      const matchQ = !q ||
        t.title.toLowerCase().includes(q) ||
        t.shortSummary.toLowerCase().includes(q) ||
        (t.keywords || []).some((k) => k.toLowerCase().includes(q));
      return matchCat && matchQ;
    });
  }

  function renderCategoryChips() {
    const bar = $('category-chips');
    bar.innerHTML = '';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'chip' + (selectedCategory === null ? ' active' : '');
    allBtn.textContent = `すべて (${catalog.topics.length})`;
    allBtn.onclick = () => {
      selectedCategory = null;
      renderCategoryChips();
      renderTopicList();
    };
    bar.appendChild(allBtn);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'chip' + (selectedCategory === '__FAV__' ? ' active' : '');
    favBtn.textContent = `★ お気に入り (${favorites.size})`;
    favBtn.onclick = () => {
      selectedCategory = selectedCategory === '__FAV__' ? null : '__FAV__';
      renderCategoryChips();
      renderTopicList();
    };
    bar.appendChild(favBtn);

    catalog.categories.forEach((cat) => {
      const cnt = catalog.topics.filter((t) => t.category === cat.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (selectedCategory === cat.id ? ' active' : '');
      btn.textContent = `${cat.label} (${cnt})`;
      btn.onclick = () => {
        selectedCategory = selectedCategory === cat.id ? null : cat.id;
        renderCategoryChips();
        renderTopicList();
      };
      bar.appendChild(btn);
    });
  }

  function renderTopicList() {
    const filtered = getFilteredTopics();
    $('topic-count').textContent = `${filtered.length}件表示（全${catalog.topics.length}件）`;

    const container = $('topic-list');
    container.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = '<p><strong>該当するルールが見つかりません</strong></p><p>検索ワードを変えるか、カテゴリを「すべて」に戻してください</p>';
      container.appendChild(empty);
      return;
    }

    catalog.categories.forEach((cat) => {
      const items = filtered.filter((t) => t.category === cat.id);
      if (items.length === 0) return;

      const hdr = document.createElement('div');
      hdr.className = 'category-header';
      hdr.innerHTML = `<span class="category-label">${escapeHtml(cat.label)}</span><span class="category-subtitle">${escapeHtml(cat.subtitle)}（${items.length}件）</span>`;
      container.appendChild(hdr);

      const subOrder = cat.subcategories && cat.subcategories.length > 0
        ? cat.subcategories
        : Array.from(new Set(items.map((t) => t.subcategory || 'その他')));

      subOrder.forEach((subName) => {
        const subItems = items.filter((t) => (t.subcategory || 'その他') === subName);
        if (subItems.length === 0) return;

        if (subOrder.length > 1) {
          const subHdr = document.createElement('div');
          subHdr.className = 'subcategory-header';
          subHdr.innerHTML = `<span>${escapeHtml(subName)}</span><span>${subItems.length}件</span>`;
          container.appendChild(subHdr);
        }

        subItems.forEach((topic) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'topic-card';
          const tagHtml = topic.cases.length > 1
            ? `<span class="pattern-tag">${topic.cases.length}パターン比較</span>`
            : '';
          const isFav = favorites.has(topic.id);
          card.innerHTML = `
            <div class="topic-card-main">
              <div class="topic-card-top">
                <span class="topic-card-title">${escapeHtml(topic.title)}</span>
                ${tagHtml}
              </div>
              <p class="topic-card-summary">${escapeHtml(topic.shortSummary)}</p>
            </div>
            <div class="card-right-actions">
              <button type="button" class="card-fav-btn${isFav ? ' active' : ''}" aria-label="お気に入り">${isFav ? '★' : '☆'}</button>
              <svg class="chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
            </div>
          `;
          card.querySelector('.card-fav-btn').onclick = (ev) => {
            ev.stopPropagation();
            toggleFavorite(topic.id);
          };
          card.onclick = () => openTopic(topic.id, true);
          container.appendChild(card);
        });
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Detail View ---
  function openTopic(topicId, pushHash = false) {
    const topic = catalog.topics.find((t) => t.id === topicId);
    if (!topic) return;
    currentTopic = topic;
    currentCaseIdx = 0;
    currentStepIdx = 0;

    if (pushHash) {
      history.pushState({ topicId }, '', `#${topicId}`);
    }

    $('list-view').classList.add('hidden');
    $('detail-view').classList.remove('hidden');
    window.scrollTo(0, 0);

    $('detail-title').textContent = topic.title;
    updateDetailFavButton();
    renderCaseTabs();
    renderSummarySection();
    renderTopicNav();
    startCasePlayback();
  }

  function closeDetail(fromPopState = false) {
    stopAnimation();
    currentTopic = null;
    $('detail-view').classList.add('hidden');
    $('list-view').classList.remove('hidden');
    if (!fromPopState && location.hash) {
      history.pushState(null, '', location.pathname + location.search);
    }
  }

  function renderCaseTabs() {
    const tabs = $('case-tabs');
    tabs.innerHTML = '';
    if (currentTopic.cases.length <= 1) {
      tabs.classList.add('hidden');
      return;
    }
    tabs.classList.remove('hidden');
    currentTopic.cases.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (idx === currentCaseIdx ? ' active' : '');
      btn.textContent = c.label;
      btn.onclick = () => {
        currentCaseIdx = idx;
        currentStepIdx = 0;
        renderCaseTabs();
        renderSummarySection();
        startCasePlayback();
      };
      tabs.appendChild(btn);
    });
  }

  function renderSummarySection() {
    const ruleCase = currentTopic.cases[currentCaseIdx];
    const badge = $('verdict-badge');
    badge.textContent = `結論：${ruleCase.verdict}`;
    badge.className = `verdict-badge ${toneClass(ruleCase.verdictTone)}`;
    $('case-summary').textContent = ruleCase.summary;

    const kpCard = $('keypoints-card');
    const kpList = $('keypoints-list');
    kpList.innerHTML = '';
    if (currentTopic.keyPoints && currentTopic.keyPoints.length > 0) {
      kpCard.classList.remove('hidden');
      currentTopic.keyPoints.forEach((pt) => {
        const li = document.createElement('li');
        li.textContent = pt;
        kpList.appendChild(li);
      });
    } else {
      kpCard.classList.add('hidden');
    }

    const tipCard = $('scoretip-card');
    if (currentTopic.scoreTip) {
      tipCard.classList.remove('hidden');
      $('scoretip-text').textContent = currentTopic.scoreTip;
    } else {
      tipCard.classList.add('hidden');
    }
  }

  function startCasePlayback() {
    isPlaying = true;
    runStepAnimation(1500);
  }

  function renderTopicNav() {
    const list = getFilteredTopics();
    const pool = list.some((t) => t.id === currentTopic.id) ? list : catalog.topics;
    const idx = pool.findIndex((t) => t.id === currentTopic.id);
    const prevBtn = $('btn-prev-topic');
    const nextBtn = $('btn-next-topic');
    if (idx > 0) {
      const prevT = pool[idx - 1];
      prevBtn.classList.remove('hidden');
      $('prev-topic-title').textContent = prevT.title;
      prevBtn.onclick = () => openTopic(prevT.id, true);
    } else {
      prevBtn.classList.add('hidden');
    }
    if (idx >= 0 && idx < pool.length - 1) {
      const nextT = pool[idx + 1];
      nextBtn.classList.remove('hidden');
      $('next-topic-title').textContent = nextT.title;
      nextBtn.onclick = () => openTopic(nextT.id, true);
    } else {
      nextBtn.classList.add('hidden');
    }
  }

  function stopAnimation() {
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    if (stepDelayTimer) clearTimeout(stepDelayTimer);
    stepDelayTimer = null;
  }

  function runStepAnimation(duration) {
    stopAnimation();
    const spd = SPEEDS[speedIdx] || 1.0;
    animProgress = 0;
    animDuration = duration / spd;
    animStartTime = performance.now();
    updateStepUI();

    const tick = (now) => {
      const elapsed = now - animStartTime;
      animProgress = Math.min(1, elapsed / animDuration);
      drawRuleCanvas();

      if (animProgress < 1) {
        animFrameId = requestAnimationFrame(tick);
      } else {
        animFrameId = null;
        const ruleCase = currentTopic.cases[currentCaseIdx];
        if (isPlaying) {
          stepDelayTimer = setTimeout(() => {
            if (!isPlaying || !currentTopic) return;
            if (currentStepIdx < ruleCase.steps.length - 1) {
              currentStepIdx += 1;
              runStepAnimation(1500);
            } else {
              isPlaying = false;
              updateStepUI();
            }
          }, Math.round(1300 / (SPEEDS[speedIdx] || 1.0)));
        }
      }
    };
    animFrameId = requestAnimationFrame(tick);
  }

  function updateStepUI() {
    if (!currentTopic) return;
    const ruleCase = currentTopic.cases[currentCaseIdx];
    const step = ruleCase.steps[currentStepIdx];
    const total = ruleCase.steps.length;

    $('canvas-step-counter').textContent = `${currentStepIdx + 1} / ${total}`;
    $('step-pill').textContent = `ステップ ${currentStepIdx + 1} / ${total}`;
    $('step-title').textContent = step.title;
    $('step-desc').textContent = step.description;

    const badge = $('canvas-badge');
    if (step.statusBadge) {
      badge.textContent = step.statusBadge;
      badge.className = `canvas-badge ${toneClass(step.statusTone)}`;
    } else {
      badge.className = 'canvas-badge hidden';
    }

    renderBsoOverlay(step.bso);

    const dots = $('step-dots');
    dots.innerHTML = '';
    ruleCase.steps.forEach((_, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'step-dot' + (idx === currentStepIdx ? ' active' : '');
      dot.setAttribute('aria-label', `ステップ ${idx + 1}`);
      dot.onclick = () => {
        isPlaying = false;
        currentStepIdx = idx;
        runStepAnimation(450);
      };
      dots.appendChild(dot);
    });

    $('btn-prev').disabled = currentStepIdx <= 0;
    $('btn-next').disabled = currentStepIdx >= total - 1;

    if (isPlaying) {
      $('play-icon').textContent = '⏸';
      $('play-label').textContent = '一時停止';
    } else if (currentStepIdx >= total - 1) {
      $('play-icon').textContent = '▶';
      $('play-label').textContent = 'もう一度再生';
    } else {
      $('play-icon').textContent = '▶';
      $('play-label').textContent = '再生';
    }
  }

  function renderBsoOverlay(bso) {
    const el = $('canvas-bso');
    if (!bso) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    const rows = [
      { label: 'B', count: bso.balls, slots: bso.balls >= 4 ? 4 : 3, color: COLORS.ballGreen },
      { label: 'S', count: bso.strikes, slots: bso.strikes >= 3 ? 3 : 2, color: COLORS.strikeAmber },
      { label: 'O', count: bso.outs, slots: bso.outs >= 3 ? 3 : 2, color: COLORS.outRed },
    ];
    el.innerHTML = rows.map((r) => {
      let dots = '';
      for (let i = 0; i < r.slots; i++) {
        const bg = i < r.count ? r.color : '#475569';
        dots += `<span class="bso-dot" style="background:${bg}"></span>`;
      }
      return `<div class="bso-row"><span class="bso-label">${r.label}</span>${dots}</div>`;
    }).join('');
  }

  // --- Canvas Router ---
  function drawRuleCanvas() {
    if (!currentTopic) return;
    const canvas = $('rule-canvas');
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const scale = w / 360;

    const ruleCase = currentTopic.cases[currentCaseIdx];
    const step = ruleCase.steps[currentStepIdx];
    const prevStep = currentStepIdx > 0 ? ruleCase.steps[currentStepIdx - 1] : null;
    const eased = easeInOutCubic(Math.max(0, Math.min(1, animProgress)));
    const toPx = (p) => ({ x: p.x * w, y: p.y * h });

    const canvasType = ruleCase.canvasType || 'FIELD';
    if (canvasType === 'STRIKE_ZONE_FRONT') {
      drawStrikeZoneFrontCanvas(ctx, w, h, scale, toPx, step, prevStep, eased);
    } else if (canvasType === 'PLATE_TOP_DOWN') {
      drawPlateTopDownCanvas(ctx, w, h, scale, toPx, step, prevStep, eased);
    } else {
      drawFieldCanvas(ctx, w, h, scale, toPx, ruleCase, step, prevStep, eased);
    }

    ctx.restore();
  }

  // --- 1. FIELD Canvas ---
  function drawFieldCanvas(ctx, w, h, scale, toPx, ruleCase, step, prevStep, eased) {
    drawBaseballField(
      ctx, w, h, scale, toPx,
      ruleCase.showDeadBallLines || step.highlight === 'DEAD_BALL_ZONES',
      step.highlight
    );

    if (step.ballPath && step.ballPath.length >= 2) {
      drawBallMotion(ctx, h, scale, toPx, step.ballPath, step.ballStyle, step.ballArcHeight || 0, eased);
    }

    const prevMap = {};
    if (prevStep && prevStep.actors) {
      prevStep.actors.forEach((a) => { prevMap[a.id] = a.position; });
    }
    (step.actors || []).forEach((actor) => {
      const startPos = prevMap[actor.id] || actor.position;
      const interp = {
        x: lerp(startPos.x, actor.position.x, eased),
        y: lerp(startPos.y, actor.position.y, eased),
      };
      drawActor(ctx, scale, toPx, actor, interp, animProgress);
    });

    if (step.calloutPoint && step.calloutText && animProgress >= 0.45) {
      const alpha = Math.min(1, (animProgress - 0.45) / 0.25);
      drawCallout(ctx, w, h, scale, toPx, step.calloutPoint, step.calloutText, alpha);
    }
  }

  function drawBaseballField(ctx, w, h, scale, toPx, showDeadBallLines, highlight) {
    const home = toPx(COORDS.HOME);
    const first = toPx(COORDS.FIRST);
    const second = toPx(COORDS.SECOND);
    const third = toPx(COORDS.THIRD);
    const pitcher = toPx(COORDS.PITCHER_PLATE);

    ctx.fillStyle = COLORS.fieldGrassDark;
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.04, h * 0.36);
    ctx.quadraticCurveTo(w * 0.50, h * 0.01, w * 0.96, h * 0.36);
    ctx.closePath();
    ctx.fillStyle = COLORS.fieldGrass;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.58, w * 0.31, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.fieldDirt;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(home.x, home.y - h * 0.06);
    ctx.lineTo(first.x - w * 0.05, first.y);
    ctx.lineTo(second.x, second.y + h * 0.05);
    ctx.lineTo(third.x + w * 0.05, third.y);
    ctx.closePath();
    ctx.fillStyle = COLORS.fieldGrass;
    ctx.fill();

    if (highlight === 'INFIELD_ZONE') {
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.lineTo(first.x, first.y);
      ctx.lineTo(second.x, second.y);
      ctx.lineTo(third.x, third.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 213, 79, 0.18)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(pitcher.x, pitcher.y, w * 0.055, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.fieldDirtDark;
    ctx.fill();

    const plateW = w * 0.052;
    const plateH = h * 0.014;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pitcher.x - plateW / 2, pitcher.y - plateH / 2, plateW, plateH);

    if (highlight === 'PITCHER_PLATE_FOCUS') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pitcher.x, pitcher.y, w * 0.085, 0, Math.PI * 2);
      ctx.strokeStyle = COLORS.throwLine;
      ctx.lineWidth = 2.5 * scale;
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(home.x, home.y, w * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.fieldDirt;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.36);
    ctx.quadraticCurveTo(w * 0.50, h * 0.01, w * 0.96, h * 0.36);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.04, h * 0.36);
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.96, h * 0.36);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(second.x, second.y);
    ctx.lineTo(third.x, third.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();

    if (showDeadBallLines) {
      ctx.fillStyle = 'rgba(244, 67, 54, 0.16)';
      ctx.fillRect(w * 0.90, h * 0.46, w * 0.10, h * 0.44);
      ctx.fillRect(0, h * 0.46, w * 0.10, h * 0.44);

      ctx.save();
      ctx.strokeStyle = 'rgba(244, 67, 54, 0.85)';
      ctx.lineWidth = 2 * scale;
      ctx.setLineDash([7 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(w * 0.90, h * 0.46);
      ctx.lineTo(w * 0.90, h * 0.90);
      ctx.moveTo(w * 0.10, h * 0.46);
      ctx.lineTo(w * 0.10, h * 0.90);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.font = `bold ${9.5 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('デッド', w * 0.95, h * 0.56);
      ctx.fillText('デッド', w * 0.05, h * 0.56);
      ctx.restore();
    }

    if (highlight === 'FIRST_BASE_OVERRUN') {
      const overrun = toPx(COORDS.FIRST_OVERRUN);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      ctx.lineTo(overrun.x, overrun.y);
      ctx.strokeStyle = COLORS.throwLine;
      ctx.lineWidth = 2.5 * scale;
      ctx.setLineDash([6 * scale, 4 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    if (highlight === 'STRIKE_COUNT_FOCUS') {
      const bw = w * 0.08;
      const bh = h * 0.06;
      ctx.fillStyle = 'rgba(255, 213, 79, 0.25)';
      ctx.strokeStyle = COLORS.throwLine;
      ctx.lineWidth = 1.5 * scale;
      roundRect(ctx, home.x - bw / 2, home.y - bh / 2, bw, bh, 4 * scale, true, true);
    }

    const baseSize = w * 0.028;
    ctx.fillStyle = '#FFFFFF';
    [first, second, third].forEach((b) => {
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - baseSize);
      ctx.lineTo(b.x + baseSize, b.y);
      ctx.lineTo(b.x, b.y + baseSize);
      ctx.lineTo(b.x - baseSize, b.y);
      ctx.closePath();
      ctx.fill();
    });

    ctx.beginPath();
    ctx.moveTo(home.x - baseSize * 0.8, home.y - baseSize * 0.6);
    ctx.lineTo(home.x + baseSize * 0.8, home.y - baseSize * 0.6);
    ctx.lineTo(home.x + baseSize * 0.8, home.y + baseSize * 0.1);
    ctx.lineTo(home.x, home.y + baseSize * 0.9);
    ctx.lineTo(home.x - baseSize * 0.8, home.y + baseSize * 0.1);
    ctx.closePath();
    ctx.fill();
  }

  // --- 2. STRIKE_ZONE_FRONT Canvas (正面9分割＋右上3D立体五角柱) ---
  function drawStrikeZoneFrontCanvas(ctx, w, h, scale, toPx, step, prevStep, eased) {
    const zd = step.zoneData || {};

    // 背景（球場ナイト〜スタンド風の深いスレート＋地面）
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.76, '#1e293b');
    grad.addColorStop(0.76, '#8d5b34');
    grad.addColorStop(1, '#6d4425');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 打者シルエット（左側に右打者）
    if (zd.batterSide !== 'NONE') {
      const bx = zd.batterSide === 'LEFT' ? w * 0.78 : w * 0.22;
      ctx.save();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.lineWidth = 1.5 * scale;
      // 頭
      ctx.beginPath();
      ctx.arc(bx, h * 0.24, 15 * scale, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      // 胴体
      roundRect(ctx, bx - 18 * scale, h * 0.30, 36 * scale, h * 0.25, 10 * scale, true, true);
      // 脚（膝まで）
      roundRect(ctx, bx - 16 * scale, h * 0.54, 13 * scale, h * 0.27, 5 * scale, true, true);
      roundRect(ctx, bx + 3 * scale, h * 0.54, 13 * scale, h * 0.27, 5 * scale, true, true);
      // バット
      ctx.strokeStyle = 'rgba(255, 213, 79, 0.55)';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(bx + (zd.batterSide === 'LEFT' ? -12 : 12) * scale, h * 0.36);
      ctx.lineTo(bx + (zd.batterSide === 'LEFT' ? 20 : -20) * scale, h * 0.14);
      ctx.stroke();
      ctx.restore();
    }

    // ストライクゾーン矩形（正面）
    const zx = w * 0.36;
    const zy = h * 0.35;
    const zw = w * 0.28;
    const zh = h * 0.33;

    // ボール1個分のかすり帯
    const pad = 10 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(74, 222, 128, 0.10)';
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.42)';
    ctx.lineWidth = 1.2 * scale;
    ctx.setLineDash([4 * scale, 4 * scale]);
    roundRect(ctx, zx - pad, zy - pad, zw + pad * 2, zh + pad * 2, 6 * scale, true, true);
    ctx.restore();

    // 9分割ストライクゾーン枠
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(zx, zy, zw, zh);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1 * scale;
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(zx + (zw * i) / 3, zy);
      ctx.lineTo(zx + (zw * i) / 3, zy + zh);
      ctx.moveTo(zx, zy + (zh * i) / 3);
      ctx.lineTo(zx + zw, zy + (zh * i) / 3);
      ctx.stroke();
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2 * scale;
    ctx.strokeRect(zx, zy, zw, zh);

    // 上限・下限ガイド点線（肩〜ベルト中間・膝頭下部）
    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 1 * scale;
    ctx.setLineDash([3 * scale, 4 * scale]);
    ctx.beginPath();
    ctx.moveTo(w * 0.14, zy);
    ctx.lineTo(zx, zy);
    ctx.moveTo(w * 0.14, zy + zh);
    ctx.lineTo(zx, zy + zh);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.font = `${8.5 * scale}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('肩〜ベルト中間', w * 0.04, zy - 4 * scale);
    ctx.fillText('膝頭の下部', w * 0.04, zy + zh - 4 * scale);
    ctx.restore();

    // 球審の目線ライン（ゾーン上限）
    if (zd.showEyeLine) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.6 * scale;
      ctx.setLineDash([6 * scale, 4 * scale]);
      ctx.beginPath();
      ctx.moveTo(zx - 16 * scale, zy);
      ctx.lineTo(zx + zw + 16 * scale, zy);
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.font = `bold ${8.5 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('球審の目線', zx + zw / 2, zy - 6 * scale);
      ctx.restore();
    }

    // ホームベース（下）
    const plateY = h * 0.83;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(zx, plateY);
    ctx.lineTo(zx + zw, plateY);
    ctx.lineTo(zx + zw - 6 * scale, plateY + 12 * scale);
    ctx.lineTo(zx + zw / 2, plateY + 20 * scale);
    ctx.lineTo(zx + 6 * scale, plateY + 12 * scale);
    ctx.closePath();
    ctx.fill();

    // 捕手ミット
    if (zd.mittPos) {
      const mp = toPx(zd.mittPos);
      ctx.save();
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 13 * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(180, 100, 45, 0.65)';
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 2 * scale;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 通過点ゴーストリング
    if (zd.ghostPoint) {
      const gp = toPx(zd.ghostPoint);
      ctx.save();
      ctx.beginPath();
      ctx.arc(gp.x, gp.y, 8 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 2.2 * scale;
      ctx.setLineDash([3 * scale, 2 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    // 正面ボール軌道
    if (zd.ballStart && zd.ballEnd) {
      const bs = toPx(zd.ballStart);
      const be = toPx(zd.ballEnd);
      const bx = lerp(bs.x, be.x, eased);
      const by = lerp(bs.y, be.y, eased);

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 213, 79, 0.55)';
      ctx.lineWidth = 2 * scale;
      ctx.setLineDash([4 * scale, 4 * scale]);
      ctx.beginPath();
      ctx.moveTo(bs.x, bs.y);
      ctx.lineTo(be.x, be.y);
      ctx.stroke();
      ctx.restore();

      const br = 7 * scale;
      ctx.beginPath();
      ctx.arc(bx, by, br + 1 * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.outRed;
      ctx.fill();
    }

    // 右上インセット：3D立体五角柱（上部バッジと重ならないよう y=36*scale から開始）
    draw3DPentagonalPrismInset(ctx, w, h, scale, zd.prismPath, eased);

    // ジェスチャー・手順テキスト（下部）
    if (zd.gestureText) {
      ctx.save();
      ctx.font = `bold ${10 * scale}px sans-serif`;
      const tw = ctx.measureText(zd.gestureText).width;
      const bw = Math.min(w - 24, tw + 20 * scale);
      const bh = 24 * scale;
      const bx = (w - bw) / 2;
      const by = h - bh - 10 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1.2 * scale;
      roundRect(ctx, bx, by, bw, bh, bh / 2, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(zd.gestureText, w / 2, by + bh / 2 + 0.5 * scale);
      ctx.restore();
    }

    if (zd.calloutPoint && zd.calloutText && animProgress >= 0.45) {
      const alpha = Math.min(1, (animProgress - 0.45) / 0.25);
      drawCallout(ctx, w, h, scale, toPx, zd.calloutPoint, zd.calloutText, alpha);
    }
  }

  function draw3DPentagonalPrismInset(ctx, w, h, scale, prismPath, eased) {
    const boxW = 104 * scale;
    const boxH = 112 * scale;
    const bx = w - boxW - 10 * scale;
    const by = 36 * scale;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1 * scale;
    roundRect(ctx, bx, by, boxW, boxH, 10 * scale, true, true);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `bold ${8.5 * scale}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('3D立体五角柱', bx + boxW / 2, by + 13 * scale);

    // アイソメトリック投影関数: x(-1..1: 幅), y(0..1.2: 高さ), z(0..1: 奥行き)
    const originX = bx + boxW * 0.52;
    const originY = by + boxH * 0.84;
    const proj = (x, y, z) => ({
      x: originX + x * 22 * scale - z * 16 * scale,
      y: originY - y * 48 * scale + z * 9 * scale,
    });

    // ホームベース五角形（x, z）
    const pent = [
      [-1, 0], [1, 0], [1, 0.5], [0, 1.0], [-1, 0.5]
    ];

    const drawPoly = (yVal, fill, stroke, lw = 1) => {
      ctx.beginPath();
      pent.forEach(([px, pz], idx) => {
        const pt = proj(px, yVal, pz);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw * scale; ctx.stroke(); }
    };

    // 地面五角形（ホームベース）
    drawPoly(0.0, 'rgba(255, 255, 255, 0.85)', '#FFFFFF', 1);
    // 半透明側面
    const bPts = pent.map(([px, pz]) => proj(px, 0.30, pz));
    const tPts = pent.map(([px, pz]) => proj(px, 1.00, pz));
    ctx.fillStyle = 'rgba(74, 222, 128, 0.18)';
    for (let i = 0; i < 5; i++) {
      const nxt = (i + 1) % 5;
      ctx.beginPath();
      ctx.moveTo(bPts[i].x, bPts[i].y);
      ctx.lineTo(bPts[nxt].x, bPts[nxt].y);
      ctx.lineTo(tPts[nxt].x, tPts[nxt].y);
      ctx.lineTo(tPts[i].x, tPts[i].y);
      ctx.closePath();
      ctx.fill();
    }
    // 膝高さ底面＆上限五角形
    drawPoly(0.30, 'rgba(74, 222, 128, 0.16)', 'rgba(74, 222, 128, 0.85)', 1.2);
    drawPoly(1.00, 'rgba(74, 222, 128, 0.16)', 'rgba(74, 222, 128, 0.95)', 1.4);

    // 5本の縦エッジ
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.75)';
    ctx.lineWidth = 1 * scale;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(bPts[i].x, bPts[i].y);
      ctx.lineTo(tPts[i].x, tPts[i].y);
      ctx.stroke();
    }

    // 3Dボール軌道
    if (prismPath && prismPath.length >= 2) {
      const pts2d = prismPath.map((p) => proj(p.x, p.y, p.z));
      ctx.strokeStyle = '#FFD54F';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      pts2d.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      // 補間位置
      const segF = eased * (pts2d.length - 1);
      const segIdx = Math.min(pts2d.length - 2, Math.floor(segF));
      const localT = segF - segIdx;
      const curX = lerp(pts2d[segIdx].x, pts2d[segIdx + 1].x, localT);
      const curY = lerp(pts2d[segIdx].y, pts2d[segIdx + 1].y, localT);

      ctx.beginPath();
      ctx.arc(curX, curY, 4 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(curX, curY, 1.5 * scale, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.outRed;
      ctx.fill();
    }

    ctx.restore();
  }

  // --- 3. PLATE_TOP_DOWN Canvas (本塁周辺 拡大上面図) ---
  function drawPlateTopDownCanvas(ctx, w, h, scale, toPx, step, prevStep, eased) {
    const pd = step.plateData || {};
    const prevPd = (prevStep && prevStep.plateData) ? prevStep.plateData : pd;

    // 背景（土＋少し芝生）
    ctx.fillStyle = COLORS.fieldDirt;
    ctx.fillRect(0, 0, w, h);

    // 上部芝生ライン
    ctx.fillStyle = COLORS.fieldGrass;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h * 0.16);
    ctx.quadraticCurveTo(w * 0.50, h * 0.24, 0, h * 0.16);
    ctx.closePath();
    ctx.fill();

    const plateCx = w * 0.50;
    const plateTopY = h * 0.40;
    const plateHalfW = 24 * scale;
    const plateSideH = 18 * scale;
    const plateTipY = plateTopY + 34 * scale;

    // ファウルライン（本塁後端から左上3塁線・右上1塁線）
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(plateCx, plateTipY);
    ctx.lineTo(0, plateTipY - plateCx);
    ctx.moveTo(plateCx, plateTipY);
    ctx.lineTo(w, plateTipY - (w - plateCx));
    ctx.stroke();

    // 3BX / 1BX 延長線（本塁クロスプレー用）
    if (pd.showExtensions && pd.showExtensions !== 'NONE') {
      ctx.save();
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.lineWidth = 2.4 * scale;
      if (pd.showExtensions === '3BX' || pd.showExtensions === 'BOTH') {
        ctx.strokeStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(plateCx, plateTipY);
        ctx.lineTo(plateCx + w * 0.36, plateTipY + w * 0.36);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${10 * scale}px sans-serif`;
        ctx.fillText('3BX（三塁線延長）', plateCx + 42 * scale, plateTipY + 92 * scale);
      }
      if (pd.showExtensions === '1BX' || pd.showExtensions === 'BOTH') {
        ctx.strokeStyle = '#FFD54F';
        ctx.beginPath();
        ctx.moveTo(plateCx, plateTipY);
        ctx.lineTo(plateCx - w * 0.36, plateTipY + w * 0.36);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${10 * scale}px sans-serif`;
        ctx.textAlign = 'right';
        ctx.fillText('1BX（一塁線延長）', plateCx - 42 * scale, plateTipY + 92 * scale);
      }
      ctx.restore();
    }

    // 左右バッターボックス
    const boxW = 54 * scale;
    const boxH = 104 * scale;
    const boxY = plateTopY - 28 * scale;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(plateCx - plateHalfW - 14 * scale - boxW, boxY, boxW, boxH);
    ctx.strokeRect(plateCx + plateHalfW + 14 * scale, boxY, boxW, boxH);

    // 内角エッジ延長線（スロット用）
    if (pd.showSlotLines) {
      const edgeX = pd.batterSide === 'LEFT' ? plateCx + plateHalfW : plateCx - plateHalfW;
      ctx.save();
      ctx.strokeStyle = '#FFD54F';
      ctx.lineWidth = 2 * scale;
      ctx.setLineDash([5 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(edgeX, h * 0.16);
      ctx.lineTo(edgeX, h * 0.90);
      ctx.stroke();
      ctx.restore();
    }

    // ホームベース五角形
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(plateCx - plateHalfW, plateTopY);
    ctx.lineTo(plateCx + plateHalfW, plateTopY);
    ctx.lineTo(plateCx + plateHalfW, plateTopY + plateSideH);
    ctx.lineTo(plateCx, plateTipY);
    ctx.lineTo(plateCx - plateHalfW, plateTopY + plateSideH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 補間位置計算
    const interpPt = (cur, prev) => {
      if (!cur) return null;
      const p0 = prev || cur;
      return { x: lerp(p0.x, cur.x, eased), y: lerp(p0.y, cur.y, eased) };
    };

    const umpPos = interpPt(pd.umpirePos, prevPd.umpirePos);
    const catPos = interpPt(pd.catcherPos, prevPd.catcherPos);
    const runPos = interpPt(pd.runnerPos, prevPd.runnerPos);

    // 視界コーン（球審から）
    if (umpPos && pd.visionMode && pd.visionMode !== 'NONE') {
      const uPx = toPx(umpPos);
      const tPx = toPx(pd.visionTarget || { x: 0.50, y: 0.44 });
      const ang = Math.atan2(tPx.y - uPx.y, tPx.x - uPx.x);
      const coneLen = 140 * scale;
      const spread = 0.34;
      let fill = 'rgba(74, 222, 128, 0.28)';
      let stroke = 'rgba(74, 222, 128, 0.85)';
      if (pd.visionMode === 'BAD') {
        fill = 'rgba(244, 67, 54, 0.28)';
        stroke = 'rgba(244, 67, 54, 0.85)';
      } else if (pd.visionMode === 'CROSS_PLAY') {
        fill = 'rgba(56, 189, 248, 0.26)';
        stroke = 'rgba(56, 189, 248, 0.85)';
      }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(uPx.x, uPx.y);
      ctx.arc(uPx.x, uPx.y, coneLen, ang - spread, ang + spread);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5 * scale;
      ctx.stroke();
      ctx.restore();
    }

    // 送球軌道
    if (pd.ballPath && pd.ballPath.length >= 2) {
      drawBallMotion(ctx, h, scale, toPx, pd.ballPath, 'THROW', 0, eased);
    }

    // 打者
    if (pd.batterSide === 'RIGHT') {
      drawActor(ctx, scale, toPx, { label: '右打', role: 'BATTER', highlighted: false, isOut: false }, { x: 0.29, y: 0.46 }, animProgress);
    } else if (pd.batterSide === 'LEFT') {
      drawActor(ctx, scale, toPx, { label: '左打', role: 'BATTER', highlighted: false, isOut: false }, { x: 0.71, y: 0.46 }, animProgress);
    }

    // 捕手・走者・球審
    if (catPos) {
      drawActor(ctx, scale, toPx, { label: '捕', role: 'FIELDER', highlighted: false, isOut: false }, catPos, animProgress);
    }
    if (runPos) {
      drawActor(ctx, scale, toPx, { label: '走', role: 'RUNNER', highlighted: true, isOut: !!pd.runnerOut }, runPos, animProgress);
    }
    if (umpPos) {
      drawActor(ctx, scale, toPx, { label: '球審', role: 'UMPIRE', highlighted: true, isOut: false }, umpPos, animProgress);
    }

    // Heel-Toeガイド表示
    if (pd.heelToeText) {
      ctx.save();
      ctx.font = `bold ${9.5 * scale}px sans-serif`;
      const tw = ctx.measureText(pd.heelToeText).width;
      const bw = tw + 18 * scale;
      const bh = 22 * scale;
      const bx = (w - bw) / 2;
      const by = h - bh - 10 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 1 * scale;
      roundRect(ctx, bx, by, bw, bh, bh / 2, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pd.heelToeText, w / 2, by + bh / 2 + 0.5 * scale);
      ctx.restore();
    }

    if (pd.calloutPoint && pd.calloutText && animProgress >= 0.45) {
      const alpha = Math.min(1, (animProgress - 0.45) / 0.25);
      drawCallout(ctx, w, h, scale, toPx, pd.calloutPoint, pd.calloutText, alpha);
    }
  }

  // --- Shared Drawing Helpers ---
  function drawBallMotion(ctx, h, scale, toPx, pathPoints, style, arcHeight, progress) {
    const start = toPx(pathPoints[0]);
    const end = toPx(pathPoints[pathPoints.length - 1]);
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2 - arcHeight * h;

    let lineColor = 'transparent';
    if (style === 'THROW') lineColor = 'rgba(255, 213, 79, 0.65)';
    else if (style === 'FLY') lineColor = 'rgba(255, 255, 255, 0.55)';
    else if (style === 'GROUND') lineColor = 'rgba(255, 213, 79, 0.50)';
    else if (style === 'PITCH') lineColor = 'rgba(56, 189, 248, 0.65)';

    if (style !== 'NONE') {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (arcHeight > 0) ctx.quadraticCurveTo(midX, midY, end.x, end.y);
      else ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2 * scale;
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    const t = progress;
    const curX = (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * midX + t * t * end.x;
    const curY = (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * midY + t * t * end.y;

    if (arcHeight > 0) {
      const gx = lerp(start.x, end.x, t);
      const gy = lerp(start.y, end.y, t);
      const shadowScale = Math.max(0.5, Math.min(1, 1 - Math.sin(t * Math.PI) * 0.35));
      ctx.beginPath();
      ctx.arc(gx, gy, 4.5 * scale * shadowScale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fill();
    }

    const ballRadius = 5.5 * scale * (1 + Math.sin(t * Math.PI) * (arcHeight * 2.2));
    ctx.beginPath();
    ctx.arc(curX, curY, ballRadius + 1 * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(curX, curY, ballRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(curX, curY, ballRadius * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.outRed;
    ctx.fill();
  }

  function drawActor(ctx, scale, toPx, actor, pos, pulse) {
    const center = toPx(pos);
    const radius = 13 * scale;
    let baseColor = COLORS.fielder;
    if (actor.role === 'BATTER' || actor.role === 'RUNNER') baseColor = COLORS.runner;
    else if (actor.role === 'PITCHER') baseColor = COLORS.pitcher;
    else if (actor.role === 'UMPIRE') baseColor = COLORS.umpire;

    if (actor.highlighted && !actor.isOut) {
      const ringExtra = (2.5 + Math.sin(pulse * Math.PI * 2) * 2.5) * scale;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius + ringExtra, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 213, 79, 0.85)';
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
    }

    ctx.save();
    ctx.globalAlpha = actor.isOut ? 0.55 : 1;

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius + 1.5 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = baseColor;
    ctx.fill();

    const fontSize = (actor.label.length >= 3 ? 8.5 : 10.5) * scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(actor.label, center.x, center.y + 0.5 * scale);
    ctx.restore();

    if (actor.isOut) {
      const cross = radius * 0.85;
      ctx.beginPath();
      ctx.moveTo(center.x - cross, center.y - cross);
      ctx.lineTo(center.x + cross, center.y + cross);
      ctx.moveTo(center.x + cross, center.y - cross);
      ctx.lineTo(center.x - cross, center.y + cross);
      ctx.strokeStyle = COLORS.outRed;
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
    }
  }

  function drawCallout(ctx, w, h, scale, toPx, point, text, alpha) {
    const anchor = toPx(point);
    ctx.save();
    ctx.font = `bold ${10 * scale}px sans-serif`;
    const textW = ctx.measureText(text).width;
    const padH = 8 * scale;
    const boxW = textW + padH * 2;
    const boxH = 20 * scale;

    const cx = Math.max(boxW / 2 + 8, Math.min(w - boxW / 2 - 8, anchor.x));
    const cy = Math.max(boxH / 2 + 26 * scale, Math.min(h - boxH / 2 - 8, anchor.y - 24 * scale));

    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = 'rgba(255, 213, 79, 0.9)';
    ctx.lineWidth = 1 * scale;
    roundRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, boxH / 2, true, true);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5 * scale);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  // --- Events ---
  function bindEvents() {
    $('search-input').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      $('btn-clear-search').classList.toggle('hidden', !searchQuery);
      renderTopicList();
    });

    $('btn-clear-search').addEventListener('click', () => {
      searchQuery = '';
      $('search-input').value = '';
      $('btn-clear-search').classList.add('hidden');
      renderTopicList();
    });

    $('btn-back').addEventListener('click', () => closeDetail(false));

    $('btn-prev').addEventListener('click', () => {
      if (!currentTopic || currentStepIdx <= 0) return;
      isPlaying = false;
      currentStepIdx -= 1;
      runStepAnimation(450);
    });

    $('btn-next').addEventListener('click', () => {
      if (!currentTopic) return;
      const maxIdx = currentTopic.cases[currentCaseIdx].steps.length - 1;
      if (currentStepIdx >= maxIdx) return;
      isPlaying = false;
      currentStepIdx += 1;
      runStepAnimation(450);
    });

    $('btn-play').addEventListener('click', () => {
      if (!currentTopic) return;
      const maxIdx = currentTopic.cases[currentCaseIdx].steps.length - 1;
      if (isPlaying) {
        isPlaying = false;
        stopAnimation();
        animProgress = 1;
        drawRuleCanvas();
        updateStepUI();
      } else {
        if (currentStepIdx >= maxIdx) currentStepIdx = 0;
        isPlaying = true;
        runStepAnimation(1500);
      }
    });

    $('btn-restart').addEventListener('click', () => {
      if (!currentTopic) return;
      currentStepIdx = 0;
      isPlaying = true;
      runStepAnimation(1500);
    });

    $('btn-share').addEventListener('click', async () => {
      if (!currentTopic) return;
      const url = `${location.origin}${location.pathname}#${currentTopic.id}`;
      const title = `${currentTopic.title}｜野球ルール図解`;
      if (navigator.share) {
        try {
          await navigator.share({ title, text: currentTopic.shortSummary, url });
          return;
        } catch (_) {}
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast('このルールのURLをコピーしました');
      } catch (_) {
        showToast(url);
      }
    });

    $('btn-install-help').addEventListener('click', () => {
      $('install-modal').classList.remove('hidden');
    });
    $('btn-close-modal').addEventListener('click', () => {
      $('install-modal').classList.add('hidden');
    });
    $('install-modal').addEventListener('click', (e) => {
      if (e.target === $('install-modal')) $('install-modal').classList.add('hidden');
    });

    window.addEventListener('popstate', () => {
      const hashId = location.hash.replace(/^#/, '');
      if (hashId && catalog.topics.some((t) => t.id === hashId)) {
        openTopic(hashId, false);
      } else if (currentTopic) {
        closeDetail(true);
      }
    });

    window.addEventListener('resize', () => {
      if (currentTopic) drawRuleCanvas();
    });
  }

  // --- Mini Quiz ---
  const QUIZ_BANK = [
    {
      q: '打球が一塁ベースに直撃したあと、大きく跳ねてファウルゾーンに出ました。判定は？',
      options: ['フェア', 'ファウル', 'ボールデッドでやり直し'],
      ans: 0,
      explain: '1・2・3塁ベースはフェア地域にあります。ベースに当たった瞬間にフェアが確定し、そのままインプレー続行です。',
      topicId: 'batted_ball_hits_base_umpire',
    },
    {
      q: '1死1・2塁で内野フライが上がり「インフィールドフライ」が宣告されました。落球した場合、打者はどうなる？',
      options: ['捕球されなければセーフ', '落球しても打者はアウト', '走者が全員進塁できる'],
      ans: 1,
      explain: 'インフィールドフライが宣告された時点で打者はアウトです。落球しても打者はアウトのまま、走者は危険を承知で進塁できます。',
      topicId: 'infield_fly',
    },
    {
      q: '2ストライクからバットにかすった球が、高く上がらず直接捕手のミットに収まりました（ファウルチップ）。一塁走者の盗塁は？',
      options: ['ファウルなので一塁へ戻る', 'インプレーなのでそのまま盗塁有効', '打者アウトだが走者は戻す'],
      ans: 1,
      explain: 'ファウルチップは通常のストライクと同じインプレー扱いです。2ストライク後なら三振アウト、走者の盗塁もそのまま有効です。',
      topicId: 'foul_tip_vs_foul_fly',
    },
    {
      q: '無死1塁のバント処理で、一塁手と三塁手が前へダッシュしました。一塁ベースカバーに入るのは誰？',
      options: ['投手（P）', '二塁手（2B）', '遊撃手（SS）'],
      ans: 1,
      explain: '無死1塁のバント処理では1B・3Bが前へ出るため、二塁手が一塁カバー、遊撃手が二塁カバーに入るのが基本フォーメーションです。',
      topicId: 'bunt_defense_1st',
    },
    {
      q: '一塁走者ありで、2ストライクから振った球を捕手が後逸（振り逃げ）。一塁に走者がいる場合、振り逃げできる？（0死・1死）',
      options: ['振り逃げできる', '一塁に走者がいるので自動的に三振アウト', '二塁が空いていればできる'],
      ans: 1,
      explain: '0死または1死で一塁に走者がいるときは振り逃げができません（2アウトのときだけ一塁に走者がいても振り逃げ可能）。',
      topicId: 'dropped_third_strike',
    },
    {
      q: '一塁審がフォースプレーを判定するとき、送球方向に対してどの角度に立って止まるのが基本？',
      options: ['送球の延長線上（0度）', '送球に対して直角（90度）', '打者走者の真後ろ'],
      ans: 1,
      explain: '送球方向に対して90度（直角）の位置でピタッと止まることで、捕球と打者走者の足を同時に見極めやすくなります。',
      topicId: 'umpire_first_force_angle',
    },
    {
      q: '無死・1死で1塁のみに走者がいて、三塁審が左翼方向へゴーアウトしました。三塁ベースカバーに上がるのは誰？',
      options: ['球審が三塁へ上がる', '一塁審が三塁へ走る', '二塁審が三塁も見る'],
      ans: 0,
      explain: '得点圏（2・3塁）に走者がいないときは、三塁審が外野へ出たら球審が三塁ベースカバーへ上がります。',
      topicId: 'umpire_home_stay_vs_third',
    },
    {
      q: '右打者のハーフスイング（チェック・スイング）を球審が「ボール」と判定したあと、捕手から確認を求められました。どちらの塁審に確認する？',
      options: ['左手で一塁審を指して確認', '右手で三塁審を指して確認', '二塁審に確認'],
      ans: 0,
      explain: '打者の正面が見える側の塁審（右打者＝1塁審、左打者＝3塁審）へ、球審が「左手」で指差して確認を求めます。',
      topicId: 'umpire_check_swing_appeal',
    },
    {
      q: '球審がストライクゾーンを見やすくするための基本立ち位置「スロットポジション」とはどこ？',
      options: ['捕手の真後ろ', '打者と捕手の間の空間', '捕手の外側（打者と反対側）'],
      ans: 1,
      explain: '捕手の真後ろは頭が死角になるため、打者と捕手の間の「スロット」に入り、内角エッジ延長線上を見通します。',
      topicId: 'umpire_slot_position',
    },
    {
      q: '投球がホームベース前端ではストライクゾーン内を通り、その後急激に落ちて捕手前でワンバウンド近くになりました。判定は？',
      options: ['低いのでボール', '立体五角柱を通過していればストライク', 'ワンバウンドは必ずボール'],
      ans: 1,
      explain: 'ストライクゾーンはホームベース上の立体五角柱です。ベース上の空間を通過していれば、その後に落ちてもストライクになります。',
      topicId: 'umpire_strike_zone_3d',
    },
  ];

  let quizList = [];
  let quizIdx = 0;
  let quizScore = 0;

  function openQuiz() {
    quizList = [...QUIZ_BANK].sort(() => Math.random() - 0.5).slice(0, 5);
    quizIdx = 0;
    quizScore = 0;
    $('quiz-summary').classList.add('hidden');
    $('quiz-question').classList.remove('hidden');
    $('quiz-options').classList.remove('hidden');
    $('quiz-modal').classList.remove('hidden');
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const item = quizList[quizIdx];
    $('quiz-progress').textContent = `第 ${quizIdx + 1} 問 / ${quizList.length} 問（正解 ${quizScore}）`;
    $('quiz-question').textContent = item.q;
    $('quiz-feedback').classList.add('hidden');

    const opts = $('quiz-options');
    opts.innerHTML = '';
    item.options.forEach((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiz-opt-btn';
      b.textContent = label;
      b.onclick = () => answerQuiz(i);
      opts.appendChild(b);
    });
  }

  function answerQuiz(choiceIdx) {
    const item = quizList[quizIdx];
    const buttons = $('quiz-options').querySelectorAll('button');
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (i === item.ans) b.classList.add('correct');
      else if (i === choiceIdx) b.classList.add('wrong');
    });
    const isOk = choiceIdx === item.ans;
    if (isOk) quizScore += 1;
    $('quiz-progress').textContent = `第 ${quizIdx + 1} 問 / ${quizList.length} 問（正解 ${quizScore}）`;
    $('quiz-result-badge').textContent = isOk ? '⭕ 正解！' : '❌ ざんねん！';
    $('quiz-explain').textContent = item.explain;
    $('btn-quiz-next').textContent = quizIdx < quizList.length - 1 ? '次の問題' : '結果を見る';
    $('btn-quiz-open-topic').onclick = () => {
      $('quiz-modal').classList.add('hidden');
      openTopic(item.topicId, true);
    };
    $('quiz-feedback').classList.remove('hidden');
  }

  function bindExtraEvents() {
    $('btn-fav-detail').addEventListener('click', () => {
      if (currentTopic) toggleFavorite(currentTopic.id);
    });
    $('btn-speed').addEventListener('click', () => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      const spd = SPEEDS[speedIdx];
      $('btn-speed').textContent = `${spd.toFixed(1)}x`;
      showToast(`再生速度：${spd.toFixed(1)}x`);
    });
    $('btn-quiz').addEventListener('click', openQuiz);
    $('btn-close-quiz').addEventListener('click', () => $('quiz-modal').classList.add('hidden'));
    $('quiz-modal').addEventListener('click', (e) => {
      if (e.target === $('quiz-modal')) $('quiz-modal').classList.add('hidden');
    });
    $('btn-quiz-next').addEventListener('click', () => {
      if (quizIdx < quizList.length - 1) {
        quizIdx += 1;
        renderQuizQuestion();
      } else {
        $('quiz-question').classList.add('hidden');
        $('quiz-options').classList.add('hidden');
        $('quiz-feedback').classList.add('hidden');
        $('quiz-score-text').textContent = `${quizList.length}問中 ${quizScore}問正解でした！`;
        $('quiz-summary').classList.remove('hidden');
      }
    });
    $('btn-quiz-retry').addEventListener('click', openQuiz);
  }

  async function init() {
    bindExtraEvents();
    initTheme();
    bindEvents();
    try {
      const res = await fetch('rules.json');
      catalog = await res.json();
      renderCategoryChips();
      renderTopicList();

      const initialHash = location.hash.replace(/^#/, '');
      if (initialHash && catalog.topics.some((t) => t.id === initialHash)) {
        openTopic(initialHash, false);
      }
    } catch (err) {
      $('topic-list').innerHTML = '<div class="empty-state"><p>ルールデータの読み込みに失敗しました。</p></div>';
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  init();
})();
