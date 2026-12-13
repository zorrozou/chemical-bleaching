# 化学漂白 · 电子云剧场

[进入演示](https://zorrozou.online/chemical-bleaching/) · [双键特写](https://zorrozou.online/chemical-bleaching/?r=naclo&p=0&focus=1) · [双氧水的电子收支](https://zorrozou.online/chemical-bleaching/?r=h2o2&p=2.562&focus=1) · [品红的可逆加成](https://zorrozou.online/chemical-bleaching/?r=so2&p=2.659&focus=1)

「电子特写」拉近反应中心。右下角的「关键瞬间」会停在电子收支或成键变化处，再点「循环观察」会静音循环第三、四幕。可以在时间轴上拖动，或切换到半速。播放键开启普通话讲解，点任一章节可以从那里开始听。

拖动旋转，滚轮或双指缩放，点准星恢复跟拍。点一个原子或从「追踪」中选取对象，查看它的去向。点烧杯放大，再点一次回到分子。球棍视图用于核对化学键，分子表面视图用于辨认空间轮廓。

## 如何阅读电子变化

| 反应 | 观察问题 |
| --- | --- |
| 次氯酸钠 NaClO | 中央双键怎样参与共轭？按氧化数记账，两个碳失去的 4e⁻ 记给了谁？ |
| 双氧水 H₂O₂ | 两个过氧键上总共四个氧，各分到几个电子？ |
| 二氧化硫 SO₂ | 硫的孤对电子如何参与形成 C–S 键？为什么没有净氧化还原也会褪色？ |
| 过氧化钠 Na₂O₂ | H⁺ 转移时原来的成键电子对留在哪里？双氧水歧化时左右两边的氧有何不同？ |

电子云由局部几何和空间采样生成，表示选定的成键区、孤对或共轭范围。光点没有逐个对应的电子，紫色轨迹表示氧化数的形式收支。动画在净反应快照间插值，不能据此推断实际的中间体、同位素路径、电子密度或反应速率。「反应手册」列出方程式、适用范围、电子收支和来源。

## 本地运行和测试

内置 Three.js，入口使用浏览器的 ES 模块和 import map，无需构建。正式站在 `/home-orbit/type/` 提供汉字字体，本地缺少字体时使用系统字体。

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8000/`。使用支持 ES 模块的 Node.js 运行以下检查。

```sh
node tests/models.mjs
node tests/timeline.mjs
```

`?r=h2o2&step=3` 定位到第三幕。`p` 是 0 至 4 的连续章节进度，优先于 `step`。`focus=1` 打开特写，`atom` 表示追踪对象，`view=ball` 和 `view=surface` 切换结构视图，`cup=1` 放大烧杯。分享按钮保存当前进度和观察模式，打开链接时自动取景。旧的 `/dive/` 链接继续跳转到双氧水演示。

## 代码

- `js/lab-data.js` 维护原子标识、快照、方程式、示例路径和文献。`js/guide.js` 生成电子层面的逐幕讲解。
- `js/choreography.js` 在音频时间和分幕进度之间换算，生成键的差异和插值。`js/lab-scene.js` 负责三维取景、追踪、键与电子收支光带。
- `js/electrons.js` 绘制电子云，`js/optics.js` 处理粒子、溶液背景和材质，`js/envelope.js` 提取连续表面。
- `js/lab-macro.js` 独立渲染玻璃、液体和氧气泡。`js/lab-app.js` 同步各视图、语音和字幕。
- 本版普通话讲解采用 [Qwen3-TTS](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit) 的 `Serena` 声线离线合成，经逐句选录、调速和响度校准，上线版本无需调用语音服务。`js/lab-lesson.js` 保存字幕，`js/lab-clips.js` 记录 `assets/narration/*.mandarin-3.mp3` 的分幕时间和换句位置。
