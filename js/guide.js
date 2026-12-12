import { LESSONS } from './lab-lesson.js';

// Keep explanations separate from the recorded narration. These are net
// electron counts for the structures drawn, not elementary reaction steps.
const guides = {
  naclo: {
    question: '氧换了位置，谁得到了电子？',
    answer: '两个氯各得 2e⁻，合计 4e⁻。再看色素中央的两个碳，它们各失去 2e⁻。',
    scenes: [
      '靛蓝胭脂红中央的 C=C 有两对共用电子。两个碳平分这两对电子，每个碳分到 2 个。两侧的 π 电子能通过这里离域，形成吸收可见光的共轭结构。',
      '再看 ClO⁻。氧吸引电子的能力比氯强，Cl–O 的一对电子都记给氧。氧的氧化数为 −2，整个离子带一个负电荷，所以氯为 +1。',
      '中央碳原来就连着氮，C–N 的电子对记给氮，碳起初为 +1。C=C 断开后，每个碳新形成一个 C=O，两对电子都记给氧。每个碳少分到 2e⁻，升至 +3。',
      '两个氯都成为 Cl⁻，各从 +1 降到 −1。图中进入新羰基的氧仍为 −2。原来跨越左右两半的共轭被切断，蓝色随之减弱。',
    ],
    equations: [
      '靛蓝胭脂红²⁻ + 4 OH⁻ → 2 靛红-5-磺酸根⁻ + 2 H₂O + 4 e⁻',
      '2 ClO⁻ + 2 H₂O + 4 e⁻ → 2 Cl⁻ + 4 OH⁻',
    ],
    scope:
      '这里选取碱性水溶液中生成靛红-5-磺酸根的路径，省略 Na⁺。质谱研究还观察到中间体，画面只对照反应前后。',
  },
  h2o2: {
    question: '两个碳失去 4e⁻，四个氧怎么分？',
    answer: '每个氧恰好得 1e⁻。无论最后进入靛红还是水，它的氧化数都从 −1 降到 −2。',
    scenes: [
      '沿着 H–O–O–H 看。O–H 的两个电子都记给氧，O–O 的两个电子由两个氧平分。算上孤对电子，每个氧分到 7 个价电子，比中性氧多 1 个。',
      '找到靛蓝中央的 C=C。双键里的两对电子由两个碳平分。每个碳还连着一个氮，C–N 的电子对记给氮，所以这两个碳起初都是 +1。',
      '反应后，每个中央碳与氧形成双键，C=O 的两对电子都记给氧。每个碳比原来少分到 2e⁻。两分子 H₂O₂ 各有两个氧，每个氧多分到 1e⁻。',
      '画面里，两个氧进入新羰基，另两个氧进入水。两条 O–O 和中央 C=C 都消失了。靛蓝的发色结构被切断，生成的靛红仍可带颜色。',
    ],
    equations: ['靛蓝 + 4 OH⁻ → 2 靛红 + 2 H₂O + 4 e⁻', '2 H₂O₂ + 4 e⁻ → 4 OH⁻'],
    scope:
      '只比较靛蓝氧化成靛红这条路径。氧原子的配对是一种满足守恒的画法，实际产物和转化程度随条件而变。',
  },
  so2: {
    question: '共用一对电子，为什么氧化数没变？',
    answer: '硫把一对孤对电子用于形成 C–S 键。按图中的氧化数规则，这对电子在成键前后都记给硫。',
    scenes: [
      '观察品红中央的碳。图中选用的一种共振式把正电荷画在这里。这个碳连着三个芳环，空的 p 轨道让不同环上的 π 电子能通过它离域。',
      '部分 SO₂ 与水形成亚硫酸氢根。图中一个水分子提供氧，另一个水分子接收 H⁺ 成为 H₃O⁺。原 O–H 键的电子对留在氧上，硫仍为 +4。',
      'HSO₃⁻ 的硫用一对孤对电子与中央碳成键，另一个 H⁺ 转给水。中央碳从三配位变成四配位，跨环的共轭中断，品红色消退。',
      '平衡转向解离时，C–S 键断开，成键电子对回到硫端。图中磺酸基的氧重新接收 H⁺。中央碳恢复三配位，发色结构也能恢复。',
    ],
    scope:
      '采用对品红离子的一种共振式和一种质子化状态。按 Allen 电负性标度，硫略高于碳。酸碱度会影响溶液中的物种和复色程度。',
    reference: [
      'IUPAC · 氧化态与 Allen 电负性标度（第 6.1 节）',
      'https://doi.org/10.1515/pac-2015-1204',
    ],
  },
  na2o2: {
    question: '同样是过氧化氢，哪边得电子？',
    answer: '图中左边两个氧共失去 2e⁻，右边两个氧共得到 2e⁻。同一种物质同时被氧化和还原，称为歧化。',
    scenes: [
      '看 O₂²⁻ 的 O–O 单键。两个氧平分这一对电子，也平分过氧根的两个负电荷，所以每个氧的氧化数都是 −1。',
      '过氧根的两个氧各用一对孤对电子与 H⁺ 成键。水失去 H⁺ 时，原 O–H 的电子对留在氧上，形成 OH⁻。O–O 键保留，H₂O₂ 中的氧仍为 −1。',
      '现在只看两分子 H₂O₂。左侧两个氧各从 −1 升到 0，各少分到 1e⁻。右侧两个氧各从 −1 降到 −2，各多分到 1e⁻。两边正好相抵。',
      '图中左侧的 O–O 变成 O=O，形成氧气泡。右侧的 O–O 断开，两个氧各进入一分子水。这解释了为什么溶液保持澄清却会冒泡。',
    ],
    equations: ['H₂O₂ + 2 OH⁻ → O₂ + 2 H₂O + 2 e⁻', 'H₂O₂ + 2 e⁻ → 2 OH⁻'],
    scope:
      '这里演示水解和放氧。O₂ 按路易斯结构标示键级，未展开基态分子轨道中的未成对电子。碱性溶液中还会有 HO₂⁻。左右分组便于核对收支，不能据此确定实际反应中每个氧的去向。',
    reference: ['IUPAC · 歧化反应的定义', 'https://goldbook.iupac.org/terms/view/D01799'],
  },
};

const comparison = [
  ['次氯酸钠', '两个碳失 4e⁻，两个氯得 4e⁻', '靛蓝胭脂红的中央双键断开'],
  ['过氧化氢', '两个碳失 4e⁻，四个氧得 4e⁻', '靛蓝转化为靛红'],
  ['二氧化硫', '一对电子形成 C–S 键，氧化数不变', '品红加成褪色，解离可复色'],
  ['过氧化钠', '两分子 H₂O₂，一份失 2e⁻，一份得 2e⁻', '水解后发生歧化，放出氧气'],
];

function el(tag, ...children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}

function table(columns, rows) {
  const row = (values, head) =>
    el(
      'tr',
      ...values.map((value, i) => {
        if (!head && i) return el('td', value);
        const th = el('th', value);
        th.scope = head ? 'col' : 'row';
        return th;
      }),
    );
  return el(
    'table',
    el('thead', row(columns, true)),
    el('tbody', ...rows.map((values) => row(values, false))),
  );
}

function source(label, url) {
  const link = el('a', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return el('li', link);
}

export function buildGuide(dialogBody, reaction) {
  const { id, ledger, steps, equation, sources } = reaction;
  const guide = guides[id];
  const narration = LESSONS[id];
  const math = el('details', el('summary', guide.equations ? '把电子写进半反应式' : '分两步看可逆平衡'));
  if (guide.equations) {
    math.append(el('p', '第一式失电子，第二式得电子。两式相加，消去两边相同的项。这里用 OH⁻ 和水配平。'));
    for (const eq of guide.equations) math.append(el('p', eq));
    if (id === 'na2o2') {
      math.append(
        el('p', '相加得到歧化式 ' + steps[3].equation),
        el('p', '再加上两次水解反应并计入 Na⁺，就得到总式。水解式为 ' + steps[1].equation),
      );
    }
  } else {
    math.append(el('p', steps[1].equation), el('p', steps[2].equation));
  }
  const links = el('ul', ...sources.map(({ label, url }) => source(label, url)));
  if (guide.reference) links.append(source(...guide.reference));
  dialogBody.replaceChildren(
    el('h3', guide.question),
    el('blockquote', guide.answer),
    el(
      'p',
      '电子云用光点和半透明区域示意选定的成键区、孤对和共轭范围。光点的数量和位置没有定量意义。球棍用于辨认原子连接，分子表面仅示意轮廓。',
    ),
    el(
      'p',
      '时间轴把净变化分幕展示，真实反应可能经过中间体。氧、氢的去向采用守恒配对，不能从画面推断同位素路径或反应速率。紫色脉冲会重复示意同一笔收支。',
    ),
    el(
      'p',
      '按氧化数记账时，同种原子平分成键电子，不同原子成键时把电子记给电负性较强的一方。' +
        (id === 'so2'
          ? '留意箭头上的标记，H⁺ 表示质子转移，电子对用来形成新键。'
          : '氧化数每升高 1 就记作失去 1e⁻，每降低 1 就记作得到 1e⁻。箭头表示收支，单个电子的实际轨迹无法由此推断。'),
    ),
    ...guide.scenes.flatMap((scene, i) => [
      el('h4', `第 ${i + 1} 幕 · ${narration[i].title}`),
      el('p', scene),
    ]),
    el('h3', '电子收支'),
    table(
      ['原子', '氧化数', '怎样记账'],
      ledger.map(({ label, change, detail }) => [label, change, detail]),
    ),
    el('h3', id === 'naclo' ? '净离子方程式' : '总反应式'),
    el('blockquote', equation),
    el('p', guide.scope),
    math,
    el('details', el('summary', '四组反应有什么区别？'), table(['物质', '电子变化', '结果'], comparison)),
    el(
      'details',
      el('summary', '完整旁白稿'),
      ...narration.flatMap(({ title, lines }, i) => [
        el('h4', `第 ${i + 1} 幕 · ${title}`),
        el('p', lines.join('')),
      ]),
    ),
    el('details', el('summary', '参考资料'), links),
  );
  dialogBody.scrollTop = 0;
}
