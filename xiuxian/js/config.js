/* ============================================================
 * 凡人修仙 · 配置数据层
 * 所有数值、概率、配方、表格集中于此，逻辑层不硬编码。
 * 双击 index.html 可运行：本文件只挂全局对象，不用 fetch。
 * ============================================================ */
(function (global) {
  'use strict';

  /* ---------- 动画时长与缓动 ---------- */
  const ANIM = {
    instant: 80, fast: 150, normal: 260, slow: 450,
    epic: 1600, banner: 900, toastIn: 240, toastOut: 180
  };
  const EASE = {
    out: 'cubic-bezier(0.22, 1, 0.36, 1)',
    in: 'cubic-bezier(0.55, 0, 1, 0.45)',
    inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
    back: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    linear: 'linear'
  };

  /* ---------- 境界表 ----------
   * tier 序号：炼气0 / 筑基1 / 金丹2 / 元婴3 / 化神4 / 炼虚5 / 合体6 / 大乘7 / 渡劫8 / 飞升9
   * need(layer)：该大境界内第 layer 小层突破所需修为
   * bigRate：大境界突破基础成功率（炼气小层走小层公式，故为 null）
   */
  const REALMS = [
    { tier: 0, name: '炼气', layers: 9, layerNames: ['一层','二层','三层','四层','五层','六层','七层','八层','九层'], need: l => 100 * l, bigRate: null, lifespan: 100 },
    { tier: 1, name: '筑基', layers: 3, layerNames: ['初期','中期','后期'], need: () => 3000, bigRate: 0.55, lifespan: 200 },
    { tier: 2, name: '金丹', layers: 3, layerNames: ['初期','中期','后期'], need: () => 10000, bigRate: 0.50, lifespan: 500 },
    { tier: 3, name: '元婴', layers: 3, layerNames: ['初期','中期','后期'], need: () => 30000, bigRate: 0.45, lifespan: 1000 },
    { tier: 4, name: '化神', layers: 3, layerNames: ['初期','中期','后期'], need: () => 100000, bigRate: 0.40, lifespan: 2000 },
    { tier: 5, name: '炼虚', layers: 3, layerNames: ['初期','中期','后期'], need: () => 300000, bigRate: 0.35, lifespan: 5000 },
    { tier: 6, name: '合体', layers: 3, layerNames: ['初期','中期','后期'], need: () => 1000000, bigRate: 0.30, lifespan: 10000 },
    { tier: 7, name: '大乘', layers: 3, layerNames: ['初期','中期','后期'], need: () => 3000000, bigRate: 0.25, lifespan: 30000 },
    { tier: 8, name: '渡劫', layers: 1, layerNames: ['一期'], need: () => 10000000, bigRate: 0.20, lifespan: 50000 },
    { tier: 9, name: '飞升', layers: 1, layerNames: [''], need: () => Infinity, bigRate: null, lifespan: 99999 }
  ];

  /* ---------- 资质 ---------- */
  const QUALIFICATIONS = [
    { id: '凡体', prob: 0.89, mul: 1.0, color: '#8b93a7' },
    { id: '灵体', prob: 0.10, mul: 1.25, color: '#5bb9c9' },
    { id: '天灵根', prob: 0.01, mul: 1.5, color: '#e8c46a' }
  ];

  /* ---------- 功法品阶倍率 ---------- */
  const GRADE_MUL = { 凡阶: 1.0, 黄阶: 1.2, 玄阶: 1.5, 地阶: 2.0, 天阶: 3.0, 仙阶: 5.0 };
  const GRADE_ORDER = ['凡阶', '黄阶', '玄阶', '地阶', '天阶', '仙阶'];
  const TECHNIQUES = {
    '引气诀': { id: '引气诀', grade: '凡阶', mul: 1.0, price: 100, desc: '最基础的引气吐纳之法，入门必修。' },
    '青元剑诀': { id: '青元剑诀', grade: '黄阶', mul: 1.2, price: 500, desc: '青云宗外门流传的剑诀，修炼略快。' },
    '长春功': { id: '长春功', grade: '黄阶', mul: 1.2, price: 520, desc: '温养气血的功法，修炼时心境更易稳定。' },
    '玄清诀': { id: '玄清诀', grade: '玄阶', mul: 1.5, price: 2200, desc: '宗门内门核心功法，灵力浑厚。' },
    '大衍诀': { id: '大衍诀', grade: '地阶', mul: 2.0, price: 9000, desc: '传说中的地阶功法，神识增长极快。' },
    '天衍道典': { id: '天衍道典', grade: '天阶', mul: 3.0, price: 40000, desc: '天阶道典，万法之源。' },
    '太上忘情诀': { id: '太上忘情诀', grade: '仙阶', mul: 5.0, price: 200000, desc: '仙阶功法，非大毅力者不可修。' }
  };

  /* ---------- 环境倍率 ---------- */
  const ENV_MUL = { 普通: 1.0, 洞府: 1.5, 灵脉: 1.8 };

  /* ---------- 技能 ----------
   * kind: damage / heal / shield / debuff
   * repeat: 重复施放冷却回合
   */
  const SKILLS = {
    '火球术': { id: '火球术', kind: 'damage', mul: 1.5, mp: 10, cd: 0, color: '#e8793a', desc: '凝聚火球轰击敌人，1.5 倍伤害。' },
    '御剑术': { id: '御剑术', kind: 'damage', mul: 1.2, mp: 12, cd: 1, speed: 0.1, color: '#8fd7e8', desc: '御剑疾攻，1.2 倍伤害并提升速度。' },
    '回春术': { id: '回春术', kind: 'heal', heal: 0.2, mp: 15, cd: 2, color: '#7ad19a', desc: '恢复 20% 最大气血。' },
    '护体金光': { id: '护体金光', kind: 'shield', mp: 12, cd: 3, color: '#e8c46a', desc: '获得 2 回合 50% 减伤。' },
    '神识刺': { id: '神识刺', kind: 'damage', mul: 1.0, mp: 8, cd: 1, stun: 0.2, color: '#b39ae0', desc: '1.0 倍伤害，20% 概率眩晕。' },
    '五雷正法': { id: '五雷正法', kind: 'damage', mul: 2.2, mp: 28, cd: 3, color: '#9ec8ff', desc: '召唤天雷，2.2 倍伤害。' },
    '疗伤诀': { id: '疗伤诀', kind: 'heal', heal: 0.35, mp: 24, cd: 3, color: '#7ad19a', desc: '恢复 35% 最大气血。' }
  };

  /* ---------- 物品 ----------
   * kind: pill(丹药) / material(材料) / equip(装备) / technique(功法) / misc
   * equipSlot: 武器/衣服/护符/法宝
   */
  const ITEMS = {
    '聚气丹': { id: '聚气丹', kind: 'pill', quality: '下品', price: 20, desc: '服下增加 100 修为。每境界最多 20 颗。' },
    '回春丹': { id: '回春丹', kind: 'pill', quality: '下品', price: 30, desc: '恢复 30% 最大气血。' },
    '筑基丹': { id: '筑基丹', kind: 'pill', quality: '上品', price: 300, desc: '大境界突破成功率 +20%。' },
    '破障丹': { id: '破障丹', kind: 'pill', quality: '中品', price: 180, desc: '大境界突破成功率 +10%。' },
    '洗髓丹': { id: '洗髓丹', kind: 'pill', quality: '中品', price: 260, desc: '随机六维 +1，每境界最多 3 颗。' },
    '寿元丹': { id: '寿元丹', kind: 'pill', quality: '极品', price: 1200, desc: '寿元上限 +10 年，最多 5 颗。' },
    '渡劫丹': { id: '渡劫丹', kind: 'pill', quality: '仙品', price: 5000, desc: '渡劫成功率 +15%。' },

    '灵草': { id: '灵草', kind: 'material', quality: '凡品', price: 8, desc: '常见草药，炼制基础丹药的材料。' },
    '百年灵草': { id: '百年灵草', kind: 'material', quality: '中品', price: 60, desc: '百年份灵草，炼制高阶丹药。' },
    '妖丹': { id: '妖丹', kind: 'material', quality: '下品', price: 15, desc: '妖兽内丹，炼丹与炼器通用材料。' },
    '铁矿': { id: '铁矿', kind: 'material', quality: '凡品', price: 6, desc: '普通铁矿石，炼器基础材料。' },
    '灵泉': { id: '灵泉', kind: 'material', quality: '上品', price: 120, desc: '蕴含灵气的泉水，炼制筑基丹必需。' },
    '法宝碎片': { id: '法宝碎片', kind: 'material', quality: '上品', price: 300, desc: '上古法宝残片，可炼制法宝。' },

    '铁剑': { id: '铁剑', kind: 'equip', equipSlot: '武器', quality: '凡品', price: 80, atk: 3, def: 0, desc: '寻常铁剑，攻击 +3。' },
    '青锋剑': { id: '青锋剑', kind: 'equip', equipSlot: '武器', quality: '下品', price: 320, atk: 7, def: 0, desc: '锋锐灵剑，攻击 +7。' },
    '玄铁重剑': { id: '玄铁重剑', kind: 'equip', equipSlot: '武器', quality: '中品', price: 1100, atk: 13, def: 1, desc: '玄铁打造，攻击 +13。' },
    '布衣': { id: '布衣', kind: 'equip', equipSlot: '衣服', quality: '凡品', price: 50, atk: 0, def: 2, desc: '粗布衣衫，防御 +2。' },
    '护身法袍': { id: '护身法袍', kind: 'equip', equipSlot: '衣服', quality: '下品', price: 360, atk: 0, def: 6, desc: '附有护身符箓，防御 +6。' },
    '玉佩': { id: '玉佩', kind: 'equip', equipSlot: '护符', quality: '下品', price: 280, atk: 1, def: 3, desc: '温养神识的玉佩。' },
    '飞剑': { id: '飞剑', kind: 'equip', equipSlot: '法宝', quality: '上品', price: 2600, atk: 18, def: 2, desc: '可御使的飞剑，攻击 +18。' },

    '引气诀': { id: '引气诀', kind: 'technique', quality: '凡阶', price: 100, desc: '初始功法。' },
    '青元剑诀': { id: '青元剑诀', kind: 'technique', quality: '黄阶', price: 500, desc: '黄阶功法。' },
    '长春功': { id: '长春功', kind: 'technique', quality: '黄阶', price: 520, desc: '黄阶功法。' },
    '玄清诀': { id: '玄清诀', kind: 'technique', quality: '玄阶', price: 2200, desc: '玄阶功法。' },
    '大衍诀': { id: '大衍诀', kind: 'technique', quality: '地阶', price: 9000, desc: '地阶功法。' },
    '天衍道典': { id: '天衍道典', kind: 'technique', quality: '天阶', price: 40000, desc: '天阶功法。' },
    '太上忘情诀': { id: '太上忘情诀', kind: 'technique', quality: '仙阶', price: 200000, desc: '仙阶功法。' }
  };

  const QUALITY_COLOR = {
    '凡品': '#8b93a7', '下品': '#6fbf8f', '中品': '#5aa9d6',
    '上品': '#b48ce0', '极品': '#e8a85c', '仙品': '#e8c46a',
    '凡阶': '#8b93a7', '黄阶': '#c9a24a', '玄阶': '#5aa9d6',
    '地阶': '#9b7ad6', '天阶': '#e8a85c', '仙阶': '#e8c46a'
  };

  /* ---------- 炼丹配方 ---------- */
  const RECIPES = {
    '聚气丹': { id: '聚气丹', materials: { '灵草': 2, '妖丹': 1 }, difficulty: 1, level: 1 },
    '回春丹': { id: '回春丹', materials: { '灵草': 3 }, difficulty: 1, level: 1 },
    '筑基丹': { id: '筑基丹', materials: { '百年灵草': 2, '妖丹': 3, '灵泉': 1 }, difficulty: 4, level: 3 },
    '破障丹': { id: '破障丹', materials: { '百年灵草': 1, '妖丹': 2 }, difficulty: 3, level: 2 },
    '洗髓丹': { id: '洗髓丹', materials: { '百年灵草': 2, '灵泉': 1 }, difficulty: 4, level: 3 },
    '寿元丹': { id: '寿元丹', materials: { '百年灵草': 3, '灵泉': 2, '妖丹': 2 }, difficulty: 6, level: 5 },
    '渡劫丹': { id: '渡劫丹', materials: { '百年灵草': 5, '灵泉': 3, '法宝碎片': 2 }, difficulty: 9, level: 8 }
  };

  /* ---------- 炼器配方 ---------- */
  const FORGE_RECIPES = {
    '铁剑': { id: '铁剑', materials: { '铁矿': 3 }, difficulty: 1, level: 1 },
    '布衣': { id: '布衣', materials: { '灵草': 4 }, difficulty: 1, level: 1 },
    '青锋剑': { id: '青锋剑', materials: { '铁矿': 6, '妖丹': 1 }, difficulty: 3, level: 2 },
    '护身法袍': { id: '护身法袍', materials: { '百年灵草': 2, '铁矿': 4 }, difficulty: 4, level: 3 },
    '玉佩': { id: '玉佩', materials: { '灵泉': 1, '铁矿': 3 }, difficulty: 4, level: 3 },
    '玄铁重剑': { id: '玄铁重剑', materials: { '铁矿': 10, '妖丹': 3 }, difficulty: 6, level: 5 },
    '飞剑': { id: '飞剑', materials: { '法宝碎片': 3, '铁矿': 8 }, difficulty: 8, level: 7 }
  };

  /* ---------- 区域地图 ---------- */
  const REGIONS = {
    '青云山': { id: '青云山', tier: 0, unlock: null, level: 1, yields: ['灵草', '铁矿'], desc: '青云宗所在的灵山，山脚灵气稀薄，却是修仙者的起点。' },
    '黑风林': { id: '黑风林', tier: 0, unlock: { tier: 0, layer: 4 }, level: 3, yields: ['妖丹', '灵草'], desc: '妖兽盘踞的密林，风声鹤唳，炼气四层方可涉足。' },
    '落霞谷': { id: '落霞谷', tier: 1, unlock: { tier: 1, layer: 1 }, level: 6, yields: ['百年灵草', '灵泉'], desc: '晚霞映照的山谷，灵草百年成材。' },
    '妖兽山脉': { id: '妖兽山脉', tier: 2, unlock: { tier: 2, layer: 1 }, level: 11, yields: ['铁矿', '妖丹'], desc: '连绵山脉，妖兽横行，金丹修士方可深入。' },
    '古战场': { id: '古战场', tier: 3, unlock: { tier: 3, layer: 1 }, level: 18, yields: ['法宝碎片', '妖丹'], desc: '上古修士遗骸遍布，怨气冲天。' },
    '幽冥秘境': { id: '幽冥秘境', tier: 4, unlock: { tier: 4, layer: 1 }, level: 26, yields: ['法宝碎片', '灵泉'], desc: '化神方能窥见的秘境，藏有失传功法。' }
  };

  /* ---------- 敌人模板（按区域等级 L 动态生成） ---------- */
  const ENEMY_TEMPLATES = {
    1: { name: '山野妖兔', desc: '青云山常见的低阶妖兽。' },
    3: { name: '黑风狼', desc: '黑风林中的群居妖兽，颇具攻击性。' },
    6: { name: '赤炎蛇', desc: '落霞谷的毒蛇，口中喷吐炎息。' },
    11: { name: '铁背熊', desc: '妖兽山脉的霸主，皮糙肉厚。' },
    18: { name: '怨灵将', desc: '古战场残留的怨灵统帅。' },
    26: { name: '幽冥鬼王', desc: '秘境深处的鬼王，神识攻击极强。' }
  };
  const ENEMY_STATS = {
    hpBase: 80, hpPow: 1.8,
    atkBase: 8, atkPow: 1.3,
    defBase: 4, defPow: 1.2,
    spdBase: 5, spdPerL: 2,
    expBase: 20, expPow: 1.5,
    stoneBase: 5, stonePow: 1.3
  };

  /* ---------- 宗门 ---------- */
  const SECT = {
    name: '青云宗',
    joinRealm: { tier: 0, layer: 3 },
    ranks: [
      { id: '外门', need: 0, salary: 10 },
      { id: '内门', need: 500, salary: 30 },
      { id: '真传', need: 2000, salary: 100 },
      { id: '长老', need: 10000, salary: 300 }
    ],
    exchange: [
      { id: '聚气丹', contribution: 20, qty: 1 },
      { id: '回春丹', contribution: 30, qty: 1 },
      { id: '筑基丹', contribution: 400, qty: 1 },
      { id: '青元剑诀', contribution: 600, qty: 1 },
      { id: '玄清诀', contribution: 2500, qty: 1 }
    ]
  };

  /* ---------- 随机事件 ----------
   * check: 检定的主属性名；success/fail 为结果对象
   */
  const EVENTS = [
    {
      id: '洞府', title: '偶遇洞府',
      text: '山壁间隐约露出一处洞口，灵气自内溢出。洞口有禁制，需以神识探查。',
      options: [
        { label: '以神识探查（神识检定）', check: '神识', success: { log: '神识穿透禁制，洞中藏有一册功法与些许灵石。', gains: { items: { '青元剑诀': 1 }, stones: 60 } }, fail: { log: '禁制反噬，神识受创，气血 -20%。', hpPct: -0.2 } },
        { label: '强行破门（战斗）', battle: { levelBonus: 1 }, success: { log: '击退守洞妖兽，获得灵石。', gains: { stones: 90 } }, fail: { log: '破门失败，负伤而归。', hpPct: -0.15 } },
        { label: '转身离去', success: { log: '你选择了稳妥，转身离开。' } }
      ]
    },
    {
      id: '老者', title: '路遇老者',
      text: '一位鹤发童颜的老者坐在路边，见你经过，笑而不语。',
      options: [
        { label: '上前施礼（气运检定）', check: '气运', success: { log: '老者大喜，赠你一瓶丹药。', gains: { items: { '回春丹': 2 } } }, fail: { log: '老者只是笑笑，化作一阵清风。' } },
        { label: '视而不见', success: { log: '你径直走过，老者目光追随片刻。' } }
      ]
    },
    {
      id: '妖兽', title: '妖兽拦路',
      text: '一头妖兽挡在前方，双目赤红，显然不会轻易放行。',
      options: [
        { label: '迎战', battle: { levelBonus: 0 } },
        { label: '尝试逃跑', flee: true, success: { log: '你成功脱身。' }, fail: { log: '逃跑失败，被迫应战！', battle: { levelBonus: 0 } } }
      ]
    },
    {
      id: '心魔', title: '心魔骤起',
      text: '静处忽生幻象，昔日执念化作心魔，直叩识海。',
      options: [
        { label: '以意志镇守（意志检定）', check: '意志', success: { log: '心魔消散，心境 +10。', mood: 10 }, fail: { log: '心魔入侵，心境 -20。', mood: -20 } },
        { label: '强行驱散', success: { log: '你强忍不适驱散幻象，心境 -5。', mood: -5 } }
      ]
    },
    {
      id: '拍卖会', title: '坊市拍卖',
      text: '坊市中正在拍卖一件灵物，叫价颇高。',
      options: [
        { label: '花 100 灵石竞拍', cost: 100, success: { log: '你拍得一瓶筑基丹。', gains: { items: { '筑基丹': 1 } } }, fail: { log: '灵石不足，只能作罢。' } },
        { label: '旁观', success: { log: '你安静旁观了一场拍卖。' } }
      ]
    },
    {
      id: '灵脉', title: '发现灵脉',
      text: '脚下灵气异常充沛，似乎是一条小型灵脉。',
      options: [
        { label: '就地打坐（修炼加成的机缘）', success: { log: '你在灵脉旁运转功法，修为增进。', gains: { exp: 300 } } },
        { label: '记录位置后离开', success: { log: '你记下位置，留待日后。' } }
      ]
    }
  ];

  /* ---------- 任务模板 ---------- */
  const QUEST_TEMPLATES = [
    { id: '采集灵草', title: '采集灵草', type: '采集', target: '灵草', need: 5, reward: { contribution: 20, stones: 30 } },
    { id: '采集灵矿', title: '采集铁矿', type: '采集', target: '铁矿', need: 6, reward: { contribution: 25, stones: 30 } },
    { id: '击杀妖兽', title: '清理妖兽', type: '击杀', need: 3, reward: { contribution: 30, stones: 40 } },
    { id: '探索秘境', title: '探索区域', type: '探索', need: 20, reward: { contribution: 50, stones: 20 } }
  ];

  /* ---------- 坊市商品（每月刷新） ---------- */
  const SHOP_GOODS = [
    '聚气丹', '回春丹', '破障丹', '筑基丹', '洗髓丹', '寿元丹',
    '灵草', '百年灵草', '妖丹', '铁矿', '灵泉',
    '铁剑', '青锋剑', '布衣', '护身法袍', '玉佩', '玄铁重剑', '飞剑',
    '引气诀', '青元剑诀', '长春功', '玄清诀', '大衍诀'
  ];
  const SHOP_RULES = { buyMul: 1.2, sellMul: 0.6, refreshDay: 1, stockMin: 2, stockMax: 5 };

  /* ---------- 行动表 ---------- */
  const ACTIONS = [
    { id: 'meditate', name: '打坐修炼', days: 3, icon: '🧘', desc: '运转功法，获得修为，心境 +1。' },
    { id: 'herb', name: '采药', days: 1, icon: '🌿', desc: '在当前区域采集药材。' },
    { id: 'mine', name: '挖矿', days: 1, icon: '⛏️', desc: '在当前区域开采矿石。' },
    { id: 'hunt', name: '历练', days: 3, icon: '⚔️', desc: '进入区域历练，遭遇妖兽，获取修为与灵石。' },
    { id: 'explore', name: '探索秘境', days: 7, icon: '🗺️', desc: '深入区域探索，风险高收益高。' },
    { id: 'quest', name: '宗门任务', days: 3, icon: '📜', desc: '完成宗门任务，获取贡献与灵石。需先加入宗门。' },
    { id: 'alchemy', name: '炼丹', days: 1, icon: '🔥', desc: '消耗材料炼制丹药。' },
    { id: 'forge', name: '炼器/强化', days: 2, icon: '🔨', desc: '打造或强化装备。' },
    { id: 'shop', name: '坊市', days: 0, icon: '🏪', desc: '买卖物品，每月刷新货物。' },
    { id: 'rest', name: '休息', days: 1, icon: '🛏️', desc: '恢复气血、灵力，心境 +5。' }
  ];

  /* ---------- 修炼 / 突破 / 战斗 数值 ---------- */
  const RULES = {
    daysPerMonth: 30, monthsPerYear: 12, startAge: 16,
    sixStatsTotal: 60, sixStatMin: 5, sixStatMax: 15, rerollMax: 3,
    moodStart: 70, moodLowThreshold: 30, moodLowPenalty: -0.20,
    cultivationBase: 10, cultivationPerGanzu: 0.8, cultivationPerTier: 100,
    cultivationMoodDiv: 250, cultivationRandomMin: 0.9, cultivationRandomMax: 1.1,
    smallBreakBase: 0.95, smallBreakPerLayer: 0.02,
    breakWuxingBonus: 0.005, breakQiYunBonus: 0.003, breakMoodBonus: 0.1,
    breakRateMin: 0.05, breakRateMax: 0.95,
    pillBonus: { '筑基丹': 0.20, '破障丹': 0.10, '渡劫丹': 0.15 },
    breakthroughCarryMax: 0.5,
    craftRateBase: 0.4, craftRatePerWuxing: 0.01, craftRatePerLevel: 0.04,
    craftRateMin: 0.05, craftRateMax: 0.95, craftBlastProb: 0.30, craftBlastHpPct: -0.20,
    forgeRateBase: 0.9, forgeRatePerLevel: 0.08, forgeRateMin: 0.10, forgeDropLevel: 7,
    equipEnhanceMul: 0.1, equipMaxLevel: 10,
    hitRateMin: 0.30, hitRateMax: 0.95,
    fleeRateBase: 0.50, fleeRatePerSpeed: 0.02, fleeRateMin: 0.10, fleeRateMax: 0.90,
    critBase: 0.05, critPerQiyun: 0.005, critMax: 0.50, critMul: 1.5,
    mpRegenBase: 5, mpRegenPerShenshi: 0.1,
    damageMin: 1, defenseDiv: 200, defensePerTier: 50,
    dailyEventProb: 0.10, exploreEventProb: 0.30,
    checkBase: 50, checkPerStat: 2, checkPerQiyun: 1,
    regionProgressPerHunt: 10, regionProgressPerExplore: 25, regionProgressMax: 100,
    logMax: 200
  };

  /* ---------- 状态效果 ---------- */
  const STATUS = {
    '中毒': { kind: 'dot', hpPct: 0.05, turns: 3, color: '#7ad19a' },
    '灼烧': { kind: 'dot', hpPct: 0.03, turns: 3, color: '#e8793a' },
    '眩晕': { kind: 'stun', turns: 1, color: '#b39ae0' },
    '护盾': { kind: 'shield', reduce: 0.5, turns: 2, color: '#e8c46a' },
    '回血': { kind: 'hot', hpPct: 0.05, turns: 3, color: '#7ad19a' }
  };

  /* ---------- 战败规则 ---------- */
  const DEFEAT = {
    '历练': { stonePct: 0.10, hpPct: 0.30, mood: -5, lifespanYears: 0, label: '历练战败' },
    '秘境': { stonePct: 0.20, hpPct: 0.30, mood: -5, lifespanYears: 1, label: '秘境战败' },
    '事件': { stonePct: 0.10, hpPct: 0.30, mood: -5, lifespanYears: 0, label: '战斗失利' }
  };

  /* ---------- 结局 ---------- */
  const ENDINGS = {
    ascend: { id: 'ascend', title: '渡劫飞升', text: '天雷散尽，金光护体，你踏破虚空，成就仙道。凡尘一梦，终得大道。', color: '#e8c46a' },
    death: { id: 'death', title: '寿元耗尽', text: '岁月无声，寿元已尽。你的一生，如同一场修行大梦。', color: '#8b93a7' },
    tribulation: { id: 'tribulation', title: '渡劫失败', text: '天雷无情，道基崩毁。你虽未飞升，却也无缘再进一步。', color: '#c86a6a' }
  };

  global.CONFIG = {
    ANIM, EASE, REALMS, QUALIFICATIONS, GRADE_MUL, GRADE_ORDER,
    TECHNIQUES, ENV_MUL, SKILLS, ITEMS, QUALITY_COLOR,
    RECIPES, FORGE_RECIPES, REGIONS, ENEMY_TEMPLATES, ENEMY_STATS,
    SECT, EVENTS, QUEST_TEMPLATES, SHOP_GOODS, SHOP_RULES,
    ACTIONS, RULES, STATUS, DEFEAT, ENDINGS
  };

  /* 派生属性公式集中在此，逻辑层调用 */
  global.calcNeed = function (tier, layer) {
    const r = CONFIG.REALMS[tier];
    return r ? r.need(layer) : Infinity;
  };
  global.realmName = function (tier, layer) {
    const r = CONFIG.REALMS[tier];
    if (!r) return '飞升';
    return r.name + (r.layerNames[layer - 1] || '');
  };
})(window);
