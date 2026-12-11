/* ============================================================
 * 凡人修仙 · 主逻辑层
 * 负责：界面渲染 / 行动调度 / 战斗流程 / 弹窗 / 存档 UI
 * 原则：先调用 Engine 结算并存档，再由 Anim 播放表现。
 * ============================================================ */
(function (global) {
  'use strict';
  const C = global.CONFIG;
  const E = global.Engine;
  const A = global.Anim;
  const $ = function (id) { return document.getElementById(id); };

  const BOXES = {
    startMask: 'startBox', infoMask: 'infoBox', savesMask: 'savesBox',
    settingsMask: 'settingsBox', eventMask: 'eventBox', battleMask: 'battleBox',
    mapMask: 'mapBox', endingMask: 'endingBox'
  };

  const TABS = [
    { id: 'attr', name: '属性' }, { id: 'bag', name: '背包' },
    { id: 'tech', name: '功法' }, { id: 'equip', name: '装备' },
    { id: 'craft', name: '丹器' }, { id: 'sect', name: '宗门' },
    { id: 'quest', name: '任务' }, { id: 'shop', name: '坊市' }
  ];

  const SKILL_UNLOCK = {
    1: ['回春术', '护体金光'], 2: ['神识刺'], 3: ['五雷正法'],
    4: ['疗伤诀'], 5: ['御剑术'], 6: ['五雷正法'], 7: ['疗伤诀']
  };

  /* 图像版：区域 -> 场景大图 */
  const REGION_ART = {
    '青云山': 'scene-qingyun.webp',
    '黑风林': 'scene-heifeng.webp',
    '落霞谷': 'scene-luoxia.webp',
    '妖兽山脉': 'scene-yaoshou.webp',
    '古战场': 'scene-guzhanc.webp',
    '幽冥秘境': 'scene-youming.webp'
  };
  /* 图像版：敌人关键词 -> 战斗背景 / 立绘 */
  const BATTLE_ART = [
    { keys: ['鬼', '幽冥', '怨'], bg: 'scene-youming.webp', fig: 'enemy-beast.webp' },
    { keys: ['战场', '将', '骸'], bg: 'scene-guzhanc.webp', fig: 'enemy-beast.webp' },
    { keys: ['熊', '山脉'], bg: 'scene-yaoshou.webp', fig: 'enemy-beast.webp' },
    { keys: ['蛇', '炎', '霞'], bg: 'scene-luoxia.webp', fig: 'enemy-beast.webp' },
    { keys: ['狼', '风'], bg: 'scene-heifeng.webp', fig: 'enemy-beast.webp' }
  ];
  let lastSceneArt = '';

  /* ============ 图形化：图标映射 ============ */
  const ITEM_ICON = {
    '聚气丹': '🟣', '回春丹': '🟢', '筑基丹': '🔵', '破障丹': '🟡',
    '洗髓丹': '⚪', '寿元丹': '🟠', '渡劫丹': '🔴',
    '灵草': '🌿', '百年灵草': '🌱', '妖丹': '🔮', '铁矿': '⛏️', '灵泉': '💧', '法宝碎片': '💠',
    '铁剑': '🗡️', '青锋剑': '⚔️', '玄铁重剑': '🛡️', '布衣': '🧥', '护身法袍': '🥋', '玉佩': '📿', '飞剑': '🚀',
    '引气诀': '📜', '青元剑诀': '📕', '长春功': '📗', '玄清诀': '📘', '大衍诀': '📙', '天衍道典': '📔', '太上忘情诀': '📖'
  };
  const SKILL_ICON = {
    '火球术': '🔥', '御剑术': '🗡️', '回春术': '💚', '护体金光': '✨',
    '神识刺': '🧠', '五雷正法': '⚡', '疗伤诀': '💊'
  };
  const STAT_ICON = {
    '攻击': '⚔️', '防御': '🛡️', '身法': '💨', '命中': '🎯', '闪避': '🌀',
    '暴击': '💥', '根骨': '🦴', '悟性': '🧠', '神识': '👁️', '体质': '💪', '气运': '🍀', '意志': '🔥'
  };
  const LOG_ICON = {
    gain: '✨', loss: '💢', event: '❔', breakthrough: '⬆️', system: '📌', normal: '•'
  };
  function gIcon(id) { return ITEM_ICON[id] || itemIcon({ id: id }); }
  function skIcon(id) { return SKILL_ICON[id] || '✦'; }

  /* 从日志文本中提炼「数字」做图形化摘要 */
  function logSummary(text) {
    const nums = String(text).match(/\d+/g);
    return nums && nums.length ? nums.slice(0, 2).join('/') : '';
  }

  let started = false;
  let actionLock = false;
  let currentTab = 'attr';
  let battle = null;
  let battleBusy = false;
  let rerollLeft = 3;
  let tempRng = null;
  let tempStats = null;
  let tempQual = null;
  let renderedLogs = 0;
  let toastTimer = 0;
  let particleReady = false;

  /* ============================================================
   * 通用工具
   * ============================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function openMask(id) { A.modalIn($(id), $(BOXES[id])); }
  function closeMask(id) { A.modalOut($(id), $(BOXES[id])); }
  function isOpen(id) { return $(id).classList.contains('show'); }

  function ensureState() {
    if (!E.state) return;
    const p = E.state.player;
    if (!p.statuses) p.statuses = {};
    if (!p.skillProf) p.skillProf = {};
    if (!p.flags) p.flags = {};
    if (!p.learnedTechs) p.learnedTechs = ['引气诀'];
    if (!E.state.settings) E.state.settings = { autoBattle: true, speed: 1, skipBattle: false, noShake: false, noParticles: false };
  }
  function saveGame(slot) {
    if (!E.state) return false;
    ensureState();
    E.state.logs = E.logs.slice(-100);
    E.state.settings.speed = A.speed;
    E.state.settings.autoBattle = $('chkAuto').checked;
    return E.save(slot);
  }
  function itemIcon(item) {
    if (!item) return '📦';
    if (item.kind === 'pill') return '💊';
    if (item.kind === 'technique') return '📖';
    if (item.kind === 'equip') {
      return ({ '武器': '⚔️', '衣服': '👘', '护符': '📿', '法宝': '🗡️' })[item.equipSlot] || '⚙️';
    }
    if (item.kind === 'material') {
      if (item.id.indexOf('草') >= 0) return '🌿';
      if (item.id.indexOf('铁') >= 0 || item.id.indexOf('矿') >= 0) return '⛏️';
      if (item.id.indexOf('丹') >= 0) return '🔮';
      if (item.id.indexOf('泉') >= 0) return '💧';
      return '🧱';
    }
    return '📦';
  }
  function qualityColor(id) { return C.QUALITY_COLOR[id] || '#9aa9c4'; }
  function realmAdvanceText() {
    const p = E.state.player;
    const need = E.needExp();
    if (!isFinite(need)) return '已至飞升';
    if (E.canBreakthrough()) return '可突破';
    return '还需 ' + Math.max(0, Math.ceil(need - p.cultivation));
  }

  /* 通用信息弹窗：buttons = [{label, cls, fn}] */
  function showInfo(title, html, buttons) {
    $('infoTitle').textContent = title;
    $('infoBody').innerHTML = html;
    const wrap = $('infoActions');
    wrap.innerHTML = '';
    (buttons || [{ label: '知道了', cls: 'gold', fn: null }]).forEach(function (b) {
      const btn = document.createElement('button');
      btn.className = 'big-btn ' + (b.cls || '');
      btn.textContent = b.label;
      btn.addEventListener('click', function () {
        if (b.fn) b.fn();
        if (b.close !== false) closeMask('infoMask');
      });
      wrap.appendChild(btn);
    });
    openMask('infoMask');
  }

  /* ============================================================
   * 启动 / 角色创建
   * ============================================================ */
  function showStart() {
    started = false;
    document.body.classList.add('prestart');
    const slots = E.getSlots();
    const any = slots.some(Boolean);
    const box = $('startSaves');
    box.innerHTML = '';
    if (any) {
      slots.forEach(function (s, i) {
        if (!s) return;
        const btn = document.createElement('button');
        btn.className = 'quick-save';
        btn.innerHTML = '<b>槽 ' + (i + 1) + '</b><span>' + esc(s.player.name) + ' · ' +
          esc(global.realmName(s.player.realmTier, s.player.layer)) + '</span><em>第' + s.date.year + '年' + (s.date.month + 1) + '月</em>';
        btn.addEventListener('click', function () { loadGame(i); });
        box.appendChild(btn);
      });
    } else {
      box.innerHTML = '<div class="empty">尚无存档，踏入仙途开启第一世。</div>';
    }
    $('btnContinue').disabled = !any;
    $('btnLoadStart').disabled = !any;
    $('startWelcome').style.display = '';
    $('createForm').style.display = 'none';
    if (!$('startMask').classList.contains('show')) openMask('startMask');
  }

  function rollPreview() {
    if (!tempRng) tempRng = new global.RNG(E.newSeed(), 0);
    const oldRng = E.rng;
    E.rng = tempRng;
    tempStats = E.rollStats();
    tempQual = E.rollQualification();
    E.rng = oldRng;
    renderPreview();
  }
  function renderPreview() {
    const g = $('statGrid');
    g.innerHTML = Object.keys(tempStats).map(function (k) {
      return '<div class="stat-cell"><span>' + k + '</span><b>' + tempStats[k] + '</b></div>';
    }).join('');
    $('qualPreview').textContent = tempQual.id;
    $('qualPreview').style.color = tempQual.color;
    $('qualDesc').textContent = '修行速度 ×' + tempQual.mul.toFixed(2);
    $('rerollLeft').textContent = rerollLeft;
    $('btnReroll').disabled = rerollLeft <= 0;
  }

  function createCharacter() {
    const name = ($('inpName').value || '').trim().slice(0, 8) || '无名';
    E.createCharacter(name, tempStats);
    // 让预览资质与最终角色一致
    E.state.player.qualification = tempQual.id;
    E.state.player.qualMul = tempQual.mul;
    E.recalcDerived();
    E.state.player.hp = E.state.player.maxHp;
    E.state.player.mp = E.state.player.maxMp;
    ensureState();
    saveGame(0);
    beginGame();
    A.banner('踏入仙途', '#e8c46a', '炼气一层 · ' + name);
    toast('已保存至槽 1');
  }

  function beginGame() {
    started = true;
    document.body.classList.remove('prestart');
    renderedLogs = 0;
    ensureState();
    if (!particleReady) { global.initParticleCanvas(); particleReady = true; }
    A.setSpeed(E.state.settings.speed || 1);
    $('chkAuto').checked = E.state.settings.autoBattle !== false;
    syncSpeedUI(A.speed);
    syncSettingsUI();
    renderAll();
    if (isOpen('startMask')) closeMask('startMask');
  }

  function loadGame(slot) {
    if (!E.load(slot)) { toast('该槽位没有存档'); return; }
    const kept = (E.state.logs || []).slice();
    E.logs = kept;
    E.log('读取存档成功。当前 ' + E.realmLabel() + '，位于' + E.state.player.location + '。', 'system');
    started = true;
    document.body.classList.remove('prestart');
    renderedLogs = 0;
    ensureState();
    if (!particleReady) { global.initParticleCanvas(); particleReady = true; }
    A.setSpeed(E.state.settings.speed || 1);
    $('chkAuto').checked = E.state.settings.autoBattle !== false;
    syncSpeedUI(A.speed);
    syncSettingsUI();
    closeMask('startMask');
    if (isOpen('savesMask')) closeMask('savesMask');
    renderAll();
    toast('已读取槽 ' + (slot + 1));
  }

  /* ============================================================
   * 渲染
   * ============================================================ */
  function renderTop() {
    const p = E.state.player;
    const need = E.needExp();
    $('pName').textContent = p.name;
    $('pRealm').textContent = E.realmLabel() + (p.sect ? ' · ' + p.sect + p.sectRank : '');
    $('expText').textContent = Math.floor(p.cultivation) + ' / ' + (isFinite(need) ? need : '∞');
    $('expBar').style.width = (isFinite(need) ? Math.min(100, p.cultivation / need * 100) : 100) + '%';
    $('hpText').textContent = p.hp + ' / ' + p.maxHp;
    $('hpBar').style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
    $('mpText').textContent = p.mp + ' / ' + p.maxMp;
    $('mpBar').style.width = Math.max(0, p.mp / p.maxMp * 100) + '%';
    $('moodText').textContent = p.mood;
    $('moodBar').style.width = Math.max(0, Math.min(100, p.mood)) + '%';
    $('stoneText').textContent = p.spiritStones;
    $('lifeText').textContent = p.age + ' / ' + p.lifespan;
    $('dateText').textContent = '第' + E.state.date.year + '年' + (E.state.date.month + 1) + '月' + (E.state.date.day + 1) + '日';
    $('locText').textContent = p.location;
    $('rmName').textContent = p.location;
    const reg = C.REGIONS[p.location];
    $('rmDesc').textContent = reg ? reg.desc : '';
    $('breakHint').textContent = realmAdvanceText();
    $('btnBreakthrough').classList.toggle('ready', E.canBreakthrough());
  }

  function renderActions() {
    const box = $('actionList');
    box.innerHTML = C.ACTIONS.map(function (a) {
      return '<button class="act-btn ' + (a.id === 'hunt' || a.id === 'explore' ? 'hot' : '') + '" data-act="' + a.id + '" title="' + esc(a.name) + ' · ' + esc(a.desc) + '">' +
        '<span class="ico">' + a.icon + '</span><span class="txt"><b>' + a.name + '</b></span>' +
        (a.days ? '<span class="days">' + a.days + '日</span>' : '') + '</button>';
    }).join('');
  }

  function setArt(el, file) {
    if (!el || !file) return;
    const url = 'url("assets/' + file + '")';
    if (el.style.backgroundImage === url) return;
    el.classList.add('swap');
    setTimeout(function () {
      el.style.backgroundImage = url;
      requestAnimationFrame(function () { el.classList.remove('swap'); });
    }, 260);
  }

  function renderScene() {
    const p = E.state.player;
    const reg = C.REGIONS[p.location] || C.REGIONS['青云山'];
    $('sceneTag').textContent = p.location;
    $('sceneSub').textContent = E.realmLabel() + ' · ' + (p.sect ? p.sect + p.sectRank : '散修');
    $('sceneDesc').textContent = reg.desc;
    const prog = p.regionProgress[p.location] || 0;
    $('regionBar').style.width = prog + '%';
    $('regionText').textContent = prog + '%';

    // 图像版：场景大图 + 全局底图随区域切换
    const art = REGION_ART[p.location] || 'scene-qingyun.webp';
    if (art !== lastSceneArt) {
      lastSceneArt = art;
      setArt($('sceneArt'), art);
      setArt($('worldBg'), art);
    }
  }

  function renderLog(force) {
    const list = $('logList');
    if (force || renderedLogs > E.logs.length) { list.innerHTML = ''; renderedLogs = 0; }
    for (let i = renderedLogs; i < E.logs.length; i++) {
      const l = E.logs[i];
      const div = document.createElement('div');
      div.className = 'log-item ' + (l.type || 'normal');
      div.title = esc(l.text);
      const sum = logSummary(l.text);
      div.innerHTML = '<span class="log-date">' + esc(l.date) + '</span>' +
        '<span class="log-ico">' + LOG_ICON[l.type] + '</span>' +
        (sum ? '<span class="log-num">' + sum + '</span>' : '');
      list.appendChild(div);
    }
    renderedLogs = E.logs.length;
    $('logCount').textContent = E.logs.length + ' 条';
    requestAnimationFrame(function () { list.scrollTop = list.scrollHeight; });
  }

  function renderTabs() {
    $('panelTabs').innerHTML = TABS.map(function (t) {
      return '<button data-tab="' + t.id + '" class="' + (t.id === currentTab ? 'on' : '') + '">' + t.name + '</button>';
    }).join('');
  }

  function renderPanel() {
    renderTabs();
    const fn = {
      attr: paneAttr, bag: paneBag, tech: paneTech, equip: paneEquip,
      craft: paneCraft, sect: paneSect, quest: paneQuest, shop: paneShop
    }[currentTab];
    $('panelBody').innerHTML = fn ? fn() : '';
  }

  function statCell(icon, val, color, tip) {
    return '<div class="ic-cell" title="' + esc(tip) + '"><span class="ic-emoji">' + icon + '</span><b' + (color ? ' style="color:' + color + '"' : '') + '>' + val + '</b></div>';
  }
  function paneAttr() {
    const p = E.state.player;
    const main = [
      statCell('⚔️', p.atk, '#e8c46a', '攻击 ' + p.atk),
      statCell('🛡️', p.def, '#7fd4dd', '防御 ' + p.def),
      statCell('💨', p.spd, '', '身法 ' + p.spd),
      statCell('🎯', p.hit, '', '命中 ' + p.hit),
      statCell('🌀', Math.round(p.dodge), '', '闪避 ' + Math.round(p.dodge)),
      statCell('💥', Math.round(p.crit * 100) + '%', '', '暴击率 ' + Math.round(p.crit * 100) + '%'),
      statCell('🌟', '×' + p.qualMul.toFixed(2), '#e8c46a', '修炼倍率 ' + p.qualMul.toFixed(2)),
      statCell('🏅', p.contribution, '', '宗门贡献 ' + p.contribution)
    ].join('');
    const six = ['根骨', '悟性', '神识', '体质', '气运', '意志'].map(function (k) {
      return statCell(STAT_ICON[k], p.stats[k], '', k + ' ' + p.stats[k]);
    }).join('');
    const rec = [
      statCell('⚔️', E.state.stats.battles + '/' + E.state.stats.wins, '', '战斗/胜场'),
      statCell('⬆️', E.state.stats.breakthroughs, '', '突破次数'),
      statCell('📅', E.state.stats.daysPassed, '', '历练时日'),
      statCell('🧪', p.alchemyLevel + '/' + p.forgeLevel, '', '炼丹/炼器等级')
    ].join('');
    return '<div class="ic-grid ic-grid-4">' + main + '</div>' +
      '<div class="ic-sep"></div><div class="ic-grid ic-grid-3">' + six + '</div>' +
      '<div class="ic-sep"></div><div class="ic-grid ic-grid-4">' + rec + '</div>';
  }

  function itemTile(it, actLabel) {
    const cfg = C.ITEMS[it.id] || {};
    let act = '', data = '';
    if (cfg.kind === 'pill') {
      const unusable = it.id === '筑基丹' || it.id === '破障丹' || it.id === '渡劫丹';
      act = unusable ? '突破' : '服'; data = 'data-act="use" data-id="' + esc(it.id) + '"' + (unusable ? ' disabled' : '');
    } else if (cfg.kind === 'equip') { act = '穿'; data = 'data-act="wear" data-id="' + esc(it.id) + '"'; }
    else if (cfg.kind === 'technique') { act = '习'; data = 'data-act="learn" data-id="' + esc(it.id) + '"'; }
    return '<div class="item-tile" title="' + esc(it.id) + (cfg.desc ? ' · ' + esc(cfg.desc) : '') + '">' +
      '<span class="it-q" style="background:' + qualityColor(cfg.quality) + '"></span>' +
      '<span class="it-icon">' + gIcon(it.id) + '</span>' +
      '<span class="it-qty">×' + it.qty + '</span>' +
      (act ? '<button class="it-act" ' + data + '>' + act + '</button>' : '') +
      '<span class="it-name">' + esc(it.id) + '</span></div>';
  }
  function paneBag() {
    const p = E.state.player;
    if (!p.inventory.length) return '<div class="empty">空空如也</div>';
    return '<div class="item-grid">' + p.inventory.map(function (it) { return itemTile(it); }).join('') + '</div>';
  }

  function gradeStars(g) {
    const n = { '凡阶':1,'黄阶':2,'玄阶':3,'地阶':4,'天阶':5,'仙阶':6 }[g] || 1;
    return '★'.repeat(n) + '☆'.repeat(6 - n);
  }
  function paneTech() {
    const p = E.state.player;
    const tech = C.TECHNIQUES[p.mainTechnique] || C.TECHNIQUES['引气诀'];
    const learned = (p.learnedTechs || ['引气诀']).map(function (id) {
      const t = C.TECHNIQUES[id];
      if (!t) return '';
      const on = id === p.mainTechnique;
      return '<div class="tech-tile' + (on ? ' on' : '') + '" title="' + esc(id) + ' · ' + esc(t.grade) + '"' + (on ? '' : ' data-act="settech" data-id="' + esc(id) + '"') + '>' +
        '<span class="tt-star">' + gradeStars(t.grade) + '</span><span class="tt-icon">' + gIcon(id) + '</span><span class="tt-name">' + esc(id) + '</span></div>';
    }).join('');
    const skills = p.skills.map(function (id) {
      const s = C.SKILLS[id];
      if (!s) return '';
      return '<div class="skill-tile" title="' + esc(id) + ' · 熟练 ' + (p.skillProf[id] || 0) + '">' +
        '<span class="st-ico" style="color:' + s.color + '">' + skIcon(id) + '</span>' +
        '<span class="st-name">' + esc(id) + '</span><b class="st-prof">' + (p.skillProf[id] || 0) + '</b></div>';
    }).join('');
    const cost = p.techLevel * 500;
    return '<div class="tech-hero" title="' + esc(tech.desc) + '">' +
      '<span class="th-icon">' + gIcon(p.mainTechnique) + '</span>' +
      '<div class="th-info"><div class="th-stars">' + gradeStars(tech.grade) + '</div><div class="th-lv">Lv.' + p.techLevel + '</div></div>' +
      '<button class="th-up" data-act="uptech" ' + (p.techLevel >= 10 ? 'disabled' : '') + ' title="参悟，花费 ' + cost + ' 灵石">⬆<em>💰' + cost + '</em></button></div>' +
      '<div class="ic-label">功法</div><div class="tech-grid">' + learned + '</div>' +
      '<div class="ic-label">技能</div><div class="skill-grid">' + (skills || '<div class="empty">尚无技能</div>') + '</div>';
  }

  function paneEquip() {
    const p = E.state.player;
    const slotIcon = { '武器': '⚔️', '衣服': '🧥', '护符': '📿', '法宝': '🚀' };
    const slots = ['武器', '衣服', '护符', '法宝'].map(function (s) {
      const eq = p.equipment[s];
      const cfg = eq ? C.ITEMS[eq.id] : null;
      return '<div class="equip-tile' + (eq ? ' filled' : '') + '" title="' + (eq ? esc(eq.id) : s + '（空）') + '">' +
        '<span class="eq-slot-ico">' + slotIcon[s] + '</span>' +
        (eq ? '<span class="eq-icon">' + gIcon(eq.id) + '</span>' +
          (eq.level ? '<span class="eq-plus">+' + eq.level + '</span>' : '') +
          '<span class="eq-stat">' + (cfg.atk ? '⚔' + cfg.atk : '') + ' ' + (cfg.def ? '🛡' + cfg.def : '') + '</span>' +
          '<button class="eq-up" data-act="enhance" data-slot="' + s + '" title="强化，消耗铁矿">⬆</button>'
          : '<span class="eq-empty">+</span>') + '</div>';
    }).join('');
    const owned = p.inventory.filter(function (it) {
      const cfg = C.ITEMS[it.id];
      return cfg && cfg.kind === 'equip';
    });
    const list = owned.length ? '<div class="item-grid">' + owned.map(function (it) { return itemTile(it); }).join('') + '</div>' : '<div class="empty">背包中暂无装备</div>';
    return '<div class="equip-grid">' + slots + '</div><div class="ic-label">可用装备</div>' + list;
  }

  function recipeRows(recipes, act) {
    const p = E.state.player;
    return Object.keys(recipes).map(function (id) {
      const r = recipes[id];
      const mats = Object.keys(r.materials).map(function (m) {
        const have = E.itemCount(m), need = r.materials[m];
        return '<span class="mat-chip' + (have < need ? ' lack' : '') + '" title="' + esc(m) + ' ' + have + '/' + need + '">' +
          gIcon(m) + '<b>' + have + '/' + need + '</b></span>';
      }).join('');
      const rate = act === 'forge' ? E.forgeRate(p.forgeLevel) : E.alchemyRate(id);
      const locked = (act === 'forge' ? p.forgeLevel : p.alchemyLevel) < r.level;
      const pct = Math.round(rate * 100);
      return '<div class="recipe-card' + (locked ? ' locked' : '') + '">' +
        '<div class="rc-head"><span class="rc-icon">' + gIcon(id) + '</span>' +
        '<div class="rc-rate"><div class="rc-ring" style="--pct:' + pct + '"><span>' + pct + '%</span></div></div>' +
        (locked ? '<span class="rc-lock">🔒' + r.level + '</span>' : '') + '</div>' +
        '<div class="rc-name">' + esc(id) + '</div>' +
        '<div class="rc-mats">' + mats + '</div>' +
        '<button class="rc-btn" data-act="' + act + '" data-id="' + esc(id) + '" ' + (locked ? 'disabled' : '') + '>' + (act === 'forge' ? '⚒ 炼器' : '⚗ 炼丹') + '</button></div>';
    }).join('');
  }
  function paneCraft() {
    const p = E.state.player;
    return '<div class="ic-label">炼丹 <span>Lv.' + p.alchemyLevel + ' · ' + p.alchemyExp + '/10</span></div>' +
      '<div class="recipe-grid">' + recipeRows(C.RECIPES, 'alchemy') + '</div>' +
      '<div class="ic-label">炼器 <span>Lv.' + p.forgeLevel + ' · ' + p.forgeExp + '/10</span></div>' +
      '<div class="recipe-grid">' + recipeRows(C.FORGE_RECIPES, 'forge') + '</div>';
  }

  function paneSect() {
    const p = E.state.player;
    if (!p.sect) {
      return '<div class="empty">散修 · 炼气三层可入宗门</div>' +
        '<div style="display:flex;justify-content:center;margin-top:12px"><button class="big-btn gold" data-act="joinsect">🏯 加入青云宗</button></div>';
    }
    const rank = C.SECT.ranks.find(function (r) { return r.id === p.sectRank; }) || C.SECT.ranks[0];
    const ex = C.SECT.exchange.map(function (e, i) {
      return '<div class="ex-row"><span class="ex-ico">' + gIcon(e.id) + '</span><b>×' + e.qty + '</b>' +
        '<em>🏅' + e.contribution + '</em>' +
        '<button class="mini-btn" data-act="exchange" data-idx="' + i + '" ' + (p.contribution < e.contribution ? 'disabled' : '') + '>换</button></div>';
    }).join('');
    return '<div class="sect-hero"><span class="sh-ico">🏯</span><div class="sh-info"><b>' + esc(p.sect) + '</b><span>' + esc(p.sectRank) + '</span></div>' +
      '<div class="sh-num"><span>💰</span><b>' + rank.salary + '</b><em>/月</em></div>' +
      '<div class="sh-num"><span>🏅</span><b>' + p.contribution + '</b></div></div>' +
      '<div class="ic-label">贡献兑换</div>' + ex +
      '<div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="big-btn ghost" data-act="leavesect">叛出</button></div>';
  }

  function paneQuest() {
    const p = E.state.player;
    if (!p.sect) return '<div class="empty">入宗门后每月可领任务</div>';
    const typeIcon = { '采集': '🌿', '击杀': '⚔️', '探索': '🧭', '炼丹': '⚗️', '炼器': '⚒️' };
    const cards = p.quests.map(function (q, i) {
      const pct = Math.min(100, q.progress / q.need * 100);
      return '<div class="quest-card"><div class="quest-top"><span class="q-ico">' + (typeIcon[q.type] || '📋') + '</span>' +
        '<b title="' + esc(q.title) + '">' + esc(q.title) + '</b>' +
        '<em>🏅' + q.reward.contribution + ' 💰' + q.reward.stones + '</em></div>' +
        '<div class="quest-prog"><div class="bar"><i style="width:' + pct + '%"></i></div><span>' + q.progress + '/' + q.need + '</span></div>' +
        '<div class="quest-foot">' + (q.done
          ? (q.claimed ? '<span class="done-tag">✓ 已领</span>' : '<button class="mini-btn" data-act="claim" data-idx="' + i + '">领取</button>')
          : '') + '</div></div>';
    }).join('');
    return cards || '<div class="empty">暂无任务</div>';
  }

  function paneShop() {
    const stock = E.state.shop.stock || {};
    const rows = C.SHOP_GOODS.filter(function (id) { return (stock[id] || 0) > 0; }).map(function (id) {
      const it = C.ITEMS[id];
      const price = Math.ceil(it.price * C.SHOP_RULES.buyMul);
      return '<div class="shop-tile" title="' + esc(id) + ' · 存 ' + stock[id] + '">' +
        '<span class="st-q" style="background:' + qualityColor(it.quality) + '"></span>' +
        '<span class="st-icon">' + gIcon(id) + '</span><span class="st-stock">×' + stock[id] + '</span>' +
        '<span class="st-price">💰' + price + '</span>' +
        '<button class="st-buy" data-act="buy" data-id="' + esc(id) + '" ' + (E.state.player.spiritStones < price ? 'disabled' : '') + '>买</button>' +
        '<span class="st-name">' + esc(id) + '</span></div>';
    }).join('');
    const sell = E.state.player.inventory.filter(function (it) { return C.ITEMS[it.id]; }).map(function (it) {
      const price = Math.floor(C.ITEMS[it.id].price * C.SHOP_RULES.sellMul);
      return '<div class="shop-tile" title="持有 ' + it.qty + '">' +
        '<span class="st-icon">' + gIcon(it.id) + '</span><span class="st-stock">×' + it.qty + '</span>' +
        '<span class="st-price">💰+' + price + '</span>' +
        '<button class="st-buy sell" data-act="sell" data-id="' + esc(it.id) + '">卖</button>' +
        '<span class="st-name">' + esc(it.id) + '</span></div>';
    }).join('');
    return '<div class="ic-label">购入 <span>💰' + E.state.player.spiritStones + '</span></div>' +
      '<div class="shop-grid">' + (rows || '<div class="empty">已售罄</div>') + '</div>' +
      '<div class="ic-label">出售</div><div class="shop-grid">' + (sell || '<div class="empty">无可售物品</div>') + '</div>';
  }

  function renderAll() {
    if (!E.state) return;
    ensureState();
    renderTop();
    renderScene();
    renderLog();
    renderPanel();
  }

  /* ============================================================
   * 行动调度
   * ============================================================ */
  function guard() {
    if (!started || !E.state || E.state.ending) return false;
    if (actionLock || A.locked > 0 || isOpen('battleMask')) return false;
    return true;
  }

  function runAction(id) {
    if (!guard()) return;
    // 纯界面类行动
    if (id === 'shop') { currentTab = 'shop'; renderPanel(); return; }
    if (id === 'alchemy' || id === 'forge') { currentTab = 'craft'; renderPanel(); return; }
    if (id === 'quest') { currentTab = 'quest'; renderPanel(); return; }

    if (id === 'hunt' || id === 'explore') {
      const r = E.hunt(id === 'explore');
      saveGame();
      renderAll();
      startBattle(r.enemy, id === 'explore' ? '秘境' : '历练');
      return;
    }

    actionLock = true;
    A.resetSkip();
    A.lock();
    A.enqueue(async function () {
      let res = null;
      const startTotal = E.state.date.totalDays;
      try {
        if (id === 'meditate') res = E.meditate();
        else if (id === 'herb' || id === 'mine') res = E.gather(id);
        else if (id === 'rest') res = doRest();
        else res = { ok: false };
        E.checkEnding();
        saveGame();
        syncSpeedUI(A.speed);
        if (id === 'meditate') {
          // 打坐：先逐日推进时间，走完三日再显示修为
          await playMeditation(startTotal, res);
        }
        renderAll();
        if (id !== 'meditate') await playActionAnim(id, res);
        await afterAction(id, res);
      } catch (e) {
        console.error('[action]', e);
        toast('行动出错，请查看控制台');
      } finally {
        actionLock = false;
        A.unlock();
        renderAll();
      }
    });
  }

  function doRest() {
    const p = E.state.player;
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    p.mood = Math.min(100, p.mood + 5);
    E.advanceDays(1);
    E.log('休息一日，气血、灵力尽复，心境 +5。', 'gain');
    return { rest: true };
  }

  /* 日期显示：由 totalDays 推导 */
  function dateLabel(totalDays) {
    const R = C.RULES;
    const perYear = R.daysPerMonth * R.monthsPerYear;
    const t = Math.max(0, totalDays || 0);
    const year = Math.floor(t / perYear) + 1;
    const month = Math.floor((t % perYear) / R.daysPerMonth) + 1;
    const day = t % R.daysPerMonth + 1;
    return { year: year, month: month, day: day, text: '第' + year + '年' + month + '月' + day + '日' };
  }

  /* 闭关逐日推进：时间一天天走，走完才给经验 */
  async function playMeditation(startTotal, res) {
    const wrap = document.createElement('div');
    wrap.className = 'meditation-wrap';
    wrap.innerHTML =
      '<div class="med-halo"></div>' +
      '<div class="med-seal">闭</div>' +
      '<div class="med-title">闭 关 三 日</div>' +
      '<div class="med-date" id="medDate"></div>' +
      '<div class="med-dots" id="medDots"><i></i><i></i><i></i></div>' +
      '<div class="med-hint">灵气运转，静心吐纳…</div>';
    document.body.appendChild(wrap);
    await A.fadeIn(wrap, 320);

    const dateEl = wrap.querySelector('#medDate');
    const dots = wrap.querySelectorAll('#medDots i');
    // 时间一天一天推进：第 1/2/3 天
    for (let d = 1; d <= 3; d++) {
      const label = dateLabel(startTotal + d);
      dateEl.textContent = label.text;
      dateEl.classList.remove('tick');
      void dateEl.offsetWidth;
      dateEl.classList.add('tick');
      if (dots[d - 1]) dots[d - 1].classList.add('on');
      if (!A.skipRequested) await A.waitSkippable(650);
    }
    // 三日后才显示经验
    const gain = document.createElement('div');
    gain.className = 'med-gain';
    gain.textContent = '修为 +' + res.gain;
    wrap.appendChild(gain);
    A.gatherParticles(wrap);
    await A.fadeIn(gain, 280);
    if (!A.skipRequested) await A.waitSkippable(520);
    await A.fadeOut(wrap, 260);
    wrap.remove();
  }

  async function playActionAnim(id, res) {
    const scene = $('scene');
    if (id === 'meditate') {
      // 经验展示已并入 playMeditation，这里只补粒子
      A.gatherParticles(scene);
    } else if (id === 'herb' || id === 'mine') {
      await A.floatText(scene, '+' + res.qty + ' ' + res.item, '#7ad19a');
    } else if (id === 'rest') {
      await A.floatText(scene, '气血充盈', '#7ad19a');
    }
  }

  async function afterAction(id, res) {
    const ending = E.checkEnding();
    if (ending) { showEnding(ending); return; }
    const ev = E.maybeEvent(id === 'explore');
    if (ev) showEvent(ev);
  }

  /* ============================================================
   * 界面面板操作
   * ============================================================ */
  function panelAction(act, id, idx, slot) {
    if (!guard()) return;
    const p = E.state.player;
    let r = null;
    if (act === 'use') r = E.usePill(id);
    else if (act === 'wear') {
      const cfg = C.ITEMS[id];
      if (!cfg || cfg.kind !== 'equip') return;
      const old = p.equipment[cfg.equipSlot];
      p.equipment[cfg.equipSlot] = { id: id, level: 0 };
      E.removeItem(id, 1);
      if (old) E.addItem(old.id, 1);
      E.recalcDerived();
      E.log('穿戴了 ' + id + '。', 'system');
      r = { ok: true };
    } else if (act === 'learn' || act === 'settech') {
      if (!p.learnedTechs) p.learnedTechs = ['引气诀'];
      if (p.learnedTechs.indexOf(id) < 0) p.learnedTechs.push(id);
      const wasNew = p.mainTechnique !== id;
      p.mainTechnique = id;
      p.techLevel = 1;
      E.removeItem(id, 1);
      E.log('研习《' + id + '》，已设为主修功法。', 'gain');
      r = { ok: true };
      if (wasNew) A.banner('习得《' + id + '》', '#e8c46a');
    } else if (act === 'uptech') {
      const cost = p.techLevel * 500;
      if (p.techLevel >= 10) { toast('功法已至第十层'); return; }
      if (p.spiritStones < cost) { toast('灵石不足，需要 ' + cost); return; }
      p.spiritStones -= cost;
      p.techLevel++;
      E.log('参悟《' + p.mainTechnique + '》，功法层级提升至 ' + p.techLevel + '。', 'gain');
      r = { ok: true };
      toast('参悟成功');
    } else if (act === 'enhance') r = E.enhance(slot);
    else if (act === 'alchemy' || act === 'forge') {
      r = act === 'alchemy' ? E.alchemy(id) : E.forge(id);
      if (r.ok) {
        A.enqueue(function () {
          if (r.success) return A.banner('炼制成功 · ' + id, '#e8c46a');
          return r.blast ? (A.flash('#8b1a1a', 240), A.banner('炸炉', '#c86a6a')) : A.banner('炼制失败', '#c86a6a');
        });
      }
    } else if (act === 'buy') r = E.buy(id, 1);
    else if (act === 'sell') r = E.sell(id, 1);
    else if (act === 'claim') r = E.completeQuest(idx);
    else if (act === 'exchange') r = E.exchangeContribution(idx);
    else if (act === 'joinsect') r = E.joinSect();
    else if (act === 'leavesect') {
      showInfo('叛出宗门', '<p>叛出后将清空贡献、声望 -50，且每月不再领取俸禄。确定吗？</p>', [
        { label: '再想想', cls: 'ghost' },
        { label: '确定叛出', cls: 'danger', fn: function () { E.leaveSect(); saveGame(); renderAll(); toast('已叛出宗门'); } }
      ]);
      return;
    }
    if (r && r.ok === false && r.reason) { toast(r.reason); return; }
    if (r && r.ok !== false) { learnTechniqueItems(); saveGame(); renderAll(); }
  }

  function learnTechniqueItems() {
    const inv = E.state.player.inventory.slice();
    inv.forEach(function (it) {
      const cfg = C.ITEMS[it.id];
      if (!cfg || cfg.kind !== 'technique') return;
      if (!E.state.player.learnedTechs) E.state.player.learnedTechs = ['引气诀'];
      if (E.state.player.learnedTechs.indexOf(it.id) < 0) {
        E.state.player.learnedTechs.push(it.id);
        E.log('习得功法《' + it.id + '》。', 'gain');
      }
      E.removeItem(it.id, 1);
    });
  }

  /* ============================================================
   * 突破
   * ============================================================ */
  function doBreakthrough() {
    if (!guard()) return;
    if (!E.canBreakthrough()) {
      showInfo('尚不可突破', '<p>当前修为 <span class="highlight">' + Math.floor(E.state.player.cultivation) + '</span>，' +
        '突破需要 <span class="highlight">' + E.needExp() + '</span>。<br>继续打坐、服丹或历练来积累修为。</p>');
      return;
    }
    const p = E.state.player;
    const isBig = p.layer >= C.REALMS[p.realmTier].layers;
    const isTrib = p.realmTier === 8;
    const pill = isTrib ? '渡劫丹' : (isBig ? '筑基丹' : '破障丹');
    const have = E.itemCount(pill);
    const rateNow = E.breakthroughRate(false);
    const ratePill = E.breakthroughRate(true);
    const html = '<p>当前：<span class="highlight">' + E.realmLabel() + '</span> → <span class="highlight">' +
      (isTrib ? '渡劫飞升' : (isBig ? C.REALMS[p.realmTier + 1].name + ' 境' : E.realmLabel().replace(/.$/, ''))) + '</span></p>' +
      '<p>基础成功率 <span class="highlight">' + Math.round(rateNow * 100) + '%</span>' +
      (have > 0 ? '，服用' + pill + '后 <span class="highlight">' + Math.round(ratePill * 100) + '%</span>（持有 ' + have + '）' : '（无' + pill + '）') + '</p>' +
      '<p class="warn">失败将损失修为、气血与心境；大境界失败还会折寿。</p>' +
      (have > 0 ? '<label style="display:flex;gap:8px;align-items:center;font-size:12px"><input type="checkbox" id="chkUsePill" checked> 使用 ' + pill + '</label>' : '');
    showInfo('突破境界', html, [
      { label: '再等等', cls: 'ghost' },
      { label: '开始突破', cls: 'gold', close: true, fn: function () {
        const use = !!($('chkUsePill') && $('chkUsePill').checked);
        performBreakthrough(use);
      } }
    ]);
  }

  function performBreakthrough(usePill) {
    if (!guard()) return;
    const res = E.breakthrough(usePill);
    E.checkEnding();
    saveGame();
    renderAll();
    actionLock = true; A.resetSkip(); A.lock();
    A.enqueue(async function () {
      try {
        if (res.isTrib) {
          await A.tribulation(res.success, 5);
        } else if (res.isBig) {
          await A.bigBreakthrough(res.newRealm || E.realmLabel(), res.success);
        } else if (res.success) {
          await A.smallBreakthrough(res.newRealm);
        } else {
          await A.banner('突破失败', '#c86a6a', '道基受损');
        }
        if (res.success && res.isBig) {
          const p = E.state.player;
          const unlock = SKILL_UNLOCK[p.realmTier] || [];
          unlock.forEach(function (sk) {
            if (C.SKILLS[sk] && p.skills.indexOf(sk) < 0) {
              p.skills.push(sk);
              p.skillProf[sk] = 0;
              E.log('突破后领悟新技能「' + sk + '」。', 'breakthrough');
            }
          });
          saveGame();
          renderAll();
        }
        const ending = E.checkEnding();
        if (ending) showEnding(ending);
      } catch (e) { console.error(e); }
      finally { actionLock = false; A.unlock(); renderAll(); }
    });
  }

  /* ============================================================
   * 战斗
   * ============================================================ */
  function startBattle(enemy, context) {
    battle = {
      enemy: enemy,
      context: context,
      cooldowns: {},
      playerDefending: false,
      auto: E.state.settings.autoBattle !== false,
      ended: false,
      skip: false,
      round: 0
    };
    battleBusy = false;
    A.resetSkip();
    $('battleLog').innerHTML = '';
    // 图像版：按敌人与所在区域切换战场背景
    const where = E.state.player.location;
    let bg = REGION_ART[where] || 'battle-bg.webp';
    if (context === '秘境') bg = 'scene-youming.webp';
    for (let i = 0; i < BATTLE_ART.length; i++) {
      const m = BATTLE_ART[i];
      for (let j = 0; j < m.keys.length; j++) {
        if (enemy.name.indexOf(m.keys[j]) >= 0) { bg = m.bg; break; }
      }
    }
    $('battleArt').style.backgroundImage = 'url("assets/' + bg + '")';
    appendBattleLog('遭遇 ' + enemy.name + '（Lv.' + enemy.level + '）');
    renderBattle();
    openMask('battleMask');
    A.enqueue(async function () {
      await A.battleStart($('battlePlayer'), $('battleEnemy'), enemy.name);
      renderBattle();
      if (battle.auto) {
        await A.wait(280);
        battleStep(chooseAutoAction());
      }
    });
  }

  function appendBattleLog(text, crit) {
    const d = document.createElement('div');
    if (crit) d.className = 'crit';
    d.textContent = text;
    $('battleLog').appendChild(d);
    $('battleLog').scrollTop = $('battleLog').scrollHeight;
  }

  function renderBattle() {
    if (!battle) return;
    const p = E.state.player, e = battle.enemy;
    $('battlePlayerName').textContent = p.name;
    $('battlePlayerRealm').textContent = E.realmLabel();
    $('battlePlayerHp').style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
    $('battlePlayerHpText').textContent = p.hp + ' / ' + p.maxHp;
    $('battlePlayerMp').style.width = Math.max(0, p.mp / p.maxMp * 100) + '%';
    $('battlePlayerMpText').textContent = p.mp + ' / ' + p.maxMp;
    $('battleEnemyName').textContent = e.name;
    $('battleEnemyLv').textContent = 'Lv.' + e.level + ' · ' + E.realmLabel();
    $('battleEnemyHp').style.width = Math.max(0, e.hp / e.maxHp * 100) + '%';
    $('battleEnemyHpText').textContent = e.hp + ' / ' + e.maxHp;
    $('battlePlayerStatus').innerHTML = Object.keys(p.statuses || {}).map(function (k) {
      return '<span class="status-chip">' + k + '</span>';
    }).join('');
    $('battleEnemyStatus').innerHTML = Object.keys(e.statuses || {}).map(function (k) {
      return '<span class="status-chip">' + k + '</span>';
    }).join('');
    const acts = $('battleActions');
    acts.innerHTML = '';
    const mk = function (label, action, cls) {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', function () { battleStep(action); });
      acts.appendChild(b);
      return b;
    };
    mk('⚔ 普通攻击', 'attack');
    p.skills.forEach(function (id) {
      const sk = C.SKILLS[id];
      if (!sk) return;
      const cd = battle.cooldowns[id] || 0;
      const b = mk(esc(id) + '（' + sk.mp + '灵力' + (cd ? ' · 冷却' + cd : '') + '）', { type: 'skill', id: id }, 'skill');
      b.disabled = p.mp < sk.mp || cd > 0;
    });
    mk('🛡 防御', 'defend');
    mk('🏃 逃跑', 'flee');
  }

  function chooseAutoAction() {
    const p = E.state.player;
    if (p.hp / p.maxHp < 0.35 && p.skills.indexOf('回春术') >= 0 && p.mp >= C.SKILLS['回春术'].mp && !(battle.cooldowns['回春术'] > 0)) {
      return { type: 'skill', id: '回春术' };
    }
    const order = ['五雷正法', '火球术', '神识刺', '御剑术'];
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (p.skills.indexOf(id) >= 0 && p.mp >= C.SKILLS[id].mp && !(battle.cooldowns[id] > 0)) {
        return { type: 'skill', id: id };
      }
    }
    return 'attack';
  }

  async function battleStep(action) {
    if (!battle || battle.ended || battleBusy || !isOpen('battleMask')) return;
    battleBusy = true;
    battle.round++;
    const out = E.battleTurn(battle, action);
    out.logs.forEach(function (t) { E.log(t); appendBattleLog(t, out.crit); });
    if (action && action.type === 'skill' && E.state.player.skills.indexOf(action.id) >= 0) {
      E.state.player.skillProf[action.id] = (E.state.player.skillProf[action.id] || 0) + 1;
    }
    saveGame();
    renderTop();
    renderBattle();
    renderLog();

    await A.enqueue(async function () {
      const sk = action && action.type === 'skill' ? C.SKILLS[action.id] : null;
      if (sk && sk.kind !== 'heal' && sk.kind !== 'shield') {
        await A.skillCast($('battlePlayer'), action.id, sk.color);
      }
      if (out.enemyDamage > 0) {
        if (!sk) await A.attack($('battlePlayer'), $('battleEnemy'), out.crit);
        await A.floatText($('battleEnemy'), '-' + out.enemyDamage, '#e5797d');
      }
      if (out.playerDamage > 0) {
        await A.attack($('battleEnemy'), $('battlePlayer'), false);
        await A.floatText($('battlePlayer'), '-' + out.playerDamage, '#e5797d');
      }
      if (out.heal > 0) await A.floatText($('battlePlayer'), '+' + out.heal, '#7ad19a');
      if (!battle.skip) await A.waitSkippable(160);
    });

    battleBusy = false;
    renderBattle();
    if (out.fled || out.dead || out.playerDead) { finishBattle(out); return; }
    if (battle.auto && !battle.ended) {
      await A.wait(battle.skip ? 0 : 260);
      if (battle && !battle.ended && isOpen('battleMask')) battleStep(chooseAutoAction());
    }
  }

  function finishBattle(out) {
    if (!battle || battle.ended) return;
    battle.ended = true;
    const ctx = battle.context;
    const enemy = battle.enemy;
    const skip = battle.skip;
    A.enqueue(async function () {
      if (out.dead) {
        await A.enemyDeath($('battleEnemy'));
        const reward = E.winBattle(enemy, ctx);
        saveGame();
        await A.banner('战斗胜利', '#e8c46a', '修为 +' + reward.exp + ' · 灵石 +' + reward.stones);
      } else if (out.playerDead) {
        E.loseBattle(ctx);
        saveGame();
        await A.banner('战败', '#c86a6a', '负伤而归');
      } else {
        await A.banner('脱离战斗', '#7fd4dd');
      }
      A.battleEnd();
      closeMask('battleMask');
      battle = null;
      renderAll();
      const ending = E.checkEnding();
      if (ending) { showEnding(ending); return; }
      const ev = E.maybeEvent(ctx === '秘境');
      if (ev) showEvent(ev);
    });
  }

  /* ============================================================
   * 随机事件
   * ============================================================ */
  function showEvent(ev) {
    $('eventTitle').textContent = ev.title;
    $('eventText').textContent = ev.text;
    const box = $('eventOptions');
    box.innerHTML = '';
    ev.options.forEach(function (opt, i) {
      const btn = document.createElement('button');
      btn.className = 'event-opt';
      btn.textContent = opt.label;
      if (opt.check) btn.innerHTML += '<em>' + opt.check + '检定 ' + Math.round(E.eventCheckRate(opt.check) * 100) + '%</em>';
      else if (opt.cost) btn.innerHTML += '<em>花费 ' + opt.cost + ' 灵石</em>';
      btn.addEventListener('click', function () { resolveEvent(ev, i); });
      box.appendChild(btn);
    });
    openMask('eventMask');
  }

  function resolveEvent(ev, idx) {
    const res = E.resolveEventOption(ev, idx);
    if (res.ok === false) { toast(res.reason || '无法执行'); return; }
    res.logs.forEach(function (t) { E.log(t, 'event'); });
    saveGame();
    renderAll();
    closeMask('eventMask');
    if (res.battle) {
      A.enqueue(function () {
        return A.wait(200).then(function () { startBattle(res.battle, '事件'); });
      });
      return;
    }
    if (res.logs.length) {
      A.enqueue(function () { return A.banner(res.success ? '机缘' : '际遇', res.success ? '#7ad19a' : '#c86a6a'); });
    }
  }

  /* ============================================================
   * 存档 / 设置 / 地图 / 结局
   * ============================================================ */
  function renderSlots() {
    const slots = E.getSlots();
    const box = $('slotList');
    box.innerHTML = '';
    slots.forEach(function (s, i) {
      const div = document.createElement('div');
      div.className = 'slot' + (E.state && E.state.slot === i ? ' active' : '');
      if (s) {
        const d = new Date(s.savedAt || Date.now());
        div.innerHTML = '<div class="slot-idx">' + (i + 1) + '</div><div class="slot-info"><b>' + esc(s.player.name) + ' · ' +
          esc(global.realmName(s.player.realmTier, s.player.layer)) + '</b><em>第' + s.date.year + '年' + (s.date.month + 1) + '月 · 灵石 ' + s.player.spiritStones +
          ' · 保存于 ' + d.toLocaleString('zh-CN') + '</em></div>';
        const btn1 = document.createElement('button');
        btn1.className = 'mini-btn'; btn1.textContent = '读取';
        btn1.addEventListener('click', function () { loadGame(i); });
        const btn2 = document.createElement('button');
        btn2.className = 'mini-btn plain'; btn2.textContent = '覆盖';
        btn2.addEventListener('click', function () { if (saveGame(i)) { toast('已覆盖槽 ' + (i + 1)); renderSlots(); } });
        const btn3 = document.createElement('button');
        btn3.className = 'mini-btn plain'; btn3.textContent = '删除';
        btn3.addEventListener('click', function () {
          showInfo('删除存档', '<p>确定删除槽 ' + (i + 1) + ' 的存档吗？此操作不可撤销。</p>', [
            { label: '取消', cls: 'ghost' },
            { label: '删除', cls: 'danger', fn: function () { E.deleteSlot(i); toast('已删除'); renderSlots(); if (isOpen('startMask')) showStart(); } }
          ]);
        });
        const wrap = document.createElement('div');
        wrap.className = 'slot-btns';
        wrap.appendChild(btn1); wrap.appendChild(btn2); wrap.appendChild(btn3);
        div.appendChild(wrap);
      } else {
        div.innerHTML = '<div class="slot-idx">' + (i + 1) + '</div><div class="slot-info"><b>空存档</b><em>可将当前进度保存至此</em></div>';
        const btn = document.createElement('button');
        btn.className = 'mini-btn'; btn.textContent = '保存到此';
        btn.addEventListener('click', function () {
          if (!E.state) { toast('请先开始游戏'); return; }
          if (saveGame(i)) { toast('已保存到槽 ' + (i + 1)); renderSlots(); }
        });
        div.appendChild(btn);
      }
      box.appendChild(div);
    });
  }

  function syncSpeedUI(speed) {
    document.querySelectorAll('#speedGroup button, #setSpeed button').forEach(function (b) {
      b.classList.toggle('on', Number(b.dataset.speed) === Number(speed));
    });
  }
  function syncSettingsUI() {
    const s = E.state.settings;
    $('setAuto').checked = s.autoBattle !== false;
    $('setSkip').checked = !!s.skipBattle;
    $('setNoShake').checked = !!s.noShake;
    $('setNoParticles').checked = !!s.noParticles;
  }

  function renderRegions() {
    const box = $('regionList');
    const p = E.state.player;
    box.innerHTML = Object.keys(C.REGIONS).map(function (id) {
      const r = C.REGIONS[id];
      const ok = E.regionUnlocked(id);
      const here = p.location === id;
      return '<div class="region-card ' + (here ? 'here' : '') + ' ' + (ok ? '' : 'locked') + '">' +
        '<span class="rg-ico">' + (ok ? '🏞' : '🔒') + '</span>' +
        '<div class="rg-main"><b>' + esc(id) + (here ? ' · 当前' : '') + '</b><p>' + esc(r.desc) + '</p></div>' +
        (ok && !here ? '<button class="mini-btn" data-travel="' + esc(id) + '">前往</button>' :
          (!ok ? '<span style="font-size:10px;color:#6b7a99">境界不足</span>' : '')) + '</div>';
    }).join('');
  }

  function showEnding(id) {
    const ed = C.ENDINGS[id] || C.ENDINGS.death;
    const p = E.state.player;
    $('endingTitle').textContent = ed.title;
    $('endingTitle').style.color = ed.color;
    $('endingSigil').textContent = id === 'ascend' ? '仙' : '终';
    $('endingSigil').style.color = ed.color;
    $('endingText').textContent = ed.text;
    $('endingStats').innerHTML =
      '<div><span>最终境界</span><b>' + E.realmLabel() + '</b></div>' +
      '<div><span>享年</span><b>' + p.age + ' 岁</b></div>' +
      '<div><span>历练时日</span><b>' + E.state.stats.daysPassed + '</b></div>' +
      '<div><span>战斗胜场</span><b>' + E.state.stats.wins + '</b></div>' +
      '<div><span>突破次数</span><b>' + E.state.stats.breakthroughs + '</b></div>' +
      '<div><span>灵石</span><b>' + p.spiritStones + '</b></div>';
    openMask('endingMask');
    A.burstParticles(90, ed.color);
  }

  /* ============================================================
   * 事件绑定
   * ============================================================ */
  function bindEvents() {
    // 启动页
    $('btnNewChar').addEventListener('click', function () {
      rerollLeft = 3;
      tempRng = null;
      rollPreview();
      $('startWelcome').style.display = 'none';
      $('createForm').style.display = '';
    });
    $('btnBackWelcome').addEventListener('click', function () {
      $('startWelcome').style.display = '';
      $('createForm').style.display = 'none';
    });
    $('btnReroll').addEventListener('click', function () {
      if (rerollLeft <= 0) return;
      rerollLeft--;
      rollPreview();
    });
    $('btnCreate').addEventListener('click', createCharacter);
    $('btnContinue').addEventListener('click', function () {
      const slots = E.getSlots();
      let last = -1;
      slots.forEach(function (s, i) { if (s) last = i; });
      if (last >= 0) loadGame(last);
    });
    $('btnLoadStart').addEventListener('click', function () { renderSlots(); openMask('savesMask'); });

    // 左栏行动
    $('actionList').addEventListener('click', function (e) {
      const b = e.target.closest('[data-act]');
      if (b) runAction(b.dataset.act);
    });
    $('btnMap').addEventListener('click', function () {
      if (!guard()) return;
      renderRegions(); openMask('mapMask');
    });
    $('regionList').addEventListener('click', function (e) {
      const b = e.target.closest('[data-travel]');
      if (!b) return;
      const r = E.travel(b.dataset.travel);
      if (!r.ok) { toast(r.reason); return; }
      saveGame(); renderAll(); closeMask('mapMask'); toast('已抵达 ' + b.dataset.travel);
    });

    // 右侧面板
    $('panelTabs').addEventListener('click', function (e) {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      currentTab = b.dataset.tab;
      renderPanel();
    });
    $('panelBody').addEventListener('click', function (e) {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      panelAction(b.dataset.act, b.dataset.id, b.dataset.idx === undefined ? null : Number(b.dataset.idx), b.dataset.slot);
    });

    // 底部
    $('btnBreakthrough').addEventListener('click', doBreakthrough);
    $('btnSave').addEventListener('click', function () {
      if (!guard()) return;
      toast(saveGame() ? '已保存至槽 ' + ((E.state.slot || 0) + 1) : '保存失败');
    });
    $('btnSaves').addEventListener('click', function () { renderSlots(); openMask('savesMask'); });
    $('btnSettings').addEventListener('click', function () { syncSettingsUI(); openMask('settingsMask'); });
    $('chkAuto').addEventListener('change', function () {
      E.state.settings.autoBattle = $('chkAuto').checked;
      if (battle) battle.auto = $('chkAuto').checked;
      saveGame();
      toast($('chkAuto').checked ? '自动战斗已开启' : '自动战斗已关闭');
    });
    $('speedGroup').addEventListener('click', function (e) {
      const b = e.target.closest('[data-speed]');
      if (!b) return;
      A.setSpeed(Number(b.dataset.speed));
      E.state.settings.speed = A.speed;
      syncSpeedUI(A.speed);
      saveGame();
    });
    $('setSpeed').addEventListener('click', function (e) {
      const b = e.target.closest('[data-speed]');
      if (!b) return;
      A.setSpeed(Number(b.dataset.speed));
      E.state.settings.speed = A.speed;
      syncSpeedUI(A.speed);
      saveGame();
    });

    // 设置项
    [['setAuto', 'autoBattle'], ['setSkip', 'skipBattle'], ['setNoShake', 'noShake'], ['setNoParticles', 'noParticles']].forEach(function (pair) {
      $(pair[0]).addEventListener('change', function () {
        E.state.settings[pair[1]] = $(pair[0]).checked;
        if (pair[1] === 'autoBattle') {
          $('chkAuto').checked = $(pair[0]).checked;
          if (battle) battle.auto = $(pair[0]).checked;
        }
        saveGame();
      });
    });
    $('btnExport').addEventListener('click', function () { $('ioArea').value = E.exportSave(); toast('已导出到文本框，可复制保存'); });
    $('btnImport').addEventListener('click', function () {
      const txt = $('ioArea').value.trim();
      if (!txt) { toast('请先粘贴存档文本'); return; }
      if (E.importSave(txt)) {
        E.logs = (E.state.logs || []).slice();
        started = true; renderedLogs = 0; ensureState();
        beginGame(); renderAll(); closeMask('settingsMask'); toast('存档导入成功');
      } else toast('存档格式不正确');
    });
    $('btnWipe').addEventListener('click', function () {
      showInfo('清空存档', '<p class="warn">将删除全部三个槽位的存档，无法恢复。确定吗？</p>', [
        { label: '取消', cls: 'ghost' },
        { label: '确认清空', cls: 'danger', fn: function () {
          localStorage.removeItem(E.SAVE_KEY);
          closeMask('settingsMask');
          showStart();
          toast('存档已清空');
        } }
      ]);
    });

    // 战斗
    $('btnSkipBattle').addEventListener('click', function () {
      A.requestSkip();
      if (battle) {
        battle.skip = true;
        battle.auto = true;
        $('chkAuto').checked = true;
        toast('正在跳过演出');
      }
    });

    // 结局
    $('btnEndingNew').addEventListener('click', function () {
      closeMask('endingMask');
      E.state = null;
      showStart();
    });
    $('btnEndingClose').addEventListener('click', function () { closeMask('endingMask'); });

    // 通用关闭按钮
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closeMask(b.dataset.close); });
    });

    // 快捷键：空格跳过演出
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && (A.locked > 0 || isOpen('battleMask'))) {
        e.preventDefault();
        A.requestSkip();
        if (battle) battle.skip = true;
      }
    });
  }

  /* ============================================================
   * 启动
   * ============================================================ */
  function init() {
    bindEvents();
    renderActions();
    showStart();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.XianGame = { renderAll: renderAll, saveGame: saveGame, Engine: E, Anim: A };
})(window);
