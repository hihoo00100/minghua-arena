(() => {
  'use strict';

  const STORE_KEY = '名画擂台-音频设置';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context;
  let master;
  const music = new Audio('名画擂台素材/音乐/Cozy Puzzle In-Game 1.mp3');
  music.loop = true;
  music.preload = 'auto';
  music.volume = .34;
  let muted = false;
  try { muted = localStorage.getItem(STORE_KEY) === 'muted'; } catch { /* 设置仅本次有效 */ }
  music.muted = muted;
  let button;
  const now = () => context.currentTime;

  function setup() {
    if (!AudioContext) return false;
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = .72;
      master.connect(context.destination);
      master.gain.value = muted ? 0 : .72;
      updateButton();
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
    return true;
  }

  function tone(freq, start, duration, type, volume, destination = master, endFreq = freq) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, volume), start + Math.min(.025, duration * .25));
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(destination);
    oscillator.start(start);
    oscillator.stop(start + duration + .02);
  }

  function startMusic() {
    setup();
    music.currentTime = 0;
    music.play().catch(() => {});
  }

  function stopMusic() {
    music.pause();
  }

  const samples = new Map();

  function playBrushSample(name, rate, volume) {
    if (!samples.has(name)) {
      const bytes = atob(window.DuelBrushSamples[name]);
      const buffer = context.createBuffer(1, bytes.length / 2, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++) {
        const value = bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8);
        channel[i] = (value > 32767 ? value - 65536 : value) / 32768;
      }
      samples.set(name, buffer);
    }
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = samples.get(name);
    source.playbackRate.value = rate;
    level.gain.value = volume;
    source.connect(level).connect(master);
    source.start();
  }

  function effect(kind, attack) {
    if (!setup()) return;
    const t = now() + .01;
    if ((attack === 'paint' || attack === 'sun') && window.DuelBrushSamples) {
      const swing = kind === 'swing';
      const rate = attack === 'paint' ? 1 : (swing ? .82 : .9);
      playBrushSample(swing ? 'brush' : 'splash', rate, swing ? .64 : .5);
      return;
    }
    if (kind === 'swing') {
      tone(620, t, .17, 'sawtooth', .075, master, 170);
      tone(930, t, .12, 'triangle', .035, master, 360);
    } else if (kind === 'hit') {
      tone(190, t, .23, 'triangle', .15, master, 58);
      tone(710, t, .16, 'sine', .08, master, 260);
      tone(1260, t + .025, .11, 'triangle', .035, master, 500);
    } else if (kind === 'wrong') {
      tone(330, t, .16, 'triangle', .07, master, 260);
      tone(247, t + .12, .2, 'triangle', .065, master, 196);
    } else if (kind === 'win') {
      [0, .13, .26].forEach((offset, index) => tone([392, 494, 587][index], t + offset, .42, 'triangle', .08, master, [392, 494, 784][index]));
    }
  }

  function updateButton() {
    if (!button) return;
    button.textContent = muted ? '开启声音' : '静音';
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? '开启背景音乐和音效' : '关闭背景音乐和音效');
  }

  function init() {
    if (button) return;
    button = document.createElement('button');
    button.className = 'audio-toggle';
    button.type = 'button';
    button.addEventListener('click', () => {
      setup();
      muted = !muted;
      music.muted = muted;
      if (master) master.gain.setTargetAtTime(muted ? 0 : .72, now(), .035);
      try { localStorage.setItem(STORE_KEY, muted ? 'muted' : 'on'); } catch { /* 设置仅本次有效 */ }
      updateButton();
    });
    document.querySelector('.scoreboard')?.append(button);
    updateButton();
  }

  window.DuelAudio = { init, startMusic, stopMusic, effect };
})();
