(() => {
  'use strict';

  let questions = window.DuelQuestions;
  let roundCount = questions.length;
  let damagePoints = 10;
  let names = [];
  const sides = ['红方', '蓝方'];
  const defaultPicture = { file: 'PK占位.webp', alt: '朱红与湖蓝画笔交锋的 PK 插画' };
  const images = new Map();
  const root = document.querySelector('.arena');
  const seatsArea = root.querySelector('.seats');
  const template = document.querySelector('#seat-template');
  const roundLabel = root.querySelector('.round');
  const artWindow = root.querySelector('.art-window');
  const caption = root.querySelector('.shared-art figcaption');
  const result = root.querySelector('.result');
  const again = result.querySelector('.again');
  const live = root.querySelector('.match .live');
  const damage = root.querySelector('.damage');
  const huds = [...root.querySelectorAll('.player-hud')];
  const hits = [0, 0];
  const picks = [null, null];
  let round = 0;
  let phase = 'selecting';
  let pressedChoice = null;
  let keyboardPlay = false;
  let focusSide = 0;
  let stage;

  const seats = [...root.querySelectorAll('.seat')].map((element, side) => {
    element.append(template.content.cloneNode(true));
    const buttons = [...element.querySelectorAll('.options button')];
    buttons.forEach((button, index) => {
      let pointerDownSeen = false;
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        pointerDownSeen = true;
        if (button.disabled || pressedChoice) return;
        pressedChoice = { pointerId: event.pointerId, button, side, index };
        if (event.isTrusted) button.setPointerCapture?.(event.pointerId);
      });
      button.addEventListener('click', event => {
        // 键盘和只发送 click 的设备可直接提交，指针按下后的兼容 click 不重复提交。
        const directClick = event.detail === 0 || !pointerDownSeen;
        pointerDownSeen = false;
        if (directClick) answer(side, index, event.detail === 0);
      });
    });
    return {
      element, buttons,
      status: element.querySelector('.seat-status'),
      title: element.querySelector('.question'),
      flow: element.querySelector('.answer-flow'),
      labels: buttons.map(button => button.querySelector('.answer-text'))
    };
  });

  // 同时触屏时只接受最先按下的选项，移出或取消触摸后可重新选择。
  window.addEventListener('pointerup', event => {
    if (pressedChoice?.pointerId !== event.pointerId || event.button !== 0) return;
    const choice = pressedChoice;
    pressedChoice = null;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    if (choice.button.contains(target)) answer(choice.side, choice.index, false);
  }, true);
  window.addEventListener('pointercancel', event => {
    if (pressedChoice?.pointerId === event.pointerId) pressedChoice = null;
  }, true);
  window.addEventListener('blur', () => { pressedChoice = null; });

  huds.forEach(hud => {
    const meter = hud.querySelector('.health');
    for (let i = 0; i < 10; i++) meter.append(document.createElement('i'));
  });

  function fitAnswers(flow) {
    if (!flow.clientHeight) return;
    flow.style.removeProperty('--text-scale');
    const fits = () => flow.scrollHeight <= flow.clientHeight && flow.scrollWidth <= flow.clientWidth;
    if (fits()) return;
    let low = 0;
    let high = 1;
    for (let step = 0; step < 10; step++) {
      const scale = (low + high) / 2;
      flow.style.setProperty('--text-scale', scale);
      if (fits()) low = scale;
      else high = scale;
    }
    flow.style.setProperty('--text-scale', low);
  }

  const boardObserver = new ResizeObserver(entries => entries.forEach(entry => fitAnswers(entry.target)));
  seats.forEach(seat => boardObserver.observe(seat.flow));
  document.fonts.ready.then(() => seats.forEach(seat => fitAnswers(seat.flow)));

  function loadPicture(file) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.draggable = false;
      image.onload = () => {
        images.set(file, image);
        resolve();
      };
      image.onerror = reject;
      image.src = file.startsWith('data:image/') ? file : '名画擂台素材/题图/' + file;
    });
  }

  function healthAfter(hitsTaken) {
    return Math.max(0, roundCount - hitsTaken) * damagePoints;
  }

  function updateHealth() {
    const maximum = roundCount * damagePoints;
    huds.forEach((hud, side) => {
      const health = healthAfter(hits[1 - side]);
      hud.querySelector('output').textContent = health + '/' + maximum;
      const meter = hud.querySelector('.health');
      meter.setAttribute('aria-valuemax', String(maximum));
      meter.setAttribute('aria-valuenow', String(health));
      const filled = health / maximum * meter.children.length;
      [...meter.children].forEach((cell, index) => {
        const fraction = Math.min(1, Math.max(0, filled - index));
        cell.style.setProperty('--remaining', fraction * 100 + '%');
        cell.classList.toggle('empty', fraction === 0);
      });
    });
  }

  function renderControls() {
    const { key } = questions[round % questions.length];
    const open = phase === 'open';
    const reveal = phase === 'resolving';
    if (open) caption.textContent = questions[round % questions.length].picture ? '看图，点选项抢答' : '点选项抢答';
    seats.forEach((seat, side) => {
      const picked = picks[side];
      const rebound = phase === 'rebound' && picked === null;
      let label = sides[side];
      if (picked !== null) label = picked === key ? '答对了' : '答错了';
      else if (rebound) label = '请补答';
      else if (reveal) label = '对方答对';
      seat.element.dataset.state = open ? 'open' : reveal ? 'resolved' : rebound ? 'answering' : 'waiting';
      seat.status.textContent = label;
      seat.buttons.forEach((button, index) => {
        const wrong = index !== key && picks.includes(index);
        button.disabled = (!open && !rebound) || wrong;
        button.classList.toggle('bad', wrong);
        button.classList.toggle('good', reveal && index === key);
      });
    });
  }

  function shuffleQuestions() {
    const previous = round > 0 ? questions[questions.length - 1] : null;
    for (let i = questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
    // 两轮交界也避免连续抽到同一道。
    if (questions.length > 1 && questions[0] === previous) {
      const j = 1 + Math.floor(Math.random() * (questions.length - 1));
      [questions[0], questions[j]] = [questions[j], questions[0]];
    }
  }

  function openRound() {
    if (round % questions.length === 0) shuffleQuestions();
    const question = questions[round % questions.length];
    const picture = question.picture || defaultPicture;
    const image = images.get(picture.file);
    image.alt = picture.alt;
    artWindow.replaceChildren(image);
    roundLabel.textContent = '第 ' + (round + 1) + ' / ' + roundCount + ' 题';
    picks.fill(null);
    pressedChoice = null;
    damage.hidden = true;
    huds.forEach(hud => hud.classList.remove('hit'));
    seats.forEach(seat => {
      seat.title.textContent = question.q;
      seat.title.classList.toggle('long', question.q.length > 15);
      seat.labels.forEach((label, index) => { label.textContent = question.options[index]; });
      fitAnswers(seat.flow);
    });
    phase = 'open';
    renderControls();
    stage?.warmAttack(0);
    stage?.warmAttack(1);
    live.textContent = '第' + (round + 1) + '题，' + caption.textContent + '。' + question.q;
    focusAvailable(focusSide);
  }

  function focusAvailable(side) {
    if (keyboardPlay) seats[side].buttons.find(button => !button.disabled)?.focus({ preventScroll: true });
  }

  function showDamage(attacker) {
    hits[attacker]++;
    updateHealth();
    const defender = 1 - attacker;
    huds[defender].classList.add('hit');
    damage.classList.toggle('on-left', defender === 0);
    damage.textContent = '−' + damagePoints;
    damage.hidden = false;
    live.textContent = scoreName(attacker) + '答对，' + scoreName(defender) + '剩余' + healthAfter(hits[attacker]) + '点血。';
  }

  function scoreName(side) {
    return (names[0] === names[1] ? sides[side] : '') + names[side];
  }

  function answer(side, index, fromKeyboard) {
    if (phase !== 'open' && phase !== 'rebound') return;
    if (pressedChoice || picks[side] !== null || picks.includes(index)) return;
    focusSide = side;
    keyboardPlay = fromKeyboard;
    picks[side] = index;
    const other = 1 - side;
    const question = questions[round % questions.length];
    const correct = index === question.key;
    if (!correct && picks[other] === null) {
      window.DuelAudio?.effect('wrong');
      phase = 'rebound';
      focusSide = other;
      renderControls();
      caption.textContent = sides[other] + '补答';
      live.textContent = sides[side] + '答错，' + sides[other] + names[other] + '可以补答一次。';
      focusAvailable(other);
      return;
    }

    phase = 'resolving';
    renderControls();
    const solution = '正确答案 ' + 'ABCD'[question.key];
    caption.textContent = question.picture?.title ? '《' + question.picture.title + '》' : solution;
    live.textContent = (correct ? scoreName(side) + '答对。' : '双方都没答对。') + solution + '，' + question.options[question.key] + '。';
    if (!correct) {
      window.DuelAudio?.effect('wrong');
      window.setTimeout(advance, 1950);
    } else if (stage) {
      stage.play(side, () => showDamage(side), advance);
    } else {
      const actors = pair.children;
      actors[side].classList.add('attacker');
      actors[other].classList.add('defender');
      window.setTimeout(() => showDamage(side), 320);
      window.setTimeout(() => {
        actors[side].classList.remove('attacker');
        actors[other].classList.remove('defender');
        advance();
      }, 1250);
    }
  }

  function advance() {
    if (phase !== 'resolving') return;
    round++;
    if (round < roundCount) {
      openRound();
      return;
    }
    phase = 'finished';
    window.DuelAudio?.stopMusic();
    damage.hidden = true;
    roundLabel.textContent = '比赛结束';
    seatsArea.hidden = true;
    const winner = hits[0] === hits[1] ? '平局' : scoreName(hits[0] > hits[1] ? 0 : 1) + '获胜';
    const score = names.map((name, side) => (names[0] === names[1] ? sides[side] : name) + '答对 ' + hits[side] + ' 题').join('　·　');
    result.querySelector('h2').textContent = winner;
    result.querySelector('.result-score').textContent = score;
    result.hidden = false;
    live.textContent = winner + '。' + score;
    window.DuelAudio?.effect('win');
    if (keyboardPlay) again.focus({ preventScroll: true });
  }

  const picker = root.querySelector('.picker');
  const intro = root.querySelector('.duel-intro');
  const match = root.querySelector('.match');
  const pair = root.querySelector('.duel-pair');
  const canvas = root.querySelector('.actors');
  const warning = root.querySelector('.problem');
  const reopen = window.createDuelPicker(picker, startMatch);
  window.DuelAudio?.init();

  again.addEventListener('click', event => {
    if (phase !== 'finished') return;
    stage?.stop();
    stage = null;
    phase = 'selecting';
    match.hidden = true;
    result.hidden = true;
    live.textContent = '';
    reopen(event.detail === 0);
  });

  async function startMatch(players, keyboard) {
    if (phase !== 'selecting') return;
    window.DuelAudio?.startMusic();
    ({ questions, roundCount, damagePoints } = window.getDuelMatchSettings());
    phase = 'intro';
    warning.hidden = true;
    names = players.map(player => player.name);
    const animated = names.some(name => window.DuelMotion.actors[name]);
    try {
      intro.querySelectorAll('.intro-player').forEach((figure, side) => {
        const art = figure.querySelector('img');
        const actor = window.DuelMotion.actors[players[side].name];
        art.src = players[side].art;
        art.dataset.reflected = String(Boolean(actor) && actor.nativeSide !== side);
        figure.querySelector('strong').textContent = players[side].name;
      });
      picker.hidden = true;
      intro.hidden = false;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const introHold = new Promise(resolve => window.setTimeout(resolve, reducedMotion ? 850 : 2000));
      const files = new Set([defaultPicture.file, ...questions.filter(q => q.picture).map(q => q.picture.file)]);
      for (const key of images.keys()) {
        if (!files.has(key)) images.delete(key);
      }
      await Promise.all([...files].filter(file => !images.has(file)).map(loadPicture));
      for (const [side, player] of players.entries()) {
        const sprite = pair.children[side];
        sprite.src = player.art;
        const hud = huds[side];
        const label = sides[side] + '，' + player.name;
        hud.querySelector('.name-line span').textContent = player.name;
        hud.style.setProperty('--name-size', (player.name.length > 5 ? 2.28 : 3) + 'cqw');
        hud.setAttribute('aria-label', label + '血量');
        hud.querySelector('.health').setAttribute('aria-label', label + '血量');
        seats[side].element.setAttribute('aria-label', label);
        const original = window.DuelMotion.actors[player.name];
        const portrait = original ? '名画擂台素材/界面/' + player.name + '头像.webp' : player.art;
        hud.style.setProperty('--portrait', 'url("' + new URL(portrait, document.baseURI).href + '")');
        hud.classList.toggle('custom-face', !original);
        hud.querySelector('.reversed-portrait')?.remove();
        if (original && original.nativeSide !== side) {
          const face = document.createElement('span');
          face.className = 'reversed-portrait';
          face.setAttribute('aria-hidden', 'true');
          hud.append(face);
        }
      }
      canvas.hidden = !animated;
      pair.hidden = animated;
      if (animated) {
        stage = new window.DuelStage(canvas, players);
        if (!await stage.startIdle()) throw new Error('角色帧读取失败');
      } else {
        await Promise.all([...pair.children].map(sprite => sprite.decode()));
      }
      round = 0;
      focusSide = 0;
      hits.fill(0);
      updateHealth();
      keyboardPlay = keyboard;
      seatsArea.hidden = false;
      await introHold;
      intro.hidden = true;
      match.hidden = false;
      openRound();
    } catch {
      window.DuelAudio?.stopMusic();
      stage?.stop();
      stage = null;
      phase = 'selecting';
      intro.hidden = true;
      match.hidden = true;
      picker.hidden = false;
      warning.textContent = '素材未能载入。请完整解压游戏包后重新打开。';
      warning.hidden = false;
    }
  }
  window.addEventListener('pagehide', () => window.DuelAudio?.stopMusic());
})();
