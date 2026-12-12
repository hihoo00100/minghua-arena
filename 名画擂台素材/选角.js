(() => {
  'use strict';

  const roster = ['蒙娜丽莎', '梵高', '珍珠少女', '拿破仑', '芙罗拉', '秋千少女',
    '呐喊人', '哥特式农夫', '舞蹈舞者', '维纳斯', '维纳斯与丘比特', '自由女神'];
  const sides = ['红方', '蓝方'];
  const firstLocked = roster.indexOf('拿破仑');
  const art = name => '名画擂台素材/' + (roster.indexOf(name) < 2 ? '角色动画/' + name + '/000.webp' : '选角/' + name + '.webp');

  window.createDuelPicker = function (element, onStart) {
    const chosen = ['蒙娜丽莎', '珍珠少女'];
    const teams = [...element.querySelectorAll('.team')];
    const grid = element.querySelector('.roster');
    const notice = element.querySelector('.pick-live');
    const begin = element.querySelector('.begin');
    let active = 0;
    const cards = roster.map((name, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'role-card';
      button.innerHTML = '<img alt=""><span></span><small></small>';
      button.firstChild.src = art(name);
      button.querySelector('span').textContent = name;
      grid.append(button);
      if (index >= firstLocked) {
        button.disabled = true;
        button.setAttribute('aria-label', name + '，已锁定');
        button.querySelector('small').textContent = '🔒';
        return button;
      }
      button.addEventListener('click', () => {
        if (name === chosen[1 - active] && !window.DuelMotion.actors[name]) return;
        chosen[active] = name;
        active = 1 - active;
        render();
        notice.textContent = sides[0] + '选中' + chosen[0] + '，' + sides[1] + '选中' + chosen[1] + '。现在为' + sides[active] + '选角。';
      });
      return button;
    });

    function render() {
      teams.forEach((team, i) => {
        const portrait = team.querySelector('img');
        portrait.src = art(chosen[i]);
        const actor = window.DuelMotion.actors[chosen[i]];
        portrait.dataset.reflected = String(Boolean(actor) && actor.nativeSide !== i);
        team.querySelector('strong').textContent = chosen[i];
        team.querySelector('small').textContent = i === active ? '正在选角' : '点击换角';
        team.setAttribute('aria-pressed', String(i === active));
      });
      cards.forEach((card, i) => {
        if (card.disabled) return;
        const name = roster[i];
        const owner = chosen.indexOf(name);
        const both = owner !== -1 && chosen[0] === chosen[1];
        card.dataset.owner = both ? 'both' : ['red', 'blue'][owner] || '';
        card.querySelector('small').textContent = both ? '双方已选' : owner < 0 ? '' : sides[owner] + '已选';
        card.setAttribute('aria-pressed', String(chosen[active] === name));
        card.setAttribute('aria-disabled', String(name === chosen[1 - active] && !window.DuelMotion.actors[name]));
      });
    }
    teams.forEach((team, side) => team.addEventListener('click', () => {
      active = side;
      render();
    }));
    begin.addEventListener('click', async event => {
      if (begin.disabled) return;
      begin.disabled = true;
      element.inert = true;
      try {
        await onStart(chosen.map(name => ({name, art: art(name)})), event.detail === 0);
      } finally {
        begin.disabled = false;
        element.inert = false;
      }
    });
    render();
    return function reopen(keyboard) {
      active = 0;
      render();
      element.hidden = false;
      if (keyboard) teams[0].focus();
    };
  };
})();
