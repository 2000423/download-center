/* ============================================================
 * 凡人修仙 · 动画系统
 * 逻辑与表现分离：逻辑层已结算并存档，本层只负责播放。
 * 统一队列 AnimationQueue + 输入锁 + 速度倍率 + 可跳过 + 降级。
 * ============================================================ */
(function (global) {
  'use strict';
  const C = global.CONFIG;
  const ANIM = C.ANIM, EASE = C.EASE;

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const Anim = {
    speed: 1,
    locked: 0,
    queue: Promise.resolve(),
    skipRequested: false,
    reduce: reduceMotion,
    active: new Map(),

    setSpeed: function (s) { this.speed = s; },
    dur: function (ms) { return this.reduce ? 1 : Math.max(1, Math.round(ms / this.speed)); },

    enqueue: function (fn) {
      const self = this;
      this.queue = this.queue.then(function () { return fn(self); }).catch(function (e) { console.warn('[anim]', e); });
      return this.queue;
    },
    lock: function () { this.locked++; document.body.classList.add('locked'); },
    unlock: function () {
      this.locked = Math.max(0, this.locked - 1);
      if (!this.locked) document.body.classList.remove('locked');
    },
    wait: function (ms) {
      if (this.reduce) return Promise.resolve();
      const self = this;
      return new Promise(function (r) { setTimeout(r, self.dur(ms)); });
    },
    /* 可被跳过的等待 */
    waitSkippable: function (ms) {
      if (this.reduce) return Promise.resolve();
      const self = this;
      const d = this.dur(ms);
      return new Promise(function (resolve) {
        const start = performance.now();
        function tick(now) {
          if (self.skipRequested || now - start >= d) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    },
    requestSkip: function () { this.skipRequested = true; },
    resetSkip: function () { this.skipRequested = false; },

    number: function (el, from, to, dur) {
      if (!el) return Promise.resolve();
      dur = dur || ANIM.slow;
      if (this.reduce) { el.textContent = to; return Promise.resolve(); }
      const self = this, start = performance.now(), d = this.dur(dur);
      return new Promise(function (resolve) {
        function tick(now) {
          const t = Math.min(1, (now - start) / d);
          const v = Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)));
          el.textContent = v;
          if (t < 1) requestAnimationFrame(tick);
          else { el.textContent = to; resolve(); }
        }
        requestAnimationFrame(tick);
      });
    },

    /* 统一 CSS 动画封装：只动 transform/opacity，结束清理 will-change */
    tween: function (el, keyframes, options) {
      if (!el) return Promise.resolve();
      options = options || {};
      const d = this.dur(options.duration || ANIM.normal);
      if (this.reduce) {
        // 降级：只保留淡入淡出
        const last = keyframes[keyframes.length - 1];
        Object.assign(el.style, { opacity: last.opacity !== undefined ? last.opacity : '1', transform: 'none' });
        return Promise.resolve();
      }
      const old = this.active.get(el);
      if (old) { old.cancel(); }
      el.style.willChange = 'transform, opacity';
      const anim = el.animate(keyframes, {
        duration: d,
        easing: options.easing || EASE.out,
        delay: this.dur(options.delay || 0),
        fill: 'both'
      });
      this.active.set(el, anim);
      return anim.finished.catch(function () {}).then(function () {
        el.style.willChange = '';
        if (self_active(el)) return;
        function self_active(node) { return false; }
      });
    },

    /* 淡入淡出元素 */
    fadeIn: function (el, duration) { return this.tween(el, [{ opacity: 0 }, { opacity: 1 }], { duration: duration || ANIM.normal }); },
    fadeOut: function (el, duration) { return this.tween(el, [{ opacity: 1 }, { opacity: 0 }], { duration: duration || ANIM.fast, easing: EASE.in }); },

    /* 弹窗：遮罩淡入 + 内容缩放弹出 */
    modalIn: function (mask, box) {
      const self = this;
      if (!mask || !box) return Promise.resolve();
      document.body.classList.add('modal-open');
      mask.classList.add('show');
      return Promise.all([
        self.fadeIn(mask, 180),
        self.tween(box, [
          { opacity: 0, transform: 'translateY(10px) scale(0.92)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' }
        ], { duration: ANIM.normal, easing: EASE.back })
      ]);
    },
    modalOut: function (mask, box) {
      const self = this;
      if (!mask) return Promise.resolve();
      document.body.classList.remove('modal-open');
      return Promise.all([
        self.fadeOut(mask, 160),
        box ? self.tween(box, [
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(8px) scale(0.96)' }
        ], { duration: 160, easing: EASE.in }) : Promise.resolve()
      ]).then(function () { mask.classList.remove('show'); });
    },

    /* 飘字 */
    floatText: function (target, text, color, opts) {
      if (!target) return Promise.resolve();
      opts = opts || {};
      const el = document.createElement('div');
      el.className = 'float-text';
      el.textContent = text;
      el.style.color = color || '#fff';
      if (opts.big) el.style.fontSize = '28px';
      const rect = target.getBoundingClientRect();
      el.style.left = (rect.left + rect.width / 2) + 'px';
      el.style.top = (rect.top - 20) + 'px';
      document.body.appendChild(el);
      if (this.reduce) {
        setTimeout(function () { el.remove(); }, 400);
        return Promise.resolve();
      }
      const a = el.animate([
        { opacity: 0, transform: 'translate(-50%, 0) scale(0.8)' },
        { opacity: 1, transform: 'translate(-50%, -12px) scale(1.1)', offset: 0.2 },
        { opacity: 0, transform: 'translate(-50%, -60px) scale(1)' }
      ], { duration: this.dur(opts.duration || 600), easing: EASE.out, fill: 'both' });
      return a.finished.catch(function () {}).then(function () { el.remove(); });
    },

    /* 屏幕震动 */
    shake: function (el, intensity) {
      if (this.reduce || (global.Engine && global.Engine.state && global.Engine.state.settings.noShake)) return Promise.resolve();
      el = el || document.body;
      const i = intensity || 6;
      const kf = [
        { transform: 'translate(0,0)' },
        { transform: 'translate(' + i + 'px,' + (-i / 2) + 'px)' },
        { transform: 'translate(' + (-i) + 'px,' + (i / 2) + 'px)' },
        { transform: 'translate(' + (i / 2) + 'px,' + (i / 3) + 'px)' },
        { transform: 'translate(0,0)' }
      ];
      return this.tween(el, kf, { duration: 180, easing: EASE.linear });
    },

    /* 闪屏 */
    flash: function (color, duration) {
      if (this.reduce) return Promise.resolve();
      const el = document.createElement('div');
      el.className = 'screen-flash';
      el.style.background = color || '#fff';
      document.body.appendChild(el);
      const self = this;
      return this.tween(el, [{ opacity: 0 }, { opacity: 0.7, offset: 0.5 }, { opacity: 0 }],
        { duration: duration || 300, easing: EASE.linear }).then(function () { el.remove(); });
    },

    /* 横幅 */
    banner: function (text, color, sub) {
      const el = document.createElement('div');
      el.className = 'game-banner';
      el.innerHTML = '<div class="gb-main">' + text + '</div>' + (sub ? '<div class="gb-sub">' + sub + '</div>' : '');
      if (color) el.style.color = color;
      document.body.appendChild(el);
      const self = this;
      return this.tween(el, [
        { opacity: 0, transform: 'translateY(-40px) scale(1.1)' },
        { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.25 },
        { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.7 },
        { opacity: 0, transform: 'translateY(-24px) scale(0.98)' }
      ], { duration: ANIM.banner, easing: EASE.out }).then(function () { el.remove(); });
    },

    /* ---------- 战斗动画 ---------- */
    battleStart: async function (playerEl, enemyEl, enemyName) {
      const self = this;
      document.body.classList.add('in-battle');
      if (playerEl) await self.tween(playerEl, [
        { opacity: 0, transform: 'translateX(-120px)' }, { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 350, easing: EASE.out });
      if (enemyEl) await self.tween(enemyEl, [
        { opacity: 0, transform: 'translateX(120px)' }, { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 350, easing: EASE.out, delay: 100 });
      await self.banner('遭遇 ' + enemyName, '#e8c46a');
    },

    battleEnd: function () { document.body.classList.remove('in-battle'); },

    attack: async function (attackerEl, targetEl, isCrit) {
      const self = this;
      if (!attackerEl || !targetEl) return;
      // 前冲
      await self.tween(attackerEl, [
        { transform: 'translateX(0)' }, { transform: 'translateX(60px)' }
      ], { duration: 120, easing: EASE.in });
      // 命中闪白 + 抖动
      if (!self.reduce) {
        targetEl.animate([
          { filter: 'brightness(1)', transform: 'translateX(0)' },
          { filter: 'brightness(2)', transform: 'translateX(6px)', offset: 0.25 },
          { filter: 'brightness(1)', transform: 'translateX(-6px)', offset: 0.5 },
          { filter: 'brightness(1)', transform: 'translateX(6px)', offset: 0.75 },
          { filter: 'brightness(1)', transform: 'translateX(0)' }
        ], { duration: 180, easing: EASE.linear });
      }
      // 回位
      await self.tween(attackerEl, [
        { transform: 'translateX(60px)' }, { transform: 'translateX(0)' }
      ], { duration: 200, easing: EASE.out });
      if (isCrit) await self.shake(document.body, 8);
    },

    skillCast: async function (casterEl, skillName, color) {
      const self = this;
      const el = document.createElement('div');
      el.className = 'skill-banner';
      el.textContent = skillName;
      if (color) el.style.color = color;
      document.body.appendChild(el);
      const p = self.tween(el, [
        { opacity: 0, transform: 'translate(-50%,-50%) scale(0.6)' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(1.05)' }
      ], { duration: 600, easing: EASE.back });
      if (casterEl && !self.reduce) {
        casterEl.animate([
          { boxShadow: '0 0 0px ' + (color || '#fff') },
          { boxShadow: '0 0 34px ' + (color || '#fff') },
          { boxShadow: '0 0 0px ' + (color || '#fff') }
        ], { duration: 600, easing: EASE.out });
      }
      await p;
      el.remove();
    },

    enemyDeath: function (el) {
      if (!el) return Promise.resolve();
      const self = this;
      return self.tween(el, [
        { opacity: 1, transform: 'scale(1) rotate(0deg)' },
        { opacity: 0, transform: 'scale(0.85) rotate(6deg)' }
      ], { duration: 400, easing: EASE.in });
    },

    /* ---------- 突破 / 渡劫 ---------- */
    smallBreakthrough: async function (label) {
      const self = this;
      if (self.reduce) { await self.banner(label, '#e8c46a'); return; }
      await self.flash('#ffffff', 300);
      const ring = document.createElement('div');
      ring.className = 'break-ring';
      document.body.appendChild(ring);
      await self.tween(ring, [
        { opacity: 0.9, transform: 'translate(-50%,-50%) scale(0.5)' },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(2.5)' }
      ], { duration: 500, easing: EASE.out });
      ring.remove();
      await self.banner(label, '#e8c46a', '突破成功');
    },

    bigBreakthrough: async function (label, success) {
      const self = this;
      if (self.reduce) { await self.banner(label, success ? '#e8c46a' : '#c86a6a', success ? '突破成功' : '突破失败'); return; }
      if (!success) {
        await self.flash('#8b1a1a', 300);
        // 光柱碎裂
        for (let i = 0; i < 4; i++) {
          const piece = document.createElement('div');
          piece.className = 'pillar-piece';
          piece.style.left = (44 + i * 4) + '%';
          document.body.appendChild(piece);
          (function (p, idx) {
            Anim.tween(p, [
              { opacity: 1, transform: 'translateY(0) rotate(0deg)' },
              { opacity: 0, transform: 'translateY(260px) rotate(' + (idx % 2 ? 25 : -25) + 'deg)' }
            ], { duration: 700, easing: EASE.in }).then(function () { p.remove(); });
          })(piece, i);
          await self.wait(70);
        }
        await self.banner('突破失败', '#c86a6a', '道基受损');
        return;
      }
      await self.dim(0.6, 300);
      const pillar = document.createElement('div');
      pillar.className = 'light-pillar';
      document.body.appendChild(pillar);
      await self.tween(pillar, [
        { transform: 'translateX(-50%) scaleY(0)', opacity: 0 },
        { transform: 'translateX(-50%) scaleY(1)', opacity: 1 }
      ], { duration: 400, easing: EASE.out });
      await self.shake(document.body, 4);
      self.burstParticles(90, '#e8c46a');
      await self.banner(label, '#e8c46a', '大境界突破');
      await self.undim(300);
      pillar.remove();
    },

    tribulation: async function (success, bolts) {
      const self = this;
      bolts = bolts || 3;
      if (self.reduce) { await self.banner(success ? '渡劫成功·飞升' : '渡劫失败', success ? '#e8c46a' : '#c86a6a'); return; }
      await self.dim(0.75, 500);
      const cloud = document.createElement('div');
      cloud.className = 'trib-cloud';
      document.body.appendChild(cloud);
      for (let i = 0; i < bolts; i++) {
        if (self.skipRequested) break;
        self.lightning();
        await self.flash('#ffffff', 120);
        await self.shake(document.body, 10);
        await self.wait(500);
      }
      if (success) {
        cloud.classList.add('clear');
        await self.banner('渡劫成功 · 飞升', '#e8c46a', '踏破虚空');
        self.burstParticles(120, '#ffd86a');
      } else {
        await self.banner('渡劫失败', '#c86a6a', '寿元损失');
      }
      await self.undim(400);
      cloud.remove();
    },

    lightning: function () {
      if (this.reduce) return;
      const el = document.createElement('canvas');
      el.className = 'lightning-canvas';
      el.width = window.innerWidth; el.height = window.innerHeight;
      document.body.appendChild(el);
      const ctx = el.getContext('2d');
      ctx.strokeStyle = '#eaf3ff'; ctx.lineWidth = 3; ctx.shadowColor = '#9ec8ff'; ctx.shadowBlur = 18;
      let x = el.width * (0.35 + Math.random() * 0.3), y = 0;
      ctx.beginPath(); ctx.moveTo(x, y);
      while (y < el.height * 0.8) {
        x += (Math.random() - 0.5) * 90;
        y += 30 + Math.random() * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      setTimeout(function () { el.remove(); }, 160);
    },

    dim: function (opacity, duration) {
      this._dimEl = this._dimEl || (function () {
        const d = document.createElement('div'); d.className = 'dim-layer'; document.body.appendChild(d); return d;
      })();
      return this.tween(this._dimEl, [{ opacity: this._dimEl.style.opacity || 0 }, { opacity: opacity }], { duration: duration || 300 });
    },
    undim: function (duration) {
      if (!this._dimEl) return Promise.resolve();
      return this.tween(this._dimEl, [{ opacity: this._dimEl.style.opacity || 0.6 }, { opacity: 0 }], { duration: duration || 300 });
    },

    /* Canvas 粒子爆发 */
    burstParticles: function (count, color) {
      if (this.reduce || (global.Engine && global.Engine.state && global.Engine.state.settings.noParticles)) return;
      const cv = document.getElementById('fxCanvas');
      if (!cv || !cv.__pool) return;
      const pool = cv.__pool;
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      for (let i = 0; i < count; i++) {
        const p = pool[cv.__idx % pool.length];
        cv.__idx++;
        p.x = cx; p.y = cy;
        const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 6;
        p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
        p.life = 1; p.decay = 0.008 + Math.random() * 0.012;
        p.size = 2 + Math.random() * 4;
        p.color = color || '#e8c46a';
      }
    },

    /* 灵气汇聚粒子（打坐） */
    gatherParticles: function (targetEl) {
      if (this.reduce || (global.Engine && global.Engine.state && global.Engine.state.settings.noParticles)) return;
      if (!targetEl) return;
      const rect = targetEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      for (let i = 0; i < 10; i++) {
        const el = document.createElement('div');
        el.className = 'qi-particle';
        const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 60;
        const sx = cx + Math.cos(a) * r, sy = cy + Math.sin(a) * r;
        el.style.left = sx + 'px'; el.style.top = sy + 'px';
        document.body.appendChild(el);
        (function (node, delay) {
          node.animate([
            { opacity: 0, transform: 'translate(0,0) scale(0.5)' },
            { opacity: 1, transform: 'translate(' + (cx - sx) + 'px,' + (cy - sy) + 'px) scale(1)', offset: 0.7 },
            { opacity: 0, transform: 'translate(' + (cx - sx) + 'px,' + (cy - sy) + 'px) scale(0.2)' }
          ], { duration: Anim.dur(1000), delay: delay, easing: EASE.inOut, fill: 'both' }).finished.catch(function () {}).then(function () { node.remove(); });
        })(el, i * 40);
      }
    }
  };

  /* ---------- Canvas 粒子池（全屏、pointer-events:none） ---------- */
  function initParticleCanvas() {
    const cv = document.getElementById('fxCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const pool = [];
    for (let i = 0; i < 300; i++) pool.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, decay: 0.01, size: 3, color: '#fff' });
    cv.__pool = pool; cv.__idx = 0;
    function resize() { cv.width = window.innerWidth; cv.height = window.innerHeight; }
    resize();
    window.addEventListener('resize', resize);
    let visible = true;
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; });
    function loop() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (visible) {
        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          if (p.life <= 0) continue;
          p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life -= p.decay;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  global.Anim = Anim;
  global.initParticleCanvas = initParticleCanvas;
})(window);
