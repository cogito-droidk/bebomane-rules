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

  const $ = (id) => document.getElementById(id);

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
      const matchCat = !selectedCategory || t.category === selectedCategory;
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
      hdr.innerHTML = `<span class="category-label">${cat.label}</span><span class="category-subtitle">${cat.subtitle}</span>`;
      container.appendChild(hdr);

      items.forEach((topic) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'topic-card';
        const tagHtml = topic.cases.length > 1
          ? `<span class="pattern-tag">${topic.cases.length}パターン比較</span>`
          : '';
        card.innerHTML = `
          <div class="topic-card-main">
            <div class="topic-card-top">
              <span class="topic-card-title">${escapeHtml(topic.title)}</span>
              ${tagHtml}
            </div>
            <p class="topic-card-summary">${escapeHtml(topic.shortSummary)}</p>
          </div>
          <svg class="chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        `;
        card.onclick = () => openTopic(topic.id, true);
        container.appendChild(card);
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
    renderCaseTabs();
    renderSummarySection();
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

  function stopAnimation() {
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    if (stepDelayTimer) clearTimeout(stepDelayTimer);
    stepDelayTimer = null;
  }

  function runStepAnimation(duration) {
    stopAnimation();
    animProgress = 0;
    animDuration = duration;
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
          }, 1300);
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

  // --- Canvas Rendering (1:1 port of BaseballRuleCanvas.kt) ---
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
    const scale = w / 360; // dp reference scale

    const ruleCase = currentTopic.cases[currentCaseIdx];
    const step = ruleCase.steps[currentStepIdx];
    const prevStep = currentStepIdx > 0 ? ruleCase.steps[currentStepIdx - 1] : null;
    const eased = easeInOutCubic(Math.max(0, Math.min(1, animProgress)));

    const toPx = (p) => ({ x: p.x * w, y: p.y * h });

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

    ctx.restore();
  }

  function drawBaseballField(ctx, w, h, scale, toPx, showDeadBallLines, highlight) {
    const home = toPx(COORDS.HOME);
    const first = toPx(COORDS.FIRST);
    const second = toPx(COORDS.SECOND);
    const third = toPx(COORDS.THIRD);
    const pitcher = toPx(COORDS.PITCHER_PLATE);

    // 背景芝生
    ctx.fillStyle = COLORS.fieldGrassDark;
    ctx.fillRect(0, 0, w, h);

    // フェアグラウンド扇形
    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.04, h * 0.36);
    ctx.quadraticCurveTo(w * 0.50, h * 0.01, w * 0.96, h * 0.36);
    ctx.closePath();
    ctx.fillStyle = COLORS.fieldGrass;
    ctx.fill();

    // 内野の土
    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.58, w * 0.31, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.fieldDirt;
    ctx.fill();

    // 内野中央の芝生
    ctx.beginPath();
    ctx.moveTo(home.x, home.y - h * 0.06);
    ctx.lineTo(first.x - w * 0.05, first.y);
    ctx.lineTo(second.x, second.y + h * 0.05);
    ctx.lineTo(third.x + w * 0.05, third.y);
    ctx.closePath();
    ctx.fillStyle = COLORS.fieldGrass;
    ctx.fill();

    // 内野強調ハイライト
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

    // マウンドの土＆プレート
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

    // 本塁周りの土
    ctx.beginPath();
    ctx.arc(home.x, home.y, w * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.fieldDirt;
    ctx.fill();

    // 外野フェンス弧
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.36);
    ctx.quadraticCurveTo(w * 0.50, h * 0.01, w * 0.96, h * 0.36);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    // ファウルライン
    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.04, h * 0.36);
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.96, h * 0.36);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    // 塁間ベースライン
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(second.x, second.y);
    ctx.lineTo(third.x, third.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();

    // ボールデッド区域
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

    // 一塁駆け抜けガイド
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

    // ストライクゾーン補助枠
    if (highlight === 'STRIKE_COUNT_FOCUS') {
      const bw = w * 0.08;
      const bh = h * 0.06;
      ctx.fillStyle = 'rgba(255, 213, 79, 0.25)';
      ctx.strokeStyle = COLORS.throwLine;
      ctx.lineWidth = 1.5 * scale;
      roundRect(ctx, home.x - bw / 2, home.y - bh / 2, bw, bh, 4 * scale, true, true);
    }

    // ベース描画（1・2・3塁）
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

    // 本塁（五角形）
    ctx.beginPath();
    ctx.moveTo(home.x - baseSize * 0.8, home.y - baseSize * 0.6);
    ctx.lineTo(home.x + baseSize * 0.8, home.y - baseSize * 0.6);
    ctx.lineTo(home.x + baseSize * 0.8, home.y + baseSize * 0.1);
    ctx.lineTo(home.x, home.y + baseSize * 0.9);
    ctx.lineTo(home.x - baseSize * 0.8, home.y + baseSize * 0.1);
    ctx.closePath();
    ctx.fill();
  }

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

  async function init() {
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
