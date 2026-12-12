(() => {
  'use strict';

  const motion = window.DuelMotion;
  const scene = { width: 1672, height: 546, x: 247, y: -49, scale: .92 };
  const imageBank = new Map();
  const cap = 72 * 1024 * 1024;
  let imageBytes = 0;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function load(url) {
    const image = new Image();
    image.decoding = 'async';
    const entry = { image, ready: false };
    entry.promise = new Promise(resolve => {
      image.onload = async () => {
        try { await image.decode(); } catch { /* 本地文件也可以在绘制时解码。 */ }
        entry.ready = image.naturalWidth > 0;
        resolve(entry.ready);
      };
      image.onerror = () => resolve(false);
    });
    image.src = url;
    return entry;
  }

  function frame(key) {
    let entry = imageBank.get(key);
    if (!entry) {
      const folder = motion.folders[key[0]];
      const [, , w, h] = motion.frames[key];
      entry = load('名画擂台素材/角色动画/' + folder + '/' + key.slice(1) + '.webp');
      entry.bytes = w * h * 4;
      imageBank.set(key, entry);
      imageBytes += entry.bytes;
    }
    entry.used = performance.now();
    return entry;
  }

  function trim(keep) {
    if (imageBytes <= cap) return;
    const removable = [...imageBank].filter(([key, entry]) => entry.ready && !keep.has(key));
    removable.sort((a, b) => a[1].used - b[1].used);
    for (const [key, entry] of removable) {
      imageBank.delete(key);
      imageBytes -= entry.bytes;
      if (imageBytes < cap * .84) break;
    }
  }

  function timeline(steps) {
    let duration = 0;
    const poses = steps.map(([ms, key]) => ({ end: duration += ms, key }));
    return { poses, duration };
  }
  function at(track, time) {
    let lo = 0, hi = track.poses.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (time < track.poses[mid].end) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
  const actors = {};
  for (const [name, data] of Object.entries(motion.actors)) {
    const placement = data.placement;
    const place = ([x, y]) => placement
      ? [placement.x + x * placement.scale, placement.y + y * placement.scale]
      : [x, y];
    const projectile = data.attack.projectile;
    actors[name] = {
      name, nativeSide: data.nativeSide, placement, playbackRate: data.playbackRate, stageMotion: data.stageMotion,
      weapon: place(data.weapon), target: place(data.target), pivot: place(data.pivot),
      idle: timeline(data.idle), hurt: timeline(data.hurt),
      attack: {
        ...timeline(data.attack.steps), effect: data.attack.effect, release: data.attack.release, impact: data.attack.impact,
        projectile: projectile && { ...projectile, sheet: load('名画擂台素材/界面/' + projectile.file) }
      }
    };
  }
  const effects = {};
  for (const [id, name] of Object.entries({ paint: '飞溅颜料', petalA: '花瓣甲', petalB: '花瓣乙', swirl: '向日葵旋风', spark: '撞击笔触' })) {
    effects[id] = load('名画擂台素材/界面/' + name + '.webp');
  }

  function newPlayer(player) {
    const animated = actors[player.name];
    if (animated) return { actor: animated, lastKey: null };
    const nativeSide = player.name === '珍珠少女' ? 1 : 0;
    const x = nativeSide === 0 ? 310 : 970;
    const actor = {
      name: player.name, nativeSide, weapon: [x + (nativeSide ? -135 : 135), 377],
      target: [x, 311], pivot: [x, 720],
      idle: { duration: 1800 }, hurt: { duration: 500 },
      attack: { effect: 'gesture', release: 150, impact: 330, duration: 690 }
    };
    return { actor, still: load(player.art) };
  }

  const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));
  function ease(t) { return t * t * (3 - 2 * t); }

  class DuelStage {
    constructor(canvas, players) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.players = players.map(newPlayer);
      this.canvas.setAttribute('aria-label', players[0].name + '在左，' + players[1].name + '在右');
      this.canvas.dataset.action = 'ready';
      this.running = false;
      this.fight = null;
      this.raf = 0;
      this.keyPoses = new Set();
      for (const { actor, still } of this.players) {
        if (still) continue;
        for (const [track, time] of [[actor.idle, 0], [actor.attack, 0], [actor.attack, actor.attack.release],
          [actor.attack, actor.attack.impact], [actor.hurt, 0], [actor.hurt, 230], [actor.hurt, 650]]) {
          this.keyPoses.add(track.poses[at(track, time)].key);
        }
        const painted = actor.hurt.poses.find(pose => motion.stains[pose.key]);
        if (painted) { this.keyPoses.add(painted.key); this.keyPoses.add(motion.stains[painted.key]); }
      }
      this.tick = this.tick.bind(this);
    }

    async startIdle() {
      const initial = this.players.map(p => (p.still || frame(p.actor.idle.poses[0].key)).promise);
      for (const { actor } of this.players) {
        if (actor.attack.projectile) initial.push(actor.attack.projectile.sheet.promise);
      }
      const ready = await Promise.all(initial);
      if (!ready.every(Boolean)) return false;
      const keyFrames = await Promise.all([...this.keyPoses].map(key => frame(key).promise));
      if (!keyFrames.every(Boolean)) return false;
      this.warmAttack(0);
      this.warmAttack(1);
      this.running = true;
      this.epoch = performance.now();
      this.tick(this.epoch);
      return true;
    }

    stop() {
      this.running = false;
      cancelAnimationFrame(this.raf);
      this.fight = null;
    }

    prepare(track, index, keep, painted = false) {
      if (!track.poses) return;
      for (let i = index; i < Math.min(track.poses.length, index + 12); i++) {
        const key = track.poses[i].key;
        keep.add(key);
        frame(key);
        const stain = painted && motion.stains[key];
        if (stain) { keep.add(stain); frame(stain); }
      }
    }

    warmAttack(side) {
      const attack = this.players[side].actor.attack;
      const keep = new Set();
      this.prepare(attack, 0, keep);
      this.prepare(this.players[1 - side].actor.hurt, 0, keep, attack.effect === 'paint');
    }

    play(side, onImpact, onFinish) {
      if (!this.running || this.fight) return;
      const attacker = this.players[side].actor, defender = this.players[1 - side].actor;
      const attack = attacker.attack;
      const playbackRate = attacker.playbackRate ?? 1.2;
      const hurtSpeed = (defender.playbackRate ?? 1.2) / playbackRate;
      this.warmAttack(side);
      this.fight = {
        side, attack, playbackRate, hurtSpeed, start: performance.now(), onImpact, onFinish, released: false, applied: false,
        duration: Math.max(attack.duration, attack.impact + defender.hurt.duration / hurtSpeed)
      };
      this.canvas.dataset.action = attack.effect;
    }

    currentPose(side, t, idleTime) {
      const actor = this.players[side].actor;
      const attack = this.fight?.attack;
      if (attack && side === this.fight.side && t < attack.duration) {
        return { kind: 'attack', track: attack, time: t };
      }
      const age = attack ? (t - attack.impact) * this.fight.hurtSpeed : -1;
      if (attack && side !== this.fight.side && age >= 0 && age < actor.hurt.duration) {
        return { kind: 'hurt', track: actor.hurt, time: age };
      }
      const offset = side === 1 && this.players[0].actor === actor ? 680 : 0;
      return { kind: 'idle', track: actor.idle, time: reduced.matches ? 0 : (idleTime + offset) % actor.idle.duration };
    }

    drawActor(side, pose, keep) {
      const player = this.players[side], actor = player.actor, ctx = this.ctx;
      const dir = actor.nativeSide === 0 ? 1 : -1;
      const stageMotion = !reduced.matches && actor.stageMotion !== false;
      let shift = 0, angle = 0;
      if (pose.kind === 'hurt' && stageMotion) {
        const age = pose.time / 1000;
        const recoil = Math.sin(Math.min(age / .42, 1) * Math.PI) + .19 * Math.sin(age * 30) * Math.exp(-age * 5);
        shift = -dir * 28 * recoil;
        angle = -dir * .105 * recoil;
      } else if (pose.kind === 'attack' && stageMotion) {
        const attack = actor.attack;
        const reach = Math.sin(clamp(pose.time / (attack.impact + 180)) * Math.PI);
        shift = dir * (player.still ? 94 : attack.effect === 'sun' ? 26 : 5) * reach;
      }
      ctx.save();
      if (actor.nativeSide !== side) { ctx.translate(motion.width, 0); ctx.scale(-1, 1); }
      ctx.translate(actor.pivot[0] + shift, actor.pivot[1]);
      ctx.rotate(angle);
      ctx.translate(-actor.pivot[0], -actor.pivot[1]);

      if (player.still) {
        const img = player.still.image;
        const scale = Math.min(570 / img.naturalWidth, 520 / img.naturalHeight);
        const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
        ctx.drawImage(img, actor.pivot[0] - w / 2, actor.pivot[1] - h, w, h);
      } else {
        if (actor.placement) {
          const { x, y, scale } = actor.placement;
          ctx.transform(scale, 0, 0, scale, x, y);
        }
        let index = at(pose.track, pose.time);
        const painted = pose.kind === 'hurt' && this.fight.attack.effect === 'paint';
        this.prepare(pose.track, index, keep, painted);
        while (index > 0 && !imageBank.get(pose.track.poses[index].key)?.ready) index--;
        const available = pose.track.poses[index].key;
        if (frame(available).ready) player.lastKey = available;
        const key = player.lastKey || actor.idle.poses[0].key;
        keep.add(key);
        const [x, y] = motion.frames[key];
        const dip = actor.attack.effect === 'paint' ? Math.max(0, (145 - scene.y) / scene.scale - y) : 0;
        const entry = frame(key);
        if (entry.ready) ctx.drawImage(entry.image, x, y + dip);
        const layer = painted && motion.stains[key];
        if (layer) {
          keep.add(layer);
          const mark = frame(layer), [mx, my] = motion.frames[layer];
          if (mark.ready) ctx.drawImage(mark.image, mx, my + dip);
        }
      }
      ctx.restore();
    }

    point(side, anchor) {
      const actor = this.players[side].actor, [x, y] = actor[anchor];
      return [actor.nativeSide === side ? x : motion.width - x, y];
    }

    stamp(id, x, y, width, angle, opacity = 1) {
      const entry = effects[id];
      if (!entry.ready || opacity <= 0) return;
      const img = entry.image, ctx = this.ctx, h = width * img.naturalHeight / img.naturalWidth;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = clamp(opacity);
      ctx.drawImage(img, -width / 2, -h / 2, width, h);
      ctx.restore();
    }

    drawProjectile(side, attack, t, [sx, sy], [ex, ey]) {
      const { sheet, frames, cellWidth, cellHeight, frameMs } = attack.projectile;
      const index = Math.floor((t - attack.release) / frameMs);
      if (!sheet.ready || index < 0 || index >= frames) return;
      const u = ease(clamp((t - attack.release) / (attack.impact - attack.release)));
      const lift = Math.sin(Math.PI * u) * Math.min(48, Math.abs(ex - sx) * .16);
      const actor = this.players[side].actor, scale = actor.placement?.scale ?? 1;
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(sx + (ex - sx) * u, sy + (ey - sy) * u - lift);
      ctx.scale(actor.nativeSide === side ? scale : -scale, scale);
      ctx.drawImage(sheet.image, index * cellWidth, 0, cellWidth, cellHeight,
        -cellWidth / 2, -cellHeight / 2, cellWidth, cellHeight);
      ctx.restore();
    }

    drawEffect(t) {
      const { side, attack } = this.fight;
      const source = this.point(side, 'weapon'), target = this.point(1 - side, 'target');
      if (attack.projectile) {
        this.drawProjectile(side, attack, t, source, target);
        return;
      }
      const [sx, sy] = source, [ex, ey] = target;
      const dir = side === 0 ? 1 : -1;
      const sun = attack.effect === 'sun';
      const age = t - attack.impact;
      if (sun && t > attack.release - 320 && t < attack.release + 70) {
        const a = (t - attack.release + 320) / 390;
        this.stamp('swirl', sx, sy, 100 + 92 * a, dir * a * 2.5, Math.sin(a * Math.PI));
      }
      if (t >= attack.release && age < 0 && attack.effect !== 'gesture') {
        const f = ease(clamp((t - attack.release) / (attack.impact - attack.release)));
        for (let i = 0; i < (sun ? 2 : 3); i++) {
          const u = clamp(f - .09 * i), arc = Math.sin(Math.PI * u);
          const x = sx + (ex - sx) * u, y = sy + (ey - sy) * u - arc * (58 + 25 * i);
          if (sun) this.stamp(i ? 'petalB' : 'petalA', x, y, 45 - i * 7, dir * (u * 4 + i * 2));
          else this.stamp('paint', x, y, 59 - i * 13, Math.atan2(ey - sy - 100 * Math.cos(Math.PI * u), ex - sx));
        }
      }
      if (age >= 0 && age < 340) {
        const f = age / 340;
        this.stamp('spark', ex, ey, 63 + f * 51, dir * .25, 1 - f);
        if (attack.effect !== 'gesture') {
          for (let i = 0; i < 3; i++) {
            const x = ex + (i - 1) * 102 * f;
            const y = ey - (110 - 20 * i) * Math.sin(f * Math.PI * .8);
            this.stamp(sun ? (i % 2 ? 'petalA' : 'petalB') : 'paint', x, y, 35 - i * 4, dir * (i + f * 3), 1 - f);
          }
        }
      }
    }

    draw(now, time) {
      const canvas = this.canvas, ctx = this.ctx;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const portrait = window.matchMedia('(orientation: portrait)').matches;
      const fit = portrait ? Math.min(w / 1285, h / scene.height) : w / scene.width;
      const dx = (w - scene.width * fit) / 2, dy = h - scene.height * fit;
      ctx.setTransform(dpr * fit, 0, 0, dpr * fit, dpr * (dx + scene.x * fit), dpr * (dy + scene.y * fit));
      ctx.scale(scene.scale, scene.scale);
      const keep = new Set(this.keyPoses);
      for (let side = 0; side < 2; side++) {
        this.drawActor(side, this.currentPose(side, time, now - this.epoch), keep);
        const first = this.players[side].actor.idle.poses?.[0].key;
        if (first) keep.add(first);
      }
      if (this.fight) this.drawEffect(time);
      trim(keep);
    }

    tick(now) {
      if (!this.running) return;
      const fight = this.fight;
      const time = fight ? Math.max(0, (now - fight.start) * fight.playbackRate) : 0;
      this.draw(now, time);
      if (fight && !fight.released && time >= fight.attack.release) {
        fight.released = true;
        if (time < fight.attack.impact) window.DuelAudio?.effect('swing', fight.attack.effect);
      }
      if (fight && !fight.applied && time >= fight.attack.impact) {
        fight.applied = true;
        window.DuelAudio?.effect('hit', fight.attack.effect);
        fight.onImpact();
      }
      if (fight && time >= fight.duration) {
        this.fight = null;
        this.canvas.dataset.action = 'ready';
        fight.onFinish();
      }
      if (this.running) this.raf = requestAnimationFrame(this.tick);
    }
  }

  window.DuelStage = DuelStage;
})();
