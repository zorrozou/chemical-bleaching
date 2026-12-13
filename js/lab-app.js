import { REACTIONS } from './lab-data.js';
import { CLIPS } from './lab-clips.js';
import { LESSONS } from './lab-lesson.js';
import { LabScene } from './lab-scene.js';
import { ELEMENTS } from './optics.js';
import { MacroView } from './lab-macro.js';
import { buildGuide } from './guide.js';
import { changes, chapterAt, secondsAt, positionAt } from './choreography.js';

const $ = (id) => document.getElementById(id);
const set = (id, s) => {
  if ($(id).textContent !== s) $(id).textContent = s;
};
const pressed = (el, v) => el.setAttribute('aria-pressed', v);
const icon = (id, s) =>
  $(id)
    .querySelector('use')
    .setAttribute('href', '#' + s);
const listen = (id, fn) => $(id).addEventListener('click', fn);
const pad = (x) => String(x).padStart(2, '0');
const stamp = (t) => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60));
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const speaker = new Audio();
speaker.preload = 'auto';
// The recordings are under 0.5 MB each. A blob also allows seeking on
// static servers that ignore Range and always return the complete MP3.
let recording = null,
  download;
function prepareVoice(id) {
  download?.abort();
  if (recording) URL.revokeObjectURL(recording);
  recording = null;

  const source = new URL('../assets/narration/' + id + '.mandarin-3.mp3', import.meta.url);
  download = new AbortController();
  const { signal } = download;
  speaker.removeAttribute('src');
  speaker.load();
  fetch(source, { signal })
    .then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.blob();
    })
    .then((data) => {
      if (signal.aborted) return;
      recording = URL.createObjectURL(data);
      speaker.src = recording;
      if (voiced && running) play();
    })
    .catch(() => {
      if (signal.aborted) return;
      speaker.src = source;
      if (voiced && running) play();
    });
}
const guide = $('guide'),
  scrub = $('timeline');
const chapters = {
  naclo: ['双键里的电子', '靠近双键', '电子收支', '蓝色消退'],
  h2o2: ['认识过氧键', '双氧水靠近', '电子收支', '新生羰基'],
  so2: ['离域的电子', '质子转移', '孤对成键', '品红复色'],
  na2o2: ['过氧根', '质子转移', '氧的歧化', '氧气逸出'],
};
const names = ['Sodium hypochlorite', 'Hydrogen peroxide', 'Sulfur dioxide', 'Sodium peroxide'];
const notes = {
  naclo: [
    ['蓝色从哪里来？', '靛蓝胭脂红会吸收一部分可见光。透过溶液的光，就呈现出我们看到的蓝色。'],
    ['双键连起了什么？', '中央的 C=C 把两侧的 π 体系连在一起，让电子能分布在更大的范围内。这就是共轭。'],
    ['四个电子记给谁？', '两个碳各失 2e⁻，两个氯各得 2e⁻。紫色箭头表示氧化数收支。'],
    ['蓝色为什么淡了？', '中央 C=C 断开，两边各形成一个 C=O。π 电子不能再跨越两半色素。'],
  ],
  h2o2: [
    ['氧去了哪里？', '双氧水是过氧化氢的水溶液。选中一个红色的氧原子，沿着时间轴看它最后和谁相连。'],
    ['两种键，几对电子？', '对照靛蓝的 C=C 和双氧水的 O–O。双键共用两对电子，单键共用一对。'],
    ['四个电子怎么分？', '两个中央碳各失 2e⁻。按氧化数计算，两分子 H₂O₂ 中的四个氧各得 1e⁻。'],
    ['氧的两种去向', '图中，每个 H₂O₂ 都有一个氧与碳形成双键，另一个氧进入水。两个氧的氧化数都降到 −2。'],
  ],
  so2: [
    ['三个环，一片红', '中央碳让三个芳环的 π 体系彼此相通。电子可以在更大范围内离域。'],
    ['质子走了，电子呢？', '水合过程中，转移的 H⁺ 不带电子。原 O–H 的成键电子对留在氧上。'],
    ['孤对电子怎样成键？', '硫的孤对电子参与形成 C–S 键。中央碳变成四配位，跨环共轭中断。'],
    ['颜色可以回来', 'C–S 键解离，成键电子对归回硫。中央碳恢复三配位，跨环共轭重建。'],
  ],
  na2o2: [
    ['两个氧，共用一对', '过氧根中两个氧由单键相连。它们的氧化数相同，都是 −1。'],
    ['氢移动，电子重排', '水的 O–H 键电子留给原来的氧。过氧根的氧用孤对电子和 H⁺ 成键。'],
    ['同一种物质，两种变化', '左侧两个氧各失 1e⁻，右侧两个氧各得 1e⁻。这是同一物质的歧化。'],
    ['气泡从哪里来？', '左侧两个氧变成 O₂，氧化数升到 0。右侧两个氧进入水，降至 −2。'],
  ],
};
let scene,
  macro,
  reaction,
  clips,
  p = 0,
  mode = 'film',
  follow = true,
  focus = false,
  expanded = false,
  selected = null;
let sound = true,
  failed = false,
  running = false,
  voiced = false,
  rate = 1,
  sequence = 0,
  notation = false,
  loop = false;
let lastVoiceProgress = 0,
  voiceStart = 0;
let last = 0,
  drawn = 0,
  lastMacro = -1,
  idle = 0,
  displayKey = '',
  dirty = true,
  noticeTimer;
function toast(message) {
  clearTimeout(noticeTimer);
  set('notice', message);
  noticeTimer = setTimeout(() => set('notice', ''), 2200);
}
function manual() {
  follow = false;
  $('reset').classList.add('manual');
  dirty = true;
}
function restore() {
  follow = true;
  $('reset').classList.remove('manual');
  dirty = true;
}
function mark() {
  dirty = true;
  displayKey = '';
}
function urlForFrame() {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('r', reaction.id);
  url.searchParams.set('step', chapterAt(p) + 1);
  url.searchParams.set('p', p.toFixed(4));
  if (mode !== 'film') url.searchParams.set('view', mode);
  if (focus) url.searchParams.set('focus', '1');
  if (selected) url.searchParams.set('atom', selected);
  if (expanded) url.searchParams.set('cup', '1');
  return url;
}
function write() {
  history.replaceState(null, '', urlForFrame());
}
function select(id) {
  if (loop) stop();
  selected = id && selected !== id ? id : null;
  if (selected) {
    restore();
    focus = false;
  }
  mark();
  write();
}
try {
  scene = new LabScene($('scene'), $('frame'), select, manual);
  macro = new MacroView($('vessel'));
} catch (error) {
  console.error(error);
  $('fallback').hidden = false;
  if (!macro) $('beaker').hidden = true;
  if (!scene) for (const id of ['camera', 'focus', 'modes']) $(id).hidden = true;
}
const nav = REACTIONS.map((r) => {
  const b = document.createElement('button');
  b.innerHTML = r.formula + ' <small>' + r.name + '</small>';
  b.title = r.name;
  b.onclick = () => load(r, 0);
  $('reactions').append(b);
  return b;
});
const buttons = Array.from({ length: 4 }, (_, i) => {
  const b = document.createElement('button');
  b.dataset.index = pad(i + 1);
  b.onclick = () => {
    stop();
    seek(i);
    restore();
    play();
  };
  $('chapters').append(b);
  return b;
});
function expand(active) {
  expanded = active;
  $('beaker').setAttribute('aria-expanded', active);
  $('beaker').title = active ? '返回分子' : '放大烧杯';
  $('beaker').setAttribute('aria-label', $('beaker').title);
  $('stage').classList.toggle('expanded', active);
  if (active) $('beaker').focus({ preventScroll: true });
  if (reaction) write();
  dirty = true;
}
function load(r, at, opts = {}) {
  stop();
  reaction = r;
  clips = CLIPS[r.id];
  p = at;
  failed = false;
  idle = 0;
  lastMacro = -1;
  prepareVoice(r.id);
  selected = Object.hasOwn(r.atoms, opts.atom) ? opts.atom : null;
  mode = ['ball', 'surface'].includes(opts.view) ? opts.view : 'film';
  focus = mode === 'film' && opts.focus === '1';
  scene?.load(r);
  macro?.load(r);
  const no = REACTIONS.indexOf(r);
  nav.forEach((b, j) => pressed(b, j === no));
  buttons.forEach((b, j) => (b.textContent = chapters[r.id][j]));
  set('name', r.name);
  set('english', names[no]);
  set('family', r.type);
  set('number', pad(no + 1));
  document.title = r.name + ' · 化学漂白 | 视差手记 Parallax';
  $('tracks').replaceChildren('追踪');
  for (const t of r.tracks) {
    const b = document.createElement('button');
    b.innerHTML = '<i class="dot" style="color:' + ELEMENTS[r.atoms[t.id]].color + '"></i>' + t.short;
    b.title = t.before;
    b.onclick = () => select(t.id);
    $('tracks').append(b);
  }
  expand(opts.cup === '1');
  restore();
  mark();
  syncPlay();
}
function read() {
  const opts = Object.fromEntries(new URLSearchParams(location.search));
  const r = REACTIONS.find((r) => r.id === opts.r) || REACTIONS[0];
  const at = Number(opts.p);
  const i = Math.max(0, Math.min(3, Math.floor(Number(opts.step) || 1) - 1));
  load(r, Number.isFinite(at) ? Math.min(4, Math.max(0, at)) : i ? i + 0.56 : 0, opts);
}
function seek(value) {
  p = Math.max(0, Math.min(4, value));
  dirty = true;
  syncPlay();
  write();
}
function syncPlay() {
  const label = running ? '暂停' : p >= 4 ? '重播' : sound && !failed ? '播放中文讲解' : '播放动画';
  icon('play', running ? 'pause' : p >= 4 ? 'rewind' : 'start');
  $('play').title = label;
  $('play').setAttribute('aria-label', label);
  icon('voice', sound && !failed && !loop ? 'loud' : 'mute');
  pressed($('voice'), sound && !failed && !loop);
  $('voice').title = loop
    ? '退出循环，恢复讲解'
    : failed
      ? '重试加载讲解'
      : sound
        ? '关闭讲解'
        : '开启讲解';
}
function stop() {
  sequence++;
  speaker.pause();
  running = voiced = loop = false;
  syncPlay();
  mark();
  if (reaction) write();
}
function play() {
  if (p >= 4) seek(0);
  const token = ++sequence;
  running = true;
  voiced = sound && !failed;
  last = performance.now();
  if (voiced) {
    lastVoiceProgress = last;
    voiceStart = secondsAt(clips, p);
    if (!speaker.hasAttribute('src')) {
      syncPlay();
      return;
    }
    speaker.playbackRate = rate;
    speaker.currentTime = voiceStart;
    speaker.onloadedmetadata = () => {
      if (sequence === token && voiced && Math.abs(speaker.currentTime - voiceStart) > 0.2)
        speaker.currentTime = voiceStart;
    };
    const fail = () => {
      if (sequence !== token || !running || !voiced) return;
      failed = true;
      voiced = false;
      speaker.pause();
      syncPlay();
      toast('讲解暂不可用，继续播放动画');
    };
    speaker.play().catch(fail);
    speaker.onerror = fail;
    setTimeout(() => {
      if (speaker.readyState < 2) fail();
    }, 7000);
  }
  syncPlay();
}
function toggle() {
  running ? stop() : play();
}
listen('play', toggle);
listen('voice', () => {
  if (loop) {
    stop();
    sound = true;
    failed = false;
    play();
    return;
  }
  const resume = running;
  stop();
  if (failed) {
    prepareVoice(reaction.id);
    failed = false;
    sound = true;
  } else sound = !sound;
  if (resume) play();
  else syncPlay();
});
listen('speed', () => {
  rate = { 1: 0.5, 0.5: 1.5, 1.5: 2, 2: 1 }[rate];
  speaker.playbackRate = rate;
  set('speed', rate + '×');
});
scrub.oninput = () => {
  if (running) stop();
  seek(+scrub.value);
};
listen('focus', () => {
  if (loop) stop();
  focus = !focus;
  mode = 'film';
  restore();
  mark();
  write();
});
for (const b of $('modes').children)
  b.onclick = () => {
    if (loop) stop();
    mode = b.dataset.mode;
    focus = false;
    restore();
    mark();
    write();
  };
listen('jump', () => {
  if (loop) {
    stop();
    return;
  }
  stop();
  expand(false);
  selected = null;
  mode = 'film';
  focus = true;
  restore();
  mark();
  if (chapterAt(p) >= 2 && $('jump').dataset.action === 'loop') {
    seek(2.04);
    last = performance.now();
    loop = running = true;
    syncPlay();
    toast('静音循环第 3、4 幕');
    return;
  }
  seek(reaction.id === 'so2' ? 2.659 : 2.562);
});
listen('notation', () => {
  notation = !notation;
  mark();
});
listen('minus', () => {
  manual();
  scene.zoom(1.24);
});
listen('plus', () => {
  manual();
  scene.zoom(0.8);
});
listen('reset', () => {
  restore();
  toast('已恢复跟拍');
});
listen('beaker', () => expand(!expanded));
listen('deselect', () => select(null));
listen('info', () => {
  stop();
  set('guide-title', reaction.name + ' · 反应手册');
  buildGuide($('pages'), reaction);
  guide.showModal();
  guide.scrollTop = 0;
});
listen('close', () => guide.close());
guide.addEventListener('click', (e) => {
  if (e.target === guide) guide.close();
});
listen('copy', async () => {
  const url = urlForFrame().href;
  try {
    await navigator.clipboard.writeText(url);
    toast('已复制这一刻的链接');
  } catch {
    window.prompt('复制这一刻的链接', url);
  }
});
$('full').hidden = !document.fullscreenEnabled;
listen('full', async () => {
  try {
    await (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen());
  } catch {
    toast('当前浏览器无法全屏');
  }
});
document.addEventListener('fullscreenchange', () => {
  $('full').title = document.fullscreenElement ? '退出全屏' : '全屏';
  $('full').setAttribute('aria-label', $('full').title);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) stop();
});
addEventListener('popstate', read);
addEventListener('keydown', (e) => {
  if (guide.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (expanded) expand(false);
    else if (selected) select(null);
    else if (focus) $('focus').click();
  }
  if (e.target === scrub && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
    e.preventDefault();
    stop();
    seek(p + (e.key === 'ArrowRight' ? 0.02 : -0.02));
    return;
  }
  if (e.target === scrub) return;
  if (e.code === 'Space' && !e.target.closest('button,a')) {
    e.preventDefault();
    toggle();
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    stop();
    seek(p + (e.key === 'ArrowRight' ? 0.08 : -0.08));
  }
});
function legend(entries) {
  $('legend').innerHTML = entries
    .map(([color, text]) => '<span><i class="dot" style="color:' + color + '"></i>' + text + '</span>')
    .join('');
}
function updateText(s, cue) {
  const { i } = s,
    r = reaction;
  const key = [r.id, i, cue, mode, selected, focus, notation, loop, s.mix > 0.5, p >= 4].join();
  if (key === displayKey) return;
  displayKey = key;
  const electron = mode === 'film',
    notesHere = notes[r.id][i];
  $('stage').classList.toggle('closeup', focus);
  set('question', notesHere[0]);
  set('explain', notesHere[1]);
  if (focus && !s.sulfur && !s.soda && i === 0) {
    set('question', '双键里的两对电子');
    set('explain', '一对沿核间轴形成 σ 键，另一对形成 π 键。上下两片蓝色区域合起来代表同一对 π 电子。');
  }
  if (focus && i === 2 && !selected) {
    set(
      'explain',
      {
        naclo: '看其中一侧。碳从 +1 升到 +3，氯从 +1 降到 −1。紫色弧线表示两电子的收支。',
        h2o2: '看其中一侧。一个碳失 2e⁻，H₂O₂ 中两个氧的氧化数都从 −1 降到 −2。紫色弧线表示电子收支。',
        so2: '金色区域从硫的孤对电子变成 C–S 成键区。共用方式改变，碳和硫的氧化数都没变。',
        na2o2: '左边的氧从 −1 升到 0，右边的氧从 −1 降到 −2。紫色弧线表示两电子的收支。',
      }[r.id],
    );
  }
  for (const b of $('modes').children) pressed(b, b.dataset.mode === mode);
  pressed($('focus'), focus);
  $('focus').querySelector('span').textContent = focus ? '全景' : '电子特写';
  $('tip').textContent = '拖动旋转 · 点击原子追踪';
  pressed($('notation'), notation);
  set('notation', notation ? '讲解字幕' : '方程式');
  set(
    'caption',
    notation ? r.steps[i].equation : loop ? r.steps[i].caption : LESSONS[r.id][i].lines[cue],
  );
  $('jump').dataset.action = focus && i >= 2 ? 'loop' : 'jump';
  set('jump', loop ? '停止循环' : focus && i >= 2 ? '循环观察 ↻' : '关键瞬间 ↗');
  $('jump').title = loop
    ? '暂停并退出循环'
    : focus && i >= 2
      ? '静音循环电子收支与成键变化'
      : '定格在电子变化处';
  buttons.forEach((b, j) => {
    if (j === i) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  const macroIndex = s.mix > 0.5 ? i : Math.max(0, i - 1);
  set('observation', r.visual.macro[macroIndex]);
  $('swatch').style.color = s.soda
    ? '#c4ecff'
    : s.dye < 0.5
      ? r.color.after
      : s.sulfur
        ? '#fc3979'
        : '#428fff';
  if (!electron)
    legend([...new Set(Object.values(r.atoms))].map((el) => [ELEMENTS[el].color, ELEMENTS[el].name]));
  else if (s.sulfur)
    legend([
      ['#ff5189', '跨环共轭'],
      ['#ffc069', '硫的电子对'],
      ['#70efd0', 'H⁺ 转移'],
    ]);
  else if (s.soda)
    legend([
      ['#ffc069', 'O–O 电子对'],
      ['#70efd0', 'H⁺ 转移'],
      ['#b790ff', '电子记账'],
    ]);
  else
    legend([
      ['#ffc069', 'σ 成键区'],
      ['#5de3ff', 'π 电子云'],
      ['#bb99ff', '电子记账'],
    ]);
  $('tracks').hidden = !!selected;
  $('inspector').hidden = !selected;
  if (selected) {
    const t = r.tracks.find((t) => t.id === selected),
      symbol = r.atoms[selected];
    const adj = r.steps[macroIndex].scene.bonds
      .filter(([a, b]) => a === selected || b === selected)
      .map(([a, b, n]) => (n === 2 ? '=' : '–') + r.atoms[a === selected ? b : a]);
    set('subject', t?.short || ELEMENTS[symbol].name + ' · ' + symbol);
    set('path', t ? t.path.join(' → ') : '相邻原子 ' + (adj.join('  ') || '无'));
    set('state', t ? '氧化数 ' + t.change : '第 ' + (macroIndex + 1) + ' 幕结构');
  }
}
const pins = Array.from({ length: 3 }, () => {
  const el = document.createElement('span');
  el.className = 'pin';
  $('pins').append(el);
  return el;
});
function annotate(s, point) {
  const compact = scene.width < 760;
  let count = 0;
  function tag(pos, name, tone, down = false, length = 30, dx = 0) {
    const h = compact ? Math.min(focus && s.i === 2 ? 16 : focus ? 34 : 18, length) : length;
    const y = pos.y + (down ? 1 : -1) * (h + 12);
    if (
      pos.x + dx < (compact ? 31 : scene.width * 0.235) ||
      pos.x + dx > scene.width * (compact ? 0.925 : 0.845) ||
      y < (compact ? 110 : 65) ||
      y > scene.height - (compact ? 106 : 77)
    )
      return;
    const el = pins[count++];
    el.hidden = false;
    el.textContent = name;
    el.classList.toggle('down', down);
    el.style.setProperty('--lit', tone);
    el.style.setProperty('--length', Math.sqrt(h * h + dx * dx) + 'px');
    el.style.setProperty('--slant', Math.atan2(dx, h) + 'rad');
    el.style.left = pos.x + dx + 'px';
    el.style.top = y + 'px';
  }
  const pin = (id, name, tone, down, length) =>
    tag(scene.project(scene.pos[id]), name, tone, down, length);
  const cyan = '#98f5ff',
    gold = '#ffdb8e',
    lilac = '#e0baff';
  if (selected)
    tag(
      point,
      ELEMENTS[reaction.atoms[selected]].name + ' · ' + reaction.atoms[selected],
      gold,
      false,
      42,
    );
  else if (mode === 'film') {
    const { soda, sulfur, i, mix } = s;
    if (sulfur) {
      if (i === 2 || i === 3) {
        const bound = i === 2 ? mix > 0.79 : mix < 0.79;
        const pair = scene.pos['s-center'].clone().lerp(scene.pos['f-center'], bound ? 0.48 : 0.13);
        tag(
          scene.project(pair),
          bound ? 'C–S · 共用电子对' : 'S · 孤对电子',
          gold,
          false,
          focus ? 80 : 50,
        );
      } else {
        pin('f-center', 'π · 共轭', '#ffb5cd', true, 36);
        pin('s-center', i === 0 ? 'SO₂' : mix < 0.7 ? 'H₂O + SO₂' : 'HSO₃⁻', gold, false, 37);
      }
    } else if (soda) {
      pin(
        'a-o1',
        i === 2 ? '失 2e⁻' : i === 3 && mix > 0.65 ? 'O₂' : 'O–O',
        i === 2 ? lilac : gold,
        true,
        34,
      );
      pin(
        'b-o2',
        i === 2 ? '得 2e⁻' : i === 3 && mix > 0.65 ? 'H₂O' : 'O–O',
        i === 2 ? lilac : gold,
        false,
        34,
      );
    } else if (i === 2) {
      const cl = reaction.id === 'naclo';
      const acceptor = cl ? 'Cl 得 2e⁻' : '两氧各得 1e⁻';
      pin(cl ? 'l-chlorine' : 'l-addedO', acceptor, lilac, false, focus ? 40 : 28);
      if (!focus) pin(cl ? 'r-chlorine' : 'r-addedO', acceptor, lilac, true, 24);
      pin('l-c3', 'C 失 2e⁻', lilac, true, focus ? 54 : 39);
    } else if (i === 3 && mix > 0.2) {
      if (mix > 0.77) {
        pin('l-addedO', 'C=O', cyan, false, focus ? 76 : 35);
        pin('r-addedO', 'C=O', cyan, true, focus ? 76 : 35);
      }
    } else {
      const mid = scene.pos['l-c3'].clone().lerp(scene.pos['r-c3'], 0.5);
      const origin = scene.project(mid);
      const h = focus ? (compact ? 29 : Math.min(scene.height * 0.215, 130)) : 45;
      tag(origin, 'π · 电子云', cyan, false, h);
      if (focus) {
        tag(origin, 'σ · 成键区', gold, true, h * 1.1, compact ? 76 : 144);
      } else pin('l-addedO', reaction.id === 'naclo' ? 'ClO⁻' : 'H₂O₂', gold, false, 32);
    }
  }
  for (let i = count; i < pins.length; i++) pins[i].hidden = true;
}
function tick(now) {
  const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
  last = now;
  if (running) {
    const chapter = chapterAt(p);
    const before = secondsAt(clips, p);
    if (voiced && speaker.currentTime > before + 0.0001) lastVoiceProgress = now;
    if (voiced && now - lastVoiceProgress > 4500) {
      speaker.pause();
      voiced = false;
      failed = true;
      syncPlay();
      toast('讲解加载较慢，继续播放动画');
    }
    const elapsed = voiced ? speaker.currentTime : before + dt * rate;
    p = voiced && speaker.ended ? 4 : Math.min(4, Math.max(p, positionAt(clips, elapsed)));
    if (loop && p >= 3.94) p = 2.04;
    if (p >= 4) stop();
    else if (chapter !== chapterAt(p)) write();
    dirty = true;
  }
  const animating = !reduced.matches && !guide.open && !expanded;
  if (animating) idle += dt;
  if (dirty || scene?.dirty || (animating && now - drawn >= 1000 / 30 - 1)) {
    const s = changes(reaction, p),
      { i, f } = s;
    const time = secondsAt(clips, p);
    updateText(s, Number(time >= clips[i].start + clips[i].cue));
    if (lastMacro !== p) {
      scrub.value = p;
      scrub.style.setProperty('--progress', p * 25 + '%');
      set('clock', stamp(time) + ' / ' + stamp(secondsAt(clips, 4)));
      macro?.render(i, f);
      lastMacro = p;
    }
    if (scene && !expanded) {
      scene.focus = focus;
      const point = scene.draw(p, idle, mode, follow, selected);
      annotate(s, point);
    }
    drawn = now;
    dirty = false;
  }
  requestAnimationFrame(tick);
}
read();
requestAnimationFrame(tick);
