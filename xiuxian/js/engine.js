/* ============================================================
 * 凡人修仙 · 核心引擎
 * 纯逻辑层：不碰 DOM、不碰动画。所有行动先在此结算并存档。
 * 随机全部走 RNG（保存 seed + rngCount，可复现）。
 * ============================================================ */
(function (global) {
  'use strict';
  const C = global.CONFIG;
  const R = C.RULES;

  /* ---------- 可复现随机数（mulberry32） ---------- */
  function RNG(seed, count) {
    this.seed = seed >>> 0;
    this.count = count || 0;
  }
  RNG.prototype.next = function () {
    // 先按 count 快进，保证读档后可复现
    let t = (this.seed + this.count * 0x6D2B79F5) >>> 0;
    this.count++;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  RNG.prototype.float = function (a, b) { return a + (b - a) * this.next(); };
  RNG.prototype.int = function (a, b) { return Math.floor(this.float(a, b + 1)); };
  RNG.prototype.pick = function (arr) { return arr[Math.floor(this.next() * arr.length)]; };
  RNG.prototype.chance = function (p) { return this.next() < p; };
  RNG.prototype.shuffle = function (arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /* ---------- 引擎 ---------- */
  const Engine = {
    state: null,
    rng: null,
    logs: [],

    /* 新建随机种子 */
    newSeed: function () { return (Math.random() * 0xFFFFFFFF) >>> 0; },

    /* 角色创建：六维总和 60，单项 5~15，可重掷 */
    rollStats: function () {
      const s = {};
      const keys = ['根骨', '悟性', '神识', '体质', '气运', '意志'];
      let remain = R.sixStatsTotal;
      keys.forEach((k, i) => {
        const left = keys.length - i - 1;
        const min = R.sixStatMin, max = R.sixStatMax;
        const lo = Math.max(min, remain - max * left);
        const hi = Math.min(max, remain - min * left);
        s[k] = this.rng.int(lo, hi);
        remain -= s[k];
      });
      return s;
    },

    rollQualification: function () {
      const r = this.rng.next();
      let acc = 0;
      for (const q of C.QUALIFICATIONS) {
        acc += q.prob;
        if (r <= acc) return q;
      }
      return C.QUALIFICATIONS[0];
    },

    createCharacter: function (name, rerolledStats) {
      const seed = this.newSeed();
      this.rng = new RNG(seed, 0);
      const stats = rerolledStats || this.rollStats();
      const qual = this.rollQualification();
      const realm = C.REALMS[0];

      const state = {
        version: 1,
        seed: seed,
        rngCount: 0,
        createdAt: Date.now(),
        date: { year: 1, month: 0, day: 0, totalDays: 0 },
        player: {
          name: name || '无名',
          age: R.startAge,
          realmTier: 0,
          layer: 1,
          cultivation: 0,
          stats: stats,
          qualification: qual.id,
          qualMul: qual.mul,
          hp: 0, maxHp: 0,
          mp: 0, maxMp: 0,
          mood: R.moodStart,
          lifespan: realm.lifespan,
          spiritStones: 50,
          contribution: 0,
          reputation: 0,
          location: '青云山',
          sect: null,
          sectRank: null,
          inventory: [{ id: '聚气丹', qty: 2 }, { id: '回春丹', qty: 3 }, { id: '灵草', qty: 2 }],
          equipment: { '武器': null, '衣服': null, '护符': null, '法宝': null },
          skills: ['火球术'],
          skillProf: { '火球术': 0 },
          mainTechnique: '引气诀',
          techLevel: 1,
          alchemyLevel: 1,
          alchemyExp: 0,
          forgeLevel: 1,
          forgeExp: 0,
          regionProgress: { '青云山': 0 },
          pillUsed: {},
          xisuiUsed: 0,
          shouyuanUsed: 0,
          quests: [],
          flags: {},
          killedThisMonth: 0
        },
        shop: { stock: {}, month: 1 },
        settings: { autoBattle: true, speed: 1, skipBattle: false, noShake: false, noParticles: false },
        stats: { battles: 0, wins: 0, breakthroughs: 0, daysPassed: 0 },
        ending: null
      };
      this.state = state;
      this.logs = [];
      this.recalcDerived();
      state.player.hp = state.player.maxHp;
      state.player.mp = state.player.maxMp;
      this.refreshShop();
      this.rollQuests();
      this.log('你出生于青云山脚，自幼向往修仙之道。今日踏入仙途，一切从炼气一层开始。', 'system');
      this.save();
      return state;
    },

    /* 派生属性 */
    recalcDerived: function () {
      const p = this.state.player;
      const tier = p.realmTier;
      const st = p.stats;
      const eq = p.equipment;
      let atkEq = 0, defEq = 0;
      Object.keys(eq).forEach(slot => {
        const it = eq[slot];
        if (it && C.ITEMS[it.id]) {
          const base = C.ITEMS[it.id];
          const mul = 1 + 0.1 * (it.level || 0);
          atkEq += (base.atk || 0) * mul;
          defEq += (base.def || 0) * mul;
        }
      });
      p.maxHp = Math.round(50 + st['根骨'] * 8 + st['体质'] * 12 + tier * 100);
      p.maxMp = Math.round(30 + st['神识'] * 8 + st['悟性'] * 5 + tier * 80);
      p.atk = Math.round(5 + st['根骨'] * 1.2 + atkEq + tier * 10);
      p.def = Math.round(3 + st['体质'] * 1.5 + defEq + tier * 8);
      p.spd = Math.round(5 + st['神识'] * 1.0 + tier * 3);
      p.hit = Math.round(80 + st['神识'] * 2);
      p.dodge = Math.round(5 + p.spd * 0.5);
      p.crit = Math.min(R.critMax, R.critBase + st['气运'] * R.critPerQiyun);
      p.critMul = R.critMul;
      p.hp = Math.min(p.hp, p.maxHp);
      p.mp = Math.min(p.mp, p.maxMp);
    },

    /* 当前境界名 */
    realmLabel: function () { return global.realmName(this.state.player.realmTier, this.state.player.layer); },

    /* 修为需求 */
    needExp: function () { return global.calcNeed(this.state.player.realmTier, this.state.player.layer); },

    /* 日志 */
    log: function (text, type) {
      const d = this.state ? this.state.date : { year: 1, month: 1, day: 1 };
      const entry = {
        id: Date.now() + Math.random(),
        date: '第' + d.year + '年' + (d.month + 1) + '月' + (d.day + 1) + '日',
        text: text,
        type: type || 'normal'
      };
      this.logs.push(entry);
      if (this.logs.length > R.logMax) this.logs.splice(0, this.logs.length - R.logMax);
      return entry;
    },

    /* ---------- 时间推进 ---------- */
    advanceDays: function (days) {
      const d = this.state.date;
      const oldYear = d.year, oldMonth = d.month;
      d.totalDays += days;
      this.state.player.age = R.startAge + Math.floor(d.totalDays / (R.daysPerMonth * R.monthsPerYear));
      d.year = Math.floor(d.totalDays / (R.daysPerMonth * R.monthsPerYear)) + 1;
      d.month = Math.floor((d.totalDays % (R.daysPerMonth * R.monthsPerYear)) / R.daysPerMonth);
      d.day = d.totalDays % R.daysPerMonth;
      this.state.stats.daysPassed += days;

      const events = [];
      if (d.year !== oldYear) events.push({ type: 'year', year: d.year, age: this.state.player.age });
      if (d.month !== oldMonth) {
        events.push({ type: 'month', month: d.month + 1 });
        this.refreshShop();
        this.rollQuests();
        this.paySalary();
      }
      return events;
    },

    paySalary: function () {
      const p = this.state.player;
      if (!p.sect || !p.sectRank) return;
      const rank = C.SECT.ranks.find(r => r.id === p.sectRank);
      if (rank && rank.salary > 0) {
        p.spiritStones += rank.salary;
        this.log('宗门俸禄发放：灵石 +' + rank.salary, 'gain');
      }
    },

    /* ---------- 坊市 ---------- */
    refreshShop: function () {
      const stock = {};
      const month = this.state.date.month + 1;
      C.SHOP_GOODS.forEach(id => {
        stock[id] = this.rng.int(C.SHOP_RULES.stockMin, C.SHOP_RULES.stockMax);
      });
      this.state.shop = { stock: stock, month: month };
    },

    rollQuests: function () {
      const p = this.state.player;
      const pool = C.QUEST_TEMPLATES.slice();
      const picked = this.rng.shuffle(pool).slice(0, 3).map(q => {
        let target = q.target;
        if (!target) {
          const reg = C.REGIONS[p.location];
          const yields = reg ? reg.yields : ['灵草'];
          target = this.rng.pick(yields);
        }
        return {
          id: q.id + '_' + this.state.date.totalDays,
          title: q.title,
          type: q.type,
          target: target,
          need: q.need,
          progress: 0,
          reward: q.reward,
          done: false
        };
      });
      p.quests = picked;
    },

    /* ---------- 背包 ---------- */
    addItem: function (id, qty) {
      const p = this.state.player;
      if (id === '灵石') { p.spiritStones += qty; return; }
      const found = p.inventory.find(x => x.id === id);
      if (found) found.qty += qty;
      else p.inventory.push({ id: id, qty: qty });
    },
    removeItem: function (id, qty) {
      const p = this.state.player;
      const found = p.inventory.find(x => x.id === id);
      if (!found || found.qty < qty) return false;
      found.qty -= qty;
      if (found.qty <= 0) p.inventory = p.inventory.filter(x => x !== found);
      return true;
    },
    itemCount: function (id) {
      const f = this.state.player.inventory.find(x => x.id === id);
      return f ? f.qty : 0;
    },

    /* ---------- 修炼 ---------- */
    meditate: function () {
      const p = this.state.player;
      const tech = C.TECHNIQUES[p.mainTechnique] || C.TECHNIQUES['引气诀'];
      const gradeMul = C.GRADE_MUL[tech.grade] || 1;
      const techMul = gradeMul * (1 + 0.1 * (p.techLevel - 1));
      const envMul = p.flags.cave ? C.ENV_MUL['洞府'] : (p.flags.spiritVein ? C.ENV_MUL['灵脉'] : C.ENV_MUL['普通']);
      const moodMul = 0.8 + p.mood / R.cultivationMoodDiv;
      const rand = this.rng.float(R.cultivationRandomMin, R.cultivationRandomMax);
      const gain = Math.round(
        (R.cultivationBase + p.stats['根骨'] * R.cultivationPerGanzu + p.realmTier * R.cultivationPerTier)
        * techMul * envMul * p.qualMul * moodMul * rand
      );
      p.cultivation += gain;
      p.mood = Math.min(100, p.mood + 1);
      p.mp = Math.min(p.maxMp, p.mp + Math.round(p.maxMp * 0.2));
      const timeEv = this.advanceDays(3);
      this.log('打坐三日的吐纳，运转《' + p.mainTechnique + '》，修为 +' + gain + '。', 'gain');
      return { gain: gain, timeEvents: timeEv, cultivation: p.cultivation };
    },

    /* ---------- 突破 ---------- */
    canBreakthrough: function () {
      const p = this.state.player;
      if (p.realmTier >= 8) return false;
      return p.cultivation >= this.needExp();
    },

    breakthroughRate: function (usePill) {
      const p = this.state.player;
      const realm = C.REALMS[p.realmTier];
      const isBigLayer = p.layer >= realm.layers;
      let rate;
      if (isBigLayer) {
        rate = realm.bigRate !== null ? realm.bigRate : 0.9;
        rate += p.stats['悟性'] * R.breakWuxingBonus;
        rate += p.stats['气运'] * R.breakQiYunBonus;
        rate += (p.mood / 100) * R.breakMoodBonus;
        const tech = C.TECHNIQUES[p.mainTechnique];
        if (tech) rate += (C.GRADE_ORDER.indexOf(tech.grade) || 0) * 0.01;
      } else {
        rate = R.smallBreakBase - R.smallBreakPerLayer * (p.layer - 1);
        rate += p.stats['悟性'] * R.breakWuxingBonus;
        rate += (p.mood / 100) * R.breakMoodBonus;
      }
      if (p.mood < R.moodLowThreshold) rate += R.moodLowPenalty;
      if (usePill) {
        const isTrib = p.realmTier === 8;
        const pill = isTrib ? '渡劫丹' : (isBigLayer ? '筑基丹' : '破障丹');
        if (this.itemCount(pill) > 0) rate += R.pillBonus[pill] || 0;
      }
      return Math.max(R.breakRateMin, Math.min(R.breakRateMax, rate));
    },

    breakthrough: function (usePill) {
      const p = this.state.player;
      const realm = C.REALMS[p.realmTier];
      const isBigLayer = p.layer >= realm.layers;
      const isTrib = p.realmTier === 8;
      const rate = this.breakthroughRate(usePill);
      const need = this.needExp();

      if (usePill) {
        const pill = isTrib ? '渡劫丹' : (isBigLayer ? '筑基丹' : '破障丹');
        if (this.itemCount(pill) > 0) this.removeItem(pill, 1);
      }
      p.cultivation -= need;
      p.cultivation = Math.max(0, p.cultivation);
      const timeEv = this.advanceDays(isTrib ? 7 : 1);
      const success = this.rng.chance(rate);
      const result = { success: success, rate: rate, isBig: isBigLayer, isTrib: isTrib, timeEvents: timeEv, oldRealm: this.realmLabel(), newRealm: '', statsGained: null };

      if (success) {
        if (isBigLayer) {
          p.realmTier++;
          p.layer = 1;
          const nr = C.REALMS[p.realmTier];
          p.lifespan = nr.lifespan + (p.shouyuanUsed * 10);
          ['根骨','悟性','神识','体质','气运','意志'].forEach(k => p.stats[k] += 5);
          this.log('大境界突破成功！踏入 ' + nr.name + ' 境，寿元上限提升至 ' + p.lifespan + ' 年。', 'breakthrough');
        } else {
          p.layer++;
          ['根骨','悟性','神识','体质','气运','意志'].forEach(k => p.stats[k] += 1);
          this.log('小层突破成功，修为精进至 ' + this.realmLabel() + '。', 'breakthrough');
        }
        // 多余修为最多保留下一层需求的 50%
        const nextNeed = this.needExp();
        p.cultivation = Math.min(p.cultivation, Math.round(nextNeed * R.breakthroughCarryMax));
        this.recalcDerived();
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        p.mood = Math.min(100, p.mood + 5);
        this.state.stats.breakthroughs++;
        result.newRealm = this.realmLabel();
        result.statsGained = isBigLayer ? 5 : 1;
        if (p.realmTier >= 9) {
          this.state.ending = 'ascend';
          this.log('飞升成功！你已超脱凡尘，成就仙道。', 'breakthrough');
        }
      } else {
        p.cultivation = Math.max(0, p.cultivation - need * 0.3);
        p.hp = Math.max(1, Math.round(p.hp * (isBigLayer ? 0.5 : 0.7)));
        p.mood = Math.max(0, p.mood - 10);
        if (isTrib) {
          p.lifespan = Math.max(p.age + 1, p.lifespan - 10);
          p.mood = Math.max(0, p.mood - 20);
          this.log('渡劫失败！重伤，寿元 -10 年，心境 -20，可重整旗鼓再试。', 'loss');
        } else if (isBigLayer) {
          p.lifespan = Math.max(p.age + 1, p.lifespan - 1);
          this.log('大境界突破失败：气血 -50%，心境 -10，寿元 -1 年。', 'loss');
        } else {
          this.log('小层突破失败：气血 -30%，心境 -10。', 'loss');
        }
      }
      result.cultivation = p.cultivation;
      return result;
    },

    /* ---------- 采集 ---------- */
    gather: function (kind) {
      const p = this.state.player;
      const reg = C.REGIONS[p.location];
      const yields = reg ? reg.yields : ['灵草'];
      let item, qty;
      if (kind === 'herb') {
        item = yields.find(y => C.ITEMS[y] && (C.ITEMS[y].kind === 'material') && (y.indexOf('草') >= 0 || y.indexOf('灵泉') >= 0)) || '灵草';
        qty = this.rng.int(1, 3);
      } else {
        item = yields.find(y => C.ITEMS[y] && (y.indexOf('矿') >= 0 || y.indexOf('铁') >= 0 || y.indexOf('妖丹') >= 0 || y.indexOf('碎片') >= 0)) || '铁矿';
        qty = this.rng.int(1, 2);
      }
      this.addItem(item, qty);
      this.advanceDays(1);
      this.log((kind === 'herb' ? '采药' : '挖矿') + '一日，获得 ' + item + ' ×' + qty + '。', 'gain');
      return { item: item, qty: qty };
    },

    /* ---------- 历练 / 探索 ---------- */
    hunt: function (isExplore) {
      const p = this.state.player;
      const reg = C.REGIONS[p.location];
      const L = reg ? reg.level : 1;
      const enemy = this.makeEnemy(L + (isExplore ? 2 : 0));
      this.advanceDays(isExplore ? 7 : 3);
      const progress = isExplore ? R.regionProgressPerExplore : R.regionProgressPerHunt;
      if (!p.regionProgress[p.location]) p.regionProgress[p.location] = 0;
      p.regionProgress[p.location] = Math.min(R.regionProgressMax, p.regionProgress[p.location] + progress);
      this.log((isExplore ? '深入' : '前往') + p.location + (isExplore ? '探索秘境' : '历练') + '，遭遇 ' + enemy.name + '。', 'event');
      return { enemy: enemy, isExplore: isExplore, progress: p.regionProgress[p.location] };
    },

    makeEnemy: function (L) {
      const S = C.ENEMY_STATS;
      let tpl = C.ENEMY_TEMPLATES[L];
      if (!tpl) {
        const keys = Object.keys(C.ENEMY_TEMPLATES).map(Number).sort((a, b) => a - b);
        let best = keys[0];
        keys.forEach(k => { if (k <= L) best = k; });
        tpl = C.ENEMY_TEMPLATES[best];
      }
      const hp = Math.round(S.hpBase * Math.pow(L, S.hpPow));
      return {
        name: tpl.name, desc: tpl.desc, level: L,
        hp: hp, maxHp: hp,
        mp: 50, maxMp: 50,
        atk: Math.round(S.atkBase * Math.pow(L, S.atkPow)),
        def: Math.round(S.defBase * Math.pow(L, S.defPow)),
        spd: S.spdBase + S.spdPerL * L,
        hit: 80 + L * 3, dodge: 5 + L,
        exp: Math.round(S.expBase * Math.pow(L, S.expPow)),
        stones: Math.round(S.stoneBase * Math.pow(L, S.stonePow)),
        skills: L >= 10 ? ['五雷正法'] : (L >= 5 ? ['火球术'] : []),
        statuses: {}
      };
    },

    /* ---------- 战斗（单回合结算，动画层逐回合播放） ---------- */
    battleTurn: function (battle, action) {
      const p = this.state.player;
      const e = battle.enemy;
      const out = { logs: [], playerDamage: 0, enemyDamage: 0, heal: 0, crit: false, dead: false, playerDead: false, action: action };

      // 玩家行动
      if (action === 'defend') {
        battle.playerDefending = true;
        p.mp = Math.min(p.maxMp, p.mp + Math.round(R.mpRegenBase + p.stats['神识'] * R.mpRegenPerShenshi));
        out.logs.push('你凝神防御，本回合减伤 50%，灵力小幅恢复。');
      } else if (action === 'flee') {
        const fr = Math.max(R.fleeRateMin, Math.min(R.fleeRateMax, R.fleeRateBase + (p.spd - e.spd) * R.fleeRatePerSpeed));
        if (this.rng.chance(fr)) {
          out.fled = true;
          out.logs.push('你抓住空隙，成功脱离战斗。');
          return out;
        }
        out.logs.push('逃跑失败！');
      } else if (action && action.type === 'skill') {
        const sk = C.SKILLS[action.id];
        if (sk && p.mp >= sk.mp) {
          p.mp -= sk.mp;
          battle.cooldowns[action.id] = sk.cd + 1;
          if (sk.kind === 'heal') {
            const v = Math.round(p.maxHp * sk.heal);
            p.hp = Math.min(p.maxHp, p.hp + v);
            out.heal = v;
            out.logs.push('你施展「' + action.id + '」，恢复 ' + v + ' 点气血。');
          } else if (sk.kind === 'shield') {
            p.statuses['护盾'] = { turns: C.STATUS['护盾'].turns, reduce: C.STATUS['护盾'].reduce };
            out.logs.push('你施展「' + action.id + '」，获得护体金光。');
          } else {
            const dmg = this.calcDamage(p, e, sk.mul || 1, out);
            e.hp = Math.max(0, e.hp - dmg);
            out.enemyDamage = dmg;
            out.logs.push('你施展「' + action.id + '」，对 ' + e.name + ' 造成 ' + dmg + ' 点伤害' + (out.crit ? '（暴击！）' : '') + '。');
            if (sk.stun && this.rng.chance(sk.stun)) {
              e.statuses['眩晕'] = { turns: C.STATUS['眩晕'].turns };
              out.logs.push(e.name + ' 被眩晕，下回合无法行动！');
            }
          }
        } else {
          const dmg = this.calcDamage(p, e, 1, out);
          e.hp = Math.max(0, e.hp - dmg);
          out.enemyDamage = dmg;
          out.logs.push('你灵力不足，改为普通攻击，造成 ' + dmg + ' 点伤害。');
        }
      } else {
        const dmg = this.calcDamage(p, e, 1, out);
        e.hp = Math.max(0, e.hp - dmg);
        out.enemyDamage = dmg;
        out.logs.push('你挥出一击，对 ' + e.name + ' 造成 ' + dmg + ' 点伤害' + (out.crit ? '（暴击！）' : '') + '。');
      }

      if (e.hp <= 0) {
        out.dead = true;
        return out;
      }

      // 敌方行动
      if (e.statuses['眩晕']) {
        delete e.statuses['眩晕'];
        out.logs.push(e.name + ' 处于眩晕，跳过本回合。');
      } else {
        // 敌方 AI：低血量治疗（按模板），否则技能或普攻
        let mul = 1, skillName = null;
        if (e.hp / e.maxHp < 0.3 && e.skills.indexOf('回春术') >= 0 && e.mp >= C.SKILLS['回春术'].mp) {
          skillName = '回春术';
        } else if (e.skills.length && e.mp >= 10 && this.rng.chance(0.4)) {
          const usable = e.skills.filter(s => C.SKILLS[s] && e.mp >= C.SKILLS[s].mp);
          if (usable.length) { skillName = this.rng.pick(usable); mul = C.SKILLS[skillName].mul || 1; }
        }
        if (skillName === '回春术') {
          const v = Math.round(e.maxHp * 0.2);
          e.hp = Math.min(e.maxHp, e.hp + v);
          out.logs.push(e.name + ' 施展回春术，恢复 ' + v + ' 点气血。');
        } else {
          const dmgOut = { crit: false };
          const dmg = this.calcDamage(e, p, mul, dmgOut);
          let final = dmg;
          if (battle.playerDefending) final = Math.max(1, Math.round(final * 0.5));
          if (p.statuses['护盾']) final = Math.max(1, Math.round(final * (1 - p.statuses['护盾'].reduce)));
          p.hp = Math.max(0, p.hp - final);
          out.playerDamage = final;
          out.logs.push(e.name + ' 反击，你受到 ' + final + ' 点伤害' + (dmgOut.crit ? '（暴击！）' : '') + '。');
          battle.playerDefending = false;
        }
      }

      // 状态结算
      this.tickStatuses(p, out, true);
      this.tickStatuses(e, out, false);
      // 冷却递减
      Object.keys(battle.cooldowns).forEach(k => { battle.cooldowns[k] = Math.max(0, battle.cooldowns[k] - 1); });
      // 每回合灵力恢复
      p.mp = Math.min(p.maxMp, p.mp + Math.round(R.mpRegenBase + p.stats['神识'] * R.mpRegenPerShenshi));
      e.mp = Math.min(e.maxMp, e.mp + 8);

      if (p.hp <= 0) out.playerDead = true;
      return out;
    },

    calcDamage: function (attacker, defender, mul, out) {
      const tier = attacker.realmTier !== undefined ? attacker.realmTier : 0;
      const def = defender.def || 0;
      const hitRate = Math.max(R.hitRateMin, Math.min(R.hitRateMax,
        (attacker.hit || 80) / ((attacker.hit || 80) + (defender.dodge || 5) + 50)));
      if (!this.rng.chance(hitRate)) {
        if (out) out.logs && out.logs.push('攻击落空。');
        return 0;
      }
      const crit = this.rng.chance(attacker.crit !== undefined ? attacker.crit : R.critBase);
      if (out) out.crit = crit;
      let dmg = (attacker.atk || 10) * mul
        * (1 - def / (def + R.defenseDiv + tier * R.defensePerTier))
        * this.rng.float(0.9, 1.1);
      if (crit) dmg *= (attacker.critMul || R.critMul);
      return Math.max(R.damageMin, Math.round(dmg));
    },

    tickStatuses: function (unit, out, isPlayer) {
      Object.keys(unit.statuses || {}).forEach(k => {
        const st = unit.statuses[k];
        const cfg = C.STATUS[k];
        if (!cfg) return;
        if (cfg.kind === 'dot') {
          const v = Math.max(1, Math.round(unit.maxHp * cfg.hpPct));
          unit.hp = Math.max(0, unit.hp - v);
          if (out) out.logs.push((isPlayer ? '你' : '敌人') + '受到「' + k + '」' + v + ' 点伤害。');
        } else if (cfg.kind === 'hot') {
          const v = Math.max(1, Math.round(unit.maxHp * cfg.hpPct));
          unit.hp = Math.min(unit.maxHp, unit.hp + v);
        }
        st.turns--;
        if (st.turns <= 0) delete unit.statuses[k];
      });
    },

    winBattle: function (enemy, context) {
      const p = this.state.player;
      const stones = enemy.stones;
      const exp = enemy.exp;
      p.cultivation += exp;
      p.spiritStones += stones;
      p.killedThisMonth++;
      this.state.stats.battles++;
      this.state.stats.wins++;
      const drops = [];
      if (this.rng.chance(0.5)) {
        const reg = C.REGIONS[p.location];
        const pool = reg ? reg.yields : ['灵草'];
        const item = this.rng.pick(pool);
        const qty = this.rng.int(1, 2);
        this.addItem(item, qty);
        drops.push({ id: item, qty: qty });
      }
      if (this.rng.chance(0.25)) {
        this.addItem('妖丹', 1);
        drops.push({ id: '妖丹', qty: 1 });
      }
      p.quests.forEach(q => {
        if (q.type === '击杀' && !q.done) {
          q.progress++;
          if (q.progress >= q.need) q.done = true;
        }
      });
      this.log('战斗胜利！获得修为 +' + exp + '，灵石 +' + stones + '。' + (drops.length ? '掉落：' + drops.map(d => d.id + '×' + d.qty).join('、') : ''), 'gain');
      return { stones: stones, exp: exp, drops: drops };
    },

    loseBattle: function (context) {
      const p = this.state.player;
      const rule = C.DEFEAT[context] || C.DEFEAT['历练'];
      const lost = Math.floor(p.spiritStones * rule.stonePct);
      p.spiritStones -= lost;
      p.hp = Math.max(1, Math.round(p.maxHp * rule.hpPct));
      p.mood = Math.max(0, p.mood + rule.mood);
      if (rule.lifespanYears) p.lifespan = Math.max(p.age + 1, p.lifespan - rule.lifespanYears);
      this.log(rule.label + '：灵石 -' + lost + '，气血恢复至 30%' + (rule.lifespanYears ? '，寿元 -' + rule.lifespanYears + ' 年' : '') + '，心境 -5。', 'loss');
      return { lost: lost, rule: rule };
    },

    /* ---------- 炼丹 ---------- */
    alchemyRate: function (id) {
      const p = this.state.player;
      const recipe = C.RECIPES[id];
      if (!recipe) return 0;
      return Math.max(R.craftRateMin, Math.min(R.craftRateMax,
        R.craftRateBase + p.stats['悟性'] * R.craftRatePerWuxing + p.alchemyLevel * R.craftRatePerLevel - recipe.difficulty * 0.05));
    },
    alchemy: function (id) {
      const p = this.state.player;
      const recipe = C.RECIPES[id];
      if (!recipe) return { ok: false, reason: '没有这个丹方。' };
      for (const k in recipe.materials) {
        if (this.itemCount(k) < recipe.materials[k]) return { ok: false, reason: '材料不足：' + k };
      }
      for (const k in recipe.materials) this.removeItem(k, recipe.materials[k]);
      this.advanceDays(1);
      const rate = this.alchemyRate(id);
      const success = this.rng.chance(rate);
      let blast = false;
      if (success) {
        this.addItem(id, 1);
        p.alchemyExp++;
        if (p.alchemyExp >= 10) { p.alchemyExp -= 10; p.alchemyLevel = Math.min(10, p.alchemyLevel + 1); this.log('炼丹经验积累，炼丹术提升至 ' + p.alchemyLevel + ' 级。', 'breakthrough'); }
        this.log('炼丹成功，获得 ' + id + ' ×1（成功率 ' + Math.round(rate * 100) + '%）。', 'gain');
      } else {
        if (this.rng.chance(R.craftBlastProb)) {
          blast = true;
          p.hp = Math.max(1, Math.round(p.hp * (1 + R.craftBlastHpPct)));
          this.log('炼丹炸炉！气血 -20%。', 'loss');
        } else {
          this.log('炼丹失败，材料尽失。', 'loss');
        }
      }
      return { ok: true, success: success, rate: rate, blast: blast, id: id };
    },

    /* ---------- 炼器 / 强化 ---------- */
    forgeRate: function (level) { return Math.max(R.forgeRateMin, R.forgeRateBase - R.forgeRatePerLevel * level); },
    forge: function (id) {
      const p = this.state.player;
      const recipe = C.FORGE_RECIPES[id];
      if (!recipe) return { ok: false, reason: '没有这个炼器方。' };
      for (const k in recipe.materials) {
        if (this.itemCount(k) < recipe.materials[k]) return { ok: false, reason: '材料不足：' + k };
      }
      for (const k in recipe.materials) this.removeItem(k, recipe.materials[k]);
      this.advanceDays(2);
      const rate = Math.max(R.craftRateMin, Math.min(R.craftRateMax,
        R.craftRateBase + p.stats['悟性'] * 0.005 + p.forgeLevel * 0.03 - recipe.difficulty * 0.04));
      const success = this.rng.chance(rate);
      if (success) {
        this.addItem(id, 1);
        p.forgeExp++;
        if (p.forgeExp >= 10) { p.forgeExp -= 10; p.forgeLevel = Math.min(10, p.forgeLevel + 1); this.log('炼器术提升至 ' + p.forgeLevel + ' 级。', 'breakthrough'); }
        this.log('炼器成功，获得 ' + id + ' ×1。', 'gain');
      } else {
        this.log('炼器失败，材料尽失。', 'loss');
      }
      return { ok: true, success: success, rate: rate };
    },
    enhance: function (slot) {
      const p = this.state.player;
      const eq = p.equipment[slot];
      if (!eq) return { ok: false, reason: '该槽位没有装备。' };
      if (eq.level >= R.equipMaxLevel) return { ok: false, reason: '已达最高强化等级 +10。' };
      const iron = this.itemCount('铁矿');
      const cost = 2 + eq.level;
      if (iron < cost) return { ok: false, reason: '铁矿不足，需要 ' + cost + ' 个。' };
      this.removeItem('铁矿', cost);
      this.advanceDays(2);
      const rate = this.forgeRate(eq.level);
      const success = this.rng.chance(rate);
      if (success) {
        eq.level++;
        this.log('强化成功：' + eq.id + ' 提升至 +' + eq.level + '。', 'gain');
      } else {
        if (eq.level >= R.forgeDropLevel) { eq.level--; this.log('强化失败，' + eq.id + ' 降至 +' + eq.level + '。', 'loss'); }
        else this.log('强化失败，' + eq.id + ' 维持 +' + eq.level + '。', 'loss');
      }
      this.recalcDerived();
      return { ok: true, success: success, rate: rate, level: eq.level };
    },

    /* ---------- 丹药使用 ---------- */
    usePill: function (id) {
      const p = this.state.player;
      if (this.itemCount(id) <= 0) return { ok: false, reason: '没有这个丹药。' };
      const item = C.ITEMS[id];
      if (!item || item.kind !== 'pill') return { ok: false, reason: '不是丹药。' };
      // 耐药限制
      if (id === '聚气丹') {
        const used = p.pillUsed['聚气丹_' + p.realmTier] || 0;
        if (used >= 20) return { ok: false, reason: '本境界聚气丹已达上限（20 颗）。' };
        p.pillUsed['聚气丹_' + p.realmTier] = used + 1;
      }
      if (id === '洗髓丹') {
        if (p.xisuiUsed >= 3) return { ok: false, reason: '本境界洗髓丹已达上限（3 颗）。' };
        p.xisuiUsed++;
      }
      if (id === '寿元丹' && p.shouyuanUsed >= 5) return { ok: false, reason: '寿元丹已达上限（5 颗）。' };
      if (id === '筑基丹' || id === '破障丹' || id === '渡劫丹') {
        return { ok: false, reason: '突破类丹药请在突破时选择使用。' };
      }
      this.removeItem(id, 1);
      let res = {};
      if (id === '聚气丹') { p.cultivation += 100; res.text = '修为 +100'; }
      else if (id === '回春丹') { const v = Math.round(p.maxHp * 0.3); p.hp = Math.min(p.maxHp, p.hp + v); res.text = '气血 +' + v; }
      else if (id === '洗髓丹') {
        const k = this.rng.pick(['根骨','悟性','神识','体质','气运','意志']);
        p.stats[k]++; this.recalcDerived(); res.text = k + ' +1';
      } else if (id === '寿元丹') { p.lifespan += 10; p.shouyuanUsed++; res.text = '寿元上限 +10 年'; }
      this.log('服下 ' + id + '，' + res.text + '。', 'gain');
      res.ok = true;
      return res;
    },

    /* ---------- 坊市 ---------- */
    buy: function (id, qty) {
      qty = qty || 1;
      const p = this.state.player;
      const item = C.ITEMS[id];
      if (!item) return { ok: false, reason: '无此商品。' };
      const stock = this.state.shop.stock[id] || 0;
      if (stock < qty) return { ok: false, reason: '库存不足。' };
      const cost = Math.ceil(item.price * C.SHOP_RULES.buyMul) * qty;
      if (p.spiritStones < cost) return { ok: false, reason: '灵石不足，需要 ' + cost + '。' };
      p.spiritStones -= cost;
      this.state.shop.stock[id] -= qty;
      this.addItem(id, qty);
      this.log('在坊市购入 ' + id + ' ×' + qty + '，花费灵石 ' + cost + '。', 'loss');
      return { ok: true, cost: cost, id: id, qty: qty };
    },
    sell: function (id, qty) {
      qty = qty || 1;
      const p = this.state.player;
      const item = C.ITEMS[id];
      if (!item) return { ok: false, reason: '无此物品。' };
      if (this.itemCount(id) < qty) return { ok: false, reason: '数量不足。' };
      const gain = Math.floor(item.price * C.SHOP_RULES.sellMul) * qty;
      this.removeItem(id, qty);
      p.spiritStones += gain;
      this.log('在坊市售出 ' + id + ' ×' + qty + '，获得灵石 ' + gain + '。', 'gain');
      return { ok: true, gain: gain, id: id, qty: qty };
    },

    /* ---------- 宗门 ---------- */
    joinSect: function () {
      const p = this.state.player;
      if (p.sect) return { ok: false, reason: '你已在宗门中。' };
      const req = C.SECT.joinRealm;
      if (p.realmTier < req.tier || (p.realmTier === req.tier && p.layer < req.layer)) {
        return { ok: false, reason: '需达到炼气三层方可加入' + C.SECT.name + '。' };
      }
      p.sect = C.SECT.name;
      p.sectRank = '外门';
      this.log('你加入了青云宗，成为外门弟子。每月可领俸禄 10 灵石。', 'breakthrough');
      return { ok: true };
    },
    leaveSect: function () {
      const p = this.state.player;
      if (!p.sect) return { ok: false, reason: '你未加入宗门。' };
      p.sect = null; p.sectRank = null; p.contribution = 0;
      p.reputation = Math.max(0, p.reputation - 50);
      this.log('你叛出宗门，贡献清零，声望 -50。', 'loss');
      return { ok: true };
    },
    updateSectRank: function () {
      const p = this.state.player;
      if (!p.sect) return;
      let rank = C.SECT.ranks[0];
      C.SECT.ranks.forEach(r => { if (p.contribution >= r.need) rank = r; });
      if (rank.id !== p.sectRank) {
        p.sectRank = rank.id;
        this.log('宗门职位晋升为「' + rank.id + '」，每月俸禄 ' + rank.salary + ' 灵石。', 'breakthrough');
      }
    },
    exchangeContribution: function (idx) {
      const p = this.state.player;
      const ex = C.SECT.exchange[idx];
      if (!ex) return { ok: false, reason: '无此兑换项。' };
      if (p.contribution < ex.contribution) return { ok: false, reason: '贡献不足。' };
      p.contribution -= ex.contribution;
      this.addItem(ex.id, ex.qty);
      this.log('消耗贡献 ' + ex.contribution + '，兑换 ' + ex.id + ' ×' + ex.qty + '。', 'gain');
      this.updateSectRank();
      return { ok: true };
    },
    completeQuest: function (idx) {
      const p = this.state.player;
      const q = p.quests[idx];
      if (!q || !q.done || q.claimed) return { ok: false, reason: '任务尚未完成或已领取。' };
      q.claimed = true;
      p.contribution += q.reward.contribution;
      p.spiritStones += q.reward.stones;
      this.log('完成任务「' + q.title + '」，贡献 +' + q.reward.contribution + '，灵石 +' + q.reward.stones + '。', 'gain');
      this.updateSectRank();
      return { ok: true };
    },

    /* ---------- 随机事件 ---------- */
    maybeEvent: function (isExplore) {
      const prob = isExplore ? R.exploreEventProb : R.dailyEventProb;
      if (!this.rng.chance(prob)) return null;
      return this.rng.pick(C.EVENTS);
    },
    eventCheckRate: function (stat) {
      const p = this.state.player;
      return Math.max(R.breakRateMin, Math.min(R.breakRateMax,
        (R.checkBase + (p.stats[stat] || 0) * R.checkPerStat + p.stats['气运'] * R.checkPerQiyun) / 100));
    },
    resolveEventOption: function (ev, optIdx) {
      const opt = ev.options[optIdx];
      if (!opt) return { ok: false };
      const p = this.state.player;
      const res = { logs: [], success: false, rate: 0, battle: null, fled: false };
      if (opt.cost) {
        if (p.spiritStones < opt.cost) return { ok: false, reason: '灵石不足。' };
        p.spiritStones -= opt.cost;
      }
      if (opt.flee) {
        const fr = Math.max(R.fleeRateMin, Math.min(R.fleeRateMax, R.fleeRateBase + (p.spd - 8) * R.fleeRatePerSpeed));
        res.rate = fr;
        res.success = this.rng.chance(fr);
        res.logs.push(res.success ? '你成功脱身。' : '逃跑失败，被迫应战！');
        if (!res.success && opt.fail && opt.fail.battle) {
          res.battle = this.makeEnemy(Math.max(1, (C.REGIONS[p.location] || C.REGIONS['青云山']).level + 1));
        }
        return res;
      }
      if (opt.check) {
        res.rate = this.eventCheckRate(opt.check);
        res.success = this.rng.chance(res.rate);
      } else if (opt.battle) {
        res.battle = this.makeEnemy(Math.max(1, (C.REGIONS[p.location] || C.REGIONS['青云山']).level + (opt.battle.levelBonus || 0)));
        return res;
      } else {
        res.success = true;
        res.rate = 1;
      }
      const outcome = res.success ? opt.success : opt.fail;
      if (outcome) this.applyOutcome(outcome, res);
      return res;
    },
    applyOutcome: function (o, res) {
      const p = this.state.player;
      if (o.log) res.logs.push(o.log);
      if (o.mood) p.mood = Math.max(0, Math.min(100, p.mood + o.mood));
      if (o.hpPct) p.hp = Math.max(1, Math.min(p.maxHp, p.hp + Math.round(p.maxHp * o.hpPct)));
      if (o.gains) {
        if (o.gains.stones) p.spiritStones += o.gains.stones;
        if (o.gains.exp) p.cultivation += o.gains.exp;
        if (o.gains.items) {
          Object.keys(o.gains.items).forEach(id => this.addItem(id, o.gains.items[id]));
        }
      }
      if (o.battle && res.battle) res.battle = this.makeEnemy(res.battle.level + 1);
    },

    /* ---------- 区域 ---------- */
    regionUnlocked: function (id) {
      const reg = C.REGIONS[id];
      const p = this.state.player;
      if (!reg) return false;
      if (!reg.unlock) return true;
      if (p.realmTier > reg.unlock.tier) return true;
      if (p.realmTier === reg.unlock.tier && p.layer >= reg.unlock.layer) return true;
      return false;
    },
    travel: function (id) {
      const p = this.state.player;
      if (!this.regionUnlocked(id)) return { ok: false, reason: '境界不足，尚未解锁该区域。' };
      p.location = id;
      this.log('你来到了 ' + id + '。' + (C.REGIONS[id] ? C.REGIONS[id].desc : ''), 'system');
      return { ok: true };
    },

    /* ---------- 结局检查 ---------- */
    checkEnding: function () {
      const p = this.state.player;
      if (this.state.ending) return this.state.ending;
      if (p.age >= p.lifespan) {
        this.state.ending = 'death';
        this.log('寿元耗尽，你寿终正寝，一生修行化作传说。', 'loss');
        return 'death';
      }
      return null;
    },

    /* ---------- 存档 ---------- */
    SAVE_KEY: 'fanren_xiuxian_slots_v1',
    getSlots: function () {
      try {
        const raw = localStorage.getItem(this.SAVE_KEY);
        return raw ? JSON.parse(raw) : [null, null, null];
      } catch (e) { return [null, null, null]; }
    },
    save: function (slot) {
      if (!this.state || this.state.ending) return false;
      slot = slot === undefined ? (this.state.slot || 0) : slot;
      this.state.slot = slot;
      this.state.savedAt = Date.now();
      if (this.rng) this.state.rngCount = this.rng.count;
      const slots = this.getSlots();
      slots[slot] = JSON.parse(JSON.stringify(this.state));
      try {
        localStorage.setItem(this.SAVE_KEY, JSON.stringify(slots));
        return true;
      } catch (e) { return false; }
    },
    load: function (slot) {
      const slots = this.getSlots();
      const data = slots[slot];
      if (!data) return false;
      this.state = this.migrate(data);
      this.rng = new RNG(this.state.seed, this.state.rngCount || 0);
      this.logs = [];
      const p = this.state.player;
      this.log('读取存档成功。当前 ' + this.realmLabel() + '，位于' + p.location + '。', 'system');
      return true;
    },
    migrate: function (data) {
      // 版本迁移：字段补全
      if (!data.version) data.version = 1;
      const def = this.createTemplateDefaults();
      Object.keys(def).forEach(k => {
        if (data[k] === undefined) data[k] = def[k];
      });
      const p = data.player;
      Object.keys(def.player).forEach(k => {
        if (p[k] === undefined) p[k] = def.player[k];
      });
      if (!data.settings) data.settings = def.settings;
      if (!data.stats) data.stats = def.stats;
      // 日期自愈：始终以 totalDays 为准重算，修复老存档 month/day 与 totalDays 不一致导致的日期倒退
      if (data.date) {
        const d = data.date;
        const t = Math.max(0, d.totalDays || 0);
        const perYear = R.daysPerMonth * R.monthsPerYear;
        d.totalDays = t;
        d.year = Math.floor(t / perYear) + 1;
        d.month = Math.floor((t % perYear) / R.daysPerMonth);
        d.day = t % R.daysPerMonth;
        p.age = R.startAge + Math.floor(t / perYear);
      }
      return data;
    },
    createTemplateDefaults: function () {
      return {
        version: 1, seed: 0, rngCount: 0, createdAt: 0,
        date: { year: 1, month: 0, day: 0, totalDays: 0 },
        player: {
          name: '无名', age: 16, realmTier: 0, layer: 1, cultivation: 0,
          stats: { '根骨': 10, '悟性': 10, '神识': 10, '体质': 10, '气运': 10, '意志': 10 },
          qualification: '凡体', qualMul: 1, hp: 100, maxHp: 100, mp: 50, maxMp: 50,
          mood: 70, lifespan: 100, spiritStones: 50, contribution: 0, reputation: 0,
          location: '青云山', sect: null, sectRank: null, inventory: [],
          equipment: { '武器': null, '衣服': null, '护符': null, '法宝': null },
          skills: ['火球术'], skillProf: {}, mainTechnique: '引气诀', techLevel: 1,
          alchemyLevel: 1, alchemyExp: 0, forgeLevel: 1, forgeExp: 0,
          regionProgress: {}, pillUsed: {}, xisuiUsed: 0, shouyuanUsed: 0,
          quests: [], flags: {}, killedThisMonth: 0
        },
        shop: { stock: {}, month: 1 },
        settings: { autoBattle: true, speed: 1, skipBattle: false, noShake: false, noParticles: false },
        stats: { battles: 0, wins: 0, breakthroughs: 0, daysPassed: 0 },
        ending: null
      };
    },
    deleteSlot: function (slot) {
      const slots = this.getSlots();
      slots[slot] = null;
      localStorage.setItem(this.SAVE_KEY, JSON.stringify(slots));
    },
    exportSave: function () {
      return JSON.stringify(this.state, null, 2);
    },
    importSave: function (text) {
      try {
        const data = JSON.parse(text);
        if (!data.player || !data.date) return false;
        this.state = this.migrate(data);
        this.rng = new RNG(this.state.seed, this.state.rngCount || 0);
        this.logs = [];
        this.recalcDerived();
        this.save();
        return true;
      } catch (e) { return false; }
    }
  };

  global.Engine = Engine;
  global.RNG = RNG;
})(window);
