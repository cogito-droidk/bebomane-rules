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
  let selectedSituation = null;
  const selectedBases = new Set();
  let selectedOut = null;
  let sitDrawerOpen = false;
  const openSubcategories = new Set();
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
    renderSituationChips();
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
  function hasSituationFilter() {
    return selectedBases.size > 0 || selectedOut !== null;
  }

  function formatSelectedBases() {
    const arr = Array.from(selectedBases).sort((a, b) => a - b);
    if (arr.length === 0) return 'すべて';
    if (arr.length === 3) return '満塁';
    return arr.join('・') + '塁';
  }

  function formatSituationSummary() {
    const parts = [];
    if (selectedBases.size > 0) parts.push(formatSelectedBases());
    if (selectedOut !== null) parts.push(selectedOut + '死');
    return parts.length ? parts.join('・') : '場面で絞る';
  }

  function matchesSituationFilter(topic) {
    const hasBases = selectedBases.size > 0;
    const hasOut = selectedOut !== null;
    if (!hasBases && !hasOut) return true;
    const sit = topic.situation;
    if (!sit) return false;
    if (hasBases) {
      const tBases = Array.isArray(sit.bases) ? sit.bases : [];
      for (const b of selectedBases) {
        if (!tBases.includes(b)) return false;
      }
    }
    if (hasOut) {
      const lbl = sit.outsLabel || '';
      const tags = Array.isArray(sit.filterTags) ? sit.filterTags : [];
      if (selectedOut === 0) {
        if (!(lbl.includes('0') || sit.outsDots === 0)) return false;
      } else if (selectedOut === 1) {
        if (!(lbl.includes('1アウト') || lbl.includes('0・1'))) return false;
      } else if (selectedOut === 2) {
        if (!(lbl.includes('2アウト') || sit.outsDots === 2 || tags.includes('2out'))) return false;
      }
    }
    return true;
  }

  function getFilteredTopics() {
    const q = searchQuery.trim().toLowerCase();
    return catalog.topics.filter((t) => {
      const matchCat = selectedCategory === '__FAV__'
        ? favorites.has(t.id)
        : (!selectedCategory || t.category === selectedCategory);
      const matchSit = matchesSituationFilter(t);
      const matchQ = !q ||
        t.title.toLowerCase().includes(q) ||
        t.shortSummary.toLowerCase().includes(q) ||
        (t.keywords || []).some((k) => k.toLowerCase().includes(q));
      return matchCat && matchSit && matchQ;
    });
  }

  let sitFilterBound = false;
  function renderSituationChips() {
    const wrap = $('sit-panel-wrap');
    const bar = $('sit-bar');
    const runnerLabel = $('sit-runner-label');
    const resetBtn = $('btn-sit-reset');
    if (!wrap || !bar) return;

    if (!sitFilterBound) {
      sitFilterBound = true;
      [1, 2, 3].forEach((b) => {
        const el = $('sit-base-' + b);
        if (!el) return;
        const toggleBase = () => {
          if (selectedBases.has(b)) selectedBases.delete(b);
          else selectedBases.add(b);
          renderSituationChips();
          renderTopicList();
        };
        el.addEventListener('click', toggleBase);
        el.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            toggleBase();
          }
        });
      });
      bar.querySelectorAll('.out-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const o = Number(btn.dataset.out);
          selectedOut = selectedOut === o ? null : o;
          renderSituationChips();
          renderTopicList();
        });
      });
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          selectedBases.clear();
          selectedOut = null;
          renderSituationChips();
          renderTopicList();
        });
      }
    }

    const active = hasSituationFilter();
    wrap.classList.toggle('collapsed', !sitDrawerOpen);
    bar.classList.toggle('is-active', active);
    if (resetBtn) resetBtn.classList.toggle('show', active);
    if (runnerLabel) {
      runnerLabel.textContent = formatSelectedBases();
      runnerLabel.classList.toggle('filtered', selectedBases.size > 0);
    }
    [1, 2, 3].forEach((b) => {
      const el = $('sit-base-' + b);
      if (el) el.classList.toggle('on', selectedBases.has(b));
    });
    bar.querySelectorAll('.out-pill').forEach((btn) => {
      btn.classList.toggle('on', selectedOut !== null && Number(btn.dataset.out) === selectedOut);
    });
  }

  function renderMiniDiamondSvg(bases) {
    const has1 = bases.includes(1);
    const has2 = bases.includes(2);
    const has3 = bases.includes(3);
    const on = '#facc15';
    const off = '#475569';
    return `<svg width="32" height="20" viewBox="0 0 36 24" aria-hidden="true">
      <rect x="14.5" y="2" width="7" height="7" transform="rotate(45 18 5.5)" fill="${has2 ? on : off}"/>
      <rect x="23.5" y="10" width="7" height="7" transform="rotate(45 27 13.5)" fill="${has1 ? on : off}"/>
      <rect x="5.5" y="10" width="7" height="7" transform="rotate(45 9 13.5)" fill="${has3 ? on : off}"/>
    </svg>`;
  }

  function renderSituationHtml(sit) {
    if (!sit) return { pillsHtml: '', boxHtml: '' };
    const pills = [];
    if (sit.outsLabel) pills.push(`<span class="sit-pill sit-out">${escapeHtml(sit.outsLabel)}</span>`);
    if (sit.baseLabel) pills.push(`<span class="sit-pill sit-base">${escapeHtml(sit.baseLabel)}</span>`);
    const pillsHtml = pills.join('');

    let boxHtml = '';
    if (Array.isArray(sit.bases) && sit.bases.length > 0) {
      let dotsHtml = '';
      if (typeof sit.outsDots === 'number') {
        dotsHtml = `<div class="sit-out-dots">${[0, 1].map((i) => `<span class="sit-out-dot${i < sit.outsDots ? ' on' : ''}"></span>`).join('')}</div>`;
      }
      const aria = `${sit.outsLabel || ''} ${sit.baseLabel || ''}`.trim();
      boxHtml = `<div class="sit-box" title="${escapeHtml(aria)}" aria-label="${escapeHtml(aria)}">${renderMiniDiamondSvg(sit.bases)}${dotsHtml}</div>`;
    }
    return { pillsHtml, boxHtml };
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
      renderSituationChips();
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

    const coverChip = document.createElement('button');
    coverChip.type = 'button';
    coverChip.className = 'chip';
    coverChip.textContent = `🧭 カバーリング (${COVER_PRESETS.length})`;
    coverChip.addEventListener('click', () => openCover(true));
    bar.appendChild(coverChip);
  }

  function renderTopicList() {
    const filtered = getFilteredTopics();
    $('topic-count').textContent = `${filtered.length}件表示（全${catalog.topics.length}件）`;

    const container = $('topic-list');
    container.innerHTML = '';

    const hasSit = hasSituationFilter();
    const autoOpen = Boolean(searchQuery.trim() || hasSit || selectedCategory === '__FAV__');

    // Collect visible subcategory keys for toggle-all control
    const visibleSubKeys = [];
    catalog.categories.forEach((cat) => {
      const items = filtered.filter((t) => t.category === cat.id);
      if (items.length === 0) return;
      const subOrder = cat.subcategories && cat.subcategories.length > 0
        ? cat.subcategories
        : Array.from(new Set(items.map((t) => t.subcategory || 'その他')));
      subOrder.forEach((subName) => {
        if (items.some((t) => (t.subcategory || 'その他') === subName)) {
          visibleSubKeys.push(`${cat.id}::${subName}`);
        }
      });
    });

    const allOpen = visibleSubKeys.length > 0 && visibleSubKeys.every((k) => openSubcategories.has(k));

    // Toolbar: Left = Collapsible Situation Filter button, Right = Expand/Collapse All
    const toolbar = document.createElement('div');
    toolbar.className = 'list-toolbar';

    const leftBox = document.createElement('div');
    leftBox.className = 'list-toolbar-left';
    const drawerBtn = document.createElement('button');
    drawerBtn.type = 'button';
    drawerBtn.className = 'sit-drawer-btn' + (sitDrawerOpen ? ' is-open' : '') + (hasSit ? ' has-filter' : '');
    drawerBtn.innerHTML = `<span>⚾ ${escapeHtml(formatSituationSummary())}</span><span class="caret">▾</span>`;
    drawerBtn.onclick = () => {
      sitDrawerOpen = !sitDrawerOpen;
      renderSituationChips();
      renderTopicList();
    };
    leftBox.appendChild(drawerBtn);
    toolbar.appendChild(leftBox);

    if (visibleSubKeys.length > 0) {
      if (autoOpen) {
        const note = document.createElement('span');
        note.className = 'list-auto-open-note';
        note.textContent = '自動展開中';
        toolbar.appendChild(note);
      } else {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'toggle-all-btn';
        toggleBtn.textContent = allOpen ? 'すべてたたむ ▲' : 'すべて開く ▼';
        toggleBtn.onclick = () => {
          if (allOpen) {
            visibleSubKeys.forEach((k) => openSubcategories.delete(k));
          } else {
            visibleSubKeys.forEach((k) => openSubcategories.add(k));
          }
          renderTopicList();
        };
        toolbar.appendChild(toggleBtn);
      }
    }
    container.appendChild(toolbar);

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = '<p><strong>該当するルールが見つかりません</strong></p><p>検索ワードや場面フィルタを変えるか、カテゴリを「すべて」に戻してください</p>';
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

      if (cat.id === 'PLAY_MOVEMENT') {
        const banner = document.createElement('div');
        banner.className = 'scorebook-entry-banner';
        banner.innerHTML = '<div class="scorebook-entry-text"><strong>9人全員のカバーリング矢印マップ</strong><br>打球1タップで捕球・中継・カバー・バックアップを一斉表示</div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scorebook-entry-btn';
        btn.textContent = '🧭 マップを開く';
        btn.addEventListener('click', () => openCover(true));
        banner.appendChild(btn);
        container.appendChild(banner);
      }

      if (cat.id === 'SCOREBOOK') {
        const banner = document.createElement('div');
        banner.className = 'scorebook-entry-banner';
        banner.innerHTML = '<div class="scorebook-entry-text"><strong>早見表（カンペ）</strong><br>記号1枚まとめ・画像保存OK（オフライン）</div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scorebook-entry-btn';
        btn.textContent = '📄 早見表・保存';
        btn.addEventListener('click', openScorebookCheatsheet);
        banner.appendChild(btn);
        container.appendChild(banner);
      }

      const subOrder = cat.subcategories && cat.subcategories.length > 0
        ? cat.subcategories
        : Array.from(new Set(items.map((t) => t.subcategory || 'その他')));

      subOrder.forEach((subName) => {
        const subItems = items.filter((t) => (t.subcategory || 'その他') === subName);
        if (subItems.length === 0) return;

        const subKey = `${cat.id}::${subName}`;
        const isOpen = autoOpen || openSubcategories.has(subKey);

        const group = document.createElement('div');
        group.className = 'sub-group' + (isOpen ? ' is-open' : '');

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'sub-toggle';
        toggle.setAttribute('aria-expanded', String(isOpen));
        toggle.innerHTML = `
          <span class="sub-toggle-left">
            <span class="sub-chevron">▶</span>
            <span>${escapeHtml(subName)}</span>
          </span>
          <span class="sub-count-badge">${subItems.length}件</span>
        `;
        toggle.onclick = () => {
          if (autoOpen) return;
          if (openSubcategories.has(subKey)) openSubcategories.delete(subKey);
          else openSubcategories.add(subKey);
          renderTopicList();
        };
        group.appendChild(toggle);

        const body = document.createElement('div');
        body.className = 'sub-body';

        const grid = document.createElement('div');
        grid.className = 'topic-grid';
        subItems.forEach((topic) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'topic-card';
          const tagHtml = topic.cases.length > 1
            ? `<span class="pattern-tag">${topic.cases.length}パターン</span>`
            : '';
          const sitData = renderSituationHtml(topic.situation);
          const sitRowHtml = (sitData.pillsHtml || tagHtml)
            ? `<div class="sit-row">${sitData.pillsHtml}${tagHtml}</div>`
            : '';
          const isFav = favorites.has(topic.id);
          card.innerHTML = `
            <div class="topic-card-main">
              ${sitRowHtml}
              <div class="topic-card-top">
                <span class="topic-card-title">${escapeHtml(topic.title)}</span>
              </div>
              <p class="topic-card-summary">${escapeHtml(topic.shortSummary)}</p>
            </div>
            <div class="card-right-actions">
              ${sitData.boxHtml}
              <button type="button" class="card-fav-btn${isFav ? ' active' : ''}" aria-label="お気に入り">${isFav ? '★' : '☆'}</button>
              <svg class="chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
            </div>
          `;
          card.querySelector('.card-fav-btn').onclick = (ev) => {
            ev.stopPropagation();
            toggleFavorite(topic.id);
          };
          card.onclick = () => openTopic(topic.id, true);
          grid.appendChild(card);
        });
        body.appendChild(grid);
        group.appendChild(body);
        container.appendChild(group);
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

    if (typeof stopCoverAnim === 'function') stopCoverAnim();
    coverOpen = false;
    const cvView = $('cover-view');
    if (cvView) cvView.classList.add('hidden');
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

    const relCard = $('related-card');
    const relChips = $('related-chips');
    if (relCard && relChips) {
      const relList = Array.isArray(currentTopic.relatedIds)
        ? currentTopic.relatedIds
            .map((rid) => catalog.topics.find((t) => t.id === rid))
            .filter(Boolean)
        : [];
      if (relList.length > 0) {
        relCard.classList.remove('hidden');
        relChips.innerHTML = '';
        relList.forEach((relTopic) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'related-chip';
          btn.textContent = relTopic.title + ' ↗';
          btn.onclick = () => openTopic(relTopic.id, true);
          relChips.appendChild(btn);
        });
      } else {
        relCard.classList.add('hidden');
      }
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
    } else if (canvasType === 'GROUND_DIMENSIONS') {
      drawGroundDimensionsCanvas(ctx, w, h, scale, step, eased);
    } else if (canvasType === 'BASE_RUNNING_ZOOM') {
      drawBaseRunningZoomCanvas(ctx, w, h, scale, step, eased);
    } else if (canvasType === 'SIDE_VIEW') {
      drawSideViewCanvas(ctx, w, h, scale, step, eased);
    } else if (canvasType === 'SCORE_CELL') {
      drawScoreCellCanvas(ctx, w, h, scale, ruleCase, step, prevStep, eased);
    } else {
      drawFieldCanvas(ctx, w, h, scale, toPx, ruleCase, step, prevStep, eased);
    }

    ctx.restore();
  }


  // --- 6. SCORE_CELL Canvas (早稲田式スコアブック図解 v57: 差分アニメ対応) ---
  function drawScoreCellCanvas(ctx, w, h, scale, ruleCase, step, prevStep, eased) {
    const themeAttr = document.documentElement.getAttribute('data-theme');
    const dark = themeAttr === 'dark' || (!themeAttr && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const bg = dark ? '#1d231e' : '#f9fbf9';
    const surf = dark ? '#161b17' : '#ffffff';
    const line = dark ? '#cfd8cf' : '#2f3a31';
    const grid = dark ? '#455147' : '#b7c3b9';
    const textCol = dark ? '#e3e7e3' : '#181d18';
    const muted = dark ? '#a8b3aa' : '#526055';
    const red = dark ? '#ef5350' : '#c62828';
    const blue = dark ? '#64b5f6' : '#1565c0';
    const primary = dark ? '#81c784' : '#1b5e20';
    const hlFill = dark ? 'rgba(129,199,132,0.22)' : 'rgba(27,94,32,0.13)';
    const hlStroke = primary;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const sc = step && step.scoreCell ? step.scoreCell : null;
    if (!sc || !Array.isArray(sc.cells) || sc.cells.length === 0) return;

    const prevSc = prevStep && prevStep.scoreCell ? prevStep.scoreCell : null;
    const prevCells = (prevSc && Array.isArray(prevSc.cells) && prevSc.cells.length === sc.cells.length) ? prevSc.cells : null;
    const layout = sc.layout || (sc.cells.length === 1 ? 'SINGLE' : 'MINI_SHEET');

    const roomKey = (v) => {
      if (!v) return '';
      if (typeof v === 'string') return v;
      return (v.t || '') + (v.circle ? ':c' : '') + (v.arc ? ':a' : '') + (v.overline ? ':o' : '') + (v.underArc ? ':u' : '') + (v.reverseK ? ':r' : '');
    };

    const drawEdgeAnim = (a, b, style, prog) => {
      if (!style) return;
      ctx.save();
      ctx.lineCap = 'round';
      if (style === 'infieldHit') {
        const p1 = Math.min(1, prog * 1.45);
        const p2 = Math.max(0, Math.min(1, (prog - 0.25) / 0.75));
        ctx.strokeStyle = red;
        ctx.lineWidth = 2.8 * scale;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * p1, a.y + (b.y - a.y) * p1);
        ctx.stroke();
        if (p2 > 0) {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const ux = dx / len;
          const uy = dy / len;
          const bulge = len * 1.88;
          const spread = len * 0.35;
          const c1 = { x: a.x + nx * bulge - ux * spread, y: a.y + ny * bulge - uy * spread };
          const c2 = { x: b.x + nx * bulge + ux * spread, y: b.y + ny * bulge + uy * spread };
          ctx.lineWidth = 2.3 * scale;
          ctx.beginPath();
          const segs = 24;
          const maxS = Math.max(1, Math.round(segs * p2));
          for (let i = 0; i <= maxS; i++) {
            const t = i / segs;
            const u = 1 - t;
            const px = u*u*u*a.x + 3*u*u*t*c1.x + 3*u*t*t*c2.x + t*t*t*b.x;
            const py = u*u*u*a.y + 3*u*u*t*c1.y + 3*u*t*t*c2.y + t*t*t*b.y;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      } else if (style === 'deadend') {
        const mx2 = (a.x + b.x) / 2;
        const my2 = (a.y + b.y) / 2;
        const p1 = Math.min(1, prog * 1.3);
        ctx.strokeStyle = textCol;
        ctx.lineWidth = 2.5 * scale;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (mx2 - a.x) * p1, a.y + (my2 - a.y) * p1);
        ctx.stroke();
        if (prog > 0.65) {
          const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
          const tick = 5.5 * scale;
          ctx.beginPath();
          ctx.moveTo(mx2 - Math.cos(ang) * tick, my2 - Math.sin(ang) * tick);
          ctx.lineTo(mx2 + Math.cos(ang) * tick, my2 + Math.sin(ang) * tick);
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = (style === 'red' ? 3.0 : 2.5) * scale;
        ctx.strokeStyle = style === 'red' ? red : (style === 'blue' ? blue : textCol);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * prog, a.y + (b.y - a.y) * prog);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawSingleWasedaCell = (x, y, cw, ch, cell, prevCell) => {
      const countW = cw * 0.21;
      const rx = x + countW;
      const rw = cw - countW;
      const mx = rx + rw / 2;
      const my = y + ch / 2;

      ctx.fillStyle = surf;
      ctx.fillRect(x, y, cw, ch);

      // Highlight zone (soft fade-in only for current step focus)
      if (cell.hl) {
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.45 * eased;
        ctx.fillStyle = hlFill;
        ctx.strokeStyle = hlStroke;
        ctx.lineWidth = 2 * scale;
        if (cell.hl === 'count') {
          ctx.fillRect(x, y, countW, ch);
          ctx.strokeRect(x + 1, y + 1, countW - 2, ch - 2);
        } else if (cell.hl === 'r1') {
          ctx.fillRect(mx, my, rw / 2, ch / 2);
          ctx.strokeRect(mx + 1, my + 1, rw / 2 - 2, ch / 2 - 2);
        } else if (cell.hl === 'r2') {
          ctx.fillRect(mx, y, rw / 2, ch / 2);
          ctx.strokeRect(mx + 1, y + 1, rw / 2 - 2, ch / 2 - 2);
        } else if (cell.hl === 'r3') {
          ctx.fillRect(rx, y, rw / 2, ch / 2);
          ctx.strokeRect(rx + 1, y + 1, rw / 2 - 2, ch / 2 - 2);
        } else if (cell.hl === 'rh') {
          ctx.fillRect(rx, my, rw / 2, ch / 2);
          ctx.strokeRect(rx + 1, my + 1, rw / 2 - 2, ch / 2 - 2);
        } else if (cell.hl === 'center') {
          ctx.beginPath();
          ctx.moveTo(mx, my - ch * 0.22);
          ctx.lineTo(mx + rw * 0.19, my);
          ctx.lineTo(mx, my + ch * 0.22);
          ctx.lineTo(mx - rw * 0.19, my);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (cell.hl === 'change') {
          const s = Math.min(cw, ch) * 0.30;
          ctx.fillRect(x + cw - s, y + ch - s, s, s);
          ctx.strokeRect(x + cw - s, y + ch - s, s, s);
        } else if (cell.hl === 'waveLeft') {
          ctx.fillRect(x - 4 * scale, y, 10 * scale, ch);
        } else if (cell.hl === 'waveTop') {
          ctx.fillRect(x, y - 4 * scale, cw, 10 * scale);
        }
        ctx.restore();
      }

      // Dashed inner 4-room dividers
      ctx.save();
      ctx.strokeStyle = grid;
      ctx.lineWidth = Math.max(1, scale * 0.9);
      ctx.setLineDash([3 * scale, 2.5 * scale]);
      ctx.beginPath();
      ctx.moveTo(mx, y); ctx.lineTo(mx, y + ch);
      ctx.moveTo(rx, my); ctx.lineTo(x + cw, my);
      ctx.stroke();
      ctx.restore();

      // Outer border & count divider
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1.2, 1.4 * scale);
      ctx.strokeRect(x, y, cw, ch);
      ctx.beginPath();
      ctx.moveTo(rx, y); ctx.lineTo(rx, y + ch);
      ctx.stroke();

      // Diamond base outline
      const dx = rw * 0.17;
      const dy = ch * 0.20;
      const pH = { x: mx, y: my + dy };
      const p1 = { x: mx + dx, y: my };
      const p2 = { x: mx, y: my - dy };
      const p3 = { x: mx - dx, y: my };

      ctx.strokeStyle = grid;
      ctx.lineWidth = Math.max(1, 1.1 * scale);
      ctx.beginPath();
      ctx.moveTo(pH.x, pH.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.stroke();

      // Double diamond for HR
      if (cell.doubleDiamond) {
        const sameDD = prevCell && prevCell.doubleDiamond;
        const ddAlpha = sameDD ? 1 : Math.max(0.1, eased);
        ctx.save();
        ctx.globalAlpha = ddAlpha;
        const dx2 = dx * 1.32;
        const dy2 = dy * 1.32;
        ctx.strokeStyle = red;
        ctx.lineWidth = Math.max(1.3, 1.5 * scale);
        ctx.beginPath();
        ctx.moveTo(mx, my + dy2);
        ctx.lineTo(mx + dx2, my);
        ctx.lineTo(mx, my - dy2);
        ctx.lineTo(mx - dx2, my);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Active base edges (animate only newly added/changed edges)
      const edges = cell.edges || {};
      const pe = (prevCell && prevCell.edges) || {};
      drawEdgeAnim(pH, p1, edges.e1, pe.e1 === edges.e1 ? 1 : eased);
      drawEdgeAnim(p1, p2, edges.e2, pe.e2 === edges.e2 ? 1 : eased);
      drawEdgeAnim(p2, p3, edges.e3, pe.e3 === edges.e3 ? 1 : eased);
      drawEdgeAnim(p3, pH, edges.eh, pe.eh === edges.eh ? 1 : eased);

      // Pitches in left column (animate only newly added marks)
      if (Array.isArray(cell.pitches) && cell.pitches.length > 0) {
        const prevPitches = (prevCell && Array.isArray(prevCell.pitches)) ? prevCell.pitches : [];
        const prevCount = prevPitches.length;
        const n = cell.pitches.length;
        const pSize = Math.max(9 * scale, Math.min(ch * 0.165, countW * 0.44));
        ctx.font = '700 ' + Math.round(pSize) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const vStep = Math.min(ch / Math.max(n + 0.4, 4), pSize * 1.38);
        const startY = y + Math.max(vStep * 0.72, (ch - vStep * (n - 1)) / 2);
        cell.pitches.forEach((p, i) => {
          const isNew = i >= prevCount || prevPitches[i] !== p;
          const newIdx = Math.max(0, i - prevCount);
          const localA = isNew ? Math.max(0, Math.min(1, (eased - newIdx * 0.15) / 0.35)) : 1;
          ctx.save();
          ctx.globalAlpha = localA;
          ctx.fillStyle = textCol;
          ctx.fillText(p, x + countW / 2, startY + i * vStep);
          ctx.restore();
        });
      }

      // Room text renderer (zero transition when unchanged from prevStep)
      const drawRoom = (val, prevVal, tx, ty) => {
        if (!val) return;
        const opt = typeof val === 'string' ? { t: val } : val;
        const txt = opt.t || '';
        if (!txt) return;
        const isSame = roomKey(val) === roomKey(prevVal);
        ctx.save();
        ctx.globalAlpha = isSame ? 1 : Math.max(0.08, eased);
        const col = opt.color === 'red' ? red : (opt.color === 'blue' ? blue : (opt.color === 'primary' ? primary : textCol));
        const maxFont = opt.small ? ch * 0.145 : ch * 0.185;
        const lenScale = txt.length >= 6 ? 0.68 : (txt.length >= 4 ? 0.80 : (txt.length >= 3 ? 0.90 : 1.0));
        const fSize = Math.max(8.5 * scale, Math.min(maxFont, rw * 0.18) * lenScale);
        ctx.fillStyle = col;
        ctx.font = '700 ' + Math.round(fSize) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (opt.circle) {
          const rad = Math.max(fSize * 0.76, rw * 0.068);
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.2, 1.45 * scale);
          ctx.beginPath();
          ctx.arc(tx, ty, rad, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (opt.reverseK) {
          ctx.translate(tx, ty);
          ctx.scale(-1, 1);
          ctx.fillText(txt, 0, 0);
        } else {
          ctx.fillText(txt, tx, ty + (opt.circle ? 0.5 * scale : 0));
        }

        if (opt.arc) {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.2, 1.4 * scale);
          ctx.beginPath();
          ctx.arc(tx, ty - fSize * 0.34, fSize * 0.58, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
        if (opt.overline) {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.3, 1.5 * scale);
          ctx.beginPath();
          ctx.moveTo(tx - fSize * 0.48, ty - fSize * 0.64);
          ctx.lineTo(tx + fSize * 0.48, ty - fSize * 0.64);
          ctx.stroke();
        }
        if (opt.underArc) {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.2, 1.4 * scale);
          ctx.beginPath();
          ctx.arc(tx, ty + fSize * 0.05, fSize * 0.58, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
        ctx.restore();
      };

      const isIH = edges.e1 === 'infieldHit';
      const r1x = rx + rw * (isIH ? 0.72 : 0.76), r1y = y + ch * (isIH ? 0.74 : 0.76);
      const r2x = rx + rw * 0.76, r2y = y + ch * 0.24;
      const r3x = rx + rw * 0.24, r3y = y + ch * 0.24;
      const rhx = rx + rw * 0.24, rhy = y + ch * 0.76;

      drawRoom(cell.r1, prevCell && prevCell.r1, r1x, r1y);
      drawRoom(cell.r2, prevCell && prevCell.r2, r2x, r2y);
      drawRoom(cell.r3, prevCell && prevCell.r3, r3x, r3y);
      drawRoom(cell.rh, prevCell && prevCell.rh, rhx, rhy);

      // Center symbol
      if (cell.center) {
        const sameCenter = prevCell && prevCell.center === cell.center;
        ctx.save();
        ctx.globalAlpha = sameCenter ? 1 : Math.max(0.08, eased);
        ctx.fillStyle = cell.centerColor === 'red' ? red : textCol;
        ctx.font = '800 ' + Math.round(Math.max(10 * scale, ch * 0.21)) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cell.center, mx, my + 0.5 * scale);
        ctx.restore();
      }

      // Inning change //
      if (cell.change) {
        const sameChg = prevCell && prevCell.change === cell.change;
        const p = sameChg ? 1 : Math.min(1, Math.max(0, (eased - 0.35) / 0.65));
        if (p > 0) {
          const d1 = Math.min(cw, ch) * 0.23;
          const d2 = Math.min(cw, ch) * 0.14;
          ctx.strokeStyle = red;
          ctx.lineWidth = Math.max(1.8, 2.2 * scale);
          ctx.beginPath();
          ctx.moveTo(x + cw - d1, y + ch);
          ctx.lineTo(x + cw - d1 + d1 * p, y + ch - d1 * p);
          ctx.moveTo(x + cw - d2, y + ch);
          ctx.lineTo(x + cw - d2 + d2 * p, y + ch - d2 * p);
          ctx.stroke();
        }
      }

      // Wavy lines for substitutions
      if (cell.waveLeft) {
        const sameW = prevCell && prevCell.waveLeft === cell.waveLeft;
        ctx.save();
        ctx.globalAlpha = sameW ? 1 : Math.max(0.1, eased);
        ctx.strokeStyle = blue;
        ctx.lineWidth = Math.max(1.8, 2.2 * scale);
        ctx.beginPath();
        const stepLen = Math.max(4, 5.5 * scale);
        for (let py = 0; py <= ch; py += stepLen) {
          const ox = Math.round(py / stepLen) % 2 === 0 ? -2.2 * scale : 2.2 * scale;
          if (py === 0) ctx.moveTo(x + ox, y + py);
          else ctx.lineTo(x + ox, y + py);
        }
        ctx.stroke();
        ctx.fillStyle = blue;
        ctx.font = '700 ' + Math.round(9.5 * scale) + 'px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(cell.waveLeft, x + 2 * scale, y - 3 * scale);
        ctx.restore();
      }
      if (cell.waveTop) {
        const sameW = prevCell && prevCell.waveTop === cell.waveTop;
        ctx.save();
        ctx.globalAlpha = sameW ? 1 : Math.max(0.1, eased);
        ctx.strokeStyle = red;
        ctx.lineWidth = Math.max(1.8, 2.2 * scale);
        ctx.beginPath();
        const stepLen = Math.max(4, 5.5 * scale);
        for (let px = 0; px <= cw; px += stepLen) {
          const oy = Math.round(px / stepLen) % 2 === 0 ? -2.2 * scale : 2.2 * scale;
          if (px === 0) ctx.moveTo(x + px, y + oy);
          else ctx.lineTo(x + px, y + oy);
        }
        ctx.stroke();
        ctx.fillStyle = red;
        ctx.font = '700 ' + Math.round(9.5 * scale) + 'px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(cell.waveTop, x + cw, y - 4 * scale);
        ctx.restore();
      }

      if (cell.order) {
        ctx.fillStyle = muted;
        ctx.font = '700 ' + Math.round(Math.max(9.5 * scale, Math.min(11.5 * scale, ch * 0.22))) + 'px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(cell.order, x - 6 * scale, y + ch / 2);
      }

      return {
        x: x, y: y, w: cw, h: ch,
        r1: { x: r1x, y: r1y }, r2: { x: r2x, y: r2y }, r3: { x: r3x, y: r3y }, rh: { x: rhx, y: rhy },
        rightMid: { x: x + cw, y: my }
      };
    };

    const drawBracket = (bx, y1, y2, label) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0.1, eased);
      ctx.strokeStyle = primary;
      ctx.lineWidth = Math.max(1.8, 2.1 * scale);
      const mid = (y1 + y2) / 2;
      ctx.beginPath();
      ctx.moveTo(bx, y1);
      ctx.quadraticCurveTo(bx + 10 * scale, y1, bx + 10 * scale, mid - 5 * scale);
      ctx.lineTo(bx + 15 * scale, mid);
      ctx.lineTo(bx + 10 * scale, mid + 5 * scale);
      ctx.quadraticCurveTo(bx + 10 * scale, y2, bx, y2);
      ctx.stroke();
      ctx.fillStyle = primary;
      ctx.font = '800 ' + Math.round(11.5 * scale) + 'px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + 19 * scale, mid);
      ctx.restore();
    };

    const drawFooter = () => {
      if (sc.pitchSummary) {
        ctx.fillStyle = hlFill;
        ctx.strokeStyle = primary;
        ctx.lineWidth = Math.max(1, 1.2 * scale);
        roundRect(ctx, 16 * scale, h - 46 * scale, w - 32 * scale, 19 * scale, 6 * scale, true, true);
        ctx.fillStyle = primary;
        ctx.font = '800 ' + Math.round(10 * scale) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sc.pitchSummary, w / 2, h - 36.5 * scale);
      }
      if (sc.caption) {
        ctx.fillStyle = surf;
        ctx.strokeStyle = grid;
        ctx.lineWidth = Math.max(1, scale);
        roundRect(ctx, 14 * scale, h - 24 * scale, w - 28 * scale, 18 * scale, 6 * scale, true, true);
        ctx.fillStyle = muted;
        ctx.font = '700 ' + Math.round(9.5 * scale) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sc.caption, w / 2, h - 15 * scale);
      }
    };

    if (layout === 'SINGLE') {
      const botReserve = sc.pitchSummary ? 52 : (sc.caption ? 30 : 12);
      const cw = Math.min(w * 0.72, 260 * scale);
      const ch = Math.min((h - botReserve - 42 * scale) * 0.88, 174 * scale);
      const x = (w - cw) / 2;
      const y = 34 * scale + Math.max(0, (h - botReserve - 34 * scale - ch) / 2);
      const prevCell0 = prevCells ? prevCells[0] : null;
      const anchors = drawSingleWasedaCell(x, y, cw, ch, sc.cells[0], prevCell0);

      if (sc.showRoomLabels !== false) {
        ctx.fillStyle = muted;
        ctx.font = '700 ' + Math.round(9.5 * scale) + 'px sans-serif';
        ctx.textAlign = 'center';
        const countW = cw * 0.21;
        ctx.fillText('左欄:カウント', x + countW / 2, y - 8 * scale);
        ctx.fillText('左上:3塁', x + countW + (cw - countW) * 0.25, y - 8 * scale);
        ctx.fillText('右上:2塁', x + countW + (cw - countW) * 0.75, y - 8 * scale);
        ctx.fillText('左下:本塁', x + countW + (cw - countW) * 0.25, y + ch + 13 * scale);
        ctx.fillText('右下:1塁', x + countW + (cw - countW) * 0.75, y + ch + 13 * scale);
      }

      if (sc.linkArrow && anchors[sc.linkArrow.from] && anchors[sc.linkArrow.to]) {
        const p1 = anchors[sc.linkArrow.from];
        const p2 = anchors[sc.linkArrow.to];
        const sx = p1.x - 24 * scale;
        const ex = p2.x + 22 * scale;
        const ay = p1.y;
        const prog = Math.min(1, Math.max(0, (eased - 0.25) / 0.75));
        const cx = sx + (ex - sx) * prog;
        ctx.save();
        ctx.strokeStyle = primary;
        ctx.lineWidth = Math.max(1.9, 2.2 * scale);
        ctx.beginPath();
        ctx.moveTo(sx, ay);
        ctx.lineTo(cx, ay);
        ctx.stroke();
        if (prog > 0.8) {
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.moveTo(ex - 2 * scale, ay);
          ctx.lineTo(ex + 6 * scale, ay - 4.5 * scale);
          ctx.lineTo(ex + 6 * scale, ay + 4.5 * scale);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      drawFooter();
    } else {
      const n = sc.cells.length;
      const hasHeader = Boolean(sc.header);
      const topPad = (hasHeader ? 42 : 34) * scale;
      const botPad = (sc.pitchSummary ? 52 : (sc.caption ? 30 : 14)) * scale;
      const gap = (n <= 2 ? 18 : 3) * scale;
      const availH = h - topPad - botPad - gap * (n - 1);
      const ch = Math.max(38 * scale, Math.min(82 * scale, availH / n));
      const totalH = ch * n + gap * (n - 1);
      const startY = topPad + Math.max(0, (h - topPad - botPad - totalH) / 2);
      const cw = Math.min(w * 0.58, 212 * scale);
      const startX = (sc.arrow || (sc.brackets && sc.brackets.length)) ? w * 0.16 : (w - cw) / 2 + 12 * scale;

      if (sc.header) {
        ctx.fillStyle = muted;
        ctx.font = '700 ' + Math.round(10.5 * scale) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sc.header, startX + cw / 2, startY - 12 * scale);
      }

      const anchors = sc.cells.map((cell, i) =>
        drawSingleWasedaCell(startX, startY + i * (ch + gap), cw, ch, cell, prevCells ? prevCells[i] : null)
      );

      if (sc.arrow && anchors[sc.arrow.fromCell] && anchors[sc.arrow.toCell]) {
        const a = anchors[sc.arrow.fromCell].rightMid;
        const b = anchors[sc.arrow.toCell].rightMid;
        const ctrlX = startX + cw + 46 * scale;
        const segs = 24;
        const maxSeg = Math.max(1, Math.round(segs * eased));
        ctx.save();
        ctx.strokeStyle = primary;
        ctx.lineWidth = Math.max(1.8, 2 * scale);
        ctx.setLineDash([4 * scale, 3 * scale]);
        ctx.beginPath();
        for (let i = 0; i <= maxSeg; i++) {
          const t = i / segs;
          const u = 1 - t;
          const px = u*u*(a.x + 4 * scale) + 2*u*t*ctrlX + t*t*(b.x + 7 * scale);
          const py = u*u*a.y + 2*u*t*((a.y + b.y) / 2) + t*t*b.y;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        if (eased > 0.85) {
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.moveTo(b.x + 3 * scale, b.y);
          ctx.lineTo(b.x + 11 * scale, b.y - 4.5 * scale);
          ctx.lineTo(b.x + 11 * scale, b.y + 4.5 * scale);
          ctx.closePath();
          ctx.fill();
          if (sc.arrow.label) {
            ctx.font = '700 ' + Math.round(9.5 * scale) + 'px sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(sc.arrow.label, startX + cw + 26 * scale, (a.y + b.y) / 2);
          }
        }
        ctx.restore();
      }

      if (Array.isArray(sc.brackets)) {
        sc.brackets.forEach((br) => {
          if (anchors[br.from] && anchors[br.to]) {
            const y1 = anchors[br.from].y + ch * (br.fromOffset != null ? br.fromOffset : 0.3);
            const y2 = anchors[br.to].y + ch * (br.toOffset != null ? br.toOffset : 0.7);
            drawBracket(startX + cw + 6 * scale, y1, y2, br.label || '');
          }
        });
      }
      drawFooter();
    }
  }

  // --- 1. FIELD Canvas ---
  function drawFieldCanvas(ctx, w, h, scale, toPx, ruleCase, step, prevStep, eased) {
    drawBaseballField(
      ctx, w, h, scale, toPx,
      ruleCase.showDeadBallLines || step.highlight === 'DEAD_BALL_ZONES',
      step.highlight,
      Boolean(ruleCase.showBatterCircle)
    );

    if (step.baseRunningOverlay) {
      drawBaseRunningOverlay(ctx, w, h, scale, toPx, step.baseRunningOverlay, eased);
    }

    if (step.ballPath && step.ballPath.length >= 2) {
      drawBallMotion(ctx, h, scale, toPx, step.ballPath, step.ballStyle, step.ballArcHeight || 0, eased);
    }

    const prevMap = {};
    if (prevStep && prevStep.actors) {
      prevStep.actors.forEach((a) => { prevMap[a.id] = a.position; });
    }
    const evalCurvePt = (p0, p1, p2, p3, t) => {
      const u = 1 - t;
      return {
        x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
        y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y
      };
    };
    const evalCurvePath = (segs, t) => {
      const n = segs.length;
      const scaled = Math.min(n - 0.0001, Math.max(0, t * n));
      const idx = Math.floor(scaled);
      const lt = scaled - idx;
      const s = segs[idx];
      if (s.type === 'line') {
        return { x: lerp(s.p0.x, s.p1.x, lt), y: lerp(s.p0.y, s.p1.y, lt) };
      }
      return evalCurvePt(s.p0, s.p1, s.p2, s.p3, lt);
    };

    (step.actors || []).forEach((actor) => {
      let interp;
      if (Array.isArray(actor.curvePath) && actor.curvePath.length > 0) {
        interp = evalCurvePath(actor.curvePath, eased);
      } else {
        const startPos = prevMap[actor.id] || actor.position;
        interp = {
          x: lerp(startPos.x, actor.position.x, eased),
          y: lerp(startPos.y, actor.position.y, eased),
        };
      }
      drawActor(ctx, scale, toPx, actor, interp, animProgress);
    });

    if (step.calloutPoint && step.calloutText && animProgress >= 0.45) {
      const alpha = Math.min(1, (animProgress - 0.45) / 0.25);
      drawCallout(ctx, w, h, scale, toPx, step.calloutPoint, step.calloutText, alpha);
    }
  }


  function drawBaseRunningOverlay(ctx, w, h, scale, toPx, mode, eased) {
    const home = toPx(COORDS.HOME);
    const first = toPx(COORDS.FIRST);
    const second = toPx(COORDS.SECOND);
    const third = toPx(COORDS.THIRD);

    // Normalized inside corners matching actor curvePath
    const fIn = toPx({ x: 0.748, y: 0.580 });
    const sIn = toPx({ x: 0.500, y: 0.352 });
    const tIn = toPx({ x: 0.252, y: 0.580 });
    const hEnd = toPx({ x: 0.488, y: 0.828 });

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawArrowHead = (x1, y1, x2, y2, color, size) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - size * Math.cos(ang - 0.45), y2 - size * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - size * Math.cos(ang + 0.45), y2 - size * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    };

    if (mode === 'FULL_BANANA') {
      // NG path (red dashed): straight to base, then wide drift outward after each base
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 2.6 * scale;
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.lineTo(first.x, first.y);
      ctx.quadraticCurveTo(first.x + 26 * scale, first.y - 24 * scale, second.x, second.y);
      ctx.quadraticCurveTo(second.x - 28 * scale, second.y - 24 * scale, third.x, third.y);
      ctx.quadraticCurveTo(third.x - 24 * scale, third.y + 24 * scale, home.x, home.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ideal green curve (exact same normalized control points as curvePath)
      const c1a = toPx({ x: 0.644, y: 0.745 });
      const c1b = toPx({ x: 0.822, y: 0.668 });
      const c2a = toPx({ x: 0.680, y: 0.508 });
      const c2b = toPx({ x: 0.600, y: 0.296 });
      const c3a = toPx({ x: 0.428, y: 0.412 });
      const c3b = toPx({ x: 0.180, y: 0.496 });

      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 3.8 * scale;
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.bezierCurveTo(c1a.x, c1a.y, c1b.x, c1b.y, fIn.x, fIn.y);
      ctx.bezierCurveTo(c2a.x, c2a.y, c2b.x, c2b.y, sIn.x, sIn.y);
      ctx.bezierCurveTo(c3a.x, c3a.y, c3b.x, c3b.y, tIn.x, tIn.y);
      ctx.lineTo(hEnd.x, hEnd.y);
      ctx.stroke();

      drawArrowHead(tIn.x, tIn.y, hEnd.x, hEnd.y, '#22C55E', 9 * scale);

      [fIn, sIn, tIn].forEach((pt) => {
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4 * scale;
        ctx.stroke();
      });

      const lw = 148 * scale, lh = 34 * scale, lx = 8 * scale, ly = h - lh - 8 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, lw, lh, 6 * scale);
      ctx.fill();
      ctx.font = `bold ${8.5 * scale}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 2.8 * scale;
      ctx.beginPath();
      ctx.moveTo(lx + 8 * scale, ly + 12 * scale);
      ctx.lineTo(lx + 24 * scale, ly + 12 * scale);
      ctx.stroke();
      ctx.fillStyle = '#BBF7D0';
      ctx.fillText('理想：手前で膨らみ内角踏み', lx + 30 * scale, ly + 12 * scale);

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.2 * scale;
      ctx.setLineDash([4 * scale, 3 * scale]);
      ctx.beginPath();
      ctx.moveTo(lx + 8 * scale, ly + 25 * scale);
      ctx.lineTo(lx + 24 * scale, ly + 25 * scale);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#FECACA';
      ctx.fillText('NG：直進→通過後に大回り', lx + 30 * scale, ly + 25 * scale);
    } else if (mode === 'FIRST_SPRINT') {
      const endPt = toPx({ x: 0.825, y: 0.515 });
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
      drawArrowHead(home.x, home.y, endPt.x, endPt.y, '#38BDF8', 10 * scale);

      const lw = 148 * scale, lh = 22 * scale, lx = 8 * scale, ly = h - lh - 8 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, lw, lh, 6 * scale);
      ctx.fill();
      ctx.font = `bold ${9.5 * scale}px sans-serif`;
      ctx.fillStyle = '#BAE6FD';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('内野ゴロ：一直線に駆け抜け', lx + 8 * scale, ly + lh / 2);
    } else if (mode === 'FIRST_OVERRUN') {
      const c1a = toPx({ x: 0.644, y: 0.745 });
      const c1b = toPx({ x: 0.822, y: 0.668 });
      const over = toPx({ x: 0.670, y: 0.495 });

      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.bezierCurveTo(c1a.x, c1a.y, c1b.x, c1b.y, fIn.x, fIn.y);
      ctx.lineTo(over.x, over.y);
      ctx.stroke();
      drawArrowHead(fIn.x, fIn.y, over.x, over.y, '#22C55E', 10 * scale);

      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.4 * scale;
      ctx.setLineDash([5 * scale, 4 * scale]);
      ctx.beginPath();
      ctx.moveTo(over.x, over.y);
      ctx.lineTo(second.x + 14 * scale, second.y + 14 * scale);
      ctx.stroke();
      ctx.setLineDash([]);
      drawArrowHead(over.x, over.y, second.x + 14 * scale, second.y + 14 * scale, '#FACC15', 8 * scale);

      ctx.fillStyle = '#4ADE80';
      ctx.beginPath();
      ctx.arc(fIn.x, fIn.y, 4.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();

      const lw = 158 * scale, lh = 22 * scale, lx = 8 * scale, ly = h - lh - 8 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, lw, lh, 6 * scale);
      ctx.fill();
      ctx.font = `bold ${9.5 * scale}px sans-serif`;
      ctx.fillStyle = '#BBF7D0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('ヒット時：膨らんで二塁をうかがう', lx + 8 * scale, ly + lh / 2);
    }

    ctx.restore();
  }

  function drawBaseballField(ctx, w, h, scale, toPx, showDeadBallLines, highlight, showBatterCircle = false) {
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

    // Batter's 3m circular foul line (for T-ball & Toss Baseball)
    if (showBatterCircle) {
      const circleR = 0.125 * Math.min(w, h);
      ctx.save();
      // Subtle translucent highlight inside the fair-side arc
      ctx.beginPath();
      ctx.moveTo(home.x, home.y);
      ctx.arc(home.x, home.y, circleR, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 213, 79, 0.18)';
      ctx.fill();

      // Rear circle dashed behind home
      ctx.beginPath();
      ctx.setLineDash([4 * scale, 4 * scale]);
      ctx.arc(home.x, home.y, circleR, -Math.PI * 0.25, Math.PI * 1.25);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();

      // Solid white circular foul arc in front of home plate (fair zone)
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(home.x, home.y, circleR, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2 * scale;
      ctx.stroke();
      ctx.restore();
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


  // --- 4. GROUND_DIMENSIONS Canvas (A/B Team Field Setup Blueprint) ---
  function drawDimArrow(ctx, x1, y1, x2, y2, color, scale, label, labelOffset = { x: 0, y: 0 }, pillBg = 'rgba(15, 23, 42, 0.90)') {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const hl = 6.5 * scale;
    const drawHead = (x, y, ang) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - hl * Math.cos(ang - 0.42), y - hl * Math.sin(ang - 0.42));
      ctx.lineTo(x - hl * Math.cos(ang + 0.42), y - hl * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
    };
    drawHead(x2, y2, angle);
    drawHead(x1, y1, angle + Math.PI);

    if (label) {
      const mx = (x1 + x2) / 2 + labelOffset.x * scale;
      const my = (y1 + y2) / 2 + labelOffset.y * scale;
      ctx.font = `bold ${9.5 * scale}px sans-serif`;
      const tw = ctx.measureText(label).width;
      const pw = tw + 10 * scale;
      const ph = 17 * scale;
      ctx.fillStyle = pillBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1 * scale;
      roundRect(ctx, mx - pw / 2, my - ph / 2, pw, ph, 5 * scale, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my + 0.5 * scale);
    }
    ctx.restore();
  }

  function drawGroundDimensionsCanvas(ctx, w, h, scale, step, eased) {
    const mode = (step.dimensionView && step.dimensionView.mode) || 'DIAMOND_A';

    // Blueprint dark green background with subtle grid
    ctx.save();
    ctx.fillStyle = '#163A24';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    const gridStep = 20 * scale;
    for (let x = 0; x < w; x += gridStep) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += gridStep) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const isB = mode === 'DIAMOND_B' || mode === 'LINES_B';
    const accent = isB ? '#38BDF8' : '#FACC15';
    const subAccent = '#4ADE80';

    if (mode === 'DIAMOND_A' || mode === 'DIAMOND_B') {
      const baseDist = isB ? '21.00m' : '23.00m';
      const diagDist = isB ? '29.70m' : '32.52m';
      const pitchDist = isB ? '14.00m' : '16.00m';

      const cx = w * 0.50;
      const homeY = h * 0.85;
      const secondY = h * 0.16;
      const midY = (homeY + secondY) / 2;
      const halfSpan = (homeY - secondY) / 2;
      const firstX = cx + halfSpan;
      const thirdX = cx - halfSpan;
      const pitchY = homeY - (homeY - secondY) * (isB ? 0.472 : 0.492);

      // Dirt infield diamond fill
      ctx.beginPath();
      ctx.moveTo(cx, secondY - 12 * scale);
      ctx.lineTo(firstX + 14 * scale, midY);
      ctx.lineTo(cx, homeY + 14 * scale);
      ctx.lineTo(thirdX - 14 * scale, midY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(199, 141, 83, 0.28)';
      ctx.fill();

      // Foul lines extending out
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(cx, homeY);
      ctx.lineTo(firstX + 26 * scale, midY - 26 * scale);
      ctx.moveTo(cx, homeY);
      ctx.lineTo(thirdX - 26 * scale, midY - 26 * scale);
      ctx.stroke();

      // Diamond baselines
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.moveTo(cx, homeY);
      ctx.lineTo(firstX, midY);
      ctx.lineTo(cx, secondY);
      ctx.lineTo(thirdX, midY);
      ctx.closePath();
      ctx.stroke();

      // Bases
      const drawBaseSq = (bx, by) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-5 * scale, -5 * scale, 10 * scale, 10 * scale);
        ctx.restore();
      };
      drawBaseSq(firstX, midY);
      drawBaseSq(cx, secondY);
      drawBaseSq(thirdX, midY);

      // Home plate pentagon
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(cx, homeY + 5 * scale);
      ctx.lineTo(cx - 5 * scale, homeY);
      ctx.lineTo(cx - 5 * scale, homeY - 5 * scale);
      ctx.lineTo(cx + 5 * scale, homeY - 5 * scale);
      ctx.lineTo(cx + 5 * scale, homeY);
      ctx.closePath();
      ctx.fill();

      // Pitcher's plate
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 11 * scale, pitchY - 3 * scale, 22 * scale, 6 * scale);

      // Dimension: Home to 2nd (diagonal) - slightly left of center
      drawDimArrow(ctx, cx - 26 * scale, homeY - 4 * scale, cx - 26 * scale, secondY + 4 * scale, subAccent, scale, `本〜二 ${diagDist}`, { x: -34, y: -38 });

      // Dimension: Pitcher to Home - slightly right of center
      drawDimArrow(ctx, cx + 18 * scale, homeY - 4 * scale, cx + 18 * scale, pitchY + 3 * scale, '#FB923C', scale, `投〜本 ${pitchDist}`, { x: 40, y: 4 });

      // Dimension: Home to 1st (base path)
      const dx1 = firstX - cx;
      const dy1 = midY - homeY;
      const len1 = Math.hypot(dx1, dy1);
      const nx1 = -dy1 / len1;
      const ny1 = dx1 / len1;
      const off1 = 18 * scale;
      drawDimArrow(ctx, cx + nx1 * off1, homeY + ny1 * off1, firstX + nx1 * off1, midY + ny1 * off1, accent, scale, `塁間 ${baseDist}`, { x: 18, y: 14 });

      // Pitcher plate size callout
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1 * scale;
      const pbx = cx + 62 * scale;
      const pby = pitchY - 22 * scale;
      roundRect(ctx, pbx - 48 * scale, pby - 10 * scale, 96 * scale, 20 * scale, 5 * scale, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${8.5 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('投手板 0.51×0.13m', pbx, pby);

      // Base labels
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `bold ${9 * scale}px sans-serif`;
      ctx.fillText('二塁', cx, secondY - 13 * scale);
      ctx.fillText('一塁', firstX + 16 * scale, midY);
      ctx.fillText('三塁', thirdX - 16 * scale, midY);
      ctx.fillText('本塁', cx, homeY + 15 * scale);
    } else if (mode === 'LINES_A' || mode === 'LINES_B') {
      const baseDist = isB ? '21.00m' : '23.00m';
      const hx = w * 0.20;
      const hy = h * 0.78;
      const fx = w * 0.74;
      const fy = h * 0.24;

      // Foul line (Home to 1st and beyond)
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(fx + 30 * scale, fy - 30 * scale);
      ctx.stroke();

      // 3rd base line hint
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx - 40 * scale, hy - 40 * scale);
      ctx.stroke();

      // 1st to 2nd line hint
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx - 75 * scale, fy - 75 * scale);
      ctx.stroke();

      // Home & 1st base
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(hx, hy, 5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-6 * scale, -6 * scale, 12 * scale, 12 * scale);
      ctx.restore();

      // Unit vectors along 1st-base line (ux, uy) and perpendicular to foul side (px, py)
      const dx = fx - hx;
      const dy = fy - hy;
      const L = Math.hypot(dx, dy);
      const ux = dx / L;
      const uy = dy / L;
      const px = -uy; // points down-right (foul side)
      const py = ux;

      // Three-foot lane (second half: 0.5 -> 1.0 of basepath)
      const laneStartX = hx + dx * 0.50;
      const laneStartY = hy + dy * 0.50;
      const laneW = 14 * scale;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(laneStartX, laneStartY);
      ctx.lineTo(fx, fy);
      ctx.lineTo(fx + px * laneW, fy + py * laneW);
      ctx.lineTo(laneStartX + px * laneW, laneStartY + py * laneW);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Coach's box outside foul line
      const cbDist = 34 * scale;
      const cbLen = 46 * scale;
      const cbW = 16 * scale;
      const cbStartX = fx - ux * 10 * scale + px * cbDist;
      const cbStartY = fy - uy * 10 * scale + py * cbDist;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.moveTo(cbStartX, cbStartY);
      ctx.lineTo(cbStartX + ux * cbLen, cbStartY + uy * cbLen);
      ctx.lineTo(cbStartX + ux * cbLen + px * cbW, cbStartY + uy * cbLen + py * cbW);
      ctx.lineTo(cbStartX + px * cbW, cbStartY + py * cbW);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dimensions
      drawDimArrow(ctx, hx - px * 16 * scale, hy - py * 16 * scale, fx - px * 16 * scale, fy - py * 16 * scale, accent, scale, `塁間 ${baseDist}`, { x: -24, y: -12 });
      drawDimArrow(ctx, laneStartX + px * 22 * scale, laneStartY + py * 22 * scale, fx + px * 22 * scale, fy + py * 22 * scale, '#FACC15', scale, '後半 11.5m (幅0.914m)', { x: 26, y: 18 });

      // Coach box labels
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.1 * scale;
      roundRect(ctx, w * 0.52, h * 0.62, 152 * scale, 48 * scale, 6 * scale, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${8.8 * scale}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('コーチボックス', w * 0.52 + 8 * scale, h * 0.62 + 12 * scale);
      ctx.fillStyle = '#BAE6FD';
      ctx.fillText('幅0.92m × 長さ3.00m', w * 0.52 + 8 * scale, h * 0.62 + 26 * scale);
      ctx.fillText('ラインから2.54m (基準5.14m)', w * 0.52 + 8 * scale, h * 0.62 + 40 * scale);

      // Next batter's circle
      const ncx = w * 0.25;
      const ncy = h * 0.86;
      ctx.strokeStyle = '#4ADE80';
      ctx.fillStyle = 'rgba(74, 222, 128, 0.18)';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.arc(ncx, ncy, 15 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${8.2 * scale}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('ネクスト円（直径1.3m）', ncx + 20 * scale, ncy);
    } else {
      // HOME_BATTER or HOME_CATCHER (Detailed close-up of home plate area)
      const isBatterFocus = mode === 'HOME_BATTER';
      const cx = w * 0.48;
      const cy = h * 0.44;
      const ppm = 42 * scale; // pixels per meter

      // Home circle (radius 3.3m -> scaled visually to fit nicely around boxes)
      const circleR = 130 * scale;
      ctx.strokeStyle = isBatterFocus ? 'rgba(255,255,255,0.35)' : '#4ADE80';
      ctx.fillStyle = 'rgba(199, 141, 83, 0.22)';
      ctx.lineWidth = (isBatterFocus ? 1.4 : 2.2) * scale;
      ctx.beginPath();
      ctx.arc(cx, cy + 8 * scale, circleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Foul lines from apex of home plate
      const apexY = cy + 0.21 * ppm;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.5 * scale;
      ctx.beginPath();
      ctx.moveTo(cx, apexY);
      ctx.lineTo(cx - 140 * scale, apexY - 140 * scale);
      ctx.moveTo(cx, apexY);
      ctx.lineTo(cx + 140 * scale, apexY - 140 * scale);
      ctx.stroke();

      // Home plate (0.432m wide)
      const hpHalfW = 0.216 * ppm;
      const hpTopY = cy - 0.216 * ppm;
      const hpMidY = cy;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(cx - hpHalfW, hpTopY);
      ctx.lineTo(cx + hpHalfW, hpTopY);
      ctx.lineTo(cx + hpHalfW, hpMidY);
      ctx.lineTo(cx, apexY);
      ctx.lineTo(cx - hpHalfW, hpMidY);
      ctx.closePath();
      ctx.fill();

      // Batter's boxes (0.90m wide x 1.50m tall, 0.13m away from plate edges)
      const gap = 0.13 * ppm;
      const bbW = 0.90 * ppm;
      const bbHalfH = 0.75 * ppm;
      const leftBoxX = cx - hpHalfW - gap - bbW;
      const rightBoxX = cx + hpHalfW + gap;
      const boxTopY = cy - bbHalfH;

      ctx.fillStyle = isBatterFocus ? 'rgba(250, 204, 21, 0.22)' : 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = isBatterFocus ? '#FACC15' : 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = (isBatterFocus ? 2.2 : 1.5) * scale;
      ctx.fillRect(leftBoxX, boxTopY, bbW, bbHalfH * 2);
      ctx.strokeRect(leftBoxX, boxTopY, bbW, bbHalfH * 2);
      ctx.fillRect(rightBoxX, boxTopY, bbW, bbHalfH * 2);
      ctx.strokeRect(rightBoxX, boxTopY, bbW, bbHalfH * 2);

      // Center horizontal reference line through home center
      ctx.save();
      ctx.setLineDash([4 * scale, 4 * scale]);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1 * scale;
      ctx.beginPath();
      ctx.moveTo(leftBoxX - 18 * scale, cy);
      ctx.lineTo(rightBoxX + bbW + 18 * scale, cy);
      ctx.stroke();
      ctx.restore();

      // Catcher's box (0.901m wide, extends to 2.032m behind apex)
      const cbW = 0.901 * ppm;
      const cbBottomY = apexY + 2.032 * ppm;
      const cbTopY = boxTopY + bbHalfH * 2;
      ctx.fillStyle = !isBatterFocus ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = !isBatterFocus ? '#38BDF8' : 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = (!isBatterFocus ? 2.2 : 1.5) * scale;
      ctx.fillRect(cx - cbW / 2, cbTopY, cbW, cbBottomY - cbTopY);
      ctx.strokeRect(cx - cbW / 2, cbTopY, cbW, cbBottomY - cbTopY);

      if (isBatterFocus) {
        // Left box: front 0.75m & back 0.75m
        drawDimArrow(ctx, leftBoxX - 14 * scale, boxTopY, leftBoxX - 14 * scale, cy, '#FACC15', scale, '0.75m', { x: -24, y: 0 });
        drawDimArrow(ctx, leftBoxX - 14 * scale, cy, leftBoxX - 14 * scale, boxTopY + bbHalfH * 2, '#FACC15', scale, '0.75m', { x: -24, y: 0 });
        // Right box: total height 1.50m
        drawDimArrow(ctx, rightBoxX + bbW + 14 * scale, boxTopY, rightBoxX + bbW + 14 * scale, boxTopY + bbHalfH * 2, '#4ADE80', scale, '縦 1.50m', { x: 28, y: 0 });
        // Left box width 0.90m
        drawDimArrow(ctx, leftBoxX, boxTopY - 12 * scale, leftBoxX + bbW, boxTopY - 12 * scale, '#38BDF8', scale, '幅 0.90m', { x: 0, y: -14 });
        // Gap 0.13m callout
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 1.1 * scale;
        roundRect(ctx, cx - 54 * scale, boxTopY + bbHalfH * 2 + 12 * scale, 108 * scale, 20 * scale, 5 * scale, true, true);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${8.8 * scale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('本塁〜打席 0.13m', cx, boxTopY + bbHalfH * 2 + 22 * scale);
      } else {
        // Catcher's box width 0.901m
        drawDimArrow(ctx, cx - cbW / 2, cbBottomY + 12 * scale, cx + cbW / 2, cbBottomY + 12 * scale, '#38BDF8', scale, '幅 0.901m', { x: 0, y: 14 });
        // Apex to catcher back 2.032m
        drawDimArrow(ctx, cx + cbW / 2 + 16 * scale, apexY, cx + cbW / 2 + 16 * scale, cbBottomY, '#FACC15', scale, '2.032m', { x: 28, y: 0 });
        // Home circle radius 3.3m
        const rAng = Math.PI * 0.72;
        drawDimArrow(ctx, cx, cy + 8 * scale, cx + Math.cos(rAng) * circleR, cy + 8 * scale + Math.sin(rAng) * circleR, '#4ADE80', scale, '半径 3.3m', { x: -30, y: 10 });

        // Next batter's circle on bottom right
        const ncx = w * 0.85;
        const ncy = h * 0.82;
        ctx.strokeStyle = '#FB923C';
        ctx.fillStyle = 'rgba(251, 146, 60, 0.18)';
        ctx.lineWidth = 1.8 * scale;
        ctx.beginPath();
        ctx.arc(ncx, ncy, 18 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${8 * scale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('直径', ncx, ncy - 4 * scale);
        ctx.fillText('1.3m', ncx, ncy + 6 * scale);
        ctx.fillStyle = '#FED7AA';
        ctx.fillText('ネクスト円', ncx, ncy - 26 * scale);
      }
    }

    ctx.restore();
  }



  // --- 6. SIDE_VIEW Canvas (Stick-figure side cross-section, v55) ---
  function drawSideViewCanvas(ctx, w, h, scale, step, eased) {
    const sv = step.sideView || {};
    const mode = sv.mode || 'PLATE_STEP';
    const phase = sv.phase || 0;
    const py = h * 0.77;
    const lerp = (a, b, t) => a + (b - a) * t;

    ctx.save();
    // Sky & Ground
    const sky = ctx.createLinearGradient(0, 0, 0, py);
    sky.addColorStop(0, '#0F2942');
    sky.addColorStop(1, '#1E4E79');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, py);
    ctx.fillStyle = '#C78D53';
    ctx.fillRect(0, py, w, h - py);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();

    const pill = (px, ppy, txt, bg = 'rgba(15,23,42,0.86)') => {
      ctx.save();
      ctx.font = `700 ${8.8 * scale}px sans-serif`;
      const pw = ctx.measureText(txt).width + 12 * scale;
      const ph = 17 * scale;
      ctx.fillStyle = bg;
      roundRect(ctx, px - pw / 2, ppy - ph / 2, pw, ph, 8.5 * scale, true, false);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, px, ppy + 0.5 * scale);
      ctx.restore();
    };

    const arrow = (x1, y1, x2, y2, color, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.8 * scale;
      if (dashed) ctx.setLineDash([5 * scale, 4 * scale]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const len = 7 * scale;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawBall = (bx, by) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, 5.2 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();
      ctx.restore();
    };

    const stick = (opts) => {
      const { x, groundY, role, color, pose = 'STAND', facing = 1 } = opts;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const head = (hx, hy, r = 9 * scale) => {
        ctx.beginPath();
        ctx.arc(hx, hy, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.8 * scale;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(r * 0.95)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(role, hx, hy + 0.4 * scale);
      };

      if (pose === 'CROUCH') {
        const hipX = x, hipY = groundY - 18 * scale;
        const shX = x - facing * 2 * scale, shY = groundY - 35 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(x - facing * 7 * scale, groundY - 2 * scale);
        ctx.lineTo(x + facing * 5 * scale, groundY - 15 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.moveTo(x + facing * 5 * scale, groundY - 2 * scale);
        ctx.lineTo(x + facing * 9 * scale, groundY - 14 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.moveTo(hipX, hipY);
        ctx.lineTo(shX, shY);
        ctx.moveTo(shX, shY + 4 * scale);
        ctx.lineTo(shX + facing * 17 * scale, shY + 7 * scale);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(shX + facing * 20 * scale, shY + 7 * scale, 5.2 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#92400E';
        ctx.fill();
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 1.4 * scale;
        ctx.stroke();
        head(shX, shY - 10 * scale, 8.8 * scale);
      } else if (pose === 'BAT' || pose === 'BAT_SWING' || pose === 'BUNT_READY' || pose === 'BUNT_PULL') {
        const hipY = groundY - 36 * scale;
        const shY = groundY - 62 * scale;
        const kneeY = groundY - 18 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(x - 8 * scale, groundY - 2 * scale);
        ctx.lineTo(x - 5 * scale, kneeY);
        ctx.lineTo(x, hipY);
        ctx.moveTo(x + 8 * scale, groundY - 2 * scale);
        ctx.lineTo(x + 5 * scale, kneeY);
        ctx.lineTo(x, hipY);
        ctx.moveTo(x, hipY);
        ctx.lineTo(x, shY);
        if (pose === 'BAT') {
          ctx.moveTo(x, shY + 5 * scale);
          ctx.lineTo(x + facing * 10 * scale, shY + 8 * scale);
          ctx.stroke();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2.8 * scale;
          ctx.beginPath();
          ctx.moveTo(x + facing * 9 * scale, shY + 9 * scale);
          ctx.lineTo(x + facing * 16 * scale, shY - 20 * scale);
          ctx.stroke();
        } else if (pose === 'BAT_SWING') {
          ctx.moveTo(x, shY + 5 * scale);
          ctx.lineTo(x - facing * 14 * scale, shY + 10 * scale);
          ctx.stroke();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2.8 * scale;
          ctx.beginPath();
          ctx.moveTo(x - facing * 12 * scale, shY + 10 * scale);
          ctx.lineTo(x - facing * 34 * scale, shY + 14 * scale);
          ctx.stroke();
        } else if (pose === 'BUNT_READY') {
          ctx.moveTo(x, shY + 5 * scale);
          ctx.lineTo(x - facing * 14 * scale, shY + 6 * scale);
          ctx.stroke();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2.8 * scale;
          ctx.beginPath();
          ctx.moveTo(x - facing * 14 * scale, shY + 6 * scale);
          ctx.lineTo(x - facing * 28 * scale, shY + 3 * scale);
          ctx.stroke();
        } else if (pose === 'BUNT_PULL') {
          ctx.moveTo(x, shY + 5 * scale);
          ctx.lineTo(x + facing * 10 * scale, shY + 10 * scale);
          ctx.stroke();
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 2.8 * scale;
          ctx.beginPath();
          ctx.moveTo(x + facing * 10 * scale, shY + 10 * scale);
          ctx.lineTo(x + facing * 16 * scale, shY - 12 * scale);
          ctx.stroke();
        }
        head(x, shY - 10 * scale, 9 * scale);
      } else if (pose === 'PITCH_STANCE') {
        const { pivotX, strideX, pivotColor } = opts;
        const bodyX = (pivotX + strideX) / 2;
        const hipY = groundY - 35 * scale;
        const shY = groundY - 60 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(strideX, groundY - 3 * scale);
        ctx.lineTo((strideX + bodyX) / 2 + 2 * scale, groundY - 19 * scale);
        ctx.lineTo(bodyX + 2 * scale, hipY);
        ctx.moveTo(bodyX, hipY);
        ctx.lineTo(bodyX, shY);
        ctx.moveTo(bodyX, shY + 5 * scale);
        ctx.lineTo(bodyX + 10 * scale, shY + 14 * scale);
        ctx.lineTo(bodyX + 4 * scale, shY + 16 * scale);
        ctx.stroke();

        ctx.strokeStyle = pivotColor;
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(pivotX, groundY - 3 * scale);
        ctx.lineTo((pivotX + bodyX) / 2 - 2 * scale, groundY - 19 * scale);
        ctx.lineTo(bodyX - 2 * scale, hipY);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pivotX, groundY - 3 * scale, 4.2 * scale, 0, Math.PI * 2);
        ctx.fillStyle = pivotColor;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(strideX, groundY - 3 * scale, 3.4 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#E2E8F0';
        ctx.fill();
        head(bodyX, shY - 10 * scale, 9 * scale);
      } else if (pose === 'PITCH_THROW') {
        const hipY = groundY - 34 * scale;
        const shY = groundY - 58 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(x - 10 * scale, groundY - 2 * scale);
        ctx.lineTo(x - 2 * scale, hipY);
        ctx.moveTo(x + 13 * scale, groundY - 2 * scale);
        ctx.lineTo(x + 4 * scale, hipY);
        ctx.moveTo(x, hipY);
        ctx.lineTo(x + 5 * scale, shY);
        ctx.moveTo(x + 5 * scale, shY + 4 * scale);
        ctx.lineTo(x + 21 * scale, shY - 2 * scale);
        ctx.stroke();
        head(x + 6 * scale, shY - 10 * scale, 8.8 * scale);
      } else if (pose === 'RUN_READY') {
        const backX = x, frontX = x + 17 * scale;
        const hipX = x + 10 * scale, hipY = groundY - 28 * scale;
        const shX = x + 19 * scale, shY = groundY - 47 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(frontX, groundY - 2 * scale);
        ctx.lineTo(frontX + 2 * scale, groundY - 14 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.moveTo(hipX, hipY);
        ctx.lineTo(shX, shY);
        ctx.moveTo(shX, shY + 4 * scale);
        ctx.lineTo(shX + 10 * scale, shY + 11 * scale);
        ctx.moveTo(shX, shY + 4 * scale);
        ctx.lineTo(shX - 7 * scale, shY + 12 * scale);
        ctx.stroke();
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(backX, groundY - 3 * scale);
        ctx.lineTo(backX + 5 * scale, groundY - 14 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(backX, groundY - 3 * scale, 4 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#4ADE80';
        ctx.fill();
        head(shX + 3 * scale, shY - 10 * scale, 8.8 * scale);
      } else if (pose === 'RUN_GO' || pose === 'RUN_JUMP') {
        const lift = pose === 'RUN_JUMP' ? 22 * scale : 0;
        const gy = groundY - lift;
        const hipX = x, hipY = gy - 30 * scale;
        const shX = x + 10 * scale, shY = gy - 50 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(x - 11 * scale, gy - 6 * scale);
        ctx.lineTo(x - 3 * scale, gy - 18 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.moveTo(x + 13 * scale, gy - 3 * scale);
        ctx.lineTo(x + 10 * scale, gy - 17 * scale);
        ctx.lineTo(hipX, hipY);
        ctx.moveTo(hipX, hipY);
        ctx.lineTo(shX, shY);
        ctx.moveTo(shX, shY + 4 * scale);
        ctx.lineTo(shX + 11 * scale, shY + 8 * scale);
        ctx.moveTo(shX, shY + 4 * scale);
        ctx.lineTo(shX - 10 * scale, shY + 10 * scale);
        ctx.stroke();
        head(shX + 3 * scale, shY - 10 * scale, 8.8 * scale);
      } else if (pose === 'CATCH') {
        const hipY = groundY - 34 * scale;
        const shY = groundY - 58 * scale;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.2 * scale;
        ctx.beginPath();
        ctx.moveTo(x - 8 * scale, groundY - 2 * scale);
        ctx.lineTo(x - 2 * scale, hipY);
        ctx.moveTo(x + 8 * scale, groundY - 2 * scale);
        ctx.lineTo(x + 2 * scale, hipY);
        ctx.moveTo(x, hipY);
        ctx.lineTo(x, shY);
        ctx.moveTo(x, shY + 4 * scale);
        ctx.lineTo(x - 11 * scale, shY - 14 * scale);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - 12 * scale, shY - 16 * scale, 5.5 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#92400E';
        ctx.fill();
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 1.4 * scale;
        ctx.stroke();
        head(x, shY - 10 * scale, 8.8 * scale);
      }
      ctx.restore();
    };

    if (mode === 'PLATE_STEP') {
      const px = w * 0.36, hx = w * 0.75;
      ctx.fillStyle = '#B87A42';
      ctx.beginPath();
      ctx.moveTo(px - 52 * scale, py);
      ctx.quadraticCurveTo(px, py - 14 * scale, px + 52 * scale, py);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(px - 12 * scale, py - 8 * scale, 24 * scale, 5 * scale);
      pill(px, py + 22 * scale, '投手板（プレート）', '#1E293B');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 10 * scale, py - 3 * scale, 20 * scale, 4 * scale);
      pill(hx, py + 22 * scale, '本塁（前）', '#1E293B');
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${8.2 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('← 後ろ（外野側）', w * 0.14, py + 22 * scale);

      stick({ x: hx, groundY: py, role: '打', color: '#F59E0B', pose: 'BAT', facing: 1 });
      stick({ x: w * 0.89, groundY: py, role: '捕', color: '#1D4ED8', pose: 'CROUCH', facing: -1 });

      const isOk = phase === 0;
      const pivotX = isOk ? lerp(px, px - 36 * scale, eased) : lerp(px, px + 32 * scale, eased);
      const strideX = isOk ? lerp(px + 15 * scale, px - 12 * scale, eased) : lerp(px + 15 * scale, px + 46 * scale, eased);
      const bodyX = (pivotX + strideX) / 2;
      stick({ x: bodyX, groundY: py - 4 * scale, role: '投', color: isOk ? '#15803D' : '#DC2626', pose: 'PITCH_STANCE', pivotX, strideX, pivotColor: isOk ? '#4ADE80' : '#F87171' });
      arrow(px, py - 21 * scale, pivotX, py - 21 * scale, isOk ? '#4ADE80' : '#F87171');
      pill(bodyX, py - 98 * scale, isOk ? 'OK: 軸足をプレートの後ろへ外す' : 'NG: 軸足を前へずらすとボーク！', isOk ? '#15803D' : '#B91C1C');
      pill(pivotX, py + 6 * scale, '軸足', isOk ? '#15803D' : '#B91C1C');
    } else if (mode === 'LOB_ZONE') {
      const hx = w * 0.68;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 13 * scale, py - 3 * scale, 26 * scale, 4.5 * scale);
      pill(hx, py + 21 * scale, '本塁ベース', '#1E293B');
      stick({ x: hx + 2 * scale, groundY: py, role: '打', color: '#F59E0B', pose: 'BAT', facing: 1 });
      stick({ x: w * 0.88, groundY: py, role: '捕', color: '#1D4ED8', pose: 'CROUCH', facing: -1 });
      stick({ x: w * 0.13, groundY: py, role: '投', color: '#1D4ED8', pose: 'PITCH_THROW', facing: 1 });

      const zTop = py - 52 * scale, zBot = py - 17 * scale;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 2 * scale;
      ctx.fillRect(hx - 13 * scale, zTop, 26 * scale, zBot - zTop);
      ctx.strokeRect(hx - 13 * scale, zTop, 26 * scale, zBot - zTop);
      ctx.fillStyle = '#BBF7D0';
      ctx.font = `700 ${7.5 * scale}px sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText('上限(肩とベルト中間) →', hx - 16 * scale, zTop + 3 * scale);
      ctx.fillText('下限(膝頭の下) →', hx - 16 * scale, zBot + 3 * scale);

      const peakY = phase === 0 ? h * 0.27 : h * 0.10;
      const endY = phase === 0 ? py - 18 * scale : py - 28 * scale;
      const x0 = w * 0.18, y0 = py - 58 * scale, cx = w * 0.46, cy = peakY, x2 = w * 0.83, y2 = endY;
      ctx.save();
      ctx.strokeStyle = phase === 0 ? '#FDE047' : '#F87171';
      ctx.lineWidth = 2.5 * scale;
      ctx.setLineDash([5 * scale, 4 * scale]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
      ctx.restore();
      const bx = (1 - eased) * (1 - eased) * x0 + 2 * (1 - eased) * eased * cx + eased * eased * x2;
      const by = (1 - eased) * (1 - eased) * y0 + 2 * (1 - eased) * eased * cy + eased * eased * y2;
      drawBall(bx, by);
      pill(w * 0.48, h * 0.16, phase === 0 ? 'ベース上で胸〜膝下を通過 → ストライク！' : 'ベース上で上限より高い → ボール', phase === 0 ? '#15803D' : '#B45309');
    } else if (mode === 'TAGUP_MOMENT') {
      const bx = w * 0.20, fx = w * 0.78;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx - 12 * scale, py - 3.5 * scale, 24 * scale, 4.5 * scale);
      pill(bx, py + 21 * scale, '三塁ベース', '#1E293B');
      stick({ x: fx, groundY: py, role: '外', color: '#1D4ED8', pose: 'CATCH', facing: -1 });
      const gx = fx - 12 * scale, gy = py - 74 * scale;
      if (phase === 0) {
        const ballY = lerp(h * 0.14, gy, Math.min(1, eased / 0.75));
        drawBall(gx, ballY);
        if (eased < 0.75) {
          stick({ x: bx, groundY: py, role: '走', color: '#F59E0B', pose: 'RUN_READY', facing: 1 });
        } else {
          const rx = lerp(bx + 10 * scale, bx + 42 * scale, (eased - 0.75) / 0.25);
          stick({ x: rx, groundY: py, role: '走', color: '#F59E0B', pose: 'RUN_GO', facing: 1 });
          ctx.beginPath();
          ctx.arc(gx, gy, 12 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 2.2 * scale;
          ctx.stroke();
        }
        pill(w * 0.50, h * 0.18, 'グラブに触れた瞬間に離塁 → OK！', '#15803D');
      } else {
        const ballY = lerp(h * 0.12, gy - 34 * scale, eased);
        drawBall(gx, ballY);
        const rx = lerp(bx + 16 * scale, bx + 64 * scale, eased);
        stick({ x: rx, groundY: py, role: '走', color: '#DC2626', pose: 'RUN_GO', facing: 1 });
        pill(bx + 4 * scale, py - 12 * scale, '足が離れた(早すぎ)', '#B91C1C');
        pill(w * 0.50, h * 0.18, '触れる前に離塁 → アピールでアウト！', '#B91C1C');
      }
    } else if (mode === 'FOUL_TIP_VS_FLY') {
      const hx = w * 0.44, cx = w * 0.68;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 12 * scale, py - 3.5 * scale, 24 * scale, 4.5 * scale);
      stick({ x: hx, groundY: py, role: '打', color: '#F59E0B', pose: 'BAT_SWING', facing: 1 });
      stick({ x: cx, groundY: py, role: '捕', color: '#1D4ED8', pose: phase === 0 ? 'CROUCH' : 'CATCH', facing: -1 });
      const batX = hx - 18 * scale, batY = py - 50 * scale;
      if (phase === 0) {
        const mx = cx - 22 * scale, my = py - 28 * scale;
        arrow(w * 0.14, py - 48 * scale, batX, batY, '#93C5FD', true);
        arrow(batX, batY, mx, my, '#4ADE80', false);
        drawBall(lerp(batX, mx, eased), lerp(batY, my, eased));
        pill(w * 0.52, h * 0.18, '鋭く直接ミットへ＝ファウルチップ（インプレー）', '#15803D');
      } else {
        const gx = cx - 12 * scale, gy = py - 74 * scale;
        const cpx = (batX + gx) / 2, cpy = h * 0.14;
        ctx.save();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.5 * scale;
        ctx.setLineDash([5 * scale, 4 * scale]);
        ctx.beginPath();
        ctx.moveTo(batX, batY);
        ctx.quadraticCurveTo(cpx, cpy, gx, gy);
        ctx.stroke();
        ctx.restore();
        const bx = (1 - eased) * (1 - eased) * batX + 2 * (1 - eased) * eased * cpx + eased * eased * gx;
        const by = (1 - eased) * (1 - eased) * batY + 2 * (1 - eased) * eased * cpy + eased * eased * gy;
        drawBall(bx, by);
        pill(w * 0.52, h * 0.18, '一度高く上がって捕球＝ファウルフライ（即アウト）', '#B45309');
      }
    } else if (mode === 'HBP_SIDE') {
      const hx = w * 0.64;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 12 * scale, py - 3.5 * scale, 24 * scale, 4.5 * scale);
      stick({ x: w * 0.14, groundY: py, role: '投', color: '#1D4ED8', pose: 'PITCH_THROW', facing: 1 });
      stick({ x: w * 0.86, groundY: py, role: '捕', color: '#1D4ED8', pose: 'CROUCH', facing: -1 });
      if (phase === 0) {
        stick({ x: hx, groundY: py, role: '打', color: '#15803D', pose: 'BAT', facing: 1 });
        // Bounce before batter and hit shin
        const midX = w * 0.48, midY = py - 4 * scale;
        const bx = eased < 0.6 ? lerp(w * 0.20, midX, eased / 0.6) : lerp(midX, hx - 8 * scale, (eased - 0.6) / 0.4);
        const by = eased < 0.6 ? lerp(py - 56 * scale, midY, eased / 0.6) : lerp(midY, py - 20 * scale, (eased - 0.6) / 0.4);
        drawBall(bx, by);
        pill(w * 0.50, h * 0.18, 'ワンバウンドでも避けて当たれば「死球（一塁へ）」', '#15803D');
      } else if (phase === 1) {
        stick({ x: hx, groundY: py, role: '打', color: '#DC2626', pose: 'BAT_SWING', facing: 1 });
        drawBall(lerp(w * 0.20, hx - 16 * scale, eased), lerp(py - 54 * scale, py - 50 * scale, eased));
        pill(w * 0.50, h * 0.18, 'スイング中に手に当たる → 死球ではなく「ストライク！」', '#B91C1C');
      } else {
        stick({ x: hx, groundY: py, role: '打', color: '#B45309', pose: 'BAT', facing: 1 });
        drawBall(lerp(w * 0.20, hx - 6 * scale, eased), lerp(py - 48 * scale, py - 46 * scale, eased));
        pill(w * 0.50, h * 0.18, '避けようとせず（肘を出して）当たる → 「ボール」', '#B45309');
      }
    } else if (mode === 'CATCHER_INT') {
      const hx = w * 0.46;
      const cx = phase === 0 ? w * 0.62 : w * 0.74;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 12 * scale, py - 3.5 * scale, 24 * scale, 4.5 * scale);
      stick({ x: hx, groundY: py, role: '打', color: '#F59E0B', pose: 'BAT_SWING', facing: -1 });
      stick({ x: cx, groundY: py, role: '捕', color: phase === 0 ? '#DC2626' : '#15803D', pose: 'CROUCH', facing: -1 });
      if (phase === 0) {
        const hitX = cx - 18 * scale, hitY = py - 30 * scale;
        ctx.beginPath();
        ctx.arc(hitX, hitY, (8 + 4 * eased) * scale, 0, Math.PI * 2);
        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 2.5 * scale;
        ctx.stroke();
        pill(w * 0.52, h * 0.18, '捕手が近すぎてバットがミットに接触 → 打撃妨害（一塁へ）', '#B91C1C');
      } else {
        pill(w * 0.52, h * 0.18, 'OK：バットが届かない適正距離を保つ', '#15803D');
      }
    } else if (mode === 'BUNT_STANCE') {
      const hx = w * 0.64;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hx - 12 * scale, py - 3.5 * scale, 24 * scale, 4.5 * scale);
      stick({ x: w * 0.14, groundY: py, role: '投', color: '#1D4ED8', pose: 'PITCH_THROW', facing: 1 });
      stick({ x: w * 0.86, groundY: py, role: '捕', color: '#1D4ED8', pose: 'CROUCH', facing: -1 });
      if (phase === 0) {
        stick({ x: hx, groundY: py, role: '打', color: '#15803D', pose: eased < 0.45 ? 'BUNT_READY' : 'BUNT_PULL', facing: 1 });
        drawBall(lerp(w * 0.20, w * 0.78, eased), lerp(py - 64 * scale, py - 74 * scale, eased));
        pill(w * 0.50, h * 0.18, '高めのボール球はバットを引けば「ボール」！', '#15803D');
      } else {
        stick({ x: hx, groundY: py, role: '打', color: '#DC2626', pose: 'BUNT_READY', facing: 1 });
        drawBall(lerp(w * 0.20, hx - 20 * scale, eased), lerp(py - 56 * scale, py - 58 * scale, eased));
        pill(w * 0.50, h * 0.18, '2ストライクから当ててファウル → スリーバント失敗（三振）', '#B91C1C');
      }
    } else if (mode === 'SET_STOP') {
      const px = w * 0.36, hx = w * 0.78;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(px - 12 * scale, py - 4 * scale, 24 * scale, 5 * scale);
      ctx.fillRect(hx - 10 * scale, py - 3 * scale, 20 * scale, 4 * scale);
      stick({ x: hx, groundY: py, role: '打', color: '#F59E0B', pose: 'BAT', facing: 1 });
      stick({ x: w * 0.90, groundY: py, role: '捕', color: '#1D4ED8', pose: 'CROUCH', facing: -1 });
      if (phase === 0) {
        stick({ x: px + 8 * scale, groundY: py, role: '投', color: '#15803D', pose: 'PITCH_STANCE', pivotX: px, strideX: px + 16 * scale, pivotColor: '#4ADE80' });
        pill(px + 8 * scale, py - 94 * scale, '両手を合わせて約1秒ピタッと完全静止（OK）', '#15803D');
      } else {
        const tx = lerp(px + 6 * scale, px + 26 * scale, eased);
        stick({ x: tx, groundY: py, role: '投', color: '#DC2626', pose: 'PITCH_THROW', facing: 1 });
        pill(px + 20 * scale, py - 94 * scale, '止まらず一気に投げる → 静止不足でボーク！', '#B91C1C');
      }
    } else if (mode === 'FIRST_JUMP') {
      const bx = w * 0.62;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx - 14 * scale, py - 4 * scale, 28 * scale, 5 * scale);
      pill(bx, py + 21 * scale, '一塁ベース', '#1E293B');
      if (phase === 0) {
        const rx = lerp(w * 0.20, bx - 10 * scale, eased);
        stick({ x: rx, groundY: py, role: '打', color: '#DC2626', pose: eased > 0.35 ? 'RUN_JUMP' : 'RUN_GO', facing: 1 });
        pill(w * 0.48, h * 0.18, 'NG：ベース手前でジャンプすると減速して遅くなる！', '#B91C1C');
      } else {
        const rx = lerp(w * 0.20, bx + 48 * scale, eased);
        stick({ x: rx, groundY: py, role: '打', color: '#15803D', pose: 'RUN_GO', facing: 1 });
        pill(w * 0.48, h * 0.18, 'OK：ストライドのまま一塁の少し先まで全力駆け抜け！', '#15803D');
      }
    }

    ctx.restore();
  }

  // --- 5. BASE_RUNNING_ZOOM Canvas (1st/2nd/3rd Base Corner Touch Close-up) ---
  function drawBaseRunningZoomCanvas(ctx, w, h, scale, step, eased) {
    const mode = (step.baseZoom && step.baseZoom.mode) || 'FIRST';

    if (mode === 'OBSTRUCTION_NG' || mode === 'OBSTRUCTION_OK' || mode === 'TARGET_1B_IN' || mode === 'TARGET_1B_OUT') {
      ctx.save();
      ctx.fillStyle = '#2E7D32';
      ctx.fillRect(0, 0, w, h);

      // Dirt L-corner around 1st base
      ctx.fillStyle = '#C78D53';
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h);
      ctx.lineTo(w * 0.52, h);
      ctx.lineTo(w * 0.68, h * 0.48);
      ctx.lineTo(w * 0.36, 0);
      ctx.lineTo(w * 0.08, 0);
      ctx.lineTo(w * 0.34, h * 0.48);
      ctx.closePath();
      ctx.fill();

      // Foul line
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.moveTo(w * 0.35, h);
      ctx.lineTo(w * 0.54, h * 0.48);
      ctx.lineTo(w * 0.69, 0);
      ctx.stroke();

      const bx = w * 0.49, by = h * 0.48, bs = 34 * scale;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2 * scale;
      ctx.fillRect(bx - bs / 2, by - bs / 2, bs, bs);
      ctx.strokeRect(bx - bs / 2, by - bs / 2, bs, bs);
      ctx.fillStyle = '#334155';
      ctx.font = `800 ${10 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1塁', bx, by);

      const drawZoomActor = (ax, ay, lbl, bg, r = 13 * scale) => {
        ctx.beginPath();
        ctx.arc(ax, ay, r, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 2 * scale;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${9.5 * scale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, ax, ay + 0.5 * scale);
      };

      const drawZoomPill = (px, py, txt, bg) => {
        ctx.font = `700 ${9 * scale}px sans-serif`;
        const pw = ctx.measureText(txt).width + 12 * scale;
        const ph = 18 * scale;
        ctx.fillStyle = bg;
        roundRect(ctx, px - pw / 2, py - ph / 2, pw, ph, 9 * scale, true, false);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, px, py + 0.5 * scale);
      };

      const drawZoomArrow = (x1, y1, x2, y2, color) => {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 3 * scale;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const len = 8 * scale;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45));
        ctx.lineTo(x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      };

      if (mode === 'OBSTRUCTION_NG') {
        drawZoomActor(bx - 22 * scale, by + 18 * scale, '一', '#DC2626', 14 * scale);
        drawZoomPill(bx - 22 * scale, by + 44 * scale, 'ボールなしで走路を塞ぐ(NG)', '#B91C1C');
        const rx = w * 0.24 + (bx - 48 * scale - w * 0.24) * eased;
        const ry = h * 0.86 + (by + 36 * scale - h * 0.86) * eased;
        drawZoomActor(rx, ry, '走', '#F59E0B', 13 * scale);
      } else if (mode === 'OBSTRUCTION_OK') {
        drawZoomActor(bx - 28 * scale, by - 28 * scale, '一', '#1D4ED8', 14 * scale);
        drawZoomPill(bx - 28 * scale, by - 52 * scale, '半歩開けて走路を確保(OK)', '#15803D');
        const rx = w * 0.28 + (bx - 6 * scale - w * 0.28) * eased;
        const ry = h * 0.86 + (by + 10 * scale - h * 0.86) * eased;
        drawZoomActor(rx, ry, '走', '#F59E0B', 13 * scale);
      } else {
        // 3-foot lane
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(w * 0.35, h);
        ctx.lineTo(w * 0.46, h);
        ctx.lineTo(w * 0.65, h * 0.48);
        ctx.lineTo(w * 0.54, h * 0.48);
        ctx.closePath();
        ctx.fill();
        drawZoomPill(w * 0.72, h * 0.82, 'スリーフットレーン', 'rgba(15,23,42,0.78)');

        const rx = w * 0.44 + (w * 0.56 - w * 0.44) * eased;
        const ry = h * 0.86 + (h * 0.56 - h * 0.86) * eased;
        drawZoomActor(rx, ry, '打', '#F59E0B', 12 * scale);

        if (mode === 'TARGET_1B_IN') {
          const fx = bx - 25 * scale * eased;
          drawZoomActor(fx, by - 2 * scale, '一', '#1D4ED8', 14 * scale);
          drawZoomArrow(w * 0.22, h * 0.90, fx - 2 * scale, by + 12 * scale, '#60A5FA');
          drawZoomPill(w * 0.27, h * 0.32, 'フェア側（内側）に的！', '#1D4ED8');
        } else {
          const fx = bx + 36 * scale * eased;
          drawZoomActor(fx, by + 3 * scale, '一', '#15803D', 14 * scale);
          drawZoomArrow(w * 0.74, h * 0.92, fx + 2 * scale, by + 16 * scale, '#4ADE80');
          drawZoomPill(w * 0.73, h * 0.32, 'ファウル側（外側）へ開く！', '#15803D');
        }
      }

      ctx.restore();
      return;
    }

    ctx.save();
    // Dirt & grass background
    ctx.fillStyle = '#2E7D32';
    ctx.fillRect(0, 0, w, h);

    // Basepath dirt band curving around the base
    const bx = w * 0.50;
    const by = h * 0.50;
    const baseSide = 54 * scale;

    // Draw dirt corner region (infield on bottom-left/left depending on base, generalized view: approaching from bottom-right, turning to top-left)
    ctx.fillStyle = '#C78D53';
    ctx.fillRect(0, 0, w, h);

    // Inner infield grass corner (left-bottom quadrant represents inside of diamond)
    ctx.fillStyle = '#2E7D32';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.25);
    ctx.quadraticCurveTo(w * 0.36, h * 0.34, w * 0.42, h * 0.62);
    ctx.lineTo(w * 0.42, h);
    ctx.closePath();
    ctx.fill();

    // Baselines meeting at 90 degrees at the base
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    // Incoming line (from bottom)
    ctx.moveTo(bx, h);
    ctx.lineTo(bx, by);
    // Outgoing line (to left)
    ctx.lineTo(0, by);
    ctx.stroke();

    // Draw zoomed white base square
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2 * scale;
    ctx.fillRect(bx - baseSide / 2, by - baseSide / 2, baseSide, baseSide);
    ctx.strokeRect(bx - baseSide / 2, by - baseSide / 2, baseSide, baseSide);

    // Highlight the INNER CORNER (bottom-left corner of the base facing inside the diamond)
    const innerX = bx - baseSide / 2;
    const innerY = by + baseSide / 2;
    const touchX = innerX + 10 * scale;
    const touchY = innerY - 10 * scale;

    // Pulsing target ring on the inner corner
    const pulse = 0.5 + 0.5 * Math.sin(eased * Math.PI * 2);
    ctx.beginPath();
    ctx.arc(touchX, touchY, (12 + pulse * 4) * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
    ctx.fill();
    ctx.strokeStyle = '#16A34A';
    ctx.lineWidth = 2.5 * scale;
    ctx.stroke();

    // Footprint / dot inside inner corner
    ctx.beginPath();
    ctx.arc(touchX, touchY, 5.5 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#16A34A';
    ctx.fill();

    // NG path (dashed red: straight to middle of base, sharp 90-degree turn = big slowdown)
    ctx.save();
    ctx.setLineDash([6 * scale, 5 * scale]);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 2.5 * scale;
    ctx.beginPath();
    ctx.moveTo(bx + 4 * scale, h * 0.94);
    ctx.lineTo(bx, by);
    ctx.lineTo(w * 0.08, by - 4 * scale);
    ctx.stroke();
    ctx.restore();

    // GOOD path (solid bright yellow: bow outward before base, clip inner corner smoothly)
    const p0 = { x: bx + 10 * scale, y: h * 0.94 };
    const p1 = { x: bx + 68 * scale, y: h * 0.72 }; // bow outward (foul/outfield side)
    const p2 = { x: touchX, y: touchY };             // clip inner corner
    const p3 = { x: w * 0.08, y: by + 10 * scale };  // accelerate smoothly toward next base

    ctx.strokeStyle = '#FFD54F';
    ctx.lineWidth = 4 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
    ctx.quadraticCurveTo(bx - 48 * scale, by + 16 * scale, p3.x, p3.y);
    ctx.stroke();

    // Animate runner dot along GOOD path
    const t = Math.max(0, Math.min(1, eased));
    let rx, ry;
    if (t < 0.55) {
      const u = t / 0.55;
      rx = (1 - u) * (1 - u) * p0.x + 2 * (1 - u) * u * p1.x + u * u * p2.x;
      ry = (1 - u) * (1 - u) * p0.y + 2 * (1 - u) * u * p1.y + u * u * p2.y;
    } else {
      const u = (t - 0.55) / 0.45;
      const c2x = bx - 48 * scale;
      const c2y = by + 16 * scale;
      rx = (1 - u) * (1 - u) * p2.x + 2 * (1 - u) * u * c2x + u * u * p3.x;
      ry = (1 - u) * (1 - u) * p2.y + 2 * (1 - u) * u * c2y + u * u * p3.y;
    }
    drawActor(ctx, scale, (p) => p, { id: 'r', label: '走', role: 'RUNNER', highlighted: true, isOut: false }, { x: rx, y: ry }, eased);

    // Base label & incoming/outgoing direction labels
    const titles = {
      FIRST: { base: '一塁', from: '本塁から →', to: '← 二塁へ', outLabel: 'ファウル側へ膨らむ' },
      SECOND: { base: '二塁', from: '一塁から →', to: '← 三塁へ', outLabel: '外野側へ膨らむ' },
      THIRD: { base: '三塁', from: '二塁から →', to: '← 本塁へ', outLabel: 'ファウル側へ膨らむ' },
    };
    const info = titles[mode] || titles.FIRST;

    ctx.fillStyle = '#0F172A';
    ctx.font = `bold ${13 * scale}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.base, bx + 6 * scale, by - 6 * scale);

    // Pill helper
    const drawPill = (x, y, text, borderColor) => {
      ctx.font = `bold ${9.2 * scale}px sans-serif`;
      const tw = ctx.measureText(text).width;
      const pw = tw + 12 * scale;
      const ph = 18 * scale;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.2 * scale;
      roundRect(ctx, x - pw / 2, y - ph / 2, pw, ph, 6 * scale, true, true);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5 * scale);
    };

    drawPill(w * 0.24, h * 0.80, 'ここ（内角）を踏む！', '#22C55E');
    drawPill(w * 0.78, h * 0.74, info.outLabel, '#FFD54F');
    drawPill(w * 0.74, h * 0.24, '赤点線＝直角曲がり（減速NG）', '#EF4444');
    drawPill(w * 0.22, h * 0.36, info.to, '#FFFFFF');
    drawPill(w * 0.50, h * 0.94, info.from, '#FFFFFF');

    ctx.restore();
  }

  // --- Shared Drawing Helpers ---
  function drawBaseballIcon(ctx, cx, cy, r) {
    ctx.save();
    // Subtle dark rim for contrast on grass and dirt
    ctx.beginPath();
    ctx.arc(cx, cy, r + Math.max(0.9, r * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fill();

    // White baseball body with subtle 3D shading
    const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.75, '#F8FAFC');
    grad.addColorStop(1, '#CBD5E1');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Clip inside ball and draw two curved red seams with stitches
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
    ctx.clip();

    const seamColor = '#DC2626';
    const seamLineW = Math.max(1.1, r * 0.14);
    const stitchLineW = Math.max(0.85, r * 0.10);
    const arcR = r * 0.95;
    const offset = r * 1.12;

    // Left seam curve (curves inward from left edge)
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = seamLineW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx - offset, cy, arcR, -0.95, 0.95);
    ctx.stroke();

    // Right seam curve (curves inward from right edge)
    ctx.beginPath();
    ctx.arc(cx + offset, cy, arcR, Math.PI - 0.95, Math.PI + 0.95);
    ctx.stroke();

    // Fine red stitches along both seams
    const stitchCount = r >= 8 ? 5 : 4;
    const stitchHalf = r * 0.16;
    ctx.lineWidth = stitchLineW;
    for (let i = 0; i < stitchCount; i++) {
      const ratio = (i + 0.5) / stitchCount;
      const aL = -0.78 + ratio * 1.56;
      const lx = (cx - offset) + Math.cos(aL) * arcR;
      const ly = cy + Math.sin(aL) * arcR;
      const nxL = Math.cos(aL);
      const nyL = Math.sin(aL);
      ctx.beginPath();
      ctx.moveTo(lx - nxL * stitchHalf, ly - nyL * stitchHalf);
      ctx.lineTo(lx + nxL * stitchHalf, ly + nyL * stitchHalf);
      ctx.stroke();

      const aR = Math.PI - 0.78 + ratio * 1.56;
      const rx = (cx + offset) + Math.cos(aR) * arcR;
      const ry = cy + Math.sin(aR) * arcR;
      const nxR = Math.cos(aR);
      const nyR = Math.sin(aR);
      ctx.beginPath();
      ctx.moveTo(rx - nxR * stitchHalf, ry - nyR * stitchHalf);
      ctx.lineTo(rx + nxR * stitchHalf, ry + nyR * stitchHalf);
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  }

  function drawBallMotion(ctx, h, scale, toPx, pathPoints, style, arcHeight, progress) {
    const start = toPx(pathPoints[0]);
    const end = toPx(pathPoints[pathPoints.length - 1]);
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2 - arcHeight * h;
    const segLen = Math.hypot(end.x - start.x, end.y - start.y);

    let lineColor = 'transparent';
    let dash = [6 * scale, 5 * scale];
    let badgeText = '';
    let badgeBg = 'rgba(15, 23, 42, 0.78)';
    let badgeFg = '#FFFFFF';
    if (style === 'THROW') {
      lineColor = 'rgba(250, 204, 21, 0.85)';
      dash = [5 * scale, 4 * scale];
      badgeText = '送球';
      badgeBg = 'rgba(113, 63, 18, 0.86)';
      badgeFg = '#FEF08A';
    } else if (style === 'FLY') {
      lineColor = 'rgba(255, 255, 255, 0.78)';
      dash = [7 * scale, 5 * scale];
      badgeText = 'フライ';
      badgeBg = 'rgba(15, 23, 42, 0.80)';
      badgeFg = '#FFFFFF';
    } else if (style === 'GROUND') {
      lineColor = 'rgba(251, 146, 60, 0.88)';
      dash = [];
      badgeText = '打球';
      badgeBg = 'rgba(154, 52, 18, 0.88)';
      badgeFg = '#FFEDD5';
    } else if (style === 'PITCH') {
      lineColor = 'rgba(56, 189, 248, 0.78)';
      dash = [4 * scale, 4 * scale];
      badgeText = '投球';
      badgeBg = 'rgba(12, 74, 110, 0.84)';
      badgeFg = '#BAE6FD';
    }

    if (style !== 'NONE') {
      ctx.save();
      // Batted-ball contact burst at start point so hits vs catcher throws are unmistakably clear
      if (style === 'GROUND' || style === 'FLY') {
        ctx.beginPath();
        ctx.arc(start.x, start.y, 7.5 * scale, 0, Math.PI * 2);
        ctx.strokeStyle = style === 'GROUND' ? 'rgba(251, 146, 60, 0.9)' : 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2 * scale;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (arcHeight > 0) ctx.quadraticCurveTo(midX, midY, end.x, end.y);
      else ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = (style === 'GROUND' ? 2.4 : 2.1) * scale;
      ctx.setLineDash(dash);
      ctx.stroke();

      // Arrowhead for THROW so throw direction is instantly readable
      if (style === 'THROW' && segLen > 24 * scale) {
        const ang = Math.atan2(end.y - (arcHeight > 0 ? midY : start.y), end.x - (arcHeight > 0 ? midX : start.x));
        const headLen = 7.5 * scale;
        ctx.setLineDash([]);
        ctx.fillStyle = lineColor;
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - headLen * Math.cos(ang - 0.45), end.y - headLen * Math.sin(ang - 0.45));
        ctx.lineTo(end.x - headLen * Math.cos(ang + 0.45), end.y - headLen * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }

      // Compact trajectory label pill ('打球' / 'フライ' / '送球' / '投球') when path is long enough
      if (badgeText && segLen > 42 * scale) {
        const lx = 0.25 * start.x + 0.5 * midX + 0.25 * end.x;
        const ly = 0.25 * start.y + 0.5 * midY + 0.25 * end.y - 10 * scale;
        ctx.font = `700 ${8.5 * scale}px sans-serif`;
        const tw = ctx.measureText(badgeText).width;
        const bw = tw + 10 * scale;
        const bh = 14 * scale;
        ctx.fillStyle = badgeBg;
        roundRect(ctx, lx - bw / 2, ly - bh / 2, bw, bh, 7 * scale, true, false);
        ctx.fillStyle = badgeFg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, lx, ly + 0.5 * scale);
      }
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

    const ballRadius = 6.8 * scale * (1 + Math.sin(t * Math.PI) * (arcHeight * 2.0));
    drawBaseballIcon(ctx, curX, curY, ballRadius);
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
    const listTopBarInner = $('list-top-bar-inner');
    const btnOpenSearch = $('btn-open-search');
    const searchInputEl = $('search-input');
    const btnClearSearch = $('btn-clear-search');
    const activeSearchBar = $('active-search-bar');
    const activeSearchText = $('active-search-text');
    const btnClearActive = $('btn-clear-active');
    let searchOpen = false;

    function updateSearchUi() {
      const trimmed = searchQuery.trim();
      if (btnOpenSearch) btnOpenSearch.classList.toggle('has-query', !!trimmed);
      if (activeSearchBar) {
        const showBanner = !searchOpen && !!trimmed;
        activeSearchBar.classList.toggle('hidden', !showBanner);
        if (showBanner && activeSearchText) {
          activeSearchText.textContent = `🔍 「${trimmed}」で絞り込み中`;
        }
      }
    }

    function openSearchBar() {
      searchOpen = true;
      if (listTopBarInner) listTopBarInner.classList.add('search-open');
      updateSearchUi();
      setTimeout(() => {
        if (searchInputEl) searchInputEl.focus();
      }, 140);
    }

    function closeSearchBar() {
      if (!searchOpen) return;
      searchOpen = false;
      if (listTopBarInner) listTopBarInner.classList.remove('search-open');
      if (searchInputEl) searchInputEl.blur();
      updateSearchUi();
    }

    if (btnOpenSearch) {
      btnOpenSearch.addEventListener('click', openSearchBar);
    }

    searchInputEl.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      updateSearchUi();
      renderTopicList();
    });

    searchInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        closeSearchBar();
      }
    });

    btnClearSearch.addEventListener('click', () => {
      if (searchQuery.trim()) {
        searchQuery = '';
        searchInputEl.value = '';
        updateSearchUi();
        renderTopicList();
        searchInputEl.focus();
      } else {
        closeSearchBar();
      }
    });

    if (btnClearActive) {
      btnClearActive.addEventListener('click', () => {
        searchQuery = '';
        searchInputEl.value = '';
        updateSearchUi();
        renderTopicList();
      });
    }

    document.addEventListener('click', (e) => {
      if (!searchOpen || !listTopBarInner) return;
      if (!listTopBarInner.contains(e.target)) {
        closeSearchBar();
      }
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

    $('btn-share').addEventListener('click', () => {
      if (!currentTopic) return;
      const url = `${location.origin}${location.pathname}#${currentTopic.id}`;
      openQrModal(url, `「${currentTopic.title}」を共有`);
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
      if (location.hash === '#covering') { openCover(false); return; }
      if (coverOpen) { closeCover(true); return; }
      if (location.hash === '#board') { openBoard(false); return; }
      if (boardOpen) { closeBoard(true); return; }
      const hashId = location.hash.replace(/^#/, '');
      if (hashId && catalog.topics.some((t) => t.id === hashId)) {
        openTopic(hashId, false);
      } else if (currentTopic) {
        closeDetail(true);
      }
    });

    window.addEventListener('resize', () => {
      if (currentTopic) drawRuleCanvas();
      if (coverOpen) drawCoverCanvas();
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
      options: ['投手', '二塁手', '遊撃手'],
      ans: 1,
      explain: '無死1塁のバント処理では一塁手・三塁手が前へ出るため、二塁手が一塁カバー、遊撃手が二塁カバーに入るのが基本フォーメーションです。',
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
    {
      q: '2死満塁で打者が四球（フォアボール）を選びました。三塁走者の扱いは？',
      options: ['押し出しで1点入る', '2アウトなので得点にならない', '打者だけ一塁へ進む'],
      ans: 0,
      explain: '満塁での四球・死球は全走者に1つずつの安全進塁権が与えられるため、アウトカウントに関係なく押し出しで1点が入ります。',
      topicId: 'bases_loaded_walk',
    },
    {
      q: '2死2塁の場面で、三塁走者がホームを踏んだ直後に、打者走者が一塁でフォースアウト（3アウト目）になりました。得点は？',
      options: ['先にホームを踏んだので得点', '第3アウトがフォースアウトなので無得点', '審判の判断による'],
      ans: 1,
      explain: '第3アウトが打者走者の一塁アウト（またはフォースアウト）のときは、それより前に走者がホームを踏んでいても得点は認められません。',
      topicId: 'third_out_scoring',
    },
    {
      q: '打者が一塁へ駆け抜けたあと、二塁へ行く意思を見せて少し左へ曲がったところでタッチされました。判定は？',
      options: ['駆け抜けの権利があるのでセーフ', '二塁へ向かう意思を見せたのでアウト', 'ファウルラインの外ならセーフ'],
      ans: 1,
      explain: '一塁の駆け抜け（オーバーラン）が許されるのは二塁へ向かう意思がない場合のみです。二塁へ曲がったりフェイントするとタッチアウトになります。',
      topicId: 'first_base_overrun',
    },
    {
      q: '打者走者が一塁へ走る際、一塁への送球を捕ろうとする一塁手の守備を妨げないために走るべき場所は？',
      options: ['ラインの内側（フェア地域）', 'スリーフットレーン（ファウル側3フィート帯）', 'どこを走ってもよい'],
      ans: 1,
      explain: '本塁〜一塁の後半45フィートでは、ファウルラインの外側3フィート（約91cm）のレーン内を走るのがルールです。外れて送球に当たると守備妨害でアウトになります。',
      topicId: 'three_foot_lane_first',
    },
    {
      q: '2死3塁で外野に大飛球が上がりました。三塁走者はどう動くのが基本？',
      options: ['リタッチの準備をして待つ', '打った瞬間に全力で本塁へ走る', '三塁ベース上で立ち止まる'],
      ans: 1,
      explain: '2アウトでは飛球が捕球されればその時点で3アウトチェンジになるため、リタッチを待つ必要はなく、打った瞬間にスタートを切ります。',
      topicId: 'two_outs_run_and_halfway',
    },
    {
      q: '外野からの返球が乱れてベンチやスタンド（ボールデッドライン）に入ってしまいました。走者に与えられる進塁権は？',
      options: ['1個進塁（テイク1）', '投球当時の占有塁から2個（テイク2）', '進塁できない'],
      ans: 1,
      explain: '野手の悪送球がボールデッドゾーンに入った場合、原則として「送球時」ではなく「投球当時」または「野手が送球を離れたとき」の基準から2個の安全進塁権が与えられます。',
      topicId: 'wild_throw_dead_ball',
    },
    {
      q: '投手がセットポジションから静止せず、そのままホームへ投球しました。走者がいる場合の判定は？',
      options: ['そのままインプレー', 'ボーク（全走者に1個の進塁）', 'ボール1つ追加'],
      ans: 1,
      explain: 'セットポジションでは投球前に完全に静止する必要があります。止まらずに投げるとボークとなり、走者は1つずつ進塁します。',
      topicId: 'balk',
    },
    {
      q: '左中間への長打（二塁打・三塁打コース）でダブルカットを使うとき、外野からの返球を受ける最初の中継役（1stカット）は？',
      options: ['遊撃手', '二塁手', '三塁手'],
      ans: 0,
      explain: 'レフト・左中間の深い打球では、遊撃手が1stカット（前）、二塁手が2ndカット（後ろ・内野側）に入って縦に並びます。',
      topicId: 'double_cutoff_relay',
    },
    {
      q: 'ランダウン（挟殺プレー）で、守備側が走者を追い込んで味方に送球した直後、投げた野手はどう動く？',
      options: ['その場で止まる', '受け手の後ろへ回ってバックアップに入る', '元の守備位置へ戻る'],
      ans: 1,
      explain: 'ランダウンでは、投げた野手が受け手（次の野手）の後ろへ回ってローテーションを組むことで、何度送球しても途切れない挟殺ができます。',
      topicId: 'rundown_rotation',
    },
    {
      q: '無死1・3塁で一塁走者が二塁へ盗塁（重盗）しました。このとき三塁走者の動きを警戒して二塁ベース手前で送球をカットしやすいのは？',
      options: ['投手または遊撃手／二塁手の中継役', '一塁手', '三塁手'],
      ans: 0,
      explain: '1・3塁の重盗対策では、三塁走者の本塁突入を防ぐため、二塁へ送球する際もカット役（投手や遊撃手・二塁手）が本塁を見据えて素早く返球できる体制をとります。',
      topicId: 'first_third_double_steal',
    },
    {
      q: '走者なしで打者が左翼線へ長打を打ち、二塁を回って三塁へ向かいました。4人制審判で三塁の判定をするのは誰？',
      options: ['三塁審（U3）', '球審（PU）', '二塁審（U2）'],
      ans: 0,
      explain: '走者なしの右回り（クロックワイズ）では、一塁審が打者走者を二塁まで追い、三塁審が三塁、球審が本塁を担当するケースや、U3がレフト線判定に出た場合はU2/PUがローテーションします。基本の右回りではU1→2塁・U2→3塁・U3→レフト線/3塁・PU→本塁の動きを連携します。',
      topicId: 'umpire_clockwise_rotation',
    },
    {
      q: '走者1塁の場面で、二塁審（U2）が内野の中（BまたはCポジション）に入っているとき、センターへの浅いフライの判定責任は誰？',
      options: ['球審（PU）', '二塁審（U2）', '一塁審（U1）'],
      ans: 1,
      explain: 'U2が内野内にいるときは、外野へ「ゴーアウト」してセンターや右中間・左中間のフライ・フェア/ファウル・キャッチの判定を担います。',
      topicId: 'umpire_go_out_infield_u2',
    },
    {
      q: '走者1塁で左打者のとき、二塁審（U2）の基本立ち位置（内野内）はどこ？',
      options: ['二塁ベースの二塁手側（Bポジション）', '二塁ベースの遊撃手側（Cポジション）', '外野芝生内（深い位置）'],
      ans: 0,
      explain: '走者1塁のときは、右打者ならC（遊撃手側）、左打者ならB（二塁手側）に立つことで、打球が飛んでくる方向から体を逃がしつつ二塁のプレーを見やすくします。',
      topicId: 'umpire_second_base_position',
    },
    {
      q: '本塁クロスプレーで、三塁走者が本塁へ突入し、一塁・ライト方向から返球が来るとき、球審（PU）が基本とする立ち位置は？',
      options: ['3BX（三塁側エクステンデッド）', '1BX（一塁側エクステンデッド）', '捕手の真後ろ'],
      ans: 0,
      explain: '返球ラインと走者の走路が重ならない角度を確保するため、まず3BX（三塁線延長上）を起点に、返球方向に応じて1BX側へウェッジ（移動）して見極めます。',
      topicId: 'umpire_home_cross_play',
    },
    {
      q: '投手がセットポジションから外野方向へ牽制や偽投をする際、正しいプレートの外し方は？',
      options: ['軸足を先にプレートの後ろへ外す', '自由足を先に一塁方向へ踏み出す', 'ジャンプして両足を同時に外す'],
      ans: 0,
      explain: '軸足をプレートの後方（二塁側ではなく本塁の反対側）へ明確に外せば、投手の制限が解けて野手と同じ扱いになります。',
      topicId: 'pitcher_plate_dead_ball',
    },
    {
      q: '3ボールと勘違いして打者が一塁へ歩き、次の打者に1球目が投じられたあとで誤りに気づきました。どうなる？',
      options: ['前の打者を打席に戻す', '訂正期限切れのためそのまま確定', '相手チームに1アウトが与えられる'],
      ans: 1,
      explain: 'カウントの誤りを訂正できるのは「次の打者へ1球目を投じる前」までです。1球投げた後はそのままの結果が有効になります。',
      topicId: 'count_mistake_continue',
    },
    {
      q: 'カウント間違いでやり直しや余分な投球があった場合、少年野球の「投球数制限」の球数はどうなる？',
      options: ['実際に投げた球は原則カウントする', '誤ったカウント分はすべて0に戻す', '常に1球分だけ差し引く'],
      ans: 0,
      explain: '投球数制限は選手の肩・肘を守るためのルールのため、実際に投げた球は原則すべて球数にカウントされます。',
      topicId: 'count_mistake_continue',
    },
    {
      q: '悪送球がボールデッドラインを越える手前で、ベンチの控え選手が良かれと思って拾ってしまいました。どうなる？',
      options: ['プレー続行（インプレー）', '拾った瞬間にボールデッドになり審判が進行を判断', '悪送球した側のアウト'],
      ans: 1,
      explain: 'ラインを越える前はインプレーですが、ベンチ選手が拾うと即ボールデッドになり、審判が「越える勢いだったか」でテイク2等を判断します。',
      topicId: 'bench_touch_before_dead_line',
    },
    {
      q: '2アウト満塁で第3ストライクを捕手が後ろへ逸らし振り逃げになりました。捕手はどうするのが一番確実？',
      options: ['一塁へ全力で投げる', '三塁走者を追いかける', 'ボールを拾ってホームベースを踏むだけ'],
      ans: 2,
      explain: '2アウト満塁は全走者がフォース状態のため、一塁へ投げずに捕手がホームを踏むだけで3アウトチェンジになります。',
      topicId: 'dropped_third_strike_catcher',
    },
    {
      q: '2アウト3塁（一塁空き）の振り逃げで、三塁走者がホームを踏んだ直後に捕手が一塁送球で打者走者をアウトにしました。得点は？',
      options: ['先にホームを踏んだので1点入る', '3アウト目が打者走者のため無得点', 'やり直しになる'],
      ans: 1,
      explain: '打者走者が一塁に触れる前にアウト（第3アウト）になったため、他の走者が先に本塁を踏んでいても得点は認められません。',
      topicId: 'dropped_third_strike_catcher',
    },
    {
      q: '1アウト3塁で、前進守備のショートへゴロが飛びました。三塁走者の正しい動きは？',
      options: ['打った瞬間に本塁へ全力突入', '一度ストップして一塁への送球を見てからGO', '三塁ベースへすぐ戻る'],
      ans: 1,
      explain: '前進守備では本塁でアウトになりやすいため、一度ストップして一塁へ送球された瞬間にGO（ディレード）を狙います。',
      topicId: 'third_base_grounder_go_stop',
    },
    {
      q: '0・1アウト2塁で内野ゴロが飛んだとき、二塁走者が進塁してよい目安は？',
      options: ['自分の後ろ（三遊間・三塁側）のゴロは見送り、前側のゴロ（一・二塁間など）で狙う', 'どんなゴロでも必ず三塁へ走る', '打球が捕られるまで絶対に動かない'],
      ans: 0,
      explain: '自分の後ろを通るゴロ（遊・三）は三塁へ投げられやすいため自重し、一・二塁間など遠い側のゴロでスタートするのが基本です。',
      topicId: 'second_to_home_baserunning',
    },
    {
      q: 'ベースを回るとき、もっとも速度を落とさずに走るコツは？',
      options: ['ベースの真ん中を踏んで直角に曲がる', 'ベースの手前で少し外に膨らみ、内側の角（インコーナー）を踏む', 'ベース手前で小刻みに歩幅を合わせて減速する'],
      ans: 1,
      explain: '手前からなだらかに膨らむ「バナナカーブ」で内角を蹴ることで、遠心力による大回りと減速を防げます。',
      topicId: 'base_running_speed',
    },
    {
      q: '打球が外野へ抜けるヒットになったとき、一塁ベースへの走り方で正しいのは？',
      options: ['ファウル側へ駆け抜けて止まる', '手前から少し右へ膨らみ、内角を踏んで二塁方向へオーバーランする', '一塁ベース上でピタッと止まる'],
      ans: 1,
      explain: 'ヒットのときは一塁手前から膨らんで内角を踏み、二塁方向へ数歩出て外野手のファンブルや悪送球に備えます。',
      topicId: 'base_running_speed',
    },
    {
      q: 'Tボールで打者がバットを振って「ティー（台）」だけを叩き、ボールに当たりませんでした。判定は？',
      options: ['やり直し（ノーカウント）', 'ストライク（空振り）', 'ファウル'],
      ans: 1,
      explain: 'Tボールではティーだけを打った空振りも「ストライク」とカウントされます。',
      topicId: 'tball_batting_rules',
    },
    {
      q: 'Tボールで打球がホーム前の「3mサークル（円）」の中で止まりました。判定は？',
      options: ['フェア（インプレー）', 'ファウル', '即アウト'],
      ans: 1,
      explain: 'Tボールでは3m円の中で止まった打球はファウルになります（円周のライン上ならフェア）。',
      topicId: 'tball_batting_rules',
    },
    {
      q: 'Tボールで「バント（またはハーフスイングの意図的な小技）」を行った場合、どうなる？',
      options: ['フェアならそのままセーフ・進塁できる', 'ファウルやり直し', '反則で即アウト'],
      ans: 2,
      explain: 'Tボールでは安全とフルスイング推奨のためバントは禁止されており、行うとアウトになります。',
      topicId: 'tball_batting_rules',
    },
    {
      q: '学童軟式野球（Aチーム：高学年）の塁間と投手板〜本塁の距離は？',
      options: ['塁間23m／投本16m', '塁間21m／投本14m', '塁間27.43m／投本18.44m'],
      ans: 0,
      explain: '学童Aチームは塁間23.00m・投手板〜本塁16.00m（Bチーム・ジュニアは塁間21.00m・投本14.00m）です。',
      topicId: 'ground_dimensions_ab',
    },
    {
      q: '外野へ長打が飛んだとき、中継（カットマン）のほかに「もう1人後ろに並ぶ」連携を何と呼ぶ？',
      options: ['ダブルカット（縦の中継）', 'ランダウン', 'ピッチアウト'],
      ans: 0,
      explain: '深い外野長打では中継役と確認役の2人が縦に並ぶ「ダブルカット」で、悪送球を防ぎながら素早く本塁・三塁へ返球します。',
      topicId: 'double_cutoff_relay',
    },
    {
      q: '内野と外野の間にフラフラと上がった飛球（ポテンヒットになりそうな打球）の優先権は？',
      options: ['内野手が後ろ向きでも優先して捕る', '前から追ってくる外野手が「オーライ！」と声をかけて優先', '近い方が無言で飛び込む'],
      ans: 1,
      explain: '前向きに追える外野手の方が捕球しやすいため、外野手が大きな声で「オーライ！」とコールして優先的に捕球します。',
      topicId: 'bloop_fly_priority',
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


  // --- 簡易作戦盤（ホワイトボード） ---
  let boardOpen = false;
  let boardMode = 'move'; // 'move' | 'pen-yellow' | 'pen-red'
  let boardShowUmpires = false;
  let boardTokens = [];
  let boardStrokes = [];
  let boardActiveStroke = null;
  let boardDraggingId = null;
  let boardDragOffset = { x: 0, y: 0 };
  let boardViewBox = { offsetX: 0, fieldW: 360, fieldH: 320, cssW: 360, cssH: 320 };

  function makeBoardPreset(presetKey) {
    const tokens = [
      { id: 'p', label: '投', role: 'PITCHER', x: 0.50, y: 0.60 },
      { id: 'c', label: '捕', role: 'FIELDER', x: 0.50, y: 0.91 },
      { id: '1b', label: '一', role: 'FIELDER', x: 0.71, y: 0.51 },
      { id: '2b', label: '二', role: 'FIELDER', x: 0.62, y: 0.40 },
      { id: '3b', label: '三', role: 'FIELDER', x: 0.29, y: 0.51 },
      { id: 'ss', label: '遊', role: 'FIELDER', x: 0.38, y: 0.40 },
      { id: 'lf', label: '左', role: 'FIELDER', x: 0.22, y: 0.25 },
      { id: 'cf', label: '中', role: 'FIELDER', x: 0.50, y: 0.18 },
      { id: 'rf', label: '右', role: 'FIELDER', x: 0.78, y: 0.25 },
      { id: 'bat', label: '打', role: 'BATTER', x: 0.44, y: 0.84 },
      { id: 'ball', label: '球', role: 'BALL', x: 0.50, y: 0.66 },
    ];

    const setPos = (id, x, y) => {
      const t = tokens.find((item) => item.id === id);
      if (t) { t.x = x; t.y = y; }
    };

    if (presetKey === 'r1') {
      tokens.push({ id: 'r1', label: '走1', role: 'RUNNER', x: 0.76, y: 0.58 });
      setPos('1b', 0.76, 0.54);
    } else if (presetKey === 'r12') {
      tokens.push({ id: 'r1', label: '走1', role: 'RUNNER', x: 0.76, y: 0.58 });
      tokens.push({ id: 'r2', label: '走2', role: 'RUNNER', x: 0.47, y: 0.35 });
    } else if (presetKey === 'r13') {
      tokens.push({ id: 'r1', label: '走1', role: 'RUNNER', x: 0.76, y: 0.58 });
      tokens.push({ id: 'r3', label: '走3', role: 'RUNNER', x: 0.24, y: 0.58 });
      setPos('1b', 0.76, 0.54);
    } else if (presetKey === 'loaded') {
      tokens.push({ id: 'r1', label: '走1', role: 'RUNNER', x: 0.76, y: 0.58 });
      tokens.push({ id: 'r2', label: '走2', role: 'RUNNER', x: 0.47, y: 0.35 });
      tokens.push({ id: 'r3', label: '走3', role: 'RUNNER', x: 0.24, y: 0.58 });
    } else if (presetKey === 'bunt') {
      tokens.push({ id: 'r1', label: '走1', role: 'RUNNER', x: 0.76, y: 0.58 });
      setPos('1b', 0.68, 0.63);
      setPos('3b', 0.32, 0.63);
      setPos('2b', 0.72, 0.49);
      setPos('ss', 0.47, 0.36);
    }

    if (boardShowUmpires) {
      tokens.push(
        { id: 'pu', label: '球審', role: 'UMPIRE', x: 0.50, y: 0.96 },
        { id: 'u1', label: '1審', role: 'UMPIRE', x: 0.82, y: 0.52 },
        { id: 'u2', label: '2審', role: 'UMPIRE', x: 0.58, y: 0.45 },
        { id: 'u3', label: '3審', role: 'UMPIRE', x: 0.18, y: 0.52 }
      );
    }
    return tokens;
  }

  function syncBoardUmpires() {
    const hasUmp = boardTokens.some((t) => t.role === 'UMPIRE');
    if (boardShowUmpires && !hasUmp) {
      boardTokens.push(
        { id: 'pu', label: '球審', role: 'UMPIRE', x: 0.50, y: 0.96 },
        { id: 'u1', label: '1審', role: 'UMPIRE', x: 0.82, y: 0.52 },
        { id: 'u2', label: '2審', role: 'UMPIRE', x: 0.58, y: 0.45 },
        { id: 'u3', label: '3審', role: 'UMPIRE', x: 0.18, y: 0.52 }
      );
    } else if (!boardShowUmpires && hasUmp) {
      boardTokens = boardTokens.filter((t) => t.role !== 'UMPIRE');
    }
  }

  function setBoardMode(mode) {
    boardMode = mode;
    document.querySelectorAll('.board-tool-btn[data-mode], .board-mini-btn[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    const canvas = $('board-canvas');
    canvas.classList.toggle('drawing', mode !== 'move');
    const hint = $('board-mode-hint');
    if (mode === 'move') {
      hint.textContent = '駒を指でドラッグして動かせます';
    } else if (mode === 'pen-yellow') {
      hint.textContent = '黄矢印モード：送球や動きを指で描けます';
    } else {
      hint.textContent = '赤矢印モード：走塁や注意点を指で描けます';
    }
  }

  function openBoard(pushHash = true) {
    stopAnimation();
    if (typeof stopCoverAnim === 'function') stopCoverAnim();
    coverOpen = false;
    const cvView = $('cover-view');
    if (cvView) cvView.classList.add('hidden');
    boardOpen = true;
    $('list-view').classList.add('hidden');
    $('detail-view').classList.add('hidden');
    $('board-view').classList.remove('hidden');
    if (boardTokens.length === 0) {
      boardTokens = makeBoardPreset('default');
    }
    if (pushHash && location.hash !== '#board') {
      history.pushState({ board: true }, '', '#board');
    }
    window.scrollTo(0, 0);
    requestAnimationFrame(drawBoardCanvas);
    setTimeout(drawBoardCanvas, 60);
  }

  function closeBoard(fromPopState = false) {
    boardOpen = false;
    $('board-view').classList.add('hidden');
    $('list-view').classList.remove('hidden');
    if (!fromPopState && location.hash === '#board') {
      history.pushState({}, '', location.pathname + location.search);
    }
  }

  function drawBoardStroke(ctx, w, h, scale, stroke) {
    if (!stroke || stroke.points.length < 2) return;
    const pts = stroke.points.map((p) => ({ x: p.x * w, y: p.y * h }));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = 3.2 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Draw arrowhead at end if stroke has meaningful length
    const end = pts[pts.length - 1];
    let ref = pts[0];
    for (let i = pts.length - 2; i >= 0; i--) {
      const dx = end.x - pts[i].x;
      const dy = end.y - pts[i].y;
      if (Math.hypot(dx, dy) >= 8 * scale) {
        ref = pts[i];
        break;
      }
    }
    const angle = Math.atan2(end.y - ref.y, end.x - ref.x);
    const headLen = 11 * scale;
    if (Math.hypot(end.x - ref.x, end.y - ref.y) >= 8 * scale) {
      ctx.beginPath();
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - headLen * Math.cos(angle - Math.PI / 6), end.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - headLen * Math.cos(angle + Math.PI / 6), end.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBoardBall(ctx, scale, toPx, token, isDragging) {
    const c = toPx(token);
    const r = 10.5 * scale;
    ctx.save();
    if (isDragging) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 5 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 213, 79, 0.95)';
      ctx.lineWidth = 2.5 * scale;
      ctx.stroke();
    }
    drawBaseballIcon(ctx, c.x, c.y, r);
    ctx.restore();
  }

  function drawBoardCanvas() {
    if (!boardOpen) return;
    const canvas = $('board-canvas');
    if (!canvas) return;
    const isCompactLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 540;
    const colRect = canvas.closest('.board-canvas-col')
      ? canvas.closest('.board-canvas-col').getBoundingClientRect()
      : canvas.parentElement.getBoundingClientRect();

    let cssWidth = Math.max(240, Math.floor(colRect.width));
    let cssHeight = Math.round(cssWidth / 1.12);
    if (isCompactLandscape) {
      cssHeight = Math.max(180, Math.floor((colRect.height > 120 ? colRect.height : window.innerHeight - 52) - 2));
    } else if (window.innerWidth > window.innerHeight && window.innerWidth >= 720) {
      // Tablet / desktop landscape: keep height fitted to viewport even when panel is collapsed & width expands
      const maxFitH = Math.max(260, Math.floor(window.innerHeight - 108));
      cssHeight = Math.min(cssHeight, maxFitH);
    }

    const fieldH = cssHeight;
    const fieldW = Math.min(cssWidth, Math.round(fieldH * 1.24));
    const offsetX = Math.round((cssWidth - fieldW) / 2);
    boardViewBox = { offsetX, fieldW, fieldH, cssW: cssWidth, cssH: cssHeight };

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    // Fill full wide background with outfield grass so wide screens feel spacious
    ctx.fillStyle = '#2E7D32';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    ctx.translate(offsetX, 0);
    const w = fieldW;
    const h = fieldH;
    const scale = Math.min(w / 360, h / 320);
    const toPx = (p) => ({ x: p.x * w, y: p.y * h });

    drawBaseballField(ctx, w, h, scale, toPx, false, 'NONE');

    boardStrokes.forEach((s) => drawBoardStroke(ctx, w, h, scale, s));
    if (boardActiveStroke) {
      drawBoardStroke(ctx, w, h, scale, boardActiveStroke);
    }

    boardTokens.forEach((t) => {
      const isDragging = t.id === boardDraggingId;
      if (t.role === 'BALL') {
        drawBoardBall(ctx, scale, toPx, t, isDragging);
      } else {
        drawActor(ctx, scale, toPx, { ...t, highlighted: isDragging, isOut: false }, t, 0.25);
      }
    });

    ctx.restore();
  }

  function getBoardNormalizedPoint(e) {
    const canvas = $('board-canvas');
    const rect = canvas.getBoundingClientRect();
    const { offsetX, fieldW, fieldH } = boardViewBox;
    const localX = (e.clientX - rect.left) - offsetX;
    const localY = e.clientY - rect.top;
    const minX = -offsetX / fieldW + 0.03;
    const maxX = 1 + offsetX / fieldW - 0.03;
    const x = Math.max(minX, Math.min(maxX, localX / fieldW));
    const y = Math.max(0.03, Math.min(0.97, localY / fieldH));
    return { x, y, w: fieldW, h: fieldH };
  }

  function bindBoardEvents() {
    const canvas = $('board-canvas');
    $('btn-board').addEventListener('click', () => openBoard(true));
    $('btn-board-back').addEventListener('click', () => closeBoard(false));

    document.querySelectorAll('.board-tool-btn[data-mode], .board-mini-btn[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setBoardMode(btn.dataset.mode));
    });

    const doBoardUndo = () => {
      if (boardStrokes.length > 0) {
        boardStrokes.pop();
        drawBoardCanvas();
      }
    };
    const doBoardClearLines = () => {
      boardStrokes = [];
      boardActiveStroke = null;
      drawBoardCanvas();
      showToast('描いた線を消去しました');
    };
    const doBoardResetDefault = () => {
      boardTokens = makeBoardPreset('default');
      boardStrokes = [];
      boardActiveStroke = null;
      drawBoardCanvas();
      showToast('初期配置にリセットしました');
    };

    $('btn-board-undo').addEventListener('click', doBoardUndo);
    $('btn-mini-undo').addEventListener('click', doBoardUndo);
    $('btn-board-clear-lines').addEventListener('click', doBoardClearLines);
    $('btn-mini-clear').addEventListener('click', doBoardClearLines);
    $('btn-mini-reset').addEventListener('click', doBoardResetDefault);

    const toggleBoardCollapse = (collapsed) => {
      const layout = document.querySelector('.board-layout');
      if (!layout) return;
      layout.classList.toggle('is-collapsed', collapsed);
      requestAnimationFrame(drawBoardCanvas);
      setTimeout(drawBoardCanvas, 60);
    };
    $('btn-board-collapse').addEventListener('click', () => toggleBoardCollapse(true));
    $('btn-board-expand').addEventListener('click', () => toggleBoardCollapse(false));

    $('btn-board-umpires').addEventListener('click', () => {
      boardShowUmpires = !boardShowUmpires;
      const btn = $('btn-board-umpires');
      btn.textContent = boardShowUmpires ? '審判 ON' : '審判 OFF';
      btn.classList.toggle('active', boardShowUmpires);
      btn.setAttribute('aria-pressed', String(boardShowUmpires));
      syncBoardUmpires();
      drawBoardCanvas();
    });

    document.querySelectorAll('.board-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        boardTokens = makeBoardPreset(btn.dataset.preset);
        drawBoardCanvas();
        showToast(`配置：${btn.textContent}`);
      });
    });

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const pt = getBoardNormalizedPoint(e);

      if (boardMode === 'move') {
        const hitPx = Math.max(24, (pt.w / 360) * 24);
        let best = null;
        let bestDist = Infinity;
        for (let i = boardTokens.length - 1; i >= 0; i--) {
          const t = boardTokens[i];
          const dx = (t.x - pt.x) * pt.w;
          const dy = (t.y - pt.y) * pt.h;
          const d = Math.hypot(dx, dy);
          if (d <= hitPx && d < bestDist) {
            best = t;
            bestDist = d;
          }
        }
        if (best) {
          boardDraggingId = best.id;
          boardDragOffset = { x: best.x - pt.x, y: best.y - pt.y };
          // Bring dragged token to front
          boardTokens = boardTokens.filter((t) => t.id !== best.id);
          boardTokens.push(best);
          canvas.classList.add('dragging');
          drawBoardCanvas();
        }
      } else {
        const color = boardMode === 'pen-red' ? '#EF4444' : '#FFD54F';
        boardActiveStroke = { color, points: [{ x: pt.x, y: pt.y }] };
        drawBoardCanvas();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!boardDraggingId && !boardActiveStroke) return;
      e.preventDefault();
      const pt = getBoardNormalizedPoint(e);
      if (boardDraggingId) {
        const t = boardTokens.find((item) => item.id === boardDraggingId);
        if (t) {
          const { offsetX, fieldW } = boardViewBox;
          const minX = -offsetX / fieldW + 0.03;
          const maxX = 1 + offsetX / fieldW - 0.03;
          t.x = Math.max(minX, Math.min(maxX, pt.x + boardDragOffset.x));
          t.y = Math.max(0.03, Math.min(0.97, pt.y + boardDragOffset.y));
          drawBoardCanvas();
        }
      } else if (boardActiveStroke) {
        const last = boardActiveStroke.points[boardActiveStroke.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) > 0.008) {
          boardActiveStroke.points.push({ x: pt.x, y: pt.y });
          drawBoardCanvas();
        }
      }
    });

    const endPointer = () => {
      if (boardDraggingId) {
        boardDraggingId = null;
        canvas.classList.remove('dragging');
        drawBoardCanvas();
      }
      if (boardActiveStroke) {
        if (boardActiveStroke.points.length >= 2) {
          boardStrokes.push(boardActiveStroke);
        }
        boardActiveStroke = null;
        drawBoardCanvas();
      }
    };

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    const handleViewportResize = () => {
      if (boardOpen) {
        requestAnimationFrame(drawBoardCanvas);
        setTimeout(drawBoardCanvas, 80);
      }
      if (currentTopic) {
        requestAnimationFrame(drawRuleCanvas);
        setTimeout(drawRuleCanvas, 80);
      }
    };
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleViewportResize);
  }


  // --- Offline QR Code Share Modal ---
// Minimal standalone QR Code generator (Byte mode, ECC Level M, Version 1-10)
function generateQrMatrix(text) {
  const utf8 = Array.from(new TextEncoder().encode(text));
  // Version 1..10 capacities for ECC Level M (totalCodewords, ecPerBlock, blocks)
  const VERSIONS = [
    null,
    [26, 10, [[1, 16]]],
    [44, 16, [[1, 28]]],
    [70, 26, [[1, 44]]],
    [100, 18, [[2, 32]]],
    [134, 24, [[2, 43]]],
    [172, 16, [[4, 27]]],
    [196, 18, [[4, 31]]],
    [242, 22, [[2, 38], [2, 39]]],
    [292, 22, [[3, 36], [2, 37]]],
    [346, 26, [[4, 43], [1, 44]]],
  ];
  const ALIGN = [
    null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  ];

  let ver = 0;
  for (let v = 1; v <= 10; v++) {
    const dataCap = VERSIONS[v][2].reduce((s, b) => s + b[0] * b[1], 0);
    const headerBits = 4 + (v <= 9 ? 8 : 16);
    if (headerBits + utf8.length * 8 <= dataCap * 8) {
      ver = v;
      break;
    }
  }
  if (!ver) throw new Error('Text too long for QR');

  const size = ver * 4 + 17;
  const [, ecLen, blockSpec] = VERSIONS[ver];
  const dataCap = blockSpec.reduce((s, b) => s + b[0] * b[1], 0);

  // Bit stream: Byte mode (0100), length, bytes, terminator, pad
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(utf8.length, ver <= 9 ? 8 : 16);
  utf8.forEach((b) => pushBits(b, 8));
  for (let i = 0; i < 4 && bits.length < dataCap * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataBytes.push(byte);
  }
  const pads = [0xEC, 0x11];
  let pi = 0;
  while (dataBytes.length < dataCap) dataBytes.push(pads[pi++ % 2]);

  // GF(256) Reed-Solomon
  const gfExp = new Uint8Array(512);
  const gfLog = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    gfExp[i] = x;
    gfLog[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11D;
  }
  for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a] + gfLog[b]]);

  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    const factor = gfExp[i];
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], factor);
    }
    gen = next;
  }

  const rsEncode = (msg) => {
    const rem = new Array(ecLen).fill(0);
    for (const byte of msg) {
      const factor = byte ^ rem.shift();
      rem.push(0);
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return rem;
  };

  // Split blocks & interleave
  const dBlocks = [];
  const eBlocks = [];
  let offset = 0;
  for (const [count, len] of blockSpec) {
    for (let c = 0; c < count; c++) {
      const blk = dataBytes.slice(offset, offset + len);
      offset += len;
      dBlocks.push(blk);
      eBlocks.push(rsEncode(blk));
    }
  }
  const codewords = [];
  const maxD = Math.max(...dBlocks.map((b) => b.length));
  for (let i = 0; i < maxD; i++) {
    for (const b of dBlocks) if (i < b.length) codewords.push(b[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const b of eBlocks) codewords.push(b[i]);
  }

  // Build matrix (-1 = empty, 0 = light, 1 = dark)
  const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setMod = (r, c, val, func = true) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = val ? 1 : 0;
      if (func) isFunc[r][c] = 1;
    }
  };

  // Finder patterns + separators
  const placeFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark =
          r >= 0 && r <= 6 && c >= 0 && c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setMod(r0 + r, c0 + c, dark, true);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  const aPos = ALIGN[ver];
  for (const r of aPos) {
    for (const c of aPos) {
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setMod(r + dr, c + dc, dark, true);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, i % 2 === 0, true);
    setMod(i, 6, i % 2 === 0, true);
  }

  // Dark module & reserve format info areas
  setMod(size - 8, 8, 1, true);
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setMod(8, i, 0, true);
    if (!isFunc[i][8]) setMod(i, 8, 0, true);
  }
  for (let i = 0; i < 8; i++) {
    setMod(8, size - 1 - i, 0, true);
    setMod(size - 1 - i, 8, 0, true);
  }
  // Reserve version info for ver >= 7
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const vBits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setMod(a, b, bit, true);
      setMod(b, a, bit, true);
    }
  }

  // Place data bits in zig-zag
  const allBits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >>> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunc[row][c]) {
          mat[row][c] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Apply mask 0 ((r + c) % 2 === 0) and write ECC-M format bits
  const maskId = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && ((r + c) % 2 === 0)) {
        mat[r][c] ^= 1;
      }
    }
  }

  // Format info: ECC Level M = 00, mask = 000 -> data = (0b00 << 3) | maskId
  const fmtData = (0b00 << 3) | maskId;
  let fmtRem = fmtData;
  for (let i = 0; i < 10; i++) fmtRem = (fmtRem << 1) ^ ((fmtRem >>> 9) * 0x537);
  const fmtBits = ((fmtData << 10) | fmtRem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) mat[8][i] = (fmtBits >>> (14 - i)) & 1;
  mat[8][7] = (fmtBits >>> 8) & 1;
  mat[8][8] = (fmtBits >>> 7) & 1;
  mat[7][8] = (fmtBits >>> 6) & 1;
  for (let i = 9; i < 15; i++) mat[14 - i][8] = (fmtBits >>> (14 - i)) & 1;

  for (let i = 0; i < 8; i++) mat[8][size - 1 - i] = (fmtBits >>> i) & 1;
  for (let i = 8; i < 15; i++) mat[size - 15 + i][8] = (fmtBits >>> i) & 1;

  return mat;
}

  let currentQrUrl = '';
  let currentQrTitle = '';

  function openQrModal(url, title = 'QRコードで共有') {
    currentQrUrl = url;
    currentQrTitle = title;
    $('qr-modal-title').textContent = title;
    $('qr-url-text').textContent = url;

    const canvas = $('qr-canvas');
    const ctx = canvas.getContext('2d');
    try {
      const mat = generateQrMatrix(url);
      const n = mat.length;
      const quiet = 4;
      const total = n + quiet * 2;
      const pxSize = 240;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = pxSize * dpr;
      canvas.height = pxSize * dpr;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pxSize, pxSize);

      const cell = pxSize / total;
      ctx.fillStyle = '#0F172A';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (mat[r][c] === 1) {
            ctx.fillRect(
              Math.floor((c + quiet) * cell),
              Math.floor((r + quiet) * cell),
              Math.ceil(cell),
              Math.ceil(cell)
            );
          }
        }
      }
      ctx.restore();
    } catch (err) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const nativeBtn = $('btn-qr-native-share');
    nativeBtn.classList.toggle('hidden', !navigator.share);
    $('qr-modal').classList.remove('hidden');
  }

  function bindQrEvents() {
    $('btn-qr-home').addEventListener('click', () => {
      const baseUrl = `${location.origin}${location.pathname}`;
      openQrModal(baseUrl, '野球ルール図解を共有');
    });
    $('btn-close-qr').addEventListener('click', () => $('qr-modal').classList.add('hidden'));
    $('qr-modal').addEventListener('click', (e) => {
      if (e.target === $('qr-modal')) $('qr-modal').classList.add('hidden');
    });
    $('btn-qr-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(currentQrUrl);
        showToast('URLをコピーしました');
      } catch (_) {
        showToast('URLを長押しでコピーしてください');
      }
    });
    $('btn-qr-native-share').addEventListener('click', async () => {
      if (!navigator.share) return;
      try {
        await navigator.share({ title: currentQrTitle, url: currentQrUrl });
      } catch (_) {}
    });
  }


  // --- v22: Secret Mini-Games (10-tap top-left icon -> Fair/Foul & 3D Strike/Ball) ---
  function initSecretGames() {
    const triggerRow = $('brand-secret-trigger') || $('brand-secret-icon');
    const modal = $('secret-game-modal');
    const stageWrap = $('sg-stage');
    const sgCanvas = $('sg-canvas');
    if (!triggerRow || !modal || !stageWrap || !sgCanvas) return;

    const sgCtx = sgCanvas.getContext('2d');
    const stampL = $('sg-stamp-left');
    const stampR = $('sg-stamp-right');

    let tapCount = 0;
    let tapTimer = null;

    triggerRow.addEventListener('click', () => {
      tapCount += 1;
      clearTimeout(tapTimer);
      const topBarEl = document.querySelector('#list-view .top-bar');
      tapTimer = setTimeout(() => {
        tapCount = 0;
        if (topBarEl) topBarEl.classList.remove('sg-bar-glow');
      }, 2600);

      triggerRow.classList.remove('sg-nudge', 'sg-shake-strong');
      void triggerRow.offsetWidth;

      if (tapCount < 7) {
        triggerRow.classList.add('sg-nudge');
      } else if (tapCount < 10) {
        triggerRow.classList.add('sg-shake-strong');
        if (topBarEl) {
          topBarEl.classList.remove('sg-bar-glow');
          void topBarEl.offsetWidth;
          topBarEl.classList.add('sg-bar-glow');
        }
      } else {
        tapCount = 0;
        if (topBarEl) topBarEl.classList.remove('sg-bar-glow');
        openSecretModal();
      }
    });

    function openSecretModal() {
      modal.classList.remove('hidden');
      showSgView('menu');
    }

    function closeSecretModal() {
      stopSgLoop();
      modal.classList.add('hidden');
    }

    function showSgView(v) {
      ['menu', 'play', 'result'].forEach((id) => {
        $('sg-' + id).classList.toggle('hidden', id !== v);
      });
      if (v === 'menu') {
        stopSgLoop();
        updateSgBests();
      }
    }

    function getSgBest(mode) {
      return Number(localStorage.getItem('bebomane-sg-best-' + mode) || 0);
    }
    function setSgBest(mode, val) {
      if (val > getSgBest(mode)) {
        localStorage.setItem('bebomane-sg-best-' + mode, String(val));
      }
    }
    function updateSgBests() {
      $('sg-best-fair').textContent = 'BEST ' + getSgBest('FAIR');
      $('sg-best-strike').textContent = 'BEST ' + getSgBest('STRIKE');
    }

    // Fair / Foul scenarios (1st-base side; auto-mirrored 50% for 3rd-base side)
    const FAIR_SCENARIOS = [
      {
        name: '内野ファウル→フェアに戻り静止',
        answer: 'RIGHT',
        reason: '一・三塁ベースを通過する前にフェアへ戻って止まればフェア！',
        path: [{x:0.50,y:0.84},{x:0.65,y:0.74},{x:0.68,y:0.68},{x:0.63,y:0.64}],
        style: 'GROUNDER', fielder: null
      },
      {
        name: '内野ファウル→フェアに戻って捕球成功！',
        answer: 'RIGHT',
        reason: 'ファウルゾーンを転がっても、野手が触れた瞬間にフェア地域ならフェア！',
        path: [{x:0.50,y:0.84},{x:0.67,y:0.73},{x:0.65,y:0.64}],
        style: 'GROUNDER', fielder: {x:0.61, y:0.62, tx:0.65, ty:0.64, label:'一', action:'CATCH', at:0.92}
      },
      {
        name: '内野フェア→ベース手前でファウルへ',
        answer: 'LEFT',
        reason: '一・三塁ベースを通過する前にファウル地域へ出て止まればファウル！',
        path: [{x:0.50,y:0.84},{x:0.60,y:0.71},{x:0.71,y:0.67},{x:0.76,y:0.66}],
        style: 'GROUNDER', fielder: null
      },
      {
        name: 'ファウルゾーンでグラブに当たりフェアへ',
        answer: 'LEFT',
        reason: '最初に触れた位置がファウル地域なら、弾いてフェアへ転がってもファウル！',
        path: [{x:0.50,y:0.84},{x:0.73,y:0.71},{x:0.64,y:0.63}],
        style: 'GROUNDER', fielder: {x:0.76, y:0.73, tx:0.73, ty:0.71, label:'一', action:'DEFLECT', at:0.50}
      },
      {
        name: 'ファウルゾーンでフライ落球（ポロッ！）',
        answer: 'LEFT',
        reason: 'ファウル地域に落ちたフライは、落球すればファウルボール！',
        path: [{x:0.50,y:0.84},{x:0.85,y:0.63},{x:0.89,y:0.67}],
        style: 'FLY_DROP', fielder: {x:0.80, y:0.60, tx:0.85, ty:0.63, label:'一', action:'DROP', at:0.65}
      },
      {
        name: 'フェアゾーンでフライ落球→ファウルへ転がる',
        answer: 'RIGHT',
        reason: '一・三塁より手前でも、野手が触れた瞬間にフェア地域ならフェア（落球エラー等）！',
        path: [{x:0.50,y:0.84},{x:0.68,y:0.56},{x:0.78,y:0.57}],
        style: 'FLY_DROP', fielder: {x:0.64, y:0.54, tx:0.68, ty:0.56, label:'二', action:'DROP', at:0.65}
      },
      {
        name: '一・三塁ベースに当たってファウルへ',
        answer: 'RIGHT',
        reason: '一塁・三塁ベースはフェア地域！当たってファウルへ跳ねてもフェア！',
        path: [{x:0.50,y:0.84},{x:0.76,y:0.58},{x:0.86,y:0.54}],
        style: 'GROUNDER', fielder: null
      },
      {
        name: '外野フェアに落ちてファウルへ転がる',
        answer: 'RIGHT',
        reason: '外野は「最初に落ちた場所」で判定！フェアに落ちればフェア！',
        path: [{x:0.50,y:0.84},{x:0.83,y:0.46},{x:0.92,y:0.44}],
        style: 'FLY_BOUNCE', fielder: null
      },
      {
        name: '白線（ライン）の真上に落ちる',
        answer: 'RIGHT',
        reason: '白線の上はすべてフェア地域！ライン上ならフェア！',
        path: [{x:0.50,y:0.84},{x:0.84,y:0.50}],
        style: 'FLY', fielder: null
      },
      {
        name: '外野ファウルに落ちてフェアへ跳ねる',
        answer: 'LEFT',
        reason: '外野で最初に落ちた場所がファウル地域なら、フェアへ跳ねてもファウル！',
        path: [{x:0.50,y:0.84},{x:0.90,y:0.48},{x:0.82,y:0.44}],
        style: 'FLY_BOUNCE', fielder: null
      },
      {
        name: '内野ゴロをフェア地域でナイスキャッチ！',
        answer: 'RIGHT',
        reason: 'フェア地域内で野手が捕球した素直なフェア打球！',
        path: [{x:0.50,y:0.84},{x:0.65,y:0.52}],
        style: 'GROUNDER', fielder: {x:0.60, y:0.50, tx:0.65, ty:0.52, label:'二', action:'CATCH', at:0.92}
      },
      {
        name: '内野ファウルゾーンでゴロ捕球',
        answer: 'LEFT',
        reason: 'ファウル地域で触ればファウル！',
        path: [{x:0.50,y:0.84},{x:0.75,y:0.72}],
        style: 'GROUNDER', fielder: {x:0.72, y:0.66, tx:0.75, ty:0.72, label:'一', action:'CATCH', at:0.92}
      },
      {
        name: 'ベース上をフェア通過→奥でファウルへ',
        answer: 'RIGHT',
        reason: 'ベースの上をフェアで通過したゴロは、奥でファウルへ切れてもフェア！',
        path: [{x:0.50,y:0.84},{x:0.75,y:0.58},{x:0.85,y:0.49},{x:0.92,y:0.48}],
        style: 'GROUNDER', fielder: null
      }
    ];

    // 3D Strike / Ball scenarios (including catcher-shadowed out-low blindspot!)
    const STRIKE_SCENARIOS = [
      {
        name: '捕手の陰！逆サイドのアウトローぎりぎり',
        answer: 'UP', pitch: '見えづらい外角低め', catcherShadow: true,
        reason: '打者の逆側（アウトロー）は捕手の肩の陰で死角になりがち！でもゾーン角にかすりストライク！',
        p0: {x: 0.92, y: 0.14, z: -1.3}, pCross: {x: 0.98, y: 0.04, z: 0.38}, pMitt: {x: 0.98, y: 0.02, z: 1.38},
        crossLabel: '捕手の陰でアウトローが見えづらい…！'
      },
      {
        name: '捕手の陰で死角！外角低めボール半個外れ',
        answer: 'LEFT', pitch: '死角のアウトロー外れ', catcherShadow: true,
        reason: '捕手の頭と肩で隠れて見えますが、よく見るとベースの外へ半個外れてボール！',
        p0: {x: 1.32, y: 0.08, z: -1.3}, pCross: {x: 1.38, y: -0.04, z: 0.42}, pMitt: {x: 1.15, y: 0.02, z: 1.38},
        crossLabel: '捕手の陰でアウトローが見えづらい…！'
      },
      {
        name: '捕手の陰＋フレーミング罠（外角低め）',
        answer: 'LEFT', pitch: '死角×フレーミング罠', catcherShadow: true, framing: true,
        reason: 'ベース通過時は枠の外（外角低め）！捕球後にミットを内へ動かしてもボール！',
        p0: {x: 1.46, y: -0.14, z: -1.3}, pCross: {x: 1.48, y: -0.16, z: 0.45}, pCatch: {x: 1.48, y: -0.16, z: 1.32}, pMitt: {x: 0.86, y: 0.06, z: 1.42},
        crossLabel: '捕手の陰×フレーミング…通過位置は？'
      },
      {
        name: '上から捕手寄り後端ギリギリかすめ（ドロップ）',
        answer: 'UP', pitch: 'ドロップカーブ',
        reason: '手前は高めでも、ホーム後端（捕手寄り）でゾーン上端をギリギリ通過すればストライク！',
        p0: {x: 0.0, y: 1.55, z: -1.3}, pCross: {x: 0.0, y: 0.96, z: 0.92}, pMitt: {x: 0.0, y: 0.78, z: 1.38},
        crossLabel: '捕手寄り後端をかすめ！'
      },
      {
        name: '捕手寄り後端をわずかに外れて落ちるカーブ',
        answer: 'LEFT', pitch: 'カーブ（後端外れ）',
        reason: '上から落ちても、ホーム後端を通り過ぎてから下がったので立体ゾーンを通過せずボール！',
        p0: {x: 0.05, y: 1.75, z: -1.3}, pCross: {x: 0.05, y: 1.30, z: 0.95}, pMitt: {x: 0.05, y: 0.96, z: 1.42},
        crossLabel: '後端の上を通過（ボール）'
      },
      {
        name: '手前（投手側）ギリギリ通過→低めへ落ちるフォーク',
        answer: 'UP', pitch: '鋭いフォーク',
        reason: 'ホーム手前（投手側）の前端でゾーン下端を通過していれば、捕球が低くてもストライク！',
        p0: {x: 0.0, y: 0.42, z: -1.3}, pCross: {x: 0.0, y: 0.04, z: 0.08}, pMitt: {x: 0.0, y: -0.28, z: 1.38},
        crossLabel: '手前端を通過！'
      },
      {
        name: 'ホーム手前で落ちすぎるフォーク',
        answer: 'LEFT', pitch: '落ちすぎフォーク',
        reason: 'ホームベース前端に届く前に膝下へ落ちてしまったためボール！',
        p0: {x: -0.05, y: 0.28, z: -1.3}, pCross: {x: -0.05, y: -0.28, z: 0.04}, pMitt: {x: -0.05, y: -0.45, z: 1.38},
        crossLabel: '手前で膝下へ落下'
      },
      {
        name: '外角から捕手側の斜め辺をかすめるバックドア',
        answer: 'UP', pitch: 'バックドア',
        reason: '外角のボールゾーンから曲がり、ホーム後方の斜め辺をかすめてストライク！',
        p0: {x: 1.65, y: 0.48, z: -1.3}, pCross: {x: 0.62, y: 0.46, z: 0.72}, pMitt: {x: 0.45, y: 0.44, z: 1.38},
        crossLabel: '捕手寄り斜め辺を通過！'
      },
      {
        name: '内角から手前角へ食い込むフロントドア',
        answer: 'UP', pitch: 'フロントドア',
        reason: '内角外れから曲がってホーム手前の角をかすめ、ストライク！',
        p0: {x: -1.55, y: 0.50, z: -1.3}, pCross: {x: -0.96, y: 0.48, z: 0.28}, pMitt: {x: -0.78, y: 0.46, z: 1.38},
        crossLabel: '手前内角をかすめ！'
      },
      {
        name: 'ど真ん中ストレート',
        answer: 'UP', pitch: 'ストレート',
        reason: '立体ストライクゾーンのど真ん中を通過！文句なしのストライク！',
        p0: {x: 0.0, y: 0.54, z: -1.3}, pCross: {x: 0.0, y: 0.50, z: 0.50}, pMitt: {x: 0.0, y: 0.48, z: 1.38}
      },
      {
        name: '外角低めギリギリかすり',
        answer: 'UP', pitch: '外角低め直球',
        reason: 'ボールの端がゾーン外角低めに少しでもかかればストライク！',
        p0: {x: 0.98, y: 0.14, z: -1.3}, pCross: {x: 1.02, y: 0.02, z: 0.35}, pMitt: {x: 1.02, y: 0.0, z: 1.38}
      },
      {
        name: '内角高めギリギリかすり',
        answer: 'UP', pitch: '内角高め直球',
        reason: '内角高めの角にボールの端がかかってストライク！',
        p0: {x: -0.98, y: 0.98, z: -1.3}, pCross: {x: -1.01, y: 0.96, z: 0.35}, pMitt: {x: -1.01, y: 0.94, z: 1.38}
      },
      {
        name: '外角ボール1個分外れ',
        answer: 'LEFT', pitch: '外角直球',
        reason: 'ホームベースの外へボール1個分外れてボール！',
        p0: {x: 1.38, y: 0.52, z: -1.3}, pCross: {x: 1.42, y: 0.50, z: 0.45}, pMitt: {x: 1.42, y: 0.48, z: 1.38}
      },
      {
        name: '高めのつり球（胸より上）',
        answer: 'LEFT', pitch: '高めつり球',
        reason: 'ゾーンの上限より高く抜けてボール！',
        p0: {x: 0.0, y: 1.34, z: -1.3}, pCross: {x: 0.0, y: 1.32, z: 0.45}, pMitt: {x: 0.0, y: 1.30, z: 1.38}
      },
      {
        name: '外へ逃げるスライダー',
        answer: 'LEFT', pitch: 'スライダー',
        reason: '真ん中付近から曲がりすぎてベース通過時は外角へ外れてボール！',
        p0: {x: 0.65, y: 0.48, z: -1.3}, pCross: {x: 1.52, y: 0.40, z: 0.45}, pMitt: {x: 1.82, y: 0.35, z: 1.38}
      },
      {
        name: '少年野球あるある！ふんわり山なり手前低めギリギリ',
        answer: 'UP', pitch: '山なり（手前低め）', lobArc: 0.72,
        reason: '上から大きく山なりに落ちてきて、ホーム前端（投手寄り）の低めギリギリを通過！捕球が低くても立体ゾーンを通っておりストライク！',
        p0: {x: 0.0, y: 0.68, z: -1.3}, pCross: {x: 0.0, y: 0.05, z: 0.06}, pMitt: {x: 0.0, y: -0.35, z: 1.38},
        crossLabel: '手前（前端）の低めギリギリ通過！'
      },
      {
        name: '少年野球あるある！ふんわり山なり奥高めギリギリ',
        answer: 'UP', pitch: '山なり（奥高め）', lobArc: 0.74,
        reason: '手前では高く見えても、ふんわり落ちて捕手寄り後端（奥）の高めギリギリに入ればストライク！',
        p0: {x: 0.0, y: 0.92, z: -1.3}, pCross: {x: 0.0, y: 0.94, z: 0.92}, pMitt: {x: 0.0, y: 0.56, z: 1.38},
        crossLabel: '奥（捕手寄り後端）の高めギリギリ！'
      },
      {
        name: 'ふんわり山なり・奥高めでわずかに上を通過',
        answer: 'LEFT', pitch: '山なり（奥高め外れ）', lobArc: 0.74,
        reason: '捕手は胸の高さで捕りますが、ホーム後端（奥）を通った時点ではまだゾーン上限より上！ボール！',
        p0: {x: 0.0, y: 1.12, z: -1.3}, pCross: {x: 0.0, y: 1.30, z: 0.94}, pMitt: {x: 0.0, y: 0.92, z: 1.38},
        crossLabel: '後端の上を通過してボール！'
      },
      {
        name: 'ふんわり山なり・手前で落ちすぎ',
        answer: 'LEFT', pitch: '山なり（手前落ちすぎ）', lobArc: 0.66,
        reason: 'ホームベース前端に届く前に膝下へ落ちてしまい、立体ゾーンにかからずボール！',
        p0: {x: 0.0, y: 0.48, z: -1.3}, pCross: {x: 0.0, y: -0.28, z: 0.04}, pMitt: {x: 0.0, y: -0.45, z: 1.38},
        crossLabel: '手前で膝下へ落ちてボール！'
      },
      {
        name: '捕手のフレーミング罠（低めボール）',
        answer: 'LEFT', pitch: 'フレーミング罠', framing: true,
        reason: 'ベース通過時は膝下（枠の外）！捕ってからミットを上げてもボール！',
        p0: {x: -0.05, y: -0.22, z: -1.3}, pCross: {x: -0.05, y: -0.28, z: 0.45}, pCatch: {x: -0.05, y: -0.30, z: 1.32}, pMitt: {x: -0.05, y: 0.16, z: 1.42},
        crossLabel: '通過は膝下の枠外！'
      }
    ];

    let sgMode = 'FAIR';
    let sgTime = 15.0;
    let sgScore = 0;
    let sgTried = 0;
    let sgCombo = 0;
    let sgMaxCombo = 0;
    let sgMisses = [];
    let sgQ = null;
    let sgQStart = 0;
    let sgLastTick = 0;
    let sgRunning = false;
    let sgRaf = null;
    let sgLocked = false;

    function stopSgLoop() {
      sgRunning = false;
      if (sgRaf) cancelAnimationFrame(sgRaf);
      sgRaf = null;
    }

    function startSg(mode) {
      sgMode = mode;
      sgTime = 15.0;
      sgScore = 0;
      sgTried = 0;
      sgCombo = 0;
      sgMaxCombo = 0;
      sgMisses = [];
      sgLocked = false;
      sgRunning = true;

      const isFair = mode === 'FAIR';
      if (isFair) {
        stampL.className = 'sg-stamp sg-stamp-left';
        stampR.className = 'sg-stamp sg-stamp-right';
        stampL.textContent = 'FOUL!';
        stampR.textContent = 'FAIR!';
        $('sg-hint-left').textContent = '⬅ 左スワイプ：ファウル';
        $('sg-hint-right').textContent = 'フェア：右スワイプ ➡';
        $('sg-btn-left').textContent = '⬅ ファウル';
        $('sg-btn-right').textContent = 'フェア ➡';
        $('sg-btn-left').className = 'sg-judge-btn sg-btn-left';
        $('sg-btn-right').className = 'sg-judge-btn sg-btn-right';
      } else {
        stampL.className = 'sg-stamp sg-stamp-left';
        stampR.className = 'sg-stamp sg-stamp-top';
        stampL.textContent = 'BALL!';
        stampR.textContent = 'STRIKE!';
        $('sg-hint-left').textContent = '⬅ 左スワイプ：ボール';
        $('sg-hint-right').textContent = 'ストライク：上スワイプ ⬆';
        $('sg-btn-left').textContent = '⬅ ボール';
        $('sg-btn-right').textContent = '⬆ ストライク';
        $('sg-btn-left').className = 'sg-judge-btn sg-btn-left';
        $('sg-btn-right').className = 'sg-judge-btn sg-btn-right';
      }

      showSgView('play');
      nextSgQ();
      sgLastTick = performance.now();
      sgRaf = requestAnimationFrame(sgLoop);
    }

    function nextSgQ() {
      if (sgMode === 'FAIR') {
        const base = FAIR_SCENARIOS[Math.floor(Math.random() * FAIR_SCENARIOS.length)];
        const mirror = Math.random() < 0.5;
        const mx = (x) => (mirror ? 1 - x : x);
        sgQ = {
          ...base,
          path: base.path.map((p) => ({ x: mx(p.x), y: p.y })),
          fielder: base.fielder ? {
            ...base.fielder,
            x: mx(base.fielder.x),
            tx: mx(base.fielder.tx !== undefined ? base.fielder.tx : base.fielder.x),
            ty: base.fielder.ty !== undefined ? base.fielder.ty : base.fielder.y,
            label: mirror && base.fielder.label === '一' ? '三' : (mirror && base.fielder.label === '二' ? '遊' : base.fielder.label)
          } : null
        };
      } else {
        const base = STRIKE_SCENARIOS[Math.floor(Math.random() * STRIKE_SCENARIOS.length)];
        const mirror = Math.random() < 0.5;
        const mx = (x) => (mirror ? -x : x);
        const batSide = mirror ? 'L' : 'R';
        const rawCatch = base.pCatch || { x: base.pCross.x, y: base.pCross.y, z: 1.32 };
        sgQ = {
          ...base,
          batterSide: batSide,
          p0: { x: mx(base.p0.x), y: base.p0.y, z: base.p0.z },
          pCross: { x: mx(base.pCross.x), y: base.pCross.y, z: base.pCross.z },
          pCatch: { x: mx(rawCatch.x), y: rawCatch.y, z: rawCatch.z },
          pMitt: { x: mx(base.pMitt.x), y: base.pMitt.y, z: base.pMitt.z }
        };
      }
      sgQStart = performance.now();
    }

    function updateSgHud() {
      const tEl = $('sg-hud-time');
      tEl.textContent = Math.max(0, sgTime).toFixed(1) + 's';
      tEl.classList.toggle('timer-low', sgTime <= 3.5);
      $('sg-hud-score').textContent = sgScore;
      $('sg-hud-combo').textContent = sgCombo;
    }

    function submitSgAnswer(dir) {
      if (!sgRunning || sgLocked || !sgQ) return;
      sgLocked = true;
      sgTried += 1;
      const ok = dir === sgQ.answer;
      const fb = $('sg-flash');
      const mark = $('sg-flash-mark');
      const sub = $('sg-flash-sub');

      if (ok) {
        sgScore += 1;
        sgCombo += 1;
        if (sgCombo > sgMaxCombo) sgMaxCombo = sgCombo;
        mark.textContent = '⭕ ナイスジャッジ！';
        sub.textContent = sgQ.name;
        fb.className = 'sg-flash ok';
        if (sgCombo > 0 && sgCombo % 3 === 0) {
          sgTime += 1.0;
          const pop = $('sg-bonus-pop');
          pop.classList.remove('show');
          void pop.offsetWidth;
          pop.classList.add('show');
        }
      } else {
        sgCombo = 0;
        sgMisses.push({ name: sgQ.name, reason: sgQ.reason });
        mark.textContent = '❌ 惜しい！';
        sub.textContent = sgQ.reason;
        fb.className = 'sg-flash ng';
      }

      updateSgHud();
      setTimeout(() => {
        fb.className = 'sg-flash';
        if (sgRunning) {
          nextSgQ();
          sgLocked = false;
        }
      }, ok ? 260 : 560);
    }

    function getSgRank(score, tried, missCount) {
      if (score === 0) {
        return {
          title: '判定なし（タイムアップ）',
          msg: '左右スワイプ（または下のボタン）で、まずは1問目からパッと判定してみよう！',
          tone: 'neutral'
        };
      }
      const noMissNote = (tried > 0 && missCount === 0) ? '（✨ノーミス達成！）' : '';
      if (score <= 4) {
        return {
          title: '🐣 見習い審判' + noMissNote,
          msg: 'ナイススタート！打球がどこで止まったか・どこを通ったかを見てスピードアップしよう！',
          tone: 'ok'
        };
      }
      if (score <= 9) {
        return {
          title: '⚾ 学童審判デビュー' + noMissNote,
          msg: 'いい反応！ひっかけ打球や変化球も少しずつ見極められてきています！',
          tone: 'ok'
        };
      }
      if (score <= 14) {
        return {
          title: '🧢 ベテラン審判' + noMissNote,
          msg: 'かなりの眼力！3連続コンボの＋1秒ボーナスをつなげればさらに記録が伸びます！',
          tone: 'ok'
        };
      }
      if (score <= 19) {
        return {
          title: '🏅 大会チーフ審判' + noMissNote,
          msg: 'すごい動体視力と判断力！チームの頼れる名審判レベルです！',
          tone: 'ok'
        };
      }
      return {
        title: '👑 伝説のメジャー級審判' + noMissNote,
        msg: '圧巻のスピードと正確さ！もう審判講習会の講師レベルです！',
        tone: 'ok'
      };
    }

    function finishSg() {
      stopSgLoop();
      setSgBest(sgMode, sgScore);
      const acc = sgTried > 0 ? Math.round((sgScore / sgTried) * 100) : 0;
      const rank = getSgRank(sgScore, sgTried, sgMisses.length);
      $('sg-res-name').textContent = sgMode === 'FAIR' ? '🏟️ フェア / ファウル 結果' : '🎯 3D ストライク / ボール 結果';
      $('sg-res-score').textContent = `${sgScore} 問正解！`;
      $('sg-res-meta').textContent = `最大コンボ ${sgMaxCombo} ／ 正答率 ${acc}% ／ BEST ${getSgBest(sgMode)}`;
      const list = $('sg-miss-list');
      const rankCard = `<div class="sg-miss-item${rank.tone === 'ok' ? ' perfect' : ''}"><strong>ランク：${escapeHtml(rank.title)}</strong><span>${escapeHtml(rank.msg)}</span></div>`;
      const missCards = sgMisses.map((m) => `<div class="sg-miss-item"><strong>❌ ${escapeHtml(m.name)}</strong><span>${escapeHtml(m.reason)}</span></div>`).join('');
      list.innerHTML = rankCard + missCards;
      showSgView('result');
    }

    function sgLoop(now) {
      if (!sgRunning) return;
      const dt = (now - sgLastTick) / 1000;
      sgLastTick = now;
      if (!sgLocked) {
        sgTime -= dt;
        if (sgTime <= 0) {
          sgTime = 0;
          updateSgHud();
          finishSg();
          return;
        }
      }
      updateSgHud();
      drawSgCanvas(now);
      sgRaf = requestAnimationFrame(sgLoop);
    }

    function drawSgCanvas(now) {
      const rect = sgCanvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (sgCanvas.width !== w || sgCanvas.height !== h) {
        sgCanvas.width = w;
        sgCanvas.height = h;
      }
      const scale = w / 360;
      // Clamp elapsed >= 0 (rAF timestamp can be slightly before performance.now() on mobile)
      // Gently loop every 1.6s if player is still deciding so they never miss the motion
      const elapsed = Math.max(0, now - sgQStart);
      const cycle = elapsed % 1600;
      const t = Math.max(0, Math.min(1, cycle / 760));

      sgCtx.save();
      sgCtx.clearRect(0, 0, w, h);
      if (sgMode === 'FAIR') drawSgFair(w, h, scale, t);
      else drawSgStrike3D(w, h, scale, t);
      sgCtx.restore();
    }

    function drawSgFair(w, h, scale, t) {
      const toPx = (p) => ({ x: p.x * w, y: p.y * h });
      drawBaseballField(sgCtx, w, h, scale, toPx, false, 'NONE', false);
      if (!sgQ) return;

      if (sgQ.fielder) {
        const f = sgQ.fielder;
        const moveT = Math.min(1, t / (f.at || 0.9));
        const fx = lerp(f.x, f.tx, moveT) * w;
        const fy = lerp(f.y, f.ty, moveT) * h;
        sgCtx.save();
        sgCtx.beginPath(); sgCtx.arc(fx, fy, 11.5 * scale, 0, Math.PI * 2);
        sgCtx.fillStyle = COLORS.fielderBlue; sgCtx.fill();
        sgCtx.strokeStyle = '#FFFFFF'; sgCtx.lineWidth = 2 * scale; sgCtx.stroke();
        sgCtx.fillStyle = '#FFFFFF'; sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
        sgCtx.textAlign = 'center'; sgCtx.textBaseline = 'middle';
        sgCtx.fillText(f.label, fx, fy);

        // Action effect on catch / drop / deflect
        if (t >= (f.at || 0.9)) {
          const dt = Math.min(1, (t - (f.at || 0.9)) / 0.25);
          if (f.action === 'CATCH') {
            sgCtx.strokeStyle = `rgba(74, 222, 128, ${1 - dt * 0.35})`;
            sgCtx.lineWidth = 2.6 * scale;
            sgCtx.beginPath();
            sgCtx.arc(fx, fy, (13 + dt * 9) * scale, 0, Math.PI * 2);
            sgCtx.stroke();
            sgCtx.fillStyle = '#86EFAC';
            sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
            sgCtx.fillText('捕球！', fx, fy - 18 * scale);
          } else if (f.action === 'DROP') {
            sgCtx.strokeStyle = '#EF4444';
            sgCtx.lineWidth = 2.4 * scale;
            sgCtx.beginPath();
            sgCtx.arc(fx, fy, (13 + dt * 7) * scale, 0, Math.PI * 2);
            sgCtx.stroke();
            sgCtx.fillStyle = '#FDE047';
            sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
            sgCtx.fillText('ポロッ！落球', fx, fy - 18 * scale);
          } else if (f.action === 'DEFLECT') {
            sgCtx.strokeStyle = '#FACC15';
            sgCtx.lineWidth = 2.4 * scale;
            sgCtx.beginPath();
            sgCtx.arc(fx, fy, (12 + dt * 7) * scale, 0, Math.PI * 2);
            sgCtx.stroke();
            sgCtx.fillStyle = '#FCA5A5';
            sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
            sgCtx.fillText('グラブ接触！', fx, fy - 18 * scale);
          }
        }
        sgCtx.restore();
      }

      const pts = sgQ.path.map((p) => ({ x: p.x * w, y: p.y * h }));
      sgCtx.save();
      sgCtx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
      sgCtx.lineWidth = 2.6 * scale;
      sgCtx.setLineDash(sgQ.style === 'FLY' || sgQ.style === 'FLY_BOUNCE' || sgQ.style === 'FLY_DROP' ? [5 * scale, 4 * scale] : []);
      sgCtx.beginPath();
      sgCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) sgCtx.lineTo(pts[i].x, pts[i].y);
      sgCtx.stroke();
      sgCtx.restore();

      const isFlyFirst = sgQ.style === 'FLY' || sgQ.style === 'FLY_BOUNCE' || sgQ.style === 'FLY_DROP';
      // Type badge top-left so player immediately knows Fly vs Grounder
      sgCtx.save();
      sgCtx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      roundRect(sgCtx, 10 * scale, 10 * scale, 78 * scale, 24 * scale, 6 * scale, true, false);
      sgCtx.fillStyle = isFlyFirst ? '#BAE6FD' : '#FDE047';
      sgCtx.font = `bold ${10 * scale}px sans-serif`;
      sgCtx.textAlign = 'center';
      sgCtx.textBaseline = 'middle';
      sgCtx.fillText(isFlyFirst ? '🦅 フライ' : '💨 ゴロ', 49 * scale, 22 * scale);
      sgCtx.restore();

      const segs = Math.max(1, pts.length - 1);
      const scaled = Math.max(0, Math.min(segs - 0.0001, t * segs));
      const si = Math.max(0, Math.min(segs - 1, Math.floor(scaled)));
      const lt = Math.max(0, Math.min(1, scaled - si));
      const gx = pts[si].x + (pts[si + 1].x - pts[si].x) * lt;
      const gy = pts[si].y + (pts[si + 1].y - pts[si].y) * lt;
      const isInAir = sgQ.style === 'FLY' || ((sgQ.style === 'FLY_BOUNCE' || sgQ.style === 'FLY_DROP') && si === 0);
      const lift = isInAir ? Math.sin(lt * Math.PI) * 46 * scale : 0;
      const by = gy - lift;

      // Ground shadow (separates clearly from ball during fly balls!)
      sgCtx.save();
      sgCtx.fillStyle = isInAir ? 'rgba(15, 23, 42, 0.45)' : 'rgba(15, 23, 42, 0.35)';
      sgCtx.beginPath();
      sgCtx.ellipse(gx, gy + 3 * scale, (isInAir ? 6.5 : 7.5) * scale, (isInAir ? 3.2 : 4) * scale, 0, 0, Math.PI * 2);
      sgCtx.fill();
      if (isInAir && lift > 6 * scale) {
        sgCtx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        sgCtx.lineWidth = 1.2 * scale;
        sgCtx.setLineDash([2.5 * scale, 2.5 * scale]);
        sgCtx.beginPath();
        sgCtx.moveTo(gx, gy);
        sgCtx.lineTo(gx, by);
        sgCtx.stroke();
      }
      sgCtx.restore();

      if (sgQ.style === 'FLY_BOUNCE' && t >= 0.5) {
        sgCtx.save();
        sgCtx.strokeStyle = '#FACC15'; sgCtx.lineWidth = 2 * scale;
        sgCtx.beginPath(); sgCtx.arc(pts[1].x, pts[1].y, 9 * scale, 0, Math.PI * 2); sgCtx.stroke();
        sgCtx.restore();
      }
      if (sgQ.fielder && sgQ.fielder.deflectAt && t >= sgQ.fielder.deflectAt) {
        sgCtx.save();
        sgCtx.fillStyle = '#FCA5A5'; sgCtx.font = `bold ${10 * scale}px sans-serif`;
        sgCtx.textAlign = 'center';
        sgCtx.fillText('グラブ接触！', pts[1].x, pts[1].y - 16 * scale);
        sgCtx.restore();
      }
      if (sgQ.fielder && sgQ.fielder.drop && t >= 0.9) {
        sgCtx.save();
        sgCtx.fillStyle = '#FDE047'; sgCtx.font = `bold ${10 * scale}px sans-serif`;
        sgCtx.textAlign = 'center';
        sgCtx.fillText('落球！', pts[1].x, pts[1].y - 16 * scale);
        sgCtx.restore();
      }

      // Use shared stitched 2-seam baseball (larger at peak height!)
      const flyScale = isInAir ? 1 + Math.sin(lt * Math.PI) * 0.32 : 1;
      drawBaseballIcon(sgCtx, gx, by, 8.2 * scale * flyScale);
    }

    function drawSgStrike3D(w, h, scale, t) {
      // Stadium night sky + dirt ground
      const bgGrad = sgCtx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#0b1324');
      bgGrad.addColorStop(0.73, '#1e293b');
      bgGrad.addColorStop(0.73, '#8d5b34');
      bgGrad.addColorStop(1, '#5c381c');
      sgCtx.fillStyle = bgGrad;
      sgCtx.fillRect(0, 0, w, h);

      // Slot-position 3D projection: camera angle flips with batter box (R=left slot, L=right slot)
      const isRightBat = !sgQ || sgQ.batterSide === 'R';
      const slotSign = isRightBat ? 1 : -1;
      const outSign = isRightBat ? 1 : -1;
      const proj = (x, y, z) => {
        const depth = 3.2 - z * 0.65;
        const f = (165 * scale) / depth;
        const camX = x + (z - 0.4) * 0.30 * slotSign;
        const camY = y - 0.42 - (z - 0.4) * 0.14;
        return {
          x: w * (isRightBat ? 0.48 : 0.52) + camX * f,
          y: h * 0.56 - camY * f,
          rScale: (1.0 / depth) * 3.1
        };
      };

      // Batter silhouette + batter box label
      if (sgQ) {
        const bx = isRightBat ? w * 0.14 : w * 0.86;
        sgCtx.save();
        sgCtx.fillStyle = 'rgba(148, 163, 184, 0.24)';
        sgCtx.beginPath(); sgCtx.arc(bx, h * 0.26, 14 * scale, 0, Math.PI * 2); sgCtx.fill();
        roundRect(sgCtx, bx - 15 * scale, h * 0.32, 30 * scale, h * 0.43, 9 * scale, true, false);
        sgCtx.fillStyle = 'rgba(203, 213, 225, 0.68)';
        sgCtx.font = `bold ${8.5 * scale}px sans-serif`;
        sgCtx.textAlign = 'center';
        sgCtx.fillText(isRightBat ? '右打者' : '左打者', bx, h * 0.81);
        sgCtx.restore();
      }

      // Pentagon vertices (x, z)
      const pent = [
        { x: -1.0, z: 0.0 },   // Front-left (pitcher side)
        { x:  1.0, z: 0.0 },   // Front-right
        { x:  1.0, z: 0.55 },  // Side-right
        { x:  0.0, z: 1.0 },   // Rear apex (catcher side)
        { x: -1.0, z: 0.55 }   // Side-left
      ];

      // 3D Home Plate on ground (y = -0.45)
      const platePts = pent.map((v) => proj(v.x, -0.45, v.z));
      sgCtx.save();
      sgCtx.fillStyle = '#FFFFFF';
      sgCtx.strokeStyle = '#334155';
      sgCtx.lineWidth = 1.5 * scale;
      sgCtx.beginPath();
      platePts.forEach((p, idx) => (idx === 0 ? sgCtx.moveTo(p.x, p.y) : sgCtx.lineTo(p.x, p.y)));
      sgCtx.closePath();
      sgCtx.fill(); sgCtx.stroke();
      sgCtx.restore();

      // 3D Pentagonal Strike Zone Prism (y = 0 to y = 1)
      const botPts = pent.map((v) => proj(v.x, 0.0, v.z));
      const topPts = pent.map((v) => proj(v.x, 1.0, v.z));

      sgCtx.save();
      // Semi-transparent side faces (back faces first)
      const faces = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]];
      faces.forEach(([a, b], idx) => {
        sgCtx.fillStyle = idx === 0 ? 'rgba(74, 222, 128, 0.10)' : 'rgba(34, 197, 94, 0.13)';
        sgCtx.beginPath();
        sgCtx.moveTo(botPts[a].x, botPts[a].y);
        sgCtx.lineTo(botPts[b].x, botPts[b].y);
        sgCtx.lineTo(topPts[b].x, topPts[b].y);
        sgCtx.lineTo(topPts[a].x, topPts[a].y);
        sgCtx.closePath();
        sgCtx.fill();
      });

      // Top & bottom pentagon outlines
      sgCtx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
      sgCtx.lineWidth = 1.8 * scale;
      [botPts, topPts].forEach((ring) => {
        sgCtx.beginPath();
        ring.forEach((p, idx) => (idx === 0 ? sgCtx.moveTo(p.x, p.y) : sgCtx.lineTo(p.x, p.y)));
        sgCtx.closePath();
        sgCtx.stroke();
      });

      // Vertical edges (highlight catcher-side rear apex edge #3!)
      for (let i = 0; i < 5; i++) {
        sgCtx.strokeStyle = i === 3 ? '#FACC15' : 'rgba(74, 222, 128, 0.72)';
        sgCtx.lineWidth = (i === 3 ? 2.4 : 1.5) * scale;
        sgCtx.beginPath();
        sgCtx.moveTo(botPts[i].x, botPts[i].y);
        sgCtx.lineTo(topPts[i].x, topPts[i].y);
        sgCtx.stroke();
      }
      // Label catcher-side rear apex
      sgCtx.fillStyle = '#FDE047';
      sgCtx.font = `bold ${8.5 * scale}px sans-serif`;
      sgCtx.textAlign = 'center';
      sgCtx.fillText('捕手側後端', platePts[3].x + 12 * scale * slotSign, platePts[3].y + 13 * scale);
      sgCtx.restore();

      if (!sgQ) return;

      // Pitch type badge top-left
      sgCtx.save();
      sgCtx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      sgCtx.font = `bold ${9.2 * scale}px sans-serif`;
      const pitchTxt = '球種：' + sgQ.pitch;
      const badgeW = Math.max(122 * scale, sgCtx.measureText(pitchTxt).width + 16 * scale);
      roundRect(sgCtx, 10 * scale, 10 * scale, badgeW, 24 * scale, 6 * scale, true, false);
      sgCtx.fillStyle = '#FDE047';
      sgCtx.textAlign = 'left'; sgCtx.textBaseline = 'middle';
      sgCtx.fillText(pitchTxt, 16 * scale, 22 * scale);
      sgCtx.restore();

      // Mini Side-View Inset top-right (shows height y vs depth z: pitcher front -> catcher rear!)
      const sx = w - 108 * scale, sy = 10 * scale, sw = 98 * scale, sh = 66 * scale;
      sgCtx.save();
      sgCtx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      roundRect(sgCtx, sx, sy, sw, sh, 7 * scale, true, false);
      sgCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      sgCtx.lineWidth = 1 * scale;
      roundRect(sgCtx, sx, sy, sw, sh, 7 * scale, false, true);

      // Map (z in [-0.7, 1.4], y in [-0.45, 1.80]) into inset (supports high lobArc)
      const sideYMax = sgQ.lobArc ? 1.82 : 1.50;
      const toSide = (z, y) => ({
        x: sx + 10 * scale + ((z + 0.7) / 2.1) * (sw - 20 * scale),
        y: sy + sh - 12 * scale - ((y + 0.45) / (sideYMax + 0.45)) * (sh - 22 * scale)
      });
      // Side-view strike zone rectangle (z: 0..1, y: 0..1)
      const szTL = toSide(0, 1), szBR = toSide(1, 0);
      sgCtx.fillStyle = 'rgba(34, 197, 94, 0.22)';
      sgCtx.fillRect(szTL.x, szTL.y, szBR.x - szTL.x, szBR.y - szTL.y);
      sgCtx.strokeStyle = '#4ADE80'; sgCtx.lineWidth = 1.4 * scale;
      sgCtx.strokeRect(szTL.x, szTL.y, szBR.x - szTL.x, szBR.y - szTL.y);
      // Rear edge highlight in side view
      sgCtx.strokeStyle = '#FACC15'; sgCtx.lineWidth = 1.8 * scale;
      sgCtx.beginPath(); sgCtx.moveTo(szBR.x, szTL.y); sgCtx.lineTo(szBR.x, szBR.y); sgCtx.stroke();

      sgCtx.fillStyle = '#CBD5E1'; sgCtx.font = `bold ${7.5 * scale}px sans-serif`;
      sgCtx.textAlign = 'left'; sgCtx.fillText('横視点（投手→捕手）', sx + 6 * scale, sy + 9 * scale);

      // Side-view ball arc
      const sidePts = [];
      const pEndSide = sgQ.framing ? sgQ.pCatch : sgQ.pMitt;
      const sideArc = sgQ.lobArc || 0.06;
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        let bx3, by3, bz3;
        if (u <= 0.62) {
          const k = u / 0.62;
          bx3 = lerp(sgQ.p0.x, sgQ.pCross.x, k);
          by3 = lerp(sgQ.p0.y, sgQ.pCross.y, k) + Math.sin(k * Math.PI) * sideArc;
          bz3 = lerp(sgQ.p0.z, sgQ.pCross.z, k);
        } else {
          const k = (u - 0.62) / 0.38;
          bx3 = lerp(sgQ.pCross.x, pEndSide.x, k);
          by3 = lerp(sgQ.pCross.y, pEndSide.y, k);
          bz3 = lerp(sgQ.pCross.z, pEndSide.z, k);
        }
        sidePts.push({ p3: { x: bx3, y: by3, z: bz3 }, sp: toSide(bz3, by3) });
      }
      sgCtx.strokeStyle = 'rgba(250, 204, 21, 0.85)'; sgCtx.lineWidth = 1.5 * scale;
      sgCtx.beginPath();
      sidePts.forEach((pt, idx) => (idx === 0 ? sgCtx.moveTo(pt.sp.x, pt.sp.y) : sgCtx.lineTo(pt.sp.x, pt.sp.y)));
      sgCtx.stroke();
      const sCross = toSide(sgQ.pCross.z, sgQ.pCross.y);
      sgCtx.fillStyle = '#38BDF8';
      sgCtx.beginPath(); sgCtx.arc(sCross.x, sCross.y, 3 * scale, 0, Math.PI * 2); sgCtx.fill();
      sgCtx.restore();

      // Main 3D trajectory:
      // 0.00..0.58: pitcher p0 -> plate pCross
      // 0.58..0.78: plate pCross -> catch point pCatch (behind plate; stays outside zone if ball!)
      // 0.78..1.00: after caught, mitt frames from pCatch -> pMitt
      const pCatch = sgQ.pCatch || sgQ.pMitt;
      const evalBall3D = (u) => {
        if (u <= 0.58) {
          const k = u / 0.58;
          return {
            x: lerp(sgQ.p0.x, sgQ.pCross.x, k),
            y: lerp(sgQ.p0.y, sgQ.pCross.y, k) + Math.sin(k * Math.PI) * (sgQ.lobArc || 0.06),
            z: lerp(sgQ.p0.z, sgQ.pCross.z, k)
          };
        }
        if (u <= 0.78) {
          const k = (u - 0.58) / 0.20;
          return {
            x: lerp(sgQ.pCross.x, pCatch.x, k),
            y: lerp(sgQ.pCross.y, pCatch.y, k),
            z: lerp(sgQ.pCross.z, pCatch.z, k)
          };
        }
        const k = (u - 0.78) / 0.22;
        return {
          x: lerp(pCatch.x, sgQ.pMitt.x, k),
          y: lerp(pCatch.y, sgQ.pMitt.y, k),
          z: lerp(pCatch.z, sgQ.pMitt.z, k)
        };
      };

      // Draw 3D dashed trajectory ribbon (up to catch point)
      sgCtx.save();
      sgCtx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      sgCtx.lineWidth = 2.2 * scale;
      sgCtx.setLineDash([4 * scale, 3 * scale]);
      sgCtx.beginPath();
      const maxRibbonT = Math.min(0.78, t);
      for (let i = 0; i <= 20; i++) {
        const pt3 = evalBall3D((i / 20) * maxRibbonT);
        const pp = proj(pt3.x, pt3.y, pt3.z);
        if (i === 0) sgCtx.moveTo(pp.x, pp.y);
        else sgCtx.lineTo(pp.x, pp.y);
      }
      sgCtx.stroke();
      sgCtx.restore();

      // 3D Catcher Mitt (waits at pCatch, then frames to pMitt after caught at t >= 0.78)
      const cur3 = evalBall3D(t);
      const cross2 = proj(sgQ.pCross.x, sgQ.pCross.y, sgQ.pCross.z);
      const mittT = Math.max(0, (t - 0.78) / 0.22);
      const mitt3 = {
        x: lerp(pCatch.x, sgQ.pMitt.x, mittT),
        y: lerp(pCatch.y, sgQ.pMitt.y, mittT),
        z: lerp(pCatch.z, sgQ.pMitt.z, mittT)
      };
      const mitt2 = proj(mitt3.x, mitt3.y, mitt3.z);
      const mr = 17.5 * scale;
      sgCtx.save();
      // Mitt outer leather shell
      const mGrad = sgCtx.createRadialGradient(mitt2.x - mr * 0.25, mitt2.y - mr * 0.25, mr * 0.15, mitt2.x, mitt2.y, mr);
      mGrad.addColorStop(0, '#D97706');
      mGrad.addColorStop(0.7, '#92400E');
      mGrad.addColorStop(1, '#451A03');
      sgCtx.beginPath();
      sgCtx.ellipse(mitt2.x, mitt2.y, mr * 1.05, mr * 0.96, 0, 0, Math.PI * 2);
      sgCtx.fillStyle = mGrad;
      sgCtx.fill();
      sgCtx.strokeStyle = '#FCD34D';
      sgCtx.lineWidth = 1.6 * scale;
      sgCtx.stroke();
      // Mitt inner pocket shadow
      sgCtx.beginPath();
      sgCtx.arc(mitt2.x, mitt2.y + 1.5 * scale, mr * 0.56, 0, Math.PI * 2);
      sgCtx.fillStyle = 'rgba(28, 25, 23, 0.52)';
      sgCtx.fill();
      // Mitt web lacing
      sgCtx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      sgCtx.lineWidth = 1.2 * scale;
      sgCtx.beginPath();
      sgCtx.moveTo(mitt2.x - mr * 0.4, mitt2.y - mr * 0.55);
      sgCtx.lineTo(mitt2.x + mr * 0.4, mitt2.y - mr * 0.55);
      sgCtx.moveTo(mitt2.x - mr * 0.2, mitt2.y - mr * 0.72);
      sgCtx.lineTo(mitt2.x - mr * 0.2, mitt2.y - mr * 0.36);
      sgCtx.moveTo(mitt2.x + mr * 0.2, mitt2.y - mr * 0.72);
      sgCtx.lineTo(mitt2.x + mr * 0.2, mitt2.y - mr * 0.36);
      sgCtx.stroke();
      sgCtx.restore();

      // Plate crossing cyan ring once ball reaches plate
      if (t >= 0.58) {
        sgCtx.save();
        sgCtx.strokeStyle = '#38BDF8'; sgCtx.lineWidth = 2.0 * scale;
        sgCtx.beginPath(); sgCtx.arc(cross2.x, cross2.y, 8.2 * scale, 0, Math.PI * 2); sgCtx.stroke();
        if (sgQ.crossLabel) {
          sgCtx.fillStyle = '#BAE6FD'; sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
          sgCtx.textAlign = 'center';
          sgCtx.fillText('青丸：' + sgQ.crossLabel, w * 0.5, h * 0.94);
        }
        sgCtx.restore();
      }

      // Draw shared stitched 2-seam baseball with perspective size!
      const ball2 = proj(cur3.x, cur3.y, cur3.z);
      const ballR = Math.max(4.5 * scale, Math.min(13.5 * scale, 10.5 * scale * ball2.rScale));
      drawBaseballIcon(sgCtx, ball2.x, ball2.y, ballR);

      // Life-size foreground catcher silhouette (umpire peering over catcher's inside shoulder from the slot!)
      // Completely blocks the batter's outside-low corner & mitt while leaving inside/high visible over the shoulder.
      if (sgQ.catcherShadow) {
        const outLow = proj(outSign * 1.02, 0.04, 0.72);
        const hx = outLow.x + outSign * 18 * scale;
        const hy = outLow.y - 18 * scale;
        const headRx = 34 * scale;
        const headRy = 37 * scale;
        const edgeX = isRightBat ? w + 10 * scale : -10 * scale;
        const inShoulderX = hx - outSign * 56 * scale;
        const inShoulderY = hy + 34 * scale;
        const outShoulderX = hx + outSign * 64 * scale;
        const outShoulderY = hy + 28 * scale;

        sgCtx.save();
        // Broad foreground back & shoulders extending all the way to the bottom edge
        sgCtx.fillStyle = 'rgba(8, 12, 22, 0.99)';
        sgCtx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
        sgCtx.lineWidth = 2 * scale;
        sgCtx.beginPath();
        sgCtx.moveTo(hx - outSign * 86 * scale, h + 6 * scale);
        sgCtx.quadraticCurveTo(inShoulderX - outSign * 16 * scale, inShoulderY + 18 * scale, inShoulderX, inShoulderY);
        sgCtx.quadraticCurveTo(hx - outSign * 22 * scale, hy + 22 * scale, hx, hy + 20 * scale);
        sgCtx.quadraticCurveTo(hx + outSign * 36 * scale, hy + 20 * scale, outShoulderX, outShoulderY);
        sgCtx.lineTo(edgeX, outShoulderY + 26 * scale);
        sgCtx.lineTo(edgeX, h + 6 * scale);
        sgCtx.closePath();
        sgCtx.fill();
        sgCtx.stroke();

        // Subtle back harness straps (chest protector straps seen from behind)
        sgCtx.strokeStyle = 'rgba(71, 85, 105, 0.42)';
        sgCtx.lineWidth = 5 * scale;
        sgCtx.beginPath();
        sgCtx.moveTo(hx - outSign * 34 * scale, hy + 32 * scale);
        sgCtx.lineTo(hx + outSign * 26 * scale, h);
        sgCtx.moveTo(hx + outSign * 30 * scale, hy + 30 * scale);
        sgCtx.lineTo(hx - outSign * 30 * scale, h);
        sgCtx.stroke();

        // Catcher helmet / mask back (life-size close to umpire's face)
        const hGrad = sgCtx.createRadialGradient(
          hx - outSign * 10 * scale, hy - 14 * scale, 5 * scale,
          hx, hy, headRy * 1.1
        );
        hGrad.addColorStop(0, '#334155');
        hGrad.addColorStop(0.55, '#0f172a');
        hGrad.addColorStop(1, '#020617');
        sgCtx.fillStyle = hGrad;
        sgCtx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
        sgCtx.lineWidth = 2 * scale;
        sgCtx.beginPath();
        sgCtx.ellipse(hx, hy, headRx, headRy, 0, 0, Math.PI * 2);
        sgCtx.fill();
        sgCtx.stroke();

        // Mask strap across back of helmet
        sgCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        sgCtx.lineWidth = 4.5 * scale;
        sgCtx.beginPath();
        sgCtx.moveTo(hx - headRx * 0.92, hy + 4 * scale);
        sgCtx.quadraticCurveTo(hx, hy + 12 * scale, hx + headRx * 0.92, hy + 4 * scale);
        sgCtx.stroke();

        // Label on catcher's back
        sgCtx.fillStyle = 'rgba(248, 113, 113, 0.92)';
        sgCtx.font = `bold ${9.5 * scale}px sans-serif`;
        sgCtx.textAlign = 'center';
        sgCtx.fillText('捕手の陰（死角！）', hx, hy + 58 * scale);
        sgCtx.restore();
      }
    }

    // Swipe handlers (Horizontal for FAIR, Vertical Up/Down for STRIKE)
    let dragStartX = null;
    let dragStartY = null;
    let dragDx = 0;
    let dragDy = 0;

    stageWrap.addEventListener('pointerdown', (e) => {
      if (!sgRunning || sgLocked) return;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragDx = 0;
      dragDy = 0;
      stageWrap.classList.add('dragging');
      stageWrap.setPointerCapture(e.pointerId);
    });
    stageWrap.addEventListener('pointermove', (e) => {
      if (dragStartX === null) return;
      dragDx = e.clientX - dragStartX;
      dragDy = e.clientY - dragStartY;
      if (sgMode === 'FAIR') {
        const rot = Math.max(-10, Math.min(10, dragDx / 18));
        stageWrap.style.transform = `translateX(${dragDx * 0.35}px) rotate(${rot}deg)`;
        stampL.style.opacity = dragDx < -20 ? Math.min(1, (-dragDx - 20) / 55) : 0;
        stampR.style.opacity = dragDx > 20 ? Math.min(1, (dragDx - 20) / 55) : 0;
      } else {
        // UP = STRIKE, LEFT = BALL
        const tx = Math.min(0, dragDx) * 0.35;
        const ty = Math.min(0, dragDy) * 0.35;
        stageWrap.style.transform = `translate(${tx}px, ${ty}px)`;
        stampR.style.opacity = (dragDy < -20 && -dragDy >= -dragDx) ? Math.min(1, (-dragDy - 20) / 55) : 0;
        stampL.style.opacity = (dragDx < -20 && -dragDx > -dragDy) ? Math.min(1, (-dragDx - 20) / 55) : 0;
      }
    });
    const endDrag = () => {
      if (dragStartX === null) return;
      const dx = dragDx;
      const dy = dragDy;
      dragStartX = null;
      dragStartY = null;
      dragDx = 0;
      dragDy = 0;
      stageWrap.classList.remove('dragging');
      stageWrap.style.transform = '';
      stampL.style.opacity = 0;
      stampR.style.opacity = 0;
      if (sgMode === 'FAIR') {
        if (dx <= -42) submitSgAnswer('LEFT');
        else if (dx >= 42) submitSgAnswer('RIGHT');
      } else {
        if (dy <= -42 && -dy >= -dx) submitSgAnswer('UP');
        else if (dx <= -42 && -dx > -dy) submitSgAnswer('LEFT');
      }
    };
    stageWrap.addEventListener('pointerup', endDrag);
    stageWrap.addEventListener('pointercancel', endDrag);

    $('btn-close-sg').addEventListener('click', closeSecretModal);
    $('sg-pick-fair').addEventListener('click', () => startSg('FAIR'));
    $('sg-pick-strike').addEventListener('click', () => startSg('STRIKE'));
    $('sg-btn-left').addEventListener('click', () => submitSgAnswer('LEFT'));
    $('sg-btn-right').addEventListener('click', () => submitSgAnswer(sgMode === 'FAIR' ? 'RIGHT' : 'UP'));
    $('sg-btn-retry').addEventListener('click', () => startSg(sgMode));
    $('sg-btn-menu').addEventListener('click', () => showSgView('menu'));

    window.addEventListener('keydown', (e) => {
      if (!sgRunning || modal.classList.contains('hidden')) return;
      if (sgMode === 'FAIR') {
        if (e.key === 'ArrowLeft') submitSgAnswer('LEFT');
        if (e.key === 'ArrowRight') submitSgAnswer('RIGHT');
      } else {
        if (e.key === 'ArrowUp') { e.preventDefault(); submitSgAnswer('UP'); }
        if (e.key === 'ArrowLeft') submitSgAnswer('LEFT');
      }
    });
  }

  async function init() {
    bindExtraEvents();
    bindBoardEvents();
    bindCoverEvents();
    bindQrEvents();
    initSecretGames();
    initTheme();
    bindEvents();
    try {
      const res = await fetch('rules.json');
      catalog = await res.json();
      renderCategoryChips();
      renderTopicList();

      const initialHash = location.hash.replace(/^#/, '');
      if (initialHash === 'covering') {
        openCover(false);
      } else if (initialHash === 'board') {
        openBoard(false);
      } else if (initialHash && catalog.topics.some((t) => t.id === initialHash)) {
        openTopic(initialHash, false);
      }
    } catch (err) {
      $('topic-list').innerHTML = '<div class="empty-state"><p>ルールデータの読み込みに失敗しました。</p></div>';
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }


  // --- スコア記入 早見表（カンペ）モーダル＆PNG保存 ---
  let cheatsheetInkMode = 'normal';

  function renderScorebookCheatsheet() {
    const cv = $('cheatsheet-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const isPrint = cheatsheetInkMode === 'print';
    const p = {
      bg: isPrint ? '#ffffff' : '#f4f7f4',
      card: '#ffffff',
      border: isPrint ? '#b8c0b9' : '#c5d1c6',
      primary: '#1b5e20',
      headBg: isPrint ? '#f2f5f2' : '#e8f5e9',
      zebra: isPrint ? '#fafafa' : '#f6f9f6',
      text: '#181d18',
      muted: '#4a574b',
      red: '#c62828',
      blue: '#1565c0',
      grid: '#b7c3b9'
    };

    const rrColor = (x, y, w, h, r, fillColor, strokeColor, lw) => {
      if (fillColor) ctx.fillStyle = fillColor;
      if (strokeColor) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lw || 2;
      }
      roundRect(ctx, x, y, w, h, r, Boolean(fillColor), Boolean(strokeColor));
    };

    const fitText = (text, x, y, maxW, fontSize, weight, align, color) => {
      const fam = '"Hiragino Sans", "Yu Gothic UI", sans-serif';
      let sz = fontSize;
      ctx.font = `${weight} ${sz}px ${fam}`;
      while (ctx.measureText(text).width > maxW && sz > 12) {
        sz -= 0.5;
        ctx.font = `${weight} ${sz}px ${fam}`;
      }
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
    };

    const drawBox = (x, y, w, h, title) => {
      rrColor(x, y, w, h, 18, p.card, p.border, 2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + 18, y);
      ctx.arcTo(x + w, y, x + w, y + 48, 18);
      ctx.lineTo(x + w, y + 46);
      ctx.lineTo(x, y + 46);
      ctx.lineTo(x, y + 18);
      ctx.arcTo(x, y, x + 18, y, 18);
      ctx.closePath();
      ctx.fillStyle = p.headBg;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = p.primary;
      ctx.font = '800 22px "Hiragino Sans", "Yu Gothic UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, x + 18, y + 24);
    };

    const drawRows = (x, y, rows, rowH, keyW, totalW) => {
      const tw = totalW || 466;
      const descMaxW = tw - keyW - 14;
      rows.forEach((r, i) => {
        const ry = y + i * rowH;
        if (i % 2 === 1) {
          ctx.fillStyle = p.zebra;
          ctx.fillRect(x, ry - rowH / 2 + 2, tw, rowH - 2);
        }
        if (r.draw) {
          ctx.save();
          r.draw(x + keyW / 2, ry);
          ctx.restore();
        } else {
          fitText(r.sym, x + keyW / 2, ry, keyW - 8, 19, '800', 'center', r.color || p.text);
        }
        fitText(r.desc, x + keyW + 10, ry, descMaxW, 17, '600', 'left', p.text);
      });
    };

    const gArc = (cx, cy, txt, col, rx) => {
      ctx.fillStyle = col;
      ctx.font = '800 19px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, cx, cy + 4);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy + 2, rx || 14, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
    };
    const gOverline = (cx, cy, txt, col) => {
      ctx.fillStyle = col;
      ctx.font = '800 19px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, cx, cy + 3);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 8);
      ctx.lineTo(cx + 10, cy - 8);
      ctx.stroke();
    };
    const drawVectorRevK = (kx, ky, color) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(kx + 6, ky - 10);
      ctx.lineTo(kx + 6, ky + 10);
      ctx.moveTo(kx + 6, ky + 1);
      ctx.lineTo(kx - 7, ky - 10);
      ctx.moveTo(kx + 1, ky - 3);
      ctx.lineTo(kx - 7, ky + 10);
      ctx.stroke();
      ctx.restore();
    };
    const gRevK = (cx, cy) => {
      drawVectorRevK(cx - 24, cy, p.text);
      ctx.fillStyle = p.muted;
      ctx.font = '700 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('/', cx, cy + 1);
      drawVectorRevK(cx + 22, cy, p.blue);
      ctx.fillStyle = p.blue;
      ctx.font = '900 20px sans-serif';
      ctx.fillText("'", cx + 36, cy - 5);
    };
    const gMiniDiamonds = (cx, cy) => {
      const drawD = (dx, edges) => {
        const r = 10;
        ctx.strokeStyle = p.grid;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(dx, cy + r); ctx.lineTo(dx + r, cy); ctx.lineTo(dx, cy - r); ctx.lineTo(dx - r, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.strokeStyle = p.red;
        ctx.lineWidth = 2.6;
        if (edges >= 1) { ctx.beginPath(); ctx.moveTo(dx, cy + r); ctx.lineTo(dx + r, cy); ctx.stroke(); }
        if (edges >= 2) { ctx.beginPath(); ctx.moveTo(dx + r, cy); ctx.lineTo(dx, cy - r); ctx.stroke(); }
        if (edges >= 3) { ctx.beginPath(); ctx.moveTo(dx, cy - r); ctx.lineTo(dx - r, cy); ctx.stroke(); }
      };
      drawD(cx - 28, 1); drawD(cx, 2); drawD(cx + 28, 3);
    };
    const gDoubleDiamond = (cx, cy) => {
      const drawOne = (r) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy + r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy - r); ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.stroke();
      };
      ctx.strokeStyle = p.red;
      ctx.lineWidth = 2.4;
      drawOne(8); drawOne(13);
    };
    const gInfieldHit = (cx, cy) => {
      const ax = cx - 22, ay = cy + 12, bx = cx + 4, by = cy - 12;
      ctx.strokeStyle = p.red;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.bezierCurveTo(cx + 8, cy + 20, cx + 30, cy - 2, bx, by); ctx.stroke();
      ctx.fillStyle = p.text;
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('5-3', cx + 1, cy + 3);
    };
    const gCircleNum = (cx, cy, num, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 11.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '800 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(num, cx, cy + 0.5);
    };
    const gBrace = (cx, cy, label, col) => {
      const bx = cx - 22;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, cy - 12);
      ctx.quadraticCurveTo(bx + 7, cy - 12, bx + 7, cy - 4);
      ctx.lineTo(bx + 12, cy);
      ctx.lineTo(bx + 7, cy + 4);
      ctx.quadraticCurveTo(bx + 7, cy + 12, bx, cy + 12);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '800 17px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + 16, cy + 1);
    };
    const gWaveV = (cx, cy, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = -12; i <= 12; i += 4) {
        const ox = ((i + 12) / 4) % 2 === 0 ? -3 : 3;
        if (i === -12) ctx.moveTo(cx - 24 + ox, cy + i);
        else ctx.lineTo(cx - 24 + ox, cy + i);
      }
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '800 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('PH/PR', cx - 14, cy + 1);
    };
    const gWaveH = (cx, cy, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = -36; i <= 36; i += 6) {
        const oy = ((i + 36) / 6) % 2 === 0 ? -2.5 : 2.5;
        if (i === -36) ctx.moveTo(cx + i, cy + 7 + oy);
        else ctx.lineTo(cx + i, cy + 7 + oy);
      }
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '800 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P 名前 / 7 名前', cx, cy - 5);
    };

    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, cv.width, cv.height);

    // Header banner
    rrColor(28, 24, 1024, 106, 22, isPrint ? '#ffffff' : '#1b5e20', '#1b5e20', isPrint ? 4 : 0);
    ctx.fillStyle = isPrint ? '#1b5e20' : '#ffffff';
    ctx.font = '900 40px "Hiragino Sans", "Yu Gothic UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('早稲田式スコア記入 早見表（カンペ）', 58, 66);
    fitText('これ1枚で1試合書ける！迷ったら余白に日本語メモ → イニング間に清書でOK', 60, 104, 960, 20, '600', 'left', isPrint ? '#4a574b' : '#e8f5e9');
    rrColor(886, 46, 140, 44, 22, isPrint ? '#e8f5e9' : 'rgba(255,255,255,0.2)', null);
    ctx.fillStyle = isPrint ? '#1b5e20' : '#ffffff';
    ctx.font = '800 20px "Hiragino Sans", "Yu Gothic UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ベボマネ', 956, 69);

    // Box 1: 1打席マスの地図
    drawBox(28, 150, 502, 260, '1. 1打席マスの地図（反時計回り）');
    const cx = 132, cy = 216, cw = 286, ch = 140, countW = cw * 0.21;
    const rx = cx + countW, rw = cw - countW, mx = rx + rw / 2, my = cy + ch / 2;
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.save();
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(mx, cy); ctx.lineTo(mx, cy + ch); ctx.moveTo(rx, my); ctx.lineTo(cx + cw, my); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#2f3a31';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(cx, cy, cw, ch);
    ctx.beginPath(); ctx.moveTo(rx, cy); ctx.lineTo(rx, cy + ch); ctx.stroke();
    const dx = rw * 0.17, dy = ch * 0.21;
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(mx, my + dy); ctx.lineTo(mx + dx, my); ctx.lineTo(mx, my - dy); ctx.lineTo(mx - dx, my); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = p.red;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(mx, my + dy); ctx.lineTo(mx + dx, my); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + cw - 26, cy + ch); ctx.lineTo(cx + cw, cy + ch - 26);
    ctx.moveTo(cx + cw - 16, cy + ch); ctx.lineTo(cx + cw, cy + ch - 16);
    ctx.stroke();
    ctx.fillStyle = p.text;
    ctx.font = '700 18px sans-serif';
    ctx.textAlign = 'center';
    ['●', '○', '△', '×'].forEach((s, i) => ctx.fillText(s, cx + countW / 2, cy + 24 + i * 29));
    ctx.font = '800 19px sans-serif';
    ctx.fillText('1塁', mx + rw * 0.30, my + ch * 0.30);
    ctx.fillText('2塁', mx + rw * 0.30, my - ch * 0.26);
    ctx.fillText('3塁', mx - rw * 0.30, my - ch * 0.26);
    ctx.fillText('本塁', mx - rw * 0.30, my + ch * 0.30);
    ctx.fillStyle = p.primary;
    ctx.font = '800 16px sans-serif';
    ctx.fillText('Ⅰ/●/ℓ', mx, my + 1);
    ctx.fillStyle = p.muted;
    ctx.font = '700 15px sans-serif';
    ctx.fillText('左縦欄=球ごと', cx + countW / 2, cy - 12);
    ctx.fillText('中央=アウト・得点・残塁', mx, cy - 12);
    ctx.fillStyle = p.red;
    ctx.font = '700 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('3アウト //', cx + cw - 42, cy + ch + 14);
    fitText('中央◇:  Ⅰ・Ⅱ・Ⅲ＝アウト ／ ●＝自責点 ／ ○＝非自責点 ／ ℓ＝残塁', 279, 391, 466, 15.5, '700', 'center', p.primary);

    // Box 2: 守備番号 1-9
    drawBox(550, 150, 502, 260, '2. 守備番号（1〜9）※背番号とは別！');
    const fx = 801, fy = 314;
    ctx.fillStyle = isPrint ? '#f6f8f6' : '#e8f5e9';
    ctx.beginPath(); ctx.moveTo(fx, fy + 76); ctx.arc(fx, fy + 76, 174, Math.PI * 1.24, Math.PI * 1.76); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8aa28d';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, fy + 76); ctx.lineTo(fx + 80, fy); ctx.lineTo(fx, fy - 70); ctx.lineTo(fx - 80, fy); ctx.closePath(); ctx.stroke();
    [
      ['1 投', fx, fy + 6], ['2 捕', fx, fy + 72], ['3 一', fx + 84, fy + 2],
      ['4 二', fx + 44, fy - 42], ['5 三', fx - 84, fy + 2], ['6 遊', fx - 44, fy - 42],
      ['7 左', fx - 108, fy - 76], ['8 中', fx, fy - 100], ['9 右', fx + 108, fy - 76]
    ].forEach(([label, px, py]) => {
      rrColor(px - 31, py - 15, 62, 30, 15, '#ffffff', p.primary, 2);
      ctx.fillStyle = p.primary;
      ctx.font = '800 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py + 1);
    });

    // Box 3 & 4
    drawBox(28, 430, 502, 316, '3. 投球カウント記号（左縦欄）');
    drawRows(46, 508, [
      { sym: '○', desc: '見逃しストライク' },
      { sym: '×', desc: '空振りストライク' },
      { sym: '●', desc: 'ボール（4つで四球 B）' },
      { sym: '△', desc: 'ファウル（2S後は何度でも続く）' },
      { sym: '◎', desc: 'バント空振り' },
      { sym: '◬', desc: 'バントファウル（2S後は三振 ◆K）' }
    ], 41, 98, 466);

    drawBox(550, 430, 502, 316, '4. 三振・四死球・バント・犠飛');
    drawRows(568, 508, [
      { sym: 'K / SO', desc: '見逃し三振(K) ／ 空振り三振(SO)' },
      { draw: (cx2, cy2) => gRevK(cx2, cy2), desc: '振り逃げ（黒アウト／青セーフ）' },
      { sym: "B / B'", desc: "四球(B) ／ 敬遠(B')" },
      { sym: 'DB', desc: '死球（デッドボール）' },
      { sym: '◇1-3', desc: '送りバント成功（失敗は◆1-4）' },
      { draw: (cx2, cy2) => { ctx.fillStyle = p.text; ctx.font = '800 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('◇', cx2 - 12, cy2 + 2); gArc(cx2 + 8, cy2, '8', p.text, 12); }, desc: '犠牲フライ（白ひし形＋上弧）' }
    ], 41, 128, 466);

    // Box 5 & 6
    drawBox(28, 766, 502, 360, '5. 打球結果・ヒット（赤線）');
    drawRows(46, 842, [
      { sym: '6-3', desc: 'ゴロ（ハイフンで送球順）' },
      { draw: (cx2, cy2) => gArc(cx2, cy2, '7', p.text, 13), desc: 'フライ（数字の上に山なりの弧）' },
      { draw: (cx2, cy2) => gArc(cx2, cy2, '3F', p.text, 16), desc: 'ファウルフライ（番号＋F＋上弧）' },
      { draw: (cx2, cy2) => gOverline(cx2, cy2, '9', p.text), desc: 'ライナー（数字の上に横棒）' },
      { draw: (cx2, cy2) => gMiniDiamonds(cx2, cy2), desc: '単打1辺／二塁打2辺／三塁打3辺' },
      { draw: (cx2, cy2) => gDoubleDiamond(cx2, cy2), desc: '本塁打（4辺赤線＋RHは走本）' },
      { draw: (cx2, cy2) => gInfieldHit(cx2, cy2), desc: '内野安打（赤斜線＋円弧で囲む）' }
    ], 42, 114, 466);

    drawBox(550, 766, 502, 360, '6. 走塁・盗塁・牽制・WP/PB');
    drawRows(568, 842, [
      { sym: '(2)S', desc: '盗塁成功（カッコ＝打席タイミング）' },
      { draw: (cx2, cy2) => { ctx.strokeStyle = p.text; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(cx2 - 42, cy2); ctx.lineTo(cx2 - 24, cy2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx2 - 24, cy2 - 7); ctx.lineTo(cx2 - 24, cy2 + 7); ctx.stroke(); ctx.fillStyle = p.text; ctx.font = '800 17px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('(2)CS', cx2 - 18, cy2 + 1); }, desc: '盗塁死（行き止まり線＋返球）' },
      { draw: (cx2, cy2) => gBrace(cx2, cy2, 'DS', p.primary), desc: '重盗（2セルを中括弧でくくる）' },
      { sym: 'ケ1-3', desc: '牽制死（悪送球は ケ1E-4）' },
      { sym: '← / ↓', desc: '通過矢印（2塁は← ／ 3塁は↓）' },
      { draw: (cx2, cy2) => gCircleNum(cx2, cy2, '3', p.text), desc: '打点付き生還・タッチアップ' },
      { sym: 'WP/PB/BK', desc: '暴投／捕逸／ボーク（進塁先）' }
    ], 42, 132, 466);

    // Box 7
    drawBox(28, 1146, 1024, 260, '7. エラー・併殺・選手交代・特殊記号（慣れたらOK）');
    drawRows(48, 1226, [
      { sym: '6E / 6E-3', desc: '捕球エラー(6E) ／ 悪送球(6E-3)' },
      { sym: '6-3E', desc: '送球を受けた側の捕球エラー' },
      { draw: (cx2, cy2) => gBrace(cx2 - 10, cy2, 'DP / TP', p.primary), desc: '併殺（2セル）／ 三重殺（3セル）' },
      { sym: '1FC4', desc: '野選（フィルダースチョイス）' }
    ], 44, 144, 468);
    drawRows(558, 1226, [
      { draw: (cx2, cy2) => gWaveV(cx2, cy2, p.blue), desc: '攻撃交代（左端に縦波線）' },
      { draw: (cx2, cy2) => gWaveH(cx2, cy2, p.red), desc: '守備交代（上端に横波線）' },
      { sym: 'IF/IP/OB', desc: '打撃妨害(青)／守備妨害／走塁妨害' },
      { sym: 'BD / AP', desc: 'エンタイトル2塁打・死球域／離塁死' }
    ], 44, 144, 468);

    // Footer: 球数メモ
    rrColor(28, 1428, 1024, 122, 18, isPrint ? '#f2f5f2' : '#e8f5e9', p.primary, 2.5);
    ctx.fillStyle = p.primary;
    ctx.font = '800 24px "Hiragino Sans", "Yu Gothic UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('📊 球数の数え方（投球制限対策）', 54, 1464);
    fitText('左欄の記号1つ＝1球（2S後のファウルも全カウント）＋打撃完了の1球。牽制・ボーク・タイム後は数えない。', 54, 1498, 972, 18.5, '600', 'left', p.text);
    fitText('毎イニングの下余白に「回計 ○球 ／ 累計 ○球」をメモしておくと、試合途中で聞かれて即答できます！', 54, 1526, 972, 18.5, '600', 'left', p.text);
  }

  function openScorebookCheatsheet() {
    const modal = $('cheatsheet-modal');
    if (!modal) return;
    renderScorebookCheatsheet();
    modal.classList.remove('hidden');
  }

  function closeScorebookCheatsheet() {
    const modal = $('cheatsheet-modal');
    if (modal) modal.classList.add('hidden');
  }

  function bindScorebookCheatsheet() {
    const modal = $('cheatsheet-modal');
    const closeBtn = $('btn-close-cheatsheet');
    const styleBtn = $('btn-cheatsheet-style');
    const dlBtn = $('btn-cheatsheet-download');
    if (!modal) return;
    if (closeBtn) closeBtn.addEventListener('click', closeScorebookCheatsheet);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeScorebookCheatsheet(); });
    if (styleBtn) {
      styleBtn.addEventListener('click', () => {
        cheatsheetInkMode = cheatsheetInkMode === 'normal' ? 'print' : 'normal';
        styleBtn.textContent = cheatsheetInkMode === 'normal' ? '🎨 印刷向け白背景' : '🎨 カラー通常版';
        renderScorebookCheatsheet();
      });
    }
    if (dlBtn) {
      dlBtn.addEventListener('click', () => {
        const cv = $('cheatsheet-canvas');
        if (!cv) return;
        const a = document.createElement('a');
        a.download = 'bebomane-scorebook-cheatsheet.png';
        a.href = cv.toDataURL('image/png');
        a.click();
        if (typeof showToast === 'function') showToast('早見表PNGを保存しました');
      });
    }
  }
  bindScorebookCheatsheet();

  // --- 打球1タップ「9人全員のカバーリング矢印マップ」 ---
  let coverOpen = false;
  let coverPresetIdx = 0;
  let coverFocusPos = 'ALL';
  let coverMode = 'BOARD'; // 'BOARD' | 'ANIM'
  let coverAnimT = 1;
  let coverRafId = null;
  let coverLastTs = 0;

  const COVER_ROLE_META = {
    FIELD: { label: '捕球', color: '#ef4444', dash: false },
    CUT:   { label: '中継・カット', color: '#f59e0b', dash: false },
    BASE:  { label: 'ベースカバー', color: '#3b82f6', dash: false },
    BACK:  { label: 'バックアップ', color: '#22c55e', dash: true }
  };

  const COVER_HOME_POS = {
    p:    { num: 1, short: '投', name: '投手',   x: 0.50, y: 0.60 },
    c:    { num: 2, short: '捕', name: '捕手',   x: 0.50, y: 0.90 },
    '1b': { num: 3, short: '一', name: '一塁手', x: 0.75, y: 0.50 },
    '2b': { num: 4, short: '二', name: '二塁手', x: 0.63, y: 0.41 },
    '3b': { num: 5, short: '三', name: '三塁手', x: 0.25, y: 0.50 },
    ss:   { num: 6, short: '遊', name: '遊撃手', x: 0.37, y: 0.41 },
    lf:   { num: 7, short: '左', name: '左翼手', x: 0.19, y: 0.22 },
    cf:   { num: 8, short: '中', name: '中堅手', x: 0.50, y: 0.14 },
    rf:   { num: 9, short: '右', name: '右翼手', x: 0.81, y: 0.22 }
  };

  const COVER_PRESETS = [
    {
      id: 'r1_lf',
      chip: '1塁・レフト前',
      badge: '走者1塁 × レフト前ヒット',
      hitZone: { x: 0.21, y: 0.27, label: '左前' },
      summary: '1塁走者の三塁進塁を止める隊形！遊撃手が一直線でカット、投手は三塁の後方バックアップへ全力ダッシュします。',
      ballTo: { x: 0.21, y: 0.27 },
      runners: [
        { label: '走1', from: { x: 0.76, y: 0.58 }, via: { x: 0.50, y: 0.34 }, to: { x: 0.24, y: 0.58 } },
        { label: '打',  from: { x: 0.44, y: 0.84 }, to: { x: 0.76, y: 0.58 } }
      ],
      moves: {
        lf:   { role: 'FIELD', to: { x: 0.22, y: 0.29 }, text: '前へ突っ込んで捕球→遊撃手（三塁ライン）へ低く送球' },
        ss:   { role: 'CUT',   to: { x: 0.23, y: 0.44 }, text: '左翼手と三塁を結ぶ一直線上に入ってカット役' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベースに入って送球を待ちタッチに備える' },
        '2b': { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '二塁ベースに入り打者走者の二塁狙いを牽制' },
        '1b': { role: 'BASE',  to: { x: 0.75, y: 0.58 }, text: '一塁付近で打者走者の触塁とオーバーランを監視' },
        c:    { role: 'BASE',  to: { x: 0.50, y: 0.85 }, text: '本塁を守りながら全体を見て声で送球指示' },
        p:    { role: 'BACK',  to: { x: 0.14, y: 0.69 }, text: '三塁送球の延長線上（三塁後方）へ全力バックアップ！' },
        cf:   { role: 'BACK',  to: { x: 0.20, y: 0.13 }, text: '左翼手の後逸に備えてレフト後方へ全力カバー' },
        rf:   { role: 'BACK',  to: { x: 0.68, y: 0.35 }, text: '一・二塁方向への送球逸れに備えて内野寄りへ詰める' }
      }
    },
    {
      id: 'r1_cf',
      chip: '1塁・センター前',
      badge: '走者1塁 × センター前ヒット',
      hitZone: { x: 0.50, y: 0.21, label: '中前' },
      summary: 'センター前ヒットでは遊撃手が三塁ラインのカット、両翼（左翼手・右翼手）がセンターの後逸カバー、投手が三塁後方へ走ります。',
      ballTo: { x: 0.50, y: 0.21 },
      runners: [
        { label: '走1', from: { x: 0.76, y: 0.58 }, via: { x: 0.50, y: 0.34 }, to: { x: 0.24, y: 0.58 } },
        { label: '打',  from: { x: 0.44, y: 0.84 }, to: { x: 0.76, y: 0.58 } }
      ],
      moves: {
        cf:   { role: 'FIELD', to: { x: 0.50, y: 0.22 }, text: '正面で素早く捕球→遊撃手越しに三塁へ低く送球' },
        ss:   { role: 'CUT',   to: { x: 0.36, y: 0.41 }, text: '中堅手と三塁の一直線上でカット＆声掛け' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベースへ入り1塁走者を待つ' },
        '2b': { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '二塁ベースカバーで打者走者を釘付け' },
        '1b': { role: 'BASE',  to: { x: 0.75, y: 0.58 }, text: '一塁ベース付近で打者走者の動きを確認' },
        c:    { role: 'BASE',  to: { x: 0.50, y: 0.85 }, text: '本塁ベースを守り全体に送球先を指示' },
        p:    { role: 'BACK',  to: { x: 0.14, y: 0.67 }, text: '三塁送球の延長線上（三塁後方）へバックアップ' },
        lf:   { role: 'BACK',  to: { x: 0.36, y: 0.14 }, text: '中堅手の左後ろへ走って後逸を止める' },
        rf:   { role: 'BACK',  to: { x: 0.64, y: 0.14 }, text: '中堅手の右後ろへ走って打球逸れをカバー' }
      }
    },
    {
      id: 'r2_rf',
      chip: '2塁・ライト前（本塁）',
      badge: '走者2塁 × ライト前ヒット（本塁勝負）',
      hitZone: { x: 0.79, y: 0.27, label: '右前' },
      summary: '2塁走者の生還を阻止する本塁勝負！一塁手がライト〜本塁の一直線でカット、投手は本塁の後ろへ全力バックアップ！',
      ballTo: { x: 0.79, y: 0.27 },
      runners: [
        { label: '走2', from: { x: 0.34, y: 0.37 }, via: { x: 0.24, y: 0.58 }, to: { x: 0.50, y: 0.84 } },
        { label: '打',  from: { x: 0.44, y: 0.84 }, to: { x: 0.75, y: 0.57 } }
      ],
      moves: {
        rf:   { role: 'FIELD', to: { x: 0.78, y: 0.29 }, text: '前へ詰めて捕球→一塁手（カット役）の頭上へ本塁送球' },
        '1b': { role: 'CUT',   to: { x: 0.62, y: 0.60 }, text: '右翼手と本塁の一直線上へ移動！捕手の声でスルー／カット' },
        c:    { role: 'BASE',  to: { x: 0.50, y: 0.84 }, text: '本塁を守り「スルー！」「カット、二塁！」と叫ぶ' },
        '2b': { role: 'BASE',  to: { x: 0.76, y: 0.58 }, text: '一塁手がカットへ出た空きの一塁ベースをカバー' },
        ss:   { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '二塁ベースに入り「カット・二塁」の送球に備える' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベースに入って走者の触塁・飛び出しを確認' },
        p:    { role: 'BACK',  to: { x: 0.44, y: 0.94 }, text: '本塁送球の延長線上（捕手の後ろ）へ全力バックアップ！' },
        cf:   { role: 'BACK',  to: { x: 0.79, y: 0.13 }, text: '右翼手の後ろへ全力カバー（抜けると長打になる）' },
        lf:   { role: 'BACK',  to: { x: 0.20, y: 0.48 }, text: '三塁後方へ詰めて送球乱れに備える' }
      }
    },
    {
      id: 'r0_ss',
      chip: '走者なし・ショートゴロ',
      badge: '走者なし × ショートゴロ（一塁送球）',
      hitZone: { x: 0.36, y: 0.43, label: '遊ゴロ' },
      summary: '内野ゴロでも捕る人以外の8人は全員動く！特に右翼手と捕手の一塁後方バックアップが少年野球では超重要。',
      ballTo: { x: 0.36, y: 0.43 },
      runners: [
        { label: '打', from: { x: 0.44, y: 0.84 }, to: { x: 0.73, y: 0.61 } }
      ],
      moves: {
        ss:   { role: 'FIELD', to: { x: 0.36, y: 0.44 }, text: '正面で捕球して一塁ベースへ正確に送球' },
        '1b': { role: 'BASE',  to: { x: 0.76, y: 0.58 }, text: '一塁ベースに入って送球をキャッチしアウト！' },
        '2b': { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '一塁悪送球に備えて二塁ベースカバーへ入る' },
        '3b': { role: 'BACK',  to: { x: 0.29, y: 0.47 }, text: '三遊間寄りの打球を警戒しつつ三塁付近をケア' },
        p:    { role: 'BACK',  to: { x: 0.60, y: 0.62 }, text: '一塁送球ラインを邪魔せず一塁側へバックアップ' },
        c:    { role: 'BACK',  to: { x: 0.80, y: 0.69 }, text: '一塁線の後ろへ全力で走り悪送球のカバーに入る！' },
        rf:   { role: 'BACK',  to: { x: 0.88, y: 0.55 }, text: '一塁送球の延長線上（一塁後方）へ全力バックアップ！' },
        lf:   { role: 'BACK',  to: { x: 0.30, y: 0.28 }, text: '遊撃手の後逸に備えてショート後方へ詰める' },
        cf:   { role: 'BACK',  to: { x: 0.44, y: 0.24 }, text: 'センター前へ抜けた場合に備えて遊撃〜二塁後方へ詰める' }
      }
    },
    {
      id: 'r12_lc',
      chip: '1・2塁・左中間長打',
      badge: '走者1・2塁 × 左中間長打（ダブルカット）',
      hitZone: { x: 0.33, y: 0.12, label: '左中間' },
      summary: '深い長打は遊撃手・二塁手の縦ダブルカット！空いた二塁は一塁手がカバー、投手は本塁の後ろへ走ります。',
      ballTo: { x: 0.33, y: 0.12 },
      runners: [
        { label: '走2', from: { x: 0.34, y: 0.37 }, via: { x: 0.24, y: 0.58 }, to: { x: 0.50, y: 0.84 } },
        { label: '走1', from: { x: 0.76, y: 0.58 }, via: { x: 0.50, y: 0.34 }, to: { x: 0.24, y: 0.58 } },
        { label: '打',  from: { x: 0.44, y: 0.84 }, via: { x: 0.76, y: 0.58 }, to: { x: 0.54, y: 0.38 } }
      ],
      moves: {
        lf:   { role: 'FIELD', to: { x: 0.32, y: 0.12 }, text: 'フェンス際で捕球→縦に並んだ遊撃手へ強く返球' },
        cf:   { role: 'BACK',  to: { x: 0.40, y: 0.11 }, text: '左翼手の後ろへ全力カバー（クッション処理も備える）' },
        ss:   { role: 'CUT',   to: { x: 0.38, y: 0.36 }, text: '第1カット（外野寄り）として一直線上で送球を受ける' },
        '2b': { role: 'CUT',   to: { x: 0.43, y: 0.54 }, text: '第2カット（内野寄り）で縦並び＆方向指示・後逸カバー' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベースに入り1塁走者の三塁到達に備える' },
        '1b': { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '二遊間が中継へ出た空きの二塁ベースをカバー！' },
        c:    { role: 'BASE',  to: { x: 0.50, y: 0.84 }, text: '本塁を守り中継役へ「ホーム！」「三塁！」と指示' },
        p:    { role: 'BACK',  to: { x: 0.55, y: 0.94 }, text: '本塁後方（または三塁後方）へ全力バックアップ' },
        rf:   { role: 'BACK',  to: { x: 0.68, y: 0.38 }, text: '二塁・一塁の送球乱れに備えて内野寄りへ詰める' }
      }
    },
    {
      id: 'r1_bunt',
      chip: '1塁・送りバント',
      badge: '走者1塁 × 一塁線送りバント',
      hitZone: { x: 0.62, y: 0.72, label: 'バント' },
      summary: '一塁線へのバントは一塁手・投手が前へチャージ！空いた一塁は二塁手がカバーし、遊撃手が二塁、三塁手が三塁を守ります。',
      ballTo: { x: 0.62, y: 0.72 },
      runners: [
        { label: '走1', from: { x: 0.76, y: 0.58 }, to: { x: 0.50, y: 0.34 } },
        { label: '打',  from: { x: 0.44, y: 0.84 }, to: { x: 0.72, y: 0.62 } }
      ],
      moves: {
        '1b': { role: 'FIELD', to: { x: 0.62, y: 0.71 }, text: '打球へ素早く突っ込み捕球→カバーに入った二塁手へ送球' },
        p:    { role: 'BACK',  to: { x: 0.56, y: 0.70 }, text: '一塁線寄りへ詰めつつ一塁手が捕ったら邪魔せずカバー' },
        '2b': { role: 'BASE',  to: { x: 0.76, y: 0.58 }, text: '空いた一塁ベースへ全力で入り打者走者をアウトにする！' },
        ss:   { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '二塁ベースカバーに入り1塁走者のオーバーランを警戒' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベースを守り1塁走者の三塁進塁（好走塁）を阻止' },
        c:    { role: 'BASE',  to: { x: 0.50, y: 0.84 }, text: '本塁付近で「ファースト！」と大きく送球先を指示' },
        rf:   { role: 'BACK',  to: { x: 0.86, y: 0.50 }, text: '一塁送球の延長線上（一塁後方）へ全力バックアップ！' },
        cf:   { role: 'BACK',  to: { x: 0.50, y: 0.25 }, text: '二塁方向への送球逸れに備えて二塁後方へ詰める' },
        lf:   { role: 'BACK',  to: { x: 0.20, y: 0.46 }, text: '三塁ベース後方へ詰めて走者の三塁狙いに備える' }
      }
    },
    {
      id: 'r0_1b',
      chip: '走者なし・一塁ゴロ',
      badge: '走者なし × ファーストゴロ（投手一塁カバー）',
      hitZone: { x: 0.70, y: 0.48, label: '一ゴロ' },
      summary: '一塁手がベースから離れて捕球したら、投手が一塁ベースカバーへ一直線にダッシュ！右翼手と捕手は一塁後方へバックアップします。',
      ballTo: { x: 0.70, y: 0.48 },
      runners: [
        { label: '打', from: { x: 0.44, y: 0.84 }, to: { x: 0.72, y: 0.62 } }
      ],
      moves: {
        '1b': { role: 'FIELD', to: { x: 0.69, y: 0.48 }, text: '打球を捕球し、ベースカバーに来た投手へふわっとトス送球' },
        p:    { role: 'BASE',  to: { x: 0.76, y: 0.58 }, text: '一塁線沿いへ弧を描いて走り、一塁ベースカバーで捕球！' },
        '2b': { role: 'BACK',  to: { x: 0.60, y: 0.38 }, text: '一塁手が弾いた打球のカバー＆二塁付近をケア' },
        ss:   { role: 'BASE',  to: { x: 0.50, y: 0.34 }, text: '悪送球に備えて二塁ベースカバーへ入る' },
        '3b': { role: 'BASE',  to: { x: 0.24, y: 0.58 }, text: '三塁ベース付近を守り全体の動きを確認' },
        c:    { role: 'BACK',  to: { x: 0.80, y: 0.70 }, text: '一塁線の後方へ全力で走りトス逸れをバックアップ！' },
        rf:   { role: 'BACK',  to: { x: 0.85, y: 0.44 }, text: '一塁手・二塁手の後ろ（ライト線寄り）へ全力カバー' },
        cf:   { role: 'BACK',  to: { x: 0.56, y: 0.24 }, text: '二塁後方へ詰めて送球乱れに備える' },
        lf:   { role: 'BACK',  to: { x: 0.24, y: 0.35 }, text: '三塁・遊撃方向へ少し詰めて次のプレーに備える' }
      }
    }
  ];

  function stopCoverAnim() {
    if (coverRafId) {
      cancelAnimationFrame(coverRafId);
      coverRafId = null;
    }
  }

  function updateCoverModeButtons() {
    const playBtn = $('btn-cover-play');
    const boardBtn = $('btn-cover-board');
    if (playBtn) playBtn.classList.toggle('ctrl-primary', coverMode === 'ANIM');
    if (boardBtn) boardBtn.classList.toggle('ctrl-primary', coverMode === 'BOARD');
  }

  function renderCoverChips() {
    const wrap = $('cover-preset-chips');
    if (!wrap) return;
    wrap.innerHTML = '';
    COVER_PRESETS.forEach((pr, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cover-chip' + (idx === coverPresetIdx ? ' active' : '');
      b.textContent = pr.chip;
      b.addEventListener('click', () => selectCoverPreset(idx, true));
      wrap.appendChild(b);
    });
  }

  function renderCoverPosFilter() {
    const wrap = $('cover-pos-filter');
    if (!wrap) return;
    wrap.innerHTML = '';
    const items = [{ id: 'ALL', label: '全員(9人)' }].concat(
      Object.entries(COVER_HOME_POS).map(([id, hp]) => ({ id, label: `${hp.num}${hp.short}` }))
    );
    items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cover-pos-btn' + (coverFocusPos === it.id ? ' active' : '');
      b.textContent = it.label;
      b.addEventListener('click', () => {
        coverFocusPos = it.id;
        renderCoverPosFilter();
        renderCoverRoles();
        drawCoverCanvas();
      });
      wrap.appendChild(b);
    });
  }

  function renderCoverRoles() {
    const pr = COVER_PRESETS[coverPresetIdx];
    const badge = $('cover-canvas-badge');
    if (badge) badge.textContent = pr.badge;

    const banner = $('cover-focus-banner');
    if (banner) {
      if (coverFocusPos === 'ALL') {
        banner.innerHTML = `<strong>全体ポイント：</strong>${escapeHtml(pr.summary)}`;
      } else {
        const hp = COVER_HOME_POS[coverFocusPos];
        const mv = pr.moves[coverFocusPos];
        const rm = COVER_ROLE_META[mv.role];
        banner.innerHTML = `<strong>${hp.num} ${escapeHtml(hp.name)}【${escapeHtml(rm.label)}】：</strong>${escapeHtml(mv.text)}`;
      }
    }

    const grid = $('cover-roles-grid');
    if (!grid) return;
    grid.innerHTML = '';
    Object.entries(COVER_HOME_POS).forEach(([id, hp]) => {
      const mv = pr.moves[id];
      const rm = COVER_ROLE_META[mv.role];
      const card = document.createElement('div');
      card.className = 'cover-role-card' + (coverFocusPos === id ? ' active' : '');
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.innerHTML =
        `<div class="cover-role-head">` +
          `<span>${hp.num} ${escapeHtml(hp.name)}</span>` +
          `<span class="cover-role-tag" style="background:${rm.color}">${escapeHtml(rm.label)}</span>` +
        `</div>` +
        `<div class="cover-role-desc">${escapeHtml(mv.text)}</div>`;
      const toggleFocus = () => {
        coverFocusPos = (coverFocusPos === id) ? 'ALL' : id;
        renderCoverPosFilter();
        renderCoverRoles();
        drawCoverCanvas();
      };
      card.addEventListener('click', toggleFocus);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleFocus();
        }
      });
      grid.appendChild(card);
    });
  }

  function startCoverAnimLoop() {
    stopCoverAnim();
    coverLastTs = performance.now();
    const tick = (now) => {
      if (!coverOpen || coverMode !== 'ANIM') {
        coverRafId = null;
        return;
      }
      const dt = Math.min(0.05, (now - coverLastTs) / 1000);
      coverLastTs = now;
      coverAnimT += dt / 1.35;
      drawCoverCanvas();
      if (coverAnimT < 1.05) {
        coverRafId = requestAnimationFrame(tick);
      } else {
        coverAnimT = 1;
        drawCoverCanvas();
        coverRafId = null;
      }
    };
    coverRafId = requestAnimationFrame(tick);
  }

  function selectCoverPreset(idx, startAnim = true) {
    coverPresetIdx = idx;
    if (startAnim) {
      coverMode = 'ANIM';
      coverAnimT = 0;
    } else {
      coverMode = 'BOARD';
      coverAnimT = 1;
    }
    renderCoverChips();
    renderCoverRoles();
    updateCoverModeButtons();
    drawCoverCanvas();
    if (coverMode === 'ANIM') startCoverAnimLoop();
    else stopCoverAnim();
  }

  function drawCoverArrow(ctx, x1, y1, x2, y2, color, width, dashed, alpha, endOffset, startOffset) {
    const totalDist = Math.hypot(x2 - x1, y2 - y1);
    if (totalDist < 6) return;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);

    const tipDist = totalDist - endOffset;
    if (tipDist <= startOffset + 2) return;

    const sx = x1 + ux * startOffset;
    const sy = y1 + uy * startOffset;
    const tx = x1 + ux * tipDist;
    const ty = y1 + uy * tipDist;

    const head = Math.max(8, width * 3.2);
    const shaftEndDist = Math.max(startOffset, tipDist - head * 0.72);
    const ex = x1 + ux * shaftEndDist;
    const ey = y1 + uy * shaftEndDist;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (shaftEndDist > startOffset + 1) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = width + 2;
      ctx.lineCap = 'round';
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - head * Math.cos(ang - 0.48), ty - head * Math.sin(ang - 0.48));
    ctx.lineTo(tx - head * Math.cos(ang + 0.48), ty - head * Math.sin(ang + 0.48));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.1;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.restore();
  }

  function drawCoverCanvas() {
    const canvas = $('cover-canvas');
    if (!canvas || !coverOpen) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const w = rect.width;
    const h = rect.height;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scale = w / 360;
    const toPx = (pt) => ({ x: pt.x * w, y: pt.y * h });
    const lerpVal = (a, b, t) => a + (b - a) * t;
    const eased = coverMode === 'BOARD' ? 1 : (1 - Math.pow(1 - Math.min(1, coverAnimT), 3));
    const pr = COVER_PRESETS[coverPresetIdx];

    // Field background
    const home = toPx({ x: 0.50, y: 0.84 });
    const first = toPx({ x: 0.76, y: 0.58 });
    const second = toPx({ x: 0.50, y: 0.34 });
    const third = toPx({ x: 0.24, y: 0.58 });

    ctx.fillStyle = '#1b4332';
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(w * 0.04, h * 0.36);
    ctx.quadraticCurveTo(w * 0.50, h * 0.01, w * 0.96, h * 0.36);
    ctx.closePath();
    ctx.fillStyle = '#2d6a4f';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.58, w * 0.30, 0, Math.PI * 2);
    ctx.fillStyle = '#c9935b';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(home.x, home.y - h * 0.06);
    ctx.lineTo(first.x - w * 0.05, first.y);
    ctx.lineTo(second.x, second.y + h * 0.05);
    ctx.lineTo(third.x + w * 0.05, third.y);
    ctx.closePath();
    ctx.fillStyle = '#2d6a4f';
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(home.x, home.y); ctx.lineTo(w * 0.04, h * 0.36);
    ctx.moveTo(home.x, home.y); ctx.lineTo(w * 0.96, h * 0.36);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(home.x, home.y); ctx.lineTo(first.x, first.y);
    ctx.lineTo(second.x, second.y); ctx.lineTo(third.x, third.y);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#b98149';
    ctx.beginPath(); ctx.arc(w * 0.50, h * 0.60, 7 * scale, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    [first, second, third].forEach((b) => {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-4.5 * scale, -4.5 * scale, 9 * scale, 9 * scale);
      ctx.restore();
    });
    ctx.beginPath();
    ctx.moveTo(home.x, home.y + 4 * scale);
    ctx.lineTo(home.x - 4.5 * scale, home.y);
    ctx.lineTo(home.x - 4.5 * scale, home.y - 4 * scale);
    ctx.lineTo(home.x + 4.5 * scale, home.y - 4 * scale);
    ctx.lineTo(home.x + 4.5 * scale, home.y);
    ctx.closePath();
    ctx.fill();

    // Direct-tap hit zone markers
    COVER_PRESETS.forEach((item, i) => {
      const hp = toPx(item.hitZone);
      const isAct = i === coverPresetIdx;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, (isAct ? 13 : 10) * scale, 0, Math.PI * 2);
      ctx.fillStyle = isAct ? 'rgba(250, 204, 21, 0.30)' : 'rgba(255, 255, 255, 0.16)';
      ctx.fill();
      ctx.strokeStyle = isAct ? '#facc15' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = (isAct ? 2 : 1.2) * scale;
      ctx.setLineDash(isAct ? [] : [3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = isAct ? '#fef08a' : 'rgba(255,255,255,0.88)';
      ctx.font = `bold ${7.2 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.hitZone.label, hp.x, hp.y);
      ctx.restore();
    });

    // Batted ball trajectory
    const ballEnd = toPx(pr.ballTo);
    const ballT = Math.min(1, eased * 1.6);
    const ballCur = { x: lerpVal(home.x, ballEnd.x, ballT), y: lerpVal(home.y, ballEnd.y, ballT) };
    ctx.save();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(home.x, home.y);
    ctx.lineTo(ballCur.x, ballCur.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath(); ctx.arc(ballCur.x, ballCur.y, 4.5 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    // Runners
    pr.runners.forEach((rn) => {
      const p0 = toPx(rn.from);
      const p2 = toPx(rn.to);
      let cur;
      if (rn.via) {
        const p1 = toPx(rn.via);
        if (eased < 0.5) {
          const k = eased / 0.5;
          cur = { x: lerpVal(p0.x, p1.x, k), y: lerpVal(p0.y, p1.y, k) };
        } else {
          const k = (eased - 0.5) / 0.5;
          cur = { x: lerpVal(p1.x, p2.x, k), y: lerpVal(p1.y, p2.y, k) };
        }
      } else {
        cur = { x: lerpVal(p0.x, p2.x, eased), y: lerpVal(p0.y, p2.y, eased) };
      }
      ctx.save();
      ctx.globalAlpha = coverFocusPos === 'ALL' ? 0.92 : 0.42;
      ctx.fillStyle = '#f97316';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 * scale;
      ctx.beginPath(); ctx.arc(cur.x, cur.y, 8 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${7.5 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rn.label, cur.x, cur.y);
      ctx.restore();
    });

    // Draw 9 fielders in two passes (focused fielder last on top)
    const ordered = Object.entries(COVER_HOME_POS).sort(([a], [b]) => {
      if (a === coverFocusPos) return 1;
      if (b === coverFocusPos) return -1;
      return 0;
    });

    // Pass 1: ghost start positions + destination arrows
    ordered.forEach(([id, hp]) => {
      const mv = pr.moves[id];
      const rm = COVER_ROLE_META[mv.role];
      const isFocused = coverFocusPos === 'ALL' || coverFocusPos === id;
      const alpha = isFocused ? 1.0 : 0.20;
      const r = (coverFocusPos === id ? 11.0 : 9.0) * scale;

      const pStart = toPx(hp);
      const pEnd = toPx(mv.to);
      const pCur = { x: lerpVal(pStart.x, pEnd.x, eased), y: lerpVal(pStart.y, pEnd.y, eased) };

      if (Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) > 6) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.52;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2 * scale;
        ctx.setLineDash([2, 2]);
        ctx.beginPath(); ctx.arc(pStart.x, pStart.y, 5.5 * scale, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      const arrowTarget = coverMode === 'BOARD' ? pEnd : pCur;
      drawCoverArrow(
        ctx, pStart.x, pStart.y, arrowTarget.x, arrowTarget.y,
        rm.color, (coverFocusPos === id ? 3.4 : 2.3) * scale, rm.dash, alpha,
        r + 1.6 * scale, 4.0 * scale
      );
    });

    // Pass 2: player circles at current position
    ordered.forEach(([id, hp]) => {
      const mv = pr.moves[id];
      const rm = COVER_ROLE_META[mv.role];
      const isFocused = coverFocusPos === 'ALL' || coverFocusPos === id;
      const alpha = isFocused ? 1.0 : 0.20;
      const r = (coverFocusPos === id ? 11.0 : 9.0) * scale;

      const pStart = toPx(hp);
      const pEnd = toPx(mv.to);
      const pCur = { x: lerpVal(pStart.x, pEnd.x, eased), y: lerpVal(pStart.y, pEnd.y, eased) };

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = rm.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = (coverFocusPos === id ? 2.4 : 1.7) * scale;
      ctx.beginPath(); ctx.arc(pCur.x, pCur.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${8.0 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hp.short, pCur.x, pCur.y);
      ctx.restore();
    });
  }

  function openCover(pushHash = true) {
    stopAnimation();
    boardOpen = false;
    coverOpen = true;
    $('list-view').classList.add('hidden');
    $('detail-view').classList.add('hidden');
    $('board-view').classList.add('hidden');
    $('cover-view').classList.remove('hidden');

    renderCoverChips();
    renderCoverPosFilter();
    renderCoverRoles();
    updateCoverModeButtons();

    if (pushHash && location.hash !== '#covering') {
      history.pushState({ cover: true }, '', '#covering');
    }
    window.scrollTo(0, 0);
    requestAnimationFrame(drawCoverCanvas);
    setTimeout(drawCoverCanvas, 60);
    if (coverMode === 'ANIM') startCoverAnimLoop();
  }

  function closeCover(fromPopState = false) {
    stopCoverAnim();
    coverOpen = false;
    $('cover-view').classList.add('hidden');
    $('list-view').classList.remove('hidden');
    if (!fromPopState && location.hash === '#covering') {
      history.pushState({}, '', location.pathname + location.search);
    }
  }

  function bindCoverEvents() {
    const openBtn = $('btn-cover');
    const backBtn = $('btn-cover-back');
    const playBtn = $('btn-cover-play');
    const boardBtn = $('btn-cover-board');
    const canvas = $('cover-canvas');

    if (openBtn) openBtn.addEventListener('click', () => openCover(true));
    if (backBtn) backBtn.addEventListener('click', () => closeCover(false));

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        coverMode = 'ANIM';
        coverAnimT = 0;
        updateCoverModeButtons();
        startCoverAnimLoop();
      });
    }
    if (boardBtn) {
      boardBtn.addEventListener('click', () => {
        stopCoverAnim();
        coverMode = 'BOARD';
        coverAnimT = 1;
        updateCoverModeButtons();
        drawCoverCanvas();
      });
    }
    if (canvas) {
      canvas.addEventListener('click', (e) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width;
        const ny = (e.clientY - rect.top) / rect.height;
        let bestIdx = -1;
        let bestDist = 0.085;
        COVER_PRESETS.forEach((pr, i) => {
          const d = Math.hypot(nx - pr.hitZone.x, ny - pr.hitZone.y);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        });
        if (bestIdx >= 0) {
          selectCoverPreset(bestIdx, true);
        }
      });
    }
  }

  init();
})();
