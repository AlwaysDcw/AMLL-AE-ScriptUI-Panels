/*
 * AMLLyricPanel.jsx — After Effects ScriptUI 歌词动画面板
 * 作者：AlwaysDcw
 * 仓库：https://github.com/AlwaysDcw/AMLL-AE-ScriptUI-Panels
 * 许可：AGPL-3.0-only（详见 LICENSE）
 * 本项目全部代码由 AI 开发，使用前请自行审阅。
 */
/*
 * 文件结构（函数声明会提升，顺序不影响执行）：
 *   1. 路径解析：数据目录 / 日志 / 预设路径（只写插件同目录）
 *   2. 状态：cfg（core 预设）、ui（面板状态，默认值见 defaultUi）、song
 *   3. 小工具与日志
 *   4. 窗口骨架：顶栏、进度、日志框
 *   5. 参数控件：数字行 / 开关 / 颜色 / 可折叠分组 / 对齐
 *   6. Tab 构建：歌词 / 样式 / 显示 / 动效 / 性能 / 关于
 *   7. UI 刷新与提示样式：refreshAllControls / relayoutWindow / polishHintTexts
 *   8. 动作：导入 / 生成 / 应用修改 / 诊断 / 预设 / 清理 / 导出日志
 *   9. 组装与启动：构建各 tab → 恢复预设 → 绑定事件 → 显示窗口
 */
(function amllPanelMain() {
var VERSION = "0.6.28";
  /* 路径：数据只写插件同目录 */
  function scriptFolder() { return new File($.fileName).parent; }
  function canWriteTo(folderPath) {
    try {
      var t = new File(folderPath + "/.amll_write_test");
      t.open("w");
      t.write("x");
      t.close();
      try { t.remove(); } catch (eR) { }
      return true;
    } catch (e) { return false; }
  }
  /** 面板文件所在目录：预设 / 日志 / 增量缓存都只写这里（不写 %APPDATA% / 文档 / 其它位置）。 */
  var dataRoot = scriptFolder() ? scriptFolder().fsName : ".";
  var dataWritable = canWriteTo(dataRoot);
  var cacheRootPath = dataRoot + "/amll-cache";
  function dataPath(rel) { return dataRoot + "/" + rel; }
  var configPath = dataPath("panel-preset.json");
  /** 日志目录：插件同目录的 amll-logs/；目录不可写时日志只在界面显示、不换地方写。 */
  var logRootPath = dataRoot + "/amll-logs";
  var logFilePath = dataWritable ? (logRootPath + "/amll-panel.log") : null;
  function logPathText() { return logFilePath || "（插件目录不可写，日志仅界面显示）"; }
  /** 字体索引（fonts.json）已废弃（字体走模板层复制）：启动时删掉旧版残留文件。 */
  function cleanupLegacyFontsIndex() {
    try {
      var f = new File(dataRoot + "/fonts.json");
      if (f.exists) { try { f.remove(); } catch (eR) { } }
    } catch (e) { }
  }
  /* ===== 内联运行代码 ===== */
/*
 * 模块结构：
 *   0 基础工具 / 1 字素切分 / 2 弹簧 / 3 默认预设 / 4 布局 / 5 歌曲模型
 *   6 模拟播放 / 7 扫光蒙版键 / 8 逐字强调 / 9 LRC 与 TTML 解析 / 10 采样 / 11 导出
 */
var AmllCore = (function () {
  var VERSION = "0.2.31";
  /* 0. 基础工具 */
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function trim(s) {
    if (s === null || s === undefined) return "";
    s = "" + s;
    return s.replace(/^[\s\u3000]+/, "").replace(/[\s\u3000]+$/, "");
  }
  function pad2(n) {
    n = Math.floor(n);
    return n < 10 ? "0" + n : "" + n;
  }
  /** "[01:23.45]" -> 83.45 */
  function timeToSeconds(stamp) {
    var m = /^\s*(\d+):(\d+(?:\.\d+)?)\s*$/.exec(stamp);
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseFloat(m[2]);
  }
  /** 83.45 -> "01:23.45" */
  function secondsToTime(sec) {
    if (sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    var whole = Math.floor(s);
    var frac = Math.round((s - whole) * 100);
    if (frac >= 100) { whole += 1; frac -= 100; }
    return pad2(m) + ":" + pad2(whole) + "." + (frac < 10 ? "0" + frac : "" + frac);
  }
  function keysOf(obj) {
    var out = [];
    for (var k in obj) {
      if (obj.hasOwnProperty(k)) out.push(k);
    }
    return out;
  }
  /**
   * 深拷贝。注意：JScript(WSH) 下"在 for-in 循环体内递归"会把循环变量搞坏，
   * 所以这里先把键收集到数组再赋值，并且递归走独立函数。
   */
  function deepCopy(obj) {
    return copyValue(obj, 0);
  }
  function copyValue(value, depth) {
    if (value === null || typeof value !== "object") return value;
    if (depth > 12) return value; // 防环
    if (value instanceof Array) {
      var arr = [];
      for (var i = 0; i < value.length; i += 1) arr.push(copyValue(value[i], depth + 1));
      return arr;
    }
    var out = {};
    var names = keysOf(value);
    for (var j = 0; j < names.length; j += 1) {
      out[names[j]] = copyValue(value[names[j]], depth + 1);
    }
    return out;
  }
  /** 明确按行结构深拷贝（避免通用递归拷贝在 JScript 下的坑） */
  function cloneLine(line) {
    var chars = [];
    var i;
    if (line.chars) {
      for (i = 0; i < line.chars.length; i += 1) {
        var c = line.chars[i];
        var ccopy = { ch: c.ch, start: c.start, end: c.end, weight: c.weight };
        if (c.space === true) ccopy.space = true;
        // builder 测量阶段写入的墨迹字段：可能缺失，保留原值（不要用 undefined 覆盖）
        if (c.inkR !== undefined) ccopy.inkR = c.inkR;
        if (c.inkW !== undefined) ccopy.inkW = c.inkW;
        chars.push(ccopy);
      }
    }
    var words = null;
    if (line.words) {
      words = [];
      for (i = 0; i < line.words.length; i += 1) {
        var w = line.words[i];
        var wcopy = { text: w.text, time: w.time, end: w.end };
        if (w.endsWithSpace === true) wcopy.endsWithSpace = true;
        if (w.ruby) {
          var ruby = [];
          for (var r = 0; r < w.ruby.length; r += 1) {
            ruby.push({ text: w.ruby[r].text, start: w.ruby[r].start, end: w.ruby[r].end });
          }
          wcopy.ruby = ruby;
        }
        words.push(wcopy);
      }
    }
    var rubyWords = null;
    if (line.rubyWords) {
      rubyWords = [];
      for (i = 0; i < line.rubyWords.length; i += 1) {
        var rw = line.rubyWords[i];
        rubyWords.push({
          wordIndex: rw.wordIndex, charStart: rw.charStart, charCount: rw.charCount,
          text: rw.text, rubyText: rw.rubyText,
          wordStart: rw.wordStart, wordEnd: rw.wordEnd,
          rubyStart: rw.rubyStart, rubyEnd: rw.rubyEnd
        });
      }
    }
    return {
      index: line.index,
      originIndex: line.originIndex,
      text: line.text,
      translation: line.translation,
      roman: line.roman,
      role: line.role,
      start: line.start,
      end: line.end,
      words: words,
      chars: chars,
      rawOrder: line.rawOrder,
      leadIndex: line.leadIndex,
      wrapIndex: line.wrapIndex,
      agentId: line.agentId,
      isDuet: line.isDuet,
      bgFirst: line.bgFirst,
      rubyWords: rubyWords
    };
  }
  /** 浅合并：后面的覆盖前面的（用于预设叠加用户参数） */
  function merge(base) {
    var out = {};
    var k;
    for (k in base) if (base.hasOwnProperty(k)) out[k] = base[k];
    for (var i = 1; i < arguments.length; i += 1) {
      var src = arguments[i];
      if (!src) continue;
      for (k in src) if (src.hasOwnProperty(k)) out[k] = src[k];
    }
    return out;
  }
  /* 1. 字素切分（近似：代理对 + 组合记号 + 变体选择符） */
  var COMBINING = /^[\u0300-\u036f\ufe00-\ufe0f\u20d0-\u20ff]$/;
  function isHighSurrogate(code) {
    return code >= 0xd800 && code <= 0xdbff;
  }
  function isLowSurrogate(code) {
    return code >= 0xdc00 && code <= 0xdfff;
  }
  /** 把一行文本切成"字"：CJK 一字一个，代理对/组合记号不拆 */
  function splitGraphemes(text) {
    var out = [];
    var i = 0;
    var len = text.length;
    while (i < len) {
      var ch = text.charAt(i);
      var code = text.charCodeAt(i);
      i += 1;
      if (isHighSurrogate(code) && i < len) {
        var low = text.charCodeAt(i);
        if (isLowSurrogate(low)) {
          ch += text.charAt(i);
          i += 1;
        }
      }
      while (i < len) {
        var next = text.charAt(i);
        var nc = text.charCodeAt(i);
        if (COMBINING.test(next) || (nc >= 0xfe00 && nc <= 0xfe0f)) {
          ch += next;
          i += 1;
        } else {
          break;
        }
      }
      out.push(ch);
    }
    return out;
  }
  var CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f\uac00-\ud7af]/;
  var SPACE_RE = /^\s+$/;
  /** chars 里的字符是否是空格（buildSong 会给空格打 space=true） */
  function isSpaceChar(c) {
    if (!c) return false;
    if (c.space === true) return true;
    return SPACE_RE.test(c.ch);
  }
  /** 估算字宽权重：CJK=1，拉丁≈0.55，空格≈0.32，标点≈0.45 */
  function estimateWeight(ch) {
    if (SPACE_RE.test(ch)) return 0.32;
    if (CJK_RE.test(ch)) return 1;
    if (/^[,.;:!?'"()[\]{}<>\/\\|`~@#$%^&*_+=–—-]$/.test(ch)) return 0.45;
    return 0.55;
  }
  /* 2. 解析式弹簧（pushkine MIT → AMLL spring.ts → 本项目 ES3 移植） */
  var SPRING_EPS = 0.01;
  var DERIV_STEP = 0.001;
  /**
   * 解析解。返回 f(t) -> 位置。
   * from/velocity/to 与 params{mass,damping,stiffness,soft}
   */
  function solveSpring(from, velocity, to, params) {
    params = params || {};
    var soft = params.soft === true;
    var stiffness = params.stiffness === undefined ? 100 : params.stiffness;
    var damping = params.damping === undefined ? 10 : params.damping;
    var mass = params.mass === undefined ? 1 : params.mass;
    var delta = to - from;
    // 临界/过阻尼，或强制 soft
    if (soft || 1 <= damping / (2 * Math.sqrt(stiffness * mass))) {
      var w = -Math.sqrt(stiffness / mass);
      var leftover = -w * delta - velocity;
      return function (t) {
        if (t < 0) return from;
        return to - (delta + t * leftover) * Math.exp(t * w);
      };
    }
    var wd = Math.sqrt(4 * mass * stiffness - damping * damping);
    var lo = (damping * delta - 2 * mass * velocity) / wd;
    var dfm = (0.5 * wd) / mass;
    var dm = (-0.5 * damping) / mass;
    return function (t) {
      if (t < 0) return from;
      return to - (Math.cos(t * dfm) * delta + Math.sin(t * dfm) * lo) * Math.exp(t * dm);
    };
  }
  function derivativeOf(fn, step) {
    step = step || DERIV_STEP;
    return function (t) {
      return (fn(t + step) - fn(t - step)) / (2 * step);
    };
  }
  /**
   * 有状态弹簧：可带延迟改目标（级联），重定向时保留速度。
   * 与 AMLL 的 Spring 行为一致。
   */
  function Spring(position, params) {
    this.currentPosition = position || 0;
    this.targetPosition = position || 0;
    this.currentTime = 0;
    this.params = params ? deepCopy(params) : {};
    this.queuedPosition = null;
    this.queuedParams = null;
    this.solver = function () { return this.targetPosition; };
    this._getVelocity = function () { return 0; };
    this._resetSolver();
  }
  Spring.prototype._resetSolver = function () {
    var velocity = this._getVelocity(this.currentTime);
    this.currentTime = 0;
    this.solver = solveSpring(this.currentPosition, velocity, this.targetPosition, this.params);
    this._getVelocity = derivativeOf(this.solver);
  };
  Spring.prototype.arrived = function () {
    return Math.abs(this.targetPosition - this.currentPosition) < SPRING_EPS &&
      Math.abs(this._getVelocity(this.currentTime)) < SPRING_EPS &&
      this.queuedPosition === null &&
      this.queuedParams === null;
  };
  Spring.prototype.setPosition = function (position) {
    this.targetPosition = position;
    this.currentPosition = position;
    this.currentTime = 0;
    this.queuedPosition = null;
    this.queuedParams = null;
    this.solver = function () { return position; };
    this._getVelocity = function () { return 0; };
    return this;
  };
  Spring.prototype.setTargetPosition = function (position, delay) {
    delay = delay || 0;
    if (Math.abs(this.targetPosition - position) < 0.001) {
      if (delay <= 0) this.queuedPosition = null;
      return this;
    }
    if (delay > 0) {
      this.queuedPosition = { position: position, time: delay };
      return this;
    }
    this.queuedPosition = null;
    this.targetPosition = position;
    this._resetSolver();
    return this;
  };
  Spring.prototype.setParams = function (params, delay) {
    delay = delay || 0;
    if (delay > 0) {
      this.queuedParams = { params: params, time: delay };
      return this;
    }
    this.params = merge(this.params, params);
    this._resetSolver();
    return this;
  };
  /** dt: 秒 */
  Spring.prototype.update = function (dt) {
    this.currentTime += dt;
    this.currentPosition = this.solver(this.currentTime);
    if (this.queuedParams) {
      this.queuedParams.time -= dt;
      if (this.queuedParams.time <= 0) {
        var qp = this.queuedParams;
        this.queuedParams = null;
        this.setParams(qp.params);
      }
    }
    if (this.queuedPosition) {
      this.queuedPosition.time -= dt;
      if (this.queuedPosition.time <= 0) {
        var qpos = this.queuedPosition;
        this.queuedPosition = null;
        this.setTargetPosition(qpos.position);
      }
    }
    if (this.arrived()) this.setPosition(this.targetPosition);
    return this;
  };
  Spring.prototype.getPosition = function () {
    return this.currentPosition;
  };
  /**
   * 与 CSS transition（ease, duration）近似的补间，用于 opacity / blur。
   * 用三次贝塞尔 ease 采样，逐帧推进。
   */
  function Tween(value, durationSec) {
    this.value = value === undefined ? 0 : value;
    this.target = this.value;
    this.duration = durationSec === undefined ? 0.4 : durationSec;
    this.from = this.value;
    this.elapsed = this.duration;
  }
  function cubicBezierEase(x) {
    var x1 = 0.25, y1 = 0.1, x2 = 0.25, y2 = 1;
    function curve(a, b, t) {
      var inv = 1 - t;
      return 3 * inv * inv * t * a + 3 * inv * t * t * b + t * t * t;
    }
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var t = x;
    for (var i = 0; i < 8; i += 1) {
      var err = curve(x1, x2, t) - x;
      if (Math.abs(err) < 1e-6) return curve(y1, y2, t);
      var slope = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
      if (Math.abs(slope) < 1e-6) break;
      t -= err / slope;
    }
    var lo = 0, hi = 1;
    t = x;
    for (var j = 0; j < 24; j += 1) {
      var v = curve(x1, x2, t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v > x) hi = t; else lo = t;
      t = (lo + hi) / 2;
    }
    return curve(y1, y2, t);
  }
  /* 内部别名，避免重复实现 */
  Tween.prototype.setTarget = function (target) {
    if (target === this.target) return this;
    this.from = this.value;
    this.target = target;
    this.elapsed = 0;
    return this;
  };
  Tween.prototype.update = function (dt) {
    if (this.elapsed >= this.duration) {
      this.value = this.target;
      return this;
    }
    this.elapsed = Math.min(this.duration, this.elapsed + dt);
    var p = this.duration <= 0 ? 1 : this.elapsed / this.duration;
    this.value = this.from + (this.target - this.from) * cubicBezierEase(p);
    return this;
  };
  Tween.prototype.arrived = function () {
    return this.elapsed >= this.duration;
  };
  /* 3. 默认预设（AMLL / Apple Music 风格） */
  var PRESET_APPLE_MUSIC = {
    name: "Apple Music（AMLL）",
    posSpring: { mass: 0.9, damping: 13, stiffness: 90 },
    scaleSpring: { mass: 2, damping: 25, stiffness: 100 },
    alignPosition: 0.35,
    // AMLL 播放器是左对齐歌词；可切居中/右对齐
    alignMode: "left",      // "center" | "left" | "right"（AE 里每行按此对齐）
    alignMarginPx: 0,       // 左右对齐的边距；0 = 自动（按合成画幅：高×15%，夹在宽 5%~15%）
    alignToNullLayer: false, // 生成时若选中空图层，用它的锚点位置当歌词块基准（D5）
    // 对唱（TTML ttm:agent / v1 v2 识别）：对唱行按 duetAlignMode 对齐到「对齐边框」
    duetEnabled: true,
    duetAlignMode: "right",
    duetIndentEm: 0,         // 相对对齐边框的额外缩进（em，负值允许）
    duetFollowSubLines: true,// 对唱行的翻译/和声子行跟随对唱对齐
    visibleLineRadius: 2,   // 兼容旧参数：visibleBefore/After 未设时作为上下统一的消失轮数
    visibleBefore: 2,       // 消失轮数（上）：当前行之前显示 N 句
    visibleAfter: 2,        // 消失轮数（下）：当前行之后显示 N 句
    // 入场 / 出场：主字幕（写在主句块空对象上；数值即默认，距离 0 + 透明度 1 = 不生效）
    // **AMLL 原版默认：没有逐行入场/出场动画**（歌词一直可见、只随布局滚动；距离 0 / 透明度 1 = 关）。
    // 默认保持中性：早期「默认轻推 + 透明度 0」会让还没唱到的行完全不可见，
    // 看起来像「出现轮数失效、下面没有待出现的字幕」。
    enterAngle: 180,        // 入场起始方向角：0=正上方、90=右、180=正下方、270=左
    enterDistanceEm: 0,     // 入场偏移（em，0=不动）
    enterDurationSec: 0.45, // 入场时长（s，开启时才生效）
    enterOpacity: 1,        // 入场前透明度（1=不淡入）
    enterCurve: 0,          // 入场弧线（0=直线、1=最大弧线）
    exitAngle: 0,           // 出场方向角
    exitDistanceEm: 0,      // 出场偏移（em，0=不动）
    exitDurationSec: 0.35,  // 出场时长（s，开启时才生效）
    exitOpacity: 1,         // 出场后透明度（1=不淡出）
    exitCurve: 0,           // 出场弧线
    // 翻译字幕入场 / 出场：块内相对偏移（默认关；写翻译层位置关键帧）
    transEnterAngle: 180,
    transEnterDistanceEm: 0,
    transEnterDurationSec: 0.4,
    transEnterOpacity: 1,
    transEnterDelaySec: 0,  // 比主字幕晚多少秒开始（默认 0）
    transEnterCurve: 0,
    transExitAngle: 0,
    transExitDistanceEm: 0,
    transExitDurationSec: 0.35,
    transExitOpacity: 1,
    transExitDelaySec: 0,
    transExitCurve: 0,
    // 和声字幕入场 / 出场：同上（挂在所属主句块下、相对偏移；默认关）
    harmonyEnterAngle: 180,
    harmonyEnterDistanceEm: 0,
    harmonyEnterDurationSec: 0.4,
    harmonyEnterOpacity: 1,
    harmonyEnterDelaySec: 0,
    harmonyEnterCurve: 0,
    harmonyExitAngle: 0,
    harmonyExitDistanceEm: 0,
    harmonyExitDurationSec: 0.35,
    harmonyExitOpacity: 1,
    harmonyExitDelaySec: 0,
    harmonyExitCurve: 0,
    // 相邻句推动（A：单句轨迹，写在主句块空对象上）：距离 0 = 不生效（AMLL 默认无此效果）
    pushEnterAngle: 180,     // 入场偏移方向（180 = 从下方来 → 向上归位）
    pushExitAngle: 45,       // 出场偏移方向（45 = 右上；与入场共线 = 斜线，不共线 = 弧线）
    pushDistanceEm: 0,       // 偏移距离（em，0 = 不生效）
    pushDurationSec: 0.5,    // 单段时长（s）
    pushCurve: 0.6,          // 弧度：0 = 直线/斜线，1 = 最大弧线
    // 相邻句相对位置（播放中）：阶梯递进。在唱句 = 0，上下第 k 句 = k × 每句递进量，
    // k 上限 = 「最大影响档数」（与出现/消失轮数解耦，上下可分别设置）；
    // 全为 0（默认）= 不生效。写进主句块空对象 → 翻译/和声自动跟随。
    prevLineXEm: 0,
    prevLineYEm: 0,
    nextLineXEm: 0,
    nextLineYEm: 0,
    adjacentMaxStepsUp: 2,   // 阶梯最大影响档数（上）：k = min(轮次差, 该值)；整数 1..8
    adjacentMaxStepsDown: 2, // 阶梯最大影响档数（下）
    prevLineRotDeg: 0,       // 阶梯旋转（上）：每远 1 句的角度（度，负 = 逆时针）
    nextLineRotDeg: 0,       // 阶梯旋转（下）：每远 1 句的角度（度）
    adjacentRampSec: 0.25,   // 偏移/旋转过渡时长（s，0 = 瞬移）
    // 锚点对齐：只影响缩放/旋转的中心点，绝不改变排版位置（位置会同步补偿）。
    // anchorFollowAlign = true（默认）：锚点跟随各层的对齐方式（左对齐→左边、居中→中心、右对齐→右边，Y=中间）；
    // = false：用下面 4 组 X/Y 百分比（-100% = 左/上边缘，0 = 中心，+100% = 右/下边缘）。
    anchorFollowAlign: true,
    anchorBlockXPct: 0,
    anchorBlockYPct: 0,
    anchorMainXPct: 0,
    anchorMainYPct: 0,
    anchorTransXPct: 0,
    anchorTransYPct: 0,
    anchorHarmonyXPct: 0,
    anchorHarmonyYPct: 0,
    // 全局块路径（B：整块漂移，写在 AMLL Lyrics 空对象上）：X/Y 都为 0 = 不生效
    globalPathMode: "line",  // "line" 斜线 / "arc" 弧线
    globalPathXEm: 0,        // 总位移 X（em）
    globalPathYEm: 0,        // 总位移 Y（em，负 = 向上）
    globalPathDurationSec: 0, // 0 = 整首歌时长内漂移完；> 0 = 用该时长（从 0s 起）
    farOpacity: 0,          // 消失轮数之外那几行的透明度
    trimLayerRange: true,   // 按可见半径裁剪图层出入点（长歌省计算）
    extendEdges: true,      // 边缘行延长到整段时间（开头/结尾不留空）
    viewportBottomReserve: 0,
    cascadeBaseDelay: 0.08,
    cascadeDecay: 1.05,
    cascadeMaxDelay: 0.4,
    cascadeSpeedFactor: 1,
    enableScale: true,
    scaleIntensity: 1,
    scaleSinging: 104,
    scalePresented: 102,
    scaleInactive: 100,
    scaleBackground: 75,
    // 透明度档位
    inactiveDim: 1,
    opacitySinging: 1,
    opacityPresented: 0.86,
    opacityPast: 0.68,
    opacityFuture: 0.46,
    opacityBackground: 0.42,
    enableBlur: true,
    blurPerIndex: 0.35,
    blurMax: 4,
    blurIntensity: 1,
    blurNarrowViewportPx: 1024,
    blurNarrowScale: 0.8,
    opacityTransitionSec: 0.4,
    blurTransitionSec: 0.4,
    karaokeEnabled: true,
    karaokeDimAlpha: 0.4,
    karaokeBrightAlpha: 1,
    karaokeFeatherEm: 0.5,
    karaokeLeadSec: 0.3,
    wipeMode: "sweep",      // "sweep" = 连续扫光（默认，按 span 出入点推进）；"step" = 逐字整块
    wipeEaseIn: 0,          // 缓入影响（0-100）
    wipeEaseOut: 0,         // 缓出影响（0-100）
    wipeEaseAmount: 0,
    emphasisEnabled: true,
    emphasisMinDurationMs: 1200,
    emphasisScaleGain: 0.025,
    emphasisLiftEm: 0.004,
    emphasisDriftEm: 0.012,
    emphasisGlowCap: 0.18,
    emphasisBlurCap: 0.18,
    emphasisAmountCap: 1,
    emphasisMid: 0.5,
    emphasisFrameCount: 32,
    emphasisLastWordAmountGain: 1.6,
    emphasisLastWordBlurGain: 1.5,
    emphasisLastWordDurationGain: 1.2,
    emphasisMaxLatinLength: 7,
    // 长音高光（Glow）：长音字额外建独立 Glow 文字层（AE Glow 效果）
    glowEnabled: true,          // 默认开（Apple Music 长音会发光；关掉就不建高光层）
    glowMinDurationMs: 1200,
    glowRadiusPx: 16,           // Glow 半径（px）
    glowIntensity: 1.5,
    glowThreshold: 0.5,         // Glow 阈值（0..1，越小发光范围越大）
    glowOpacity: 0.85,          // 高光峰值不透明度
    glowFadeSec: 0.15,          // 淡入/淡出时长（s）
    glowMaxPerLine: 8,
    glowHarmonyEnabled: true,   // 和声行也建高光（开关在面板「显示」页；默认开）
    // 排版字距（单位 em；写进 AE TextDocument.tracking = em × 1000）
    trackingMainEm: 0,
    trackingTransEm: 0,
    trackingHarmonyEm: 0,
    // 逐字浮动（D3：每个字唱到时轻微上浮；长音字另有强调）
    floatEnabled: true,
    floatRiseEm: 0.06,     // 逐字上浮幅度（按字号换算成像素，面板可调）
    floatLeadMs: 20,       // 比扫光前沿提前多少毫秒开始抬起（面板可调）
    floatPeakDelaySec: 0.03, // 字唱完后多少秒到最高点
    floatFallSec: 0.25,    // 最高点后回落时长
    translationEnabled: true,
    translationScale: 0.5,         // AMLL CSS：.lyricSubLine 字号 0.5em
    translationLineHeight: 1.5,    // AMLL CSS：.lyricSubLine 行高 1.5em（行框 = 字号 × 1.5）
    translationOpacity: 0.82,
    translationOffsetEm: 0.18,
    translationDelaySec: 0.06,
    translationGapEm: 0,           // 翻译行框与主字幕行框之间的额外间距（AMLL 原版 = 0，靠行框留白）
    translationColor: [1, 1, 1],   // 翻译字幕颜色
    transAlignMode: "left",        // 翻译相对主字幕边框：center | left | right（AMLL 左对齐）
    transAlignOffsetEm: 0,         // 翻译水平 offset（em）
    rubyEnabled: true,
    rubyScale: 0.5,            // 注音字号 = 主字号 × 该值（AMLL .rubyWord 0.5em）
    rubyGapEm: 0.05,           // 注音与基字之间的额外间距（em；自定义范围 ±9999，负值贴近基字，运行时只防溢出）
    rubyOpacity: 1,
    rubyColor: [1, 1, 1],
    interludeEnabled: true,
    interludeMinGapSec: 7,
    interludeDotSizeEm: 0.38,  // 圆点文字字号（em of 主字号）；视觉直径约 0.3em
    interludeDotGapEm: 0.18,   // 圆点间距（em）
    interludeDotColor: [1, 1, 1],
    interludeDotOpacity: 1,    // 圆点不透明度（0~1），与呼吸/入场透明度相乘
    interludeFollowDuet: true, // 下一行是对唱时，间奏点右对齐
    harmonyEnabled: true,
    harmonyScale: 0.7,             // AMLL CSS：.lyricBgLine 字号 0.7em
    harmonyOpacity: 0.4,           // AMLL CSS：.lyricBgLine 透明度 0.4
    harmonyIndentEm: 0,            // 和声行相对主句的额外缩进（左对齐模式下由对齐模式决定）
    harmonyColor: [1, 1, 1],       // 和声字幕颜色
    harmonyAlignMode: "left",      // 和声相对所属主字幕边框：center | left | right（AMLL 左对齐）
    harmonyAlignOffsetEm: 0,       // 和声水平 offset（em）
    harmonyGroupGapEm: 0.3,        // AMLL CSS：组内主字幕行框与和声行之间的 gap 0.3em
    harmonyCollapseWhenPlaying: true,
    harmonyOffsetEm: 0.1,
    harmonyBgFirstEnabled: true,   // 前置和声：和声早于主句时显示在主句上方
    harmonyAlwaysBelow: false,     // 始终后置（忽略 bgFirst，但 song.lines 顺序/索引不变）
    timeOffsetSec: 0,
    leadInSec: 0,
    bakeFps: 0,
    bakeSampleHz: 15,
    // 总字幕运动（位置/缩放/透明/模糊）用「少帧 + BEZIER 缓动」而不是硬 K 一排线性帧；
    // 逐字扫光/上浮/强调必须跟歌曲速度，仍用线性精确帧。
    easeLineKeys: true,
    easeKeyStride: 0.18, // 缓动关键帧最小间隔（秒）
    easeIn: 33,          // 缓入影响（0-100，AE KeyframeEase influence）
    easeOut: 33,         // 缓出影响
    easeAmount: 100,     // 缓动总强度（0-100，缩放缓入/缓出影响）
    posTolerance: 0.25,  // 压缩关键帧容差（像素）
    scaleTolerance: 0.05,
    opacityTolerance: 0.004,
    blurTolerance: 0.05,
    // AMLL 1:1：播放器 line-height 1.2；组容器（.lyricLineWrapper）上下 padding 各 0.4em → 组间 0.8em
    lineGapEm: 0.8,
    fontLineHeight: 1.2,
    maxVisibleLines: 99,
    // 自动换行（折行）：面板/折行功能使用；core 目前只提供默认值
    autoWrapEnabled: true,
    wrapMaxLines: 3,
    wrapLineGapEm: 0.15,
    wrapWidthPct: 100,
    // 诊断：在 AE 合成标记上标出每句主歌词开始时间（对音频波形校准时间轴用）
    markersEnabled: false
  };
  var PRESETS = {
    appleMusic: PRESET_APPLE_MUSIC
  };
  function preset(name) {
    var p = PRESETS[name || "appleMusic"];
    if (!p) p = PRESET_APPLE_MUSIC;
    return deepCopy(p);
  }
  /* 4. 布局：把"当前应该停在哪一行"算成每行的目标（AMLL lyricLineLayout 移植） */
  var LYRIC_OPACITY_HIDDEN = 0.00001;
  /**
   * opts: {
   *   lines: [{index, height, role, leadIndex, bgFirst, isDuet}],
   *   anchorPos: 数组位置,                 // 当前活动行在数组里的下标
   *   hot: [bool], presented: [bool],      // 同长度数组
   *   viewportHeight, viewportWidth,
   *   interlude: {anchorPos, totalHeight}, // 可选：间奏点排版模式（anchorPos=-1 为前奏）
   *   delay 相关 / 档位相关均来自预设
   * }
   * 组内视觉顺序：bgFirst 和声行 → 主句 → 其余和声行（多行按原数组相对顺序）；
   *   cfg.harmonyAlwaysBelow === true 时改为 主句 → 全部和声行。
   * 返回：[{index, top, scale, opacity, blur, delay}]（顺序与 opts.lines 一致）
   */
  function computeLayout(opts) {
    var lines = opts.lines || [];
    var n = lines.length;
    var results = [];
    if (n === 0) return results;
    var cfg = opts.config || PRESET_APPLE_MUSIC;
    var anchorPos = opts.anchorPos;
    if (anchorPos < 0) anchorPos = 0;
    if (anchorPos >= n) anchorPos = n - 1;
    var visibleHeight = Math.max(0, (opts.viewportHeight || 0) - (cfg.viewportBottomReserve || 0));
    var alignPosition = cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition;
    var focusY = visibleHeight * clamp(alignPosition, 0, 1);
    var isPlaying = opts.isPlaying !== false;
    var isSeeking = opts.isSeeking === true;
    var hot = opts.hot || [];
    var presented = opts.presented || [];
    var dim = clamp(cfg.inactiveDim, 0, 1);
    var scaleAmount = clamp(cfg.scaleIntensity, 0, 1);
    var blurAmount = clamp(cfg.blurIntensity, 0, 1);
    var width = opts.viewportWidth || 100000;
    var isBackground = function (i) { return lines[i].role === "background" || lines[i].role === "harmony"; };
    var isWrapRow = function (i) { return lines[i].role === "wrap"; };
    var collapseBg = cfg.harmonyCollapseWhenPlaying !== false;
    // 始终后置 / 关闭前置和声开关 → 组内视觉顺序退回 主句 → 全部和声行
    var forceBelow = cfg.harmonyAlwaysBelow === true || cfg.harmonyBgFirstEnabled === false;
    // 这一行在当前状态下是否参与布局高度（播放中未聚焦的和声行折叠 = 不占位；wrap 子行始终占位）
    var isIncludedRow = function (i) {
      if (!isBackground(i)) return true;
      if (!isPlaying || !collapseBg) return true;
      return hot[i] === true || presented[i] === true;
    };
    // 每行所属主句：优先 leadIndex（前置和声/wrap 子行指向所属主句），缺省回退「上一个主句」
    var prevLead = [];
    var membersByLead = [];
    var wrapsByLead = [];
    var i;
    (function () {
      var last = -1;
      for (var q = 0; q < n; q += 1) {
        if (!isBackground(q) && !isWrapRow(q)) last = q;
        prevLead.push(last);
      }
    })();
    var attach = [];
    for (i = 0; i < n; i += 1) {
      if (!isBackground(i) && !isWrapRow(i)) {
        attach.push(i);
      } else {
        var li = lines[i].leadIndex;
        if (typeof li === "number" && li >= 0 && li < n && !isBackground(li) && !isWrapRow(li)) attach.push(li);
        else attach.push(prevLead[i]);
      }
    }
    for (i = 0; i < n; i += 1) {
      membersByLead.push(null);
      wrapsByLead.push(null);
    }
    for (i = 0; i < n; i += 1) {
      if (isWrapRow(i)) {
        var wOwner = attach[i];
        if (wOwner < 0) continue;
        if (!wrapsByLead[wOwner]) wrapsByLead[wOwner] = [];
        wrapsByLead[wOwner].push(i);
      } else if (isBackground(i)) {
        var owner = attach[i];
        if (owner < 0) continue;
        if (!membersByLead[owner]) membersByLead[owner] = [];
        membersByLead[owner].push(i);
      }
    }
    // 视觉顺序：按「主句在数组里的顺序」排列各组；
    var emitted = [];
    for (i = 0; i < n; i += 1) emitted.push(false);
    var visual = [];
    var groupIdOf = [];
    for (i = 0; i < n; i += 1) groupIdOf.push(-1);
    var groups = [];
    for (i = 0; i < n; i += 1) {
      if (emitted[i]) continue;
      if (isBackground(i) || isWrapRow(i)) {
        var leadOfRow = attach[i];
        if (leadOfRow >= 0) continue;   // 前置和声 / wrap 子行：等所属主句组统一输出
        groupIdOf[i] = -1;
        visual.push(i);
        emitted[i] = true;
        continue;
      }
      var members = membersByLead[i] || [];
      var wraps = wrapsByLead[i] || [];
      var j;
      var ordered = [];
      if (!forceBelow) {
        for (j = 0; j < members.length; j += 1) {
          if (lines[members[j]].bgFirst === true) ordered.push(members[j]);
        }
      }
      ordered.push(i);
      // wrap 子行按 wrapIndex 升序（同 wrapIndex 保持原数组相对顺序）
      if (wraps.length > 1) {
        wraps.sort(function (a, b) {
          var wa = lines[a].wrapIndex === undefined ? 0 : lines[a].wrapIndex;
          var wb = lines[b].wrapIndex === undefined ? 0 : lines[b].wrapIndex;
          if (wa !== wb) return wa - wb;
          return a - b;
        });
      }
      for (j = 0; j < wraps.length; j += 1) ordered.push(wraps[j]);
      for (j = 0; j < members.length; j += 1) {
        if (forceBelow || lines[members[j]].bgFirst !== true) ordered.push(members[j]);
      }
      var gid = groups.length;
      groups.push({ leadPos: i, members: ordered });
      for (j = 0; j < ordered.length; j += 1) {
        groupIdOf[ordered[j]] = gid;
        if (!emitted[ordered[j]]) {
          visual.push(ordered[j]);
          emitted[ordered[j]] = true;
        }
      }
    }
    // 保底：数据畸形时仍有未输出的行 → 按数组顺序补在最后
    for (i = 0; i < n; i += 1) {
      if (!emitted[i]) {
        visual.push(i);
        emitted[i] = true;
      }
    }
    var visualIndexOf = [];
    for (i = 0; i < n; i += 1) visualIndexOf.push(-1);
    for (i = 0; i < visual.length; i += 1) visualIndexOf[visual[i]] = i;
    // 可见轮数按「主句」计数：和声行/wrap 子行沿用所属主句的轮次（用 leadIndex 找 rank，
    // 前置和声/wrap 行在数组里可能位于主句之前或之后，不能按数组顺序自增）。
    var leadOrdinal = [];
    (function () {
      var r = -1;
      for (var q = 0; q < n; q += 1) {
        if (!isBackground(q) && !isWrapRow(q)) r += 1;
        leadOrdinal.push(r);
      }
    })();
    var rankOf = [];
    for (i = 0; i < n; i += 1) {
      if (!isBackground(i) && !isWrapRow(i)) {
        rankOf.push(leadOrdinal[i]);
      } else {
        var lpRank = attach[i];
        rankOf.push(lpRank >= 0 ? leadOrdinal[lpRank] : leadOrdinal[i]);
      }
    }
    // 组几何：间奏模式由 opts.interlude.anchorPos 决定锚点组（-1 = 前奏）
    var interlude = opts.interlude || null;
    var interludeH = (interlude && interlude.totalHeight !== undefined) ? interlude.totalHeight : 0;
    var useInterlude = !!(interlude && interludeH > 0);
    var geomAnchor = anchorPos;
    var introInterlude = false;
    if (useInterlude) {
      if (interlude.anchorPos === -1) {
        introInterlude = true;
      } else {
        geomAnchor = interlude.anchorPos;
        if (geomAnchor < 0) geomAnchor = 0;
        if (geomAnchor >= n) geomAnchor = n - 1;
      }
    }
    var geomGroupRows;
    if (introInterlude) {
      geomGroupRows = groups.length > 0 ? groups[0].members : [geomAnchor];
    } else if (groupIdOf[geomAnchor] >= 0) {
      geomGroupRows = groups[groupIdOf[geomAnchor]].members;
    } else {
      geomGroupRows = [geomAnchor];
    }
    var geomGroupStartVisual = visualIndexOf[geomGroupRows[0]];
    var geomGroupEndVisual = visualIndexOf[geomGroupRows[geomGroupRows.length - 1]] + 1;
    var stackedAbove = 0;
    for (i = 0; i < geomGroupStartVisual; i += 1) {
      if (isIncludedRow(visual[i])) stackedAbove += lines[visual[i]].height;
    }
    var groupH = 0;
    for (i = 0; i < geomGroupRows.length; i += 1) {
      if (isIncludedRow(geomGroupRows[i])) groupH += lines[geomGroupRows[i]].height;
    }
    if (groupH <= 0) groupH = lines[geomAnchor].height;
    var groupTop;
    var shiftAfterGroup = 0;
    if (introInterlude) {
      // 前奏：所有行整体下移，第一组顶部 = focusY + totalHeight/2
      groupTop = focusY + interludeH / 2;
    } else if (useInterlude) {
      // 锚点组底部 = focusY - totalHeight/2；其后各行整体再下移 totalHeight
      groupTop = focusY - interludeH / 2 - groupH;
      shiftAfterGroup = interludeH;
    } else {
      // AMLL「整组居中」：组中心落在 alignPosition 上
      groupTop = focusY - groupH / 2;
    }
    var curPos = groupTop - stackedAbove;
    var delay = 0;
    var baseDelay = cfg.cascadeBaseDelay * Math.max(0, cfg.cascadeSpeedFactor);
    var anchorLine = lines[anchorPos];
    var anchorLineIdx = anchorLine.index === undefined ? anchorPos : anchorLine.index;
    var anchorVisual = visualIndexOf[anchorPos];
    if (anchorVisual < 0) anchorVisual = 0;
    var latestPresented = -1;
    for (i = 0; i < presented.length; i += 1) {
      if (presented[i] && i > latestPresented) latestPresented = i;
    }
    var blurScale = width <= cfg.blurNarrowViewportPx ? cfg.blurNarrowScale : 1;
    var singingScale = cfg.enableScale
      ? cfg.scaleInactive + (cfg.scaleSinging - cfg.scaleInactive) * scaleAmount
      : cfg.scaleInactive;
    var presentedScale = cfg.enableScale
      ? cfg.scaleInactive + (cfg.scalePresented - cfg.scaleInactive) * scaleAmount
      : cfg.scaleInactive;
    var fbRadius = cfg.visibleLineRadius === undefined ? 2 : cfg.visibleLineRadius;
    var radBefore = cfg.visibleBefore === undefined ? fbRadius : cfg.visibleBefore;
    var radAfter = cfg.visibleAfter === undefined ? fbRadius : cfg.visibleAfter;
    for (i = 0; i < visual.length; i += 1) {
      var pos = visual[i];
      var line = lines[pos];
      var idx = line.index === undefined ? pos : line.index;
      var singing = hot[pos] === true;
      var isPresented = presented[pos] === true;
      var focused = singing || isPresented;
      var bg = isBackground(pos);
      // 播放中折叠：未聚焦的和声行不占槽位，也必须完全隐藏，
      // 否则会以半透明「残影」压在下一条主行上（AMLL 播放时也是收起背景行）。
      var collapsedBg = collapseBg && isPlaying && bg && !focused;
      var opacity;
      if (singing) opacity = cfg.opacitySinging;
      else if (isPresented) opacity = cfg.opacityPresented;
      else if (idx < anchorLineIdx) opacity = cfg.opacityPast * dim;
      else opacity = cfg.opacityFuture * dim;
      if (bg && !focused) opacity = collapsedBg ? 0 : cfg.opacityBackground;
      // 超出可见半径的行淡出：AMLL 有上下渐隐/焦点窗口，AE 里没有遮罩，
      // 靠这个把远处行压掉，避免整屏叠在一起看不清当前行。
      var idxDelta = rankOf[pos] - rankOf[anchorPos];
      if ((radBefore > 0 && idxDelta < -radBefore) || (radAfter > 0 && idxDelta > radAfter)) {
        opacity = cfg.farOpacity === undefined ? LYRIC_OPACITY_HIDDEN : cfg.farOpacity;
      }
      var blur = 0;
      if (cfg.enableBlur && !focused) {
        var distance = idx < anchorLineIdx
          ? Math.abs(anchorLineIdx - idx) + 1
          : Math.abs(idx - Math.max(anchorLineIdx, latestPresented));
        blur = clamp((1 + distance) * cfg.blurPerIndex * blurScale, 0, cfg.blurMax) * blurAmount;
      }
      var scale = cfg.scaleInactive;
      if (isPlaying) {
        if (singing) scale = singingScale;
        else if (isPresented) scale = presentedScale;
        else if (bg) scale = cfg.scaleBackground;
      }
      var top = curPos;
      if (shiftAfterGroup > 0 && i >= geomGroupEndVisual) top += shiftAfterGroup;
      results[pos] = { index: idx, top: top, scale: scale, opacity: opacity, blur: blur, delay: delay };
      if (!collapsedBg) curPos += line.height;
      // 级联：只有行进入可视区后才开始累加延迟
      if (curPos >= 0 && !isSeeking && i >= anchorVisual) {
        if (!bg) delay = Math.min(cfg.cascadeMaxDelay, delay + baseDelay);
        baseDelay /= cfg.cascadeDecay;
      }
    }
    return results;
  }
  /* 5. 歌曲模型：行 / 词 / 字 */
  /** 行/和声的「第一个词开始时间」，无词时退回行 start（AMLL isBgFirst 判定用） */
  function firstTimeOfLine(line) {
    if (line.words && line.words.length > 0) {
      var t = line.words[0].time;
      if (typeof t === "number" && isFinite(t)) return t;
    }
    return line.start;
  }
  /** 该行的注音词列表（TTML tts:ruby）；无注音返回 null。wordCharStart: 词→chars 下标（含空格） */
  function computeRubyWords(line, wordCharStart) {
    if (!line.words || line.words.length === 0) return null;
    var out = null;
    var charCursor = 0;
    var i;
    var lineEnd = (typeof line.end === "number" && line.end > line.start) ? line.end : line.start + 0.1;
    for (i = 0; i < line.words.length; i += 1) {
      var w = line.words[i];
      var wText = trim(w.text);
      if (!wText) continue;
      var gs = splitGraphemes(wText);
      var count = gs.length;
      var charStart;
      if (wordCharStart && wordCharStart[i] >= 0) {
        charStart = wordCharStart[i];
      } else {
        // 兜底：跳过 chars 里的空格字符，再对齐到词首字
        while (charCursor < line.chars.length && line.chars[charCursor].space === true) charCursor += 1;
        charStart = charCursor;
      }
      charCursor = charStart + count;
      if (w.ruby && w.ruby.length > 0) {
        if (!out) out = [];
        var rubyText = "";
        var rubyStart = null;
        var rubyEnd = null;
        for (var r = 0; r < w.ruby.length; r += 1) {
          var rb = w.ruby[r];
          rubyText += (rb.text === undefined || rb.text === null) ? "" : rb.text;
          if (typeof rb.start === "number" && isFinite(rb.start)) {
            if (rubyStart === null || rb.start < rubyStart) rubyStart = rb.start;
          }
          if (typeof rb.end === "number" && isFinite(rb.end)) {
            if (rubyEnd === null || rb.end > rubyEnd) rubyEnd = rb.end;
          }
        }
        var wordStart = (typeof w.time === "number" && isFinite(w.time)) ? w.time : line.start;
        var wordEnd = (typeof w.end === "number" && isFinite(w.end) && w.end > wordStart)
          ? w.end
          : (rubyEnd !== null && rubyEnd > wordStart ? rubyEnd : (lineEnd > wordStart ? lineEnd : wordStart + 0.1));
        if (rubyStart === null) rubyStart = wordStart;
        if (rubyEnd === null || rubyEnd < rubyStart) rubyEnd = wordEnd;
        out.push({
          wordIndex: i,
          charStart: charStart,
          charCount: count,
          text: wText,
          rubyText: rubyText,
          wordStart: wordStart,
          wordEnd: wordEnd,
          rubyStart: rubyStart,
          rubyEnd: rubyEnd
        });
      }
    }
    return out;
  }
  /**
   * rawLines: [{time, text, words: [{text, time, ruby?} | null], translation?, role?,
   *             order?, agentId?, isDuet?, parentOrder?}]
   * 生成 song: {lines: [{index, rawOrder, text, translation, role, agentId, isDuet,
   *                      start, end, leadIndex, bgFirst, rubyWords,
   *                      chars: [{ch, start, end, weight}], words: [...]}],
   *            duration, interludes}
   */
  function buildSong(rawLines, opts) {
    opts = opts || {};
    var lines = [];
    var parentOrderOf = [];    // 行内和声所属主句的 raw.order（仅用于归属，不写入输出）
    var i;
    var count = 0;
    for (i = 0; i < rawLines.length; i += 1) {
      var raw = rawLines[i];
      if (!raw) continue;
      var text = trim(raw.text);
      if (!text) continue;
      if (raw.skip === true) continue;
      var rawStart = (raw.time === undefined || raw.time === null) ? 0 : raw.time;
      var rawEnd = (raw.end === undefined || raw.end === null) ? null : raw.end;
      lines.push({
        index: count,
        rawOrder: raw.order,
        text: text,
        translation: raw.translation ? trim(raw.translation) : "",
        roman: raw.roman ? trim(raw.roman) : "",
        role: raw.role || "lead",
        agentId: raw.agentId,
        isDuet: raw.isDuet === true,
        start: rawStart,
        words: raw.words || null,
        chars: [],
        end: (rawEnd !== null && rawEnd > rawStart) ? rawEnd : 0
      });
      parentOrderOf.push(raw.parentOrder);
      count += 1;
    }
    if (lines.length === 0) return { lines: [], duration: 0, interludes: [] };
    // 行结束时间：行内最后一个词/字的结束，或 TTML <p end> 给出的显式结束
    var wordCharStarts = [];   // 每行：word → 词首字在 chars 的下标（无词行 = null）
    for (i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var explicitEnd = line.end;
      var j;
      if (line.words && line.words.length > 0) {
        // 逐词给定时间：词内按字宽分时长；词间空格保留成字符（space=true，AMLL 空格语义）
        var normWords = [];
        var wordCharStart = [];
        var chars = [];
        var pendingSpace = false;
        for (j = 0; j < line.words.length; j += 1) {
          var w = line.words[j];
          var rawWord = (w.text === undefined || w.text === null) ? "" : ("" + w.text);
          var normWord = rawWord.replace(/\s+/g, " ");
          var leadSpace = /^\s/.test(normWord);
          var trailSpace = /\s$/.test(normWord);
          var wText = trim(normWord);
          var nw = { text: wText, time: w.time, end: w.end };
          if (w.ruby) nw.ruby = w.ruby;
          if (trailSpace || w.endsWithSpace === true) nw.endsWithSpace = true;
          normWords.push(nw);
          if (wText === "") {
            wordCharStart.push(-1);
            pendingSpace = pendingSpace || leadSpace || trailSpace;
            continue;
          }
          var wStart = (typeof w.time === "number" && isFinite(w.time)) ? w.time : line.start;
          var wEnd = (typeof w.end === "number" && isFinite(w.end) && w.end > wStart) ? w.end : wStart + 0.12;
          // 词前空格：保留真实时间跨度（起点 = 前字 end，终点 = 下一词 start）。
          // 扫光按「每个字的出入点」推进时，中间空格的时间/宽度也会计入（AMLL 空格语义）。
          if (pendingSpace || (leadSpace && chars.length > 0)) {
            var prevEnd = chars.length > 0 ? chars[chars.length - 1].end : wStart;
            var spEnd = (wStart >= prevEnd) ? wStart : prevEnd + 0.02;
            chars.push({ ch: " ", start: prevEnd, end: spEnd, weight: estimateWeight(" "), space: true });
          }
          wordCharStart.push(chars.length);
          var gs = splitGraphemes(wText);
          var totalW = 0;
          var k;
          for (k = 0; k < gs.length; k += 1) totalW += estimateWeight(gs[k]);
          var cursor = wStart;
          for (k = 0; k < gs.length; k += 1) {
            var wgt = estimateWeight(gs[k]);
            var share = totalW > 0 ? wgt / totalW : 1 / gs.length;
            var gEnd = k === gs.length - 1 ? wEnd : cursor + (wEnd - wStart) * share;
            var chObj = { ch: gs[k], start: cursor, end: gEnd, weight: wgt };
            if (SPACE_RE.test(gs[k])) chObj.space = true;
            chars.push(chObj);
            cursor = gEnd;
          }
          pendingSpace = trailSpace || w.endsWithSpace === true;
        }
        line.words = normWords;
        line.chars = chars;
        wordCharStarts.push(wordCharStart);
        line.end = line.chars.length ? line.chars[line.chars.length - 1].end : line.start;
      } else {
        // 普通 LRC：整行时长按字宽平均分配
        var nextStart = -1;
        for (j = i + 1; j < lines.length; j += 1) {
          if (lines[j].role === line.role || !(lines[j].role === "harmony")) {
            nextStart = lines[j].start;
            break;
          }
        }
        var endGuess = nextStart > line.start ? nextStart : line.start + 3.2;
        var lineDur = endGuess - line.start;
        if (lineDur < 0.4) lineDur = 0.4;
        var graphemes2 = splitGraphemes(line.text);
        var totalWeight = 0;
        for (j = 0; j < graphemes2.length; j += 1) totalWeight += estimateWeight(graphemes2[j]);
        var t = line.start;
        for (j = 0; j < graphemes2.length; j += 1) {
          var wgt2 = estimateWeight(graphemes2[j]);
          var dur = lineDur * (totalWeight > 0 ? wgt2 / totalWeight : 1 / graphemes2.length);
          var chObj2 = { ch: graphemes2[j], start: t, end: t + dur, weight: wgt2 };
          if (SPACE_RE.test(graphemes2[j])) chObj2.space = true;
          line.chars.push(chObj2);
          t += dur;
        }
        line.end = t;
        wordCharStarts.push(null);
      }
      // 行 text 以 chars 序列为准（AE textIndex / 扫光比例 / 高光前缀宽都按它对齐）
      var joinedText = "";
      for (j = 0; j < line.chars.length; j += 1) joinedText += line.chars[j].ch;
      line.text = joinedText;
      if (explicitEnd && explicitEnd > line.start) line.end = explicitEnd;
    }
    // 逐行结束时间不要越过下一条主歌词开始（和声行不参与这个 clamp）
    for (i = 0; i < lines.length; i += 1) {
      if (lines[i].role !== "lead") continue;
      var nextLeadStart = -1;
      for (var nj = i + 1; nj < lines.length; nj += 1) {
        if (lines[nj].role === "lead") { nextLeadStart = lines[nj].start; break; }
      }
      if (nextLeadStart > 0 && lines[i].end > nextLeadStart) {
        lines[i].end = nextLeadStart;
        // 收尾字时间同样收一下
        var lastCh = lines[i].chars[lines[i].chars.length - 1];
        if (lastCh && lastCh.end > lastCh.start) {
          var overflowEnd = lines[i].end;
          for (var c = lines[i].chars.length - 1; c >= 0; c -= 1) {
            if (lines[i].chars[c].start >= overflowEnd) lines[i].chars[c].start = overflowEnd;
            if (lines[i].chars[c].end > overflowEnd) lines[i].chars[c].end = overflowEnd;
          }
        }
      }
    }
    var duration = 0;
    for (i = 0; i < lines.length; i += 1) {
      if (lines[i].end > duration) duration = lines[i].end;
    }
    //   2) 找不到 → 上一条 lead；
    //   3) 回退得到的 lead 若反而晚于和声开始（数据异常）→ 改挂下一条 lead。
    var isBgLine = function (ln) { return ln.role === "harmony" || ln.role === "background"; };
    var lastLead = -1;
    for (i = 0; i < lines.length; i += 1) {
      if (!isBgLine(lines[i])) {
        lines[i].leadIndex = i;
        lines[i].isDuet = lines[i].isDuet === true;
        lastLead = i;
        continue;
      }
      var parentOrder = parentOrderOf[i];
      var target = -1;
      if (parentOrder !== undefined && parentOrder !== null) {
        for (var qp = 0; qp < lines.length; qp += 1) {
          if (!isBgLine(lines[qp]) && lines[qp].rawOrder === parentOrder) {
            target = qp;
            break;
          }
        }
      }
      if (target < 0) {
        target = lastLead;
        // 只在「回退」路径修正时间异常：显式 parentOrder 的前置和声必须留在原主句组
        if (target >= 0 && lines[target].start > lines[i].start + 1e-9) {
          for (var qn = target + 1; qn < lines.length; qn += 1) {
            if (!isBgLine(lines[qn])) { target = qn; break; }
          }
        }
      }
      lines[i].leadIndex = target;
    }
    // 前置和声判定：和声首词开始时间 < 所属主句首词开始时间（无词时用行 start）
    for (i = 0; i < lines.length; i += 1) {
      if (!isBgLine(lines[i])) continue;
      var leadRef = (lines[i].leadIndex >= 0) ? lines[lines[i].leadIndex] : null;
      if (!leadRef) continue;
      lines[i].bgFirst = firstTimeOfLine(lines[i]) < firstTimeOfLine(leadRef);
    }
    // 注音词（TTML tts:ruby）→ song 行上的 rubyWords
    for (i = 0; i < lines.length; i += 1) {
      lines[i].rubyWords = computeRubyWords(lines[i], wordCharStarts[i]);
    }
    var song = { lines: lines, duration: duration };
    song.interludes = detectInterludes(song, opts.minInterludeGapSec);
    return song;
  }
  /** 计算行内每个词的词首字在 chars 的下标（跳过词间空格；空词 count=0） */
  function computeWordCharSpans(line) {
    var spans = [];
    if (!line.words || line.words.length === 0) return spans;
    var chars = line.chars || [];
    var cursor = 0;
    for (var i = 0; i < line.words.length; i += 1) {
      var wText = trim(line.words[i].text);
      if (!wText) {
        spans.push({ start: -1, count: 0 });
        continue;
      }
      while (cursor < chars.length && isSpaceChar(chars[cursor])) cursor += 1;
      var gs = splitGraphemes(wText);
      spans.push({ start: cursor, count: gs.length });
      cursor += gs.length;
    }
    return spans;
  }
  /** 按 chars 区间 [cs, ce) 切词（被切断的词按可见部分重建 text/时间；endsWithSpace 只在词后空格也在本行时保留） */
  function sliceWordsByChars(line, spans, cs, ce) {
    var out = [];
    var oldIndexMap = [];
    var chars = line.chars || [];
    var i;
    for (i = 0; i < spans.length; i += 1) oldIndexMap.push(-1);
    for (i = 0; i < spans.length; i += 1) {
      var sp = spans[i];
      if (!sp || sp.count <= 0) continue;
      var a = sp.start;
      var b = sp.start + sp.count;
      var lo = a > cs ? a : cs;
      var hi = b < ce ? b : ce;
      if (lo >= hi) continue;
      var w = line.words[i];
      var partText = "";
      for (var k = lo; k < hi; k += 1) partText += chars[k].ch;
      var nw = { text: partText, time: chars[lo].start, end: chars[hi - 1].end };
      if (w.ruby) nw.ruby = w.ruby;
      if (w.endsWithSpace === true && hi === b && hi < ce && chars[hi] && chars[hi].space === true) {
        nw.endsWithSpace = true;
      }
      oldIndexMap[i] = out.length;
      out.push(nw);
    }
    return { words: out, oldIndexMap: oldIndexMap };
  }
  /** 按 chars 区间 [cs, ce) 切 rubyWords（charStart 改相对视觉行；wordIndex 重映射；部分切开时注音文本留空） */
  function sliceRubyWordsByChars(line, cs, ce, oldIndexMap) {
    if (!line.rubyWords || line.rubyWords.length === 0) return null;
    var chars = line.chars || [];
    var out = null;
    for (var i = 0; i < line.rubyWords.length; i += 1) {
      var rw = line.rubyWords[i];
      var hiAbs = rw.charStart + rw.charCount;
      var lo = rw.charStart > cs ? rw.charStart : cs;
      var hi = hiAbs < ce ? hiAbs : ce;
      if (lo >= hi) continue;
      var mapped = (rw.wordIndex >= 0 && rw.wordIndex < oldIndexMap.length) ? oldIndexMap[rw.wordIndex] : -1;
      if (mapped < 0) continue;
      var partText = "";
      for (var k = lo; k < hi; k += 1) partText += chars[k].ch;
      var whole = (lo === rw.charStart && hi === hiAbs);
      if (!out) out = [];
      out.push({
        wordIndex: mapped,
        charStart: lo - cs,
        charCount: hi - lo,
        text: partText,
        rubyText: whole ? rw.rubyText : "",
        wordStart: chars[lo].start,
        wordEnd: chars[hi - 1].end,
        rubyStart: whole ? rw.rubyStart : chars[lo].start,
        rubyEnd: whole ? rw.rubyEnd : chars[hi - 1].end
      });
    }
    return out;
  }
  /**
   * 自动换行：把超宽 lead 行按 builder 算好的 wrapInfo 拆成「逻辑行 → 多个视觉行」。
   * @param song      buildSong 产出的 song（不会修改）
   * @param wrapInfo  wrapInfo[原行下标] = {count, lines:[{text, charStart, charCount, width}]}
   * @param cfg       preset（core 拆分本身不依赖排版数值，保留参数供调用方统一签名）
   * @return 新 song（没有任何行需要拆时原样返回旧 song）。新 song 行结构：
   *   第一视觉行 role="lead"（wrapIndex=0）；其余视觉行 role="wrap"（wrapIndex=1..n-1），
   *   二者 originIndex = 原行下标、leadIndex = 拆行后所属 lead 的数组下标；
   *   translation 只在最后一个视觉行；chars/words/rubyWords 按 chars 切片；
   *   start=视觉行首字时间（第一行沿用原 start）、end=视觉行末字时间（最后视觉行保留原 end）；
   *   所有行 index 重排，lines 按 start 升序（同 lead 的 wrap 子行紧随 lead；万一和声时间穿插则稳定排序）。
   */
  function splitSongByWrap(song, wrapInfo, cfg) {
    if (!song || !song.lines || !wrapInfo) return song;
    var lines = song.lines;
    var anyWrap = false;
    var i;
    for (i = 0; i < lines.length; i += 1) {
      var probe = wrapInfo[i];
      if (lines[i].role === "lead" && probe && probe.lines && probe.lines.length > 1) {
        anyWrap = true;
        break;
      }
    }
    if (!anyWrap) return song;
    var built = [];
    for (i = 0; i < lines.length; i += 1) {
      var src = lines[i];
      var winfo = wrapInfo[i];
      var canSplit = (src.role === "lead") && winfo && winfo.lines && winfo.lines.length > 1;
      if (!canSplit) {
        var copy = cloneLine(src);
        built.push({
          line: copy,
          oldLead: src.role === "lead" ? i : src.leadIndex,
          originIndex: i
        });
        continue;
      }
      var chars = src.chars || [];
      var charCountAll = chars.length;
      var spans = computeWordCharSpans(src);
      var slices = winfo.lines;
      var visualRows = [];
      var cursor = 0;
      var k2;
      for (k2 = 0; k2 < slices.length; k2 += 1) {
        var sl = slices[k2] || {};
        var cs = (typeof sl.charStart === "number" && isFinite(sl.charStart)) ? Math.floor(sl.charStart) : cursor;
        var cc = (typeof sl.charCount === "number" && isFinite(sl.charCount)) ? Math.floor(sl.charCount) : 0;
        if (cs < 0) cs = 0;
        if (cs > charCountAll) cs = charCountAll;
        var ce = cs + cc;
        if (ce > charCountAll) ce = charCountAll;
        if (ce < cs) ce = cs;
        cursor = ce;
        // 视觉行首尾空格归入相邻行：文字层不带首尾空格
        while (cs < ce && isSpaceChar(chars[cs])) cs += 1;
        while (ce > cs && isSpaceChar(chars[ce - 1])) ce -= 1;
        if (ce > cs) visualRows.push({ cs: cs, ce: ce });
      }
      if (visualRows.length === 0) {
        built.push({ line: cloneLine(src), oldLead: i, originIndex: i });
        continue;
      }
      var lastVisual = visualRows.length - 1;
      for (k2 = 0; k2 < visualRows.length; k2 += 1) {
        var row = visualRows[k2];
        var rowChars = [];
        var c3;
        for (c3 = row.cs; c3 < row.ce; c3 += 1) {
          var cc3 = chars[c3];
          var ccopy3 = { ch: cc3.ch, start: cc3.start, end: cc3.end, weight: cc3.weight };
          if (cc3.space === true) ccopy3.space = true;
          // builder 测量阶段写入的墨迹字段：可能缺失，保留原值
          if (cc3.inkR !== undefined) ccopy3.inkR = cc3.inkR;
          if (cc3.inkW !== undefined) ccopy3.inkW = cc3.inkW;
          rowChars.push(ccopy3);
        }
        var rowText = "";
        for (c3 = 0; c3 < rowChars.length; c3 += 1) rowText += rowChars[c3].ch;
        var sliced = sliceWordsByChars(src, spans, row.cs, row.ce);
        var rowRuby = sliceRubyWordsByChars(src, row.cs, row.ce, sliced.oldIndexMap);
        var isFirst = k2 === 0;
        var isLast = k2 === lastVisual;
        var rowStart = isFirst ? src.start : rowChars[0].start;
        var rowEnd = rowChars[rowChars.length - 1].end;
        if (isLast && typeof src.end === "number" && src.end > rowEnd) rowEnd = src.end;
        built.push({
          line: {
            index: -1,
            originIndex: i,
            wrapIndex: k2,
            text: rowText,
            translation: isLast ? (src.translation || "") : "",
            roman: isFirst ? (src.roman || "") : "",
            role: isFirst ? "lead" : "wrap",
            start: rowStart,
            end: rowEnd,
            chars: rowChars,
            words: sliced.words,
            rubyWords: rowRuby,
            rawOrder: isFirst ? src.rawOrder : undefined,
            leadIndex: -1,
            agentId: src.agentId,
            isDuet: src.isDuet
          },
          oldLead: i,
          originIndex: i
        });
      }
    }
    // 视觉行默认「wrap 紧随 lead」；若与和声时间穿插导致 start 倒退 → 稳定排序保证升序
    var sorted = true;
    for (i = 1; i < built.length; i += 1) {
      if (built[i].line.start < built[i - 1].line.start - 1e-9) { sorted = false; break; }
    }
    if (!sorted) {
      for (i = 0; i < built.length; i += 1) built[i].ord = i;
      built.sort(function (a, b) {
        if (a.line.start !== b.line.start) return a.line.start - b.line.start;
        return a.ord - b.ord;
      });
    }
    // 旧 lead 下标 → 拆行后 lead 的数组下标
    var newLeadPos = [];
    for (i = 0; i < lines.length; i += 1) newLeadPos.push(-1);
    for (i = 0; i < built.length; i += 1) {
      var item = built[i];
      item.line.index = i;
      item.line.originIndex = item.originIndex;
      if (item.line.role === "lead") newLeadPos[item.oldLead] = i;
    }
    for (i = 0; i < built.length; i += 1) {
      var it2 = built[i];
      var ln = it2.line;
      if (ln.role === "lead") ln.leadIndex = i;
      else {
        var mappedLead = (it2.oldLead !== undefined && it2.oldLead !== null) ? newLeadPos[it2.oldLead] : -1;
        ln.leadIndex = (mappedLead === undefined || mappedLead < 0) ? -1 : mappedLead;
      }
    }
    var outSong = {};
    for (var k in song) {
      if (song.hasOwnProperty(k) && k !== "lines") outSong[k] = song[k];
    }
    outSong.lines = [];
    for (i = 0; i < built.length; i += 1) outSong.lines.push(built[i].line);
    // 间奏组时间覆盖不变，只把 anchorLineIndex 映射到拆行后的 lead 下标
    if (song.interludes) {
      var remapped = [];
      for (i = 0; i < song.interludes.length; i += 1) {
        var inter = song.interludes[i];
        var anchor = inter.anchorLineIndex;
        if (anchor !== -1) {
          anchor = (newLeadPos[anchor] === undefined || newLeadPos[anchor] < 0) ? -1 : newLeadPos[anchor];
        }
        remapped.push({ startTime: inter.startTime, endTime: inter.endTime, anchorLineIndex: anchor });
      }
      outSong.interludes = remapped;
    }
    return outSong;
  }
  /**
   * 按 AMLL timeline.ts `calculateInterludes` 计算间奏区间：
   * 组 = lead + 其 wrap 子行 + 和声行；按「前缀最大结束时间」扫描，>= minGapSec 才产出；
   * 含前奏（anchorLineIndex=-1），不产出片尾间奏。
   * 返回 [{startTime, endTime, anchorLineIndex}]
   */
  function detectInterludes(song, minGapSec) {
    var lines = (song && song.lines) ? song.lines : [];
    var minGap = (minGapSec === undefined || minGapSec === null) ? 7.0 : minGapSec;
    var isLeadLine = function (ln) {
      return ln.role !== "harmony" && ln.role !== "background" && ln.role !== "wrap";
    };
    var groups = [];
    var groupIndexByLead = [];
    var i;
    for (i = 0; i < lines.length; i += 1) groupIndexByLead.push(-1);
    for (i = 0; i < lines.length; i += 1) {
      if (!isLeadLine(lines[i])) continue;
      groupIndexByLead[i] = groups.length;
      groups.push({ lead: i, start: lines[i].start, end: lines[i].end });
    }
    for (i = 0; i < lines.length; i += 1) {
      if (isLeadLine(lines[i])) continue;
      var g = groupIndexByLead[lines[i].leadIndex];
      if (!(g >= 0) || g >= groups.length) continue;
      if (lines[i].end > groups[g].end) groups[g].end = lines[i].end;
    }
    var out = [];
    var maxEnd = 0;
    for (var gi = -1; gi < groups.length - 1; gi += 1) {
      if (gi >= 0 && groups[gi].end > maxEnd) maxEnd = groups[gi].end;
      var nextStart = groups[gi + 1].start;
      var gapEnd = nextStart > maxEnd ? nextStart : maxEnd;
      if (gapEnd - maxEnd >= minGap - 1e-9) {
        out.push({
          startTime: maxEnd,
          endTime: gapEnd,
          anchorLineIndex: gi >= 0 ? groups[gi].lead : -1
        });
      }
    }
    return out;
  }
  /** 找出 t 所在（[start, end)）的间奏区间，没有返回 null */
  function findInterludeAt(interludes, t) {
    if (!interludes) return null;
    for (var i = 0; i < interludes.length; i += 1) {
      var it = interludes[i];
      if (t >= it.startTime && t < it.endTime) return it;
    }
    return null;
  }
  /**
   * 间奏点是否可显示（AMLL InterludeDotsBase.setInterlude 的可用性判定）：
   * body = (end-start)*1000 - 入场延迟 - 退场 1000ms；body < 910 → 不可显示。
   */
  function interludeBodyMs(interlude) {
    if (!interlude) return 0;
    var remaining = Math.max(0, (interlude.endTime - interlude.startTime) * 1000);
    var delay = interlude.anchorLineIndex === -1 ? 0 : 500;
    return remaining - delay - 1000;
  }
  function interludeDisplayable(interlude) {
    return interludeBodyMs(interlude) >= 910;
  }
  /**
   * 逐行时间微调：offsets 形如 {3: 0.12, 7: -0.08}（行索引 → 秒，正=延后）。
   * 返回新 song，不修改原对象。行内所有字/词时间一起平移。
   */
  function applyLineOffsets(song, offsets) {
    if (!offsets) return song;
    var lines = [];
    for (var i = 0; i < song.lines.length; i += 1) {
      var src = song.lines[i];
      var delta = offsets[i];
      if (!delta) {
        lines.push(src);
        continue;
      }
      delta = clamp(delta, -5, 5);
      var copy = cloneLine(src);
      copy.start += delta;
      copy.end += delta;
      var c;
      for (c = 0; c < copy.chars.length; c += 1) {
        copy.chars[c].start += delta;
        copy.chars[c].end += delta;
      }
      if (copy.words) {
        for (c = 0; c < copy.words.length; c += 1) {
          if (copy.words[c].time !== undefined) copy.words[c].time += delta;
          if (copy.words[c].end !== undefined) copy.words[c].end += delta;
          var wr = copy.words[c].ruby;
          if (wr) {
            for (var ri = 0; ri < wr.length; ri += 1) {
              if (wr[ri].start !== undefined && wr[ri].start !== null) wr[ri].start += delta;
              if (wr[ri].end !== undefined && wr[ri].end !== null) wr[ri].end += delta;
            }
          }
        }
      }
      if (copy.rubyWords) {
        for (c = 0; c < copy.rubyWords.length; c += 1) {
          copy.rubyWords[c].wordStart += delta;
          copy.rubyWords[c].wordEnd += delta;
          copy.rubyWords[c].rubyStart += delta;
          copy.rubyWords[c].rubyEnd += delta;
        }
      }
      lines.push(copy);
    }
    return { lines: lines, duration: song.duration };
  }
  /* 6. 模拟播放：逐帧推进弹簧/补间，产出可烘焙的关键帧 */
  /** 间奏点排版占位高度缺省值（builder 会传 ui.fontSize*2.1 ≈ 圆点高 + 上下 margin） */
  var INTERLUDE_LAYOUT_HEIGHT = 80;
  function songTimeStates(song, t) {
    // 返回 {anchorPos, hot[], presented[]}
    // 锚点只落在「主歌词」上：和声行（role=harmony）/ 折行子行（role=wrap）不能抢走焦点，
    // 否则和声/折行一出现，主歌词就会被判成“已唱过”而掉下去。
    // 间奏期间（song.interludes 命中）全部 hot/presented=false（对齐 AMLL 清空高亮），
    // anchorPos 仍停留在上一句 lead（前奏时为第一句 lead）。
    var lines = song.lines || [];
    var anchor = -1;
    var idx;
    for (idx = 0; idx < lines.length; idx += 1) {
      if (lines[idx].role !== "lead") continue;
      if (lines[idx].start <= t) anchor = idx;
      else break;
    }
    if (anchor < 0) {
      for (idx = 0; idx < lines.length; idx += 1) {
        if (lines[idx].role === "lead") { anchor = idx; break; }
      }
      if (anchor < 0) anchor = 0;
    }
    var inInterlude = findInterludeAt(song.interludes, t) !== null;
    var hot = [];
    var presented = [];
    for (idx = 0; idx < lines.length; idx += 1) {
      var line = lines[idx];
      var isHot, isPresented;
      if (inInterlude) {
        isHot = false;
        isPresented = false;
      } else if (line.role === "lead") {
        isHot = idx === anchor && t <= line.end + 0.05;
        isPresented = idx === anchor;
      } else if (line.role === "wrap") {
        // 折行子行：先占位，循环结束后统一跟随所属 lead
        isHot = false;
        isPresented = false;
      } else {
        // 和声行按自己的时间窗发光，但不参与锚点/“已展示”判定
        isHot = t >= line.start - 0.02 && t <= line.end + 0.05;
        isPresented = false;
      }
      hot.push(isHot);
      presented.push(isPresented);
    }
    // wrap 子行 hot/presented 跟随所属 lead（间奏期间保持全 false）
    if (!inInterlude) {
      for (idx = 0; idx < lines.length; idx += 1) {
        if (lines[idx].role !== "wrap") continue;
        var leadPos = lines[idx].leadIndex;
        if (typeof leadPos === "number" && leadPos >= 0 && leadPos < lines.length) {
          hot[idx] = hot[leadPos] === true;
          presented[idx] = presented[leadPos] === true;
        }
      }
    }
    return { anchorPos: anchor, hot: hot, presented: presented };
  }
  /**
   * 逐帧模拟。
   * opts: {fps, config, viewportHeight, viewportWidth, lineHeights[], duration}
   * lineHeights: 每行实测高度（px），顺序与 song.lines 一致
   * 返回 { fps, duration, lines: [{index, keys:{pos,scale,opacity,blur}, wipe, emphasis}] }
   */
  function simulate(song, opts) {
    var cfg = opts.config || PRESET_APPLE_MUSIC;
    var fps = opts.fps || 30;
    var dt = 1 / fps;
    var lines = song.lines;
    var n = lines.length;
    if (n === 0) return { fps: fps, duration: 0, lines: [] };
    // activeLines：只给这些行建弹簧/烘关键帧，其余行仍参与布局（按需生成时省大量计算）
    var activeLines = opts.activeLines || null;
    function isActive(i) { return !activeLines || activeLines[i] === true; }
    var heights = opts.lineHeights || [];
    var layoutLines = [];
    var i;
    for (i = 0; i < n; i += 1) {
      layoutLines.push({
        index: i,
        height: heights[i] === undefined ? 100 : heights[i],
        role: lines[i].role,
        leadIndex: lines[i].leadIndex,
        bgFirst: lines[i].bgFirst,
        isDuet: lines[i].isDuet,
        wrapIndex: lines[i].wrapIndex
      });
    }
    // 间奏点占位高度：builder 传 ui.fontSize*1.3；缺省 80（约 1.3em @ 62px）
    var interludeHeight = (opts.interludeHeight === undefined || opts.interludeHeight === null)
      ? INTERLUDE_LAYOUT_HEIGHT
      : opts.interludeHeight;
    var springsY = [];
    var springsScale = [];
    var opacities = [];
    var blurs = [];
    for (i = 0; i < n; i += 1) {
      if (!isActive(i)) {
        springsY.push(null);
        springsScale.push(null);
        opacities.push(null);
        blurs.push(null);
        continue;
      }
      springsY.push(new Spring(0, cfg.posSpring));
      springsScale.push(new Spring(cfg.scaleInactive, cfg.scaleSpring));
      opacities.push(new Tween(cfg.opacityFuture, cfg.opacityTransitionSec));
      blurs.push(new Tween(cfg.blurMax, cfg.blurTransitionSec));
    }
    var duration = opts.duration || song.duration;
    var timeOffset = cfg.timeOffsetSec || 0;
    var totalFrames = Math.max(1, Math.ceil((duration + 4) * fps));
    // 采样率：默认 fps 的一半（封顶 30Hz、保底 10Hz），可用 sampleHz 覆盖
    var sampleRate = opts.sampleHz || Math.max(10, Math.min(30, fps * 0.5));
    var stride = 1 / sampleRate;
    var recStep = Math.max(1, Math.round(fps / sampleRate));
    var rawSamples = [];
    for (i = 0; i < n; i += 1) rawSamples.push([]);
    var prevAnchor = -2;
    var prevHotSig = "";
    var lastLayout = null;
    for (var f = 0; f <= totalFrames; f += 1) {
      var t = f * dt;
      var songT = t - timeOffset;
      var states = songTimeStates(song, songT);
      var interlude = (cfg.interludeEnabled === false) ? null : findInterludeAt(song.interludes, songT);
      var activeInterlude = (interlude && interludeDisplayable(interlude)) ? interlude : null;
      var sig = states.anchorPos + "|" +
        (activeInterlude ? ("I" + activeInterlude.startTime + "_" + activeInterlude.anchorLineIndex) : "") + "|";
      for (i = 0; i < n; i += 1) sig += states.hot[i] ? "1" : "0";
      if (sig !== prevHotSig) {
        prevHotSig = sig;
        lastLayout = computeLayout({
          lines: layoutLines,
          anchorPos: states.anchorPos,
          hot: states.hot,
          presented: states.presented,
          viewportHeight: opts.viewportHeight || 1080,
          viewportWidth: opts.viewportWidth || 1920,
          isPlaying: true,
          config: cfg,
          interlude: activeInterlude
            ? { anchorPos: activeInterlude.anchorLineIndex, totalHeight: interludeHeight }
            : null
        });
        for (i = 0; i < n; i += 1) {
          if (!springsY[i]) continue;
          var target = lastLayout[i];
          springsY[i].setTargetPosition(target.top, target.delay);
          springsScale[i].setTargetPosition(target.scale, 0);
          opacities[i].setTarget(target.opacity);
          blurs[i].setTarget(target.blur);
        }
      }
      for (i = 0; i < n; i += 1) {
        if (!springsY[i]) continue;
        springsY[i].update(dt);
        springsScale[i].update(dt);
        opacities[i].update(dt);
        blurs[i].update(dt);
      }
      // 记录采样。注意：必须对**所有行**从头记录，不能只记"本行前后几秒"——
      // 否则未来行在自己的窗口开始前没有关键帧，AE 里会停在第一帧的位置（堆在一起），
      // 预览里也会用钳制值把多行画到同一条 y 上。
      // 采样率跟着 bake 密度走，避免 60 行 × 5 分钟这种规模把内存吃爆。
      if (f % recStep === 0 || f === totalFrames) {
        for (i = 0; i < n; i += 1) {
          if (!springsY[i]) continue;
          rawSamples[i].push({
            t: t,
            y: springsY[i].getPosition(),
            scale: springsScale[i].getPosition(),
            opacity: opacities[i].value,
            blur: blurs[i].value
          });
        }
      }
    }
    var out = [];
    for (i = 0; i < n; i += 1) {
      var samples = rawSamples[i];
      var active = isActive(i);
      out.push({
        index: i,
        keys: active ? {
          pos: compress(samples, "y", cfg.posTolerance, stride),
          scale: compress(samples, "scale", cfg.scaleTolerance, stride),
          opacity: compress(samples, "opacity", cfg.opacityTolerance, stride),
          blur: compress(samples, "blur", cfg.blurTolerance, stride)
        } : { pos: [], scale: [], opacity: [], blur: [] },
        wipe: active ? buildWipeMaskKeys(buildWipeGeomFromLine(lines[i], cfg, timeOffset)).keys : [],
        // 注意：属性名不能叫 float（ES3 保留字，JScript 的 object literal 会语法报错）
        floatKeys: (active && cfg.floatEnabled !== false) ? buildFloatPlan(lines[i], cfg, timeOffset) : [],
        emphasis: (active && (cfg.emphasisEnabled || cfg.glowEnabled || cfg.glowHarmonyEnabled))
          ? buildEmphasisPlan(lines[i], cfg, timeOffset) : []
      });
    }
    return { fps: fps, duration: duration, lines: out };
  }
  /**
   * 线性采样压缩（O(n)）：静止时不写帧；运动中按 stride 抽稀；首末帧必留。
   * 首帧后立刻补一帧"启动帧"，保证弹簧起步的那一下不被直线插值吃掉。
   * 返回 [{t, v}]
   */
  function compress(samples, field, tolerance, stride) {
    var out = [];
    var m = samples.length;
    if (m === 0) return out;
    stride = stride === undefined ? 1 / 15 : stride;
    if (stride <= 0) stride = 1 / 15;
    out.push({ t: samples[0].t, v: samples[0][field] });
    var lastT = samples[0].t;
    var lastV = samples[0][field];
    var prevMoving = false;
    for (var i = 1; i < m; i += 1) {
      var v = samples[i][field];
      var prevV = samples[i - 1][field];
      var nextV = i + 1 < m ? samples[i + 1][field] : v;
      var moving = Math.abs(v - prevV) > tolerance || Math.abs(nextV - v) > tolerance;
      if (i === m - 1) {
        // 末帧：值有变化才写
        if (Math.abs(v - lastV) > 1e-9) out.push({ t: samples[i].t, v: v });
        continue;
      }
      if (!moving) {
        prevMoving = false;
        continue;
      }
      var started = !prevMoving;
      prevMoving = true;
      if (started || (samples[i].t - lastT) >= stride) {
        // 跳过的首帧用原值，避免把曲线起点往右平移
        out.push({ t: samples[i].t, v: v });
        lastT = samples[i].t;
        lastV = v;
      }
    }
    return out;
  }
  /* 7. K 歌扫光蒙版键计划（像素坐标，供 AE 矩形蒙版 / 预览共用） */
  function isFiniteNum(v) {
    return typeof v === "number" && isFinite(v);
  }
  /** 只写有限值键，避免 NaN 污染关键帧（§1 容错要求） */
  function pushWipeKey(keys, t, p) {
    if (!isFiniteNum(t) || !isFiniteNum(p)) return;
    keys.push({ t: t, p: p });
  }
  /**
   * 键后处理（§1.1）：时间升序（同刻保持 push 顺序）、同刻合并（保留后出现的值）、
   * p 单调不减。输入 keys 为 push 顺序数组。
   * 注意：JScript/ExtendScript 的 Array.sort 比较器只能返回整数（小数会被截断成 0），
   * 所以这里必须返回 -1/0/1，不能返回 a.t - b.t。
   */
  function normalizeWipeKeys(keys) {
    var decorated = [];
    var i;
    for (i = 0; i < keys.length; i += 1) {
      decorated.push({ t: keys[i].t, p: keys[i].p, ord: i });
    }
    decorated.sort(function (a, b) {
      if (a.t < b.t) return -1;
      if (a.t > b.t) return 1;
      return a.ord - b.ord;
    });
    var out = [];
    for (i = 0; i < decorated.length; i += 1) {
      var cur = decorated[i];
      if (out.length > 0) {
        var last = out[out.length - 1];
        if (Math.abs(cur.t - last.t) <= 1e-4) {
          // 同刻：保留后出现的值（时间取该同刻组的第一个）
          last.p = cur.p;
          continue;
        }
      }
      out.push({ t: cur.t, p: cur.p });
    }
    for (i = 1; i < out.length; i += 1) {
      if (out[i].p < out[i - 1].p) out[i].p = out[i - 1].p;
    }
    return out;
  }
  /** span 合法性（容忍 undefined/非法值；非法 span 跳过） */
  function isValidWipeSpan(s) {
    return !!s && isFiniteNum(s.start) && isFiniteNum(s.end) &&
      isFiniteNum(s.inkLeft) && isFiniteNum(s.inkRight);
  }
  /**
   * 扫光蒙版键计划（纯计算）：输出 {t,p} 像素坐标键，供 AE 矩形蒙版 / 预览共用。
   * opts: { enabled, mode, featherPx, leadSec, timeOffset, lineStart, lineEnd,
   *         spans:[{start,end,inkLeft,inkRight}], chars:[{start,end,inkLeft,inkRight}] }
   * 返回 { H, keys:[{t,p}], feathered }；keys 按时间升序、p 单调不减。
   * 坐标系：该视觉行墨迹左缘 = 0（像素）。
   */
  function buildWipeMaskKeys(opts) {
    opts = opts || {};
    var F = isFiniteNum(opts.featherPx) ? opts.featherPx : 0;
    if (F < 0) F = 0;
    var H = F / 2;
    var result = { H: H, keys: [], feathered: F > 0 };
    if (!opts.enabled) return result;
    var timeOffset = isFiniteNum(opts.timeOffset) ? opts.timeOffset : 0;
    var leadSec = isFiniteNum(opts.leadSec) ? opts.leadSec : 0;
    var spanSrc = opts.spans || [];
    var charSrc = opts.chars || [];
    var spans = [];
    var chars = [];
    var i;
    for (i = 0; i < spanSrc.length; i += 1) {
      if (isValidWipeSpan(spanSrc[i])) spans.push(spanSrc[i]);
    }
    for (i = 0; i < charSrc.length; i += 1) {
      var ch = charSrc[i];
      if (!ch || !isFiniteNum(ch.start) || !isFiniteNum(ch.inkLeft) || !isFiniteNum(ch.inkRight)) continue;
      chars.push(ch);
    }
    var lineStart = isFiniteNum(opts.lineStart) ? opts.lineStart : (spans.length > 0 ? spans[0].start : 0);
    var closedT = lineStart - leadSec + timeOffset;
    var keys = [];
    /* step：逐字整块（§1.2）；chars 为空则退回 sweep */
    if (opts.mode === "step" && chars.length > 0) {
      pushWipeKey(keys, closedT, -F);
      var prevT = closedT;
      for (i = 0; i < chars.length; i += 1) {
        var c = chars[i];
        var t0 = c.start + timeOffset;
        pushWipeKey(keys, t0, c.inkLeft);
        var t1 = c.start + 0.02 + timeOffset;
        if (t1 < prevT + 0.001) t1 = prevT + 0.001;
        pushWipeKey(keys, t1, c.inkRight);
        prevT = t1;
      }
      result.keys = normalizeWipeKeys(keys);
      return result;
    }
    /* sweep：按 span 出入点连续推进（§1.1） */
    if (spans.length === 0) return result;
    pushWipeKey(keys, closedT, -F);
    var n = spans.length;
    for (i = 0; i < n - 1; i += 1) {
      var A = spans[i];
      var B = spans[i + 1];
      var inA = A.inkLeft - H;
      var outA = A.inkRight + H;
      var inB = B.inkLeft - H;
      var sameTime = Math.abs(A.end - B.start) <= 1e-4;
      var overlap = outA > inB;                       // 等价 gap < 2H
      var mid = (outA + inB) / 2;
      if (sameTime) {
        // 同刻只写一个键：冲突取中点，否则取入点
        pushWipeKey(keys, A.end + timeOffset, overlap ? mid : inB);
      } else if (overlap) {
        // 空档时间内保持不动
        pushWipeKey(keys, A.end + timeOffset, mid);
        pushWipeKey(keys, B.start + timeOffset, mid);
      } else {
        pushWipeKey(keys, A.end + timeOffset, outA);
        pushWipeKey(keys, B.start + timeOffset, inB);
      }
    }
    // 首 span 入点（+ 末 span 出点 = 末字墨迹右缘 + H，防啃）
    pushWipeKey(keys, spans[0].start + timeOffset, spans[0].inkLeft - H);
    pushWipeKey(keys, spans[n - 1].end + timeOffset, spans[n - 1].inkRight + H);
    result.keys = normalizeWipeKeys(keys);
    return result;
  }
  /**
   * 从行模型构造 buildWipeMaskKeys 的 span/chars 几何（预览口径）。
   * 权重当像素用（预览按实测/估算宽度）；AE builder 自己测真实墨迹像素并传真实 F。
   * simulate 约定 featherPx = 0（预览按 p/d.width 画 CSS mask，不依赖预留）。
   */
  function buildWipeGeomFromLine(line, cfg, timeOffset) {
    var rawChars = line.chars || [];
    var prefix = [];
    var total = 0;
    var i;
    for (i = 0; i < rawChars.length; i += 1) {
      var w = rawChars[i].weight;
      if (!isFiniteNum(w) || w < 0) w = 0;
      total += w;
      prefix.push(total);
    }
    var charGeom = [];
    for (i = 0; i < rawChars.length; i += 1) {
      charGeom.push({
        start: rawChars[i].start,
        end: rawChars[i].end,
        inkLeft: i === 0 ? 0 : prefix[i - 1],
        inkRight: prefix[i]
      });
    }
    var spans = [];
    var words = line.words;
    if (words && words.length > 0 && charGeom.length > 0) {
      var charSpans = computeWordCharSpans(line);
      for (i = 0; i < words.length; i += 1) {
        var cs = charSpans[i];
        if (!cs || cs.count <= 0) continue;
        var wd = words[i];
        if (!wd || !isFiniteNum(wd.time) || !isFiniteNum(wd.end)) continue;
        var lo = cs.start;
        var hi = cs.start + cs.count - 1;
        if (lo < 0) lo = 0;
        if (hi >= charGeom.length) hi = charGeom.length - 1;
        if (hi < lo) continue;
        spans.push({
          start: wd.time,
          end: wd.end,
          inkLeft: charGeom[lo].inkLeft,
          inkRight: charGeom[hi].inkRight
        });
      }
    }
    // 无 words（LRC/SRT）或词数据不可用：整行一个 span
    if (spans.length === 0) {
      spans.push({
        start: line.start,
        end: line.end,
        inkLeft: 0,
        inkRight: charGeom.length > 0 ? prefix[prefix.length - 1] : 0
      });
    }
    return {
      enabled: !!cfg.karaokeEnabled,
      mode: cfg.wipeMode || "sweep",
      featherPx: 0,
      leadSec: isFiniteNum(cfg.karaokeLeadSec) ? cfg.karaokeLeadSec : 0.3,
      timeOffset: isFiniteNum(timeOffset) ? timeOffset : 0,
      lineStart: line.start,
      lineEnd: line.end,
      spans: spans,
      chars: charGeom
    };
  }
  /* 8. 逐字强调（长音喷发，AMLL emphasize 移植） */
  function isCJKText(text) {
    return CJK_RE.test(text);
  }
  function makeEmphasisEasing(mid) {
    mid = mid === undefined ? 0.5 : mid;
    function cubic(x1, y1, x2, y2) {
      function curve(a, b, t) {
        var inv = 1 - t;
        return 3 * inv * inv * t * a + 3 * inv * t * t * b + t * t * t;
      }
      return function (x) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        var t = x;
        for (var i = 0; i < 8; i += 1) {
          var err = curve(x1, x2, t) - x;
          if (Math.abs(err) < 1e-6) return curve(y1, y2, t);
          var slope = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
          if (Math.abs(slope) < 1e-6) break;
          t -= err / slope;
        }
        return curve(y1, y2, x);
      };
    }
    var bezIn = cubic(0.2, 0.4, 0.58, 1);
    var bezOut = cubic(0.3, 0, 0.58, 1);
    return function (x) {
      if (x < mid) return bezIn(clamp(x / mid, 0, 1));
      return 1 - bezOut(clamp((x - mid) / (1 - mid), 0, 1));
    };
  }
  var EMPHASIS_EASING = makeEmphasisEasing(0.5);
  function computeEmphasisStrength(durationMs, isLastWord, cfg) {
    var duration = Math.max(cfg.emphasisMinDurationMs, durationMs);
    function shape(v) { return v > 1 ? Math.sqrt(v) : v * v * v; }
    var amount = shape(duration / 2000) * 0.6;
    var blur = shape(duration / 3000) * 0.5;
    if (isLastWord) {
      amount *= cfg.emphasisLastWordAmountGain;
      blur *= cfg.emphasisLastWordBlurGain;
      duration *= cfg.emphasisLastWordDurationGain;
    }
    return {
      amount: Math.min(cfg.emphasisAmountCap, amount),
      blur: Math.min(cfg.emphasisBlurCap, blur),
      durationMs: duration
    };
  }
  /**
   * 逐字上浮（AMLL float）：每个字在「扫光前沿进入该字」时开始抬起，字唱完时到最高点，然后回落。
   * 和扫光计划（buildWipeMaskKeys / chars 时间）用同一套字时间（c.start / c.end），保证扫光与抬起同步。
   * 空格字符不参与上浮；charPos 仍是含空格的绝对下标（selector 百分比按含空格文本计）。
   * 返回 [{charPos, start, peak, end, riseEm}]
   */
  function buildFloatPlan(line, cfg, timeOffset) {
    var out = [];
    var chars = line.chars;
    if (!chars || chars.length === 0) return out;
    var lead = (cfg.floatLeadMs === undefined ? 20 : cfg.floatLeadMs) / 1000;
    var peakDelay = cfg.floatPeakDelaySec === undefined ? 0.03 : cfg.floatPeakDelaySec;
    var fall = cfg.floatFallSec === undefined ? 0.25 : cfg.floatFallSec;
    var riseEm = cfg.floatRiseEm === undefined ? 0.06 : cfg.floatRiseEm;
    for (var i = 0; i < chars.length; i += 1) {
      var c = chars[i];
      if (isSpaceChar(c)) continue;
      var st = c.start - lead + timeOffset;
      if (st < 0) st = 0;
      var peak = c.end + timeOffset + peakDelay;
      out.push({
        charPos: i,
        start: st,
        peak: peak,
        end: peak + fall,
        riseEm: riseEm
      });
    }
    return out;
  }
  /**
   * 每个"长音字"一条强调计划，供 AE 里做逐字 scale/位移/发光关键帧。
   * 返回 [{charPos, charText, start, duration, amount, blur, scaleGain, liftEm, driftEm, glowAlpha}]
   */
  function buildEmphasisPlan(line, cfg, timeOffset) {
    var out = [];
    var chars = line.chars;
    if (!chars || chars.length === 0) return out;
    // 按"词"分组：没有词信息就一个字一组；空格字符不参与强调
    var groups = [];
    var i;
    if (line.words && line.words.length > 0) {
      var charCursor = 0;
      for (i = 0; i < line.words.length; i += 1) {
        var wText = trim(line.words[i].text);
        if (!wText) continue;
        var wChars = splitGraphemes(wText);
        // 对齐到 chars：跳过词与词之间的空格字符
        while (charCursor < chars.length && isSpaceChar(chars[charCursor])) charCursor += 1;
        groups.push({ startIdx: charCursor, count: wChars.length, start: line.words[i].time, end: line.words[i].end });
        charCursor += wChars.length;
      }
    } else {
      // 无逐词：连续同速的字视为一组（简化：每字一组），跳过空格
      for (i = 0; i < chars.length; i += 1) {
        if (isSpaceChar(chars[i])) continue;
        groups.push({ startIdx: i, count: 1, start: chars[i].start, end: chars[i].end });
      }
    }
    for (i = 0; i < groups.length; i += 1) {
      var g = groups[i];
      var durMs = (g.end - g.start) * 1000;
      if (durMs < cfg.emphasisMinDurationMs) continue;
      var label = "";
      for (var c = 0; c < g.count; c += 1) {
        if (chars[g.startIdx + c]) label += chars[g.startIdx + c].ch;
      }
      if (!isCJKText(label)) {
        var gs = splitGraphemes(trim(label));
        if (!(gs.length > 1 && gs.length <= cfg.emphasisMaxLatinLength)) continue;
      }
      var isLast = i === groups.length - 1;
      var strength = computeEmphasisStrength(durMs, isLast, cfg);
      var count = Math.max(1, g.count);
      for (var ci = 0; ci < count; ci += 1) {
        var stagger = (strength.durationMs / 2.5 / count) * ci;
        out.push({
          charPos: g.startIdx + ci,
          charText: chars[g.startIdx + ci] ? chars[g.startIdx + ci].ch : "",
          start: g.start + stagger / 1000 + timeOffset,
          duration: strength.durationMs / 1000,
          amount: strength.amount,
          blur: strength.blur,
          scaleGain: cfg.emphasisScaleGain * strength.amount,
          liftEm: cfg.emphasisLiftEm * strength.amount,
          driftEm: cfg.emphasisDriftEm * strength.amount * (count / 2 - ci),
          glowAlpha: Math.min(cfg.emphasisGlowCap, strength.blur)
        });
      }
    }
    return out;
  }
  /** 采样强调包络（0..1），浏览器预览直接用它驱动 transform */
  function emphasisEnvelope(x) {
    return EMPHASIS_EASING(clamp(x, 0, 1));
  }
  /* 9. LRC / TTML 解析 */
  var LRC_META_RE = /^\[([A-Za-z][A-Za-z0-9_-]*):([^\]]*)\]$/;
  var LRC_LEAD_STAMP_RE = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?\]/;
  /* 尖括号 = A2 逐词开始；方括号 = SPL / ESLyric 逐词边界（也可作行尾结束时间） */
  var LRC_INLINE_RE = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?>|\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?\]/g;
  function stripBomText(text) {
    text = "" + text;
    if (text.charCodeAt(0) === 0xFEFF) text = text.substring(1);
    return text;
  }
  /** LRC 时间：分:秒(.|:毫秒) ；毫秒不足 3 位时按「小数秒」右补零（.5 = 500ms） */
  function lrcStampSeconds(minStr, secStr, fracStr) {
    var min = parseInt(minStr, 10);
    var sec = parseInt(secStr, 10);
    if (!isFinite(min) || !isFinite(sec) || sec >= 60) return null;
    var val = min * 60 + sec;
    if (fracStr) val += parseInt(fracStr, 10) / Math.pow(10, fracStr.length);
    return val;
  }
  function lrcInlineMarkers(content) {
    var marks = [];
    var m;
    LRC_INLINE_RE.lastIndex = 0;
    while ((m = LRC_INLINE_RE.exec(content)) !== null) {
      var t = null;
      var square = false;
      // 老 JScript 对未参与匹配的捕获组可能返回 "" 而不是 undefined，统一按真值判断
      if (m[1]) t = lrcStampSeconds(m[1], m[2], m[3]);
      else {
        square = true;
        t = lrcStampSeconds(m[4], m[5], m[6]);
      }
      if (t === null) continue;
      marks.push({ index: m.index, endIndex: m.index + m[0].length, time: t, square: square });
    }
    return marks;
  }
  /** 把一行带行内时间标记的内容切成 [{text,time}]；末尾没有文本的标记 = 显式行结束时间 */
  function lrcSplitWords(content, lineStart, markers) {
    var words = [];
    var cursor = 0;
    var curStart = lineStart;
    var explicitEnd = null;
    var k;
    for (k = 0; k < markers.length; k += 1) {
      var mk = markers[k];
      var seg = content.substring(cursor, mk.index);
      if (seg !== "") words.push({ text: seg, time: curStart, end: undefined });
      curStart = mk.time;
      cursor = mk.endIndex;
    }
    var tail = content.substring(cursor);
    if (tail !== "") words.push({ text: tail, time: curStart, end: undefined });
    else explicitEnd = curStart;
    return { words: words, explicitEnd: explicitEnd };
  }
  function concatWordText(words) {
    var s = "";
    for (var i = 0; i < words.length; i += 1) s += words[i].text;
    return s;
  }
  /**
   * LRC 家族统一解析：
   *   - 普通 LRC：[00:12.34]整行文本（支持多时间标签复用、同时间戳双语翻译、| ｜ // 行内翻译）
   *   - LRC A2：[00:12.34]<00:12.34>詞<00:12.90>を
   *   - SPL / ESLyric：[00:12.34]你好[00:13.00]世界[00:14.00]（方括号也用于逐词边界/行尾结束）
   * 支持 [offset:毫秒]（正数延后歌词）。返回 lines 里带 words 的为逐词行。
   */
  function parseLrc(text, opts) {
    opts = opts || {};
    var translationSep = opts.translationSeparator || /\s*[|｜]\s*|\s*\/\/\s*/;
    var out = [];
    var meta = {};
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var i;
    // 先读元数据（offset 可出现在任何位置）
    for (i = 0; i < rawLines.length; i += 1) {
      var metaLine = trim(rawLines[i]);
      if (!metaLine) continue;
      var metaM = LRC_META_RE.exec(metaLine);
      if (metaM) meta[metaM[1].toLowerCase()] = trim(metaM[2]);
    }
    var offsetSec = 0;
    if (meta.offset !== undefined) {
      var om = /^\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(meta.offset);
      if (om && isFinite(parseFloat(om[1]))) offsetSec = parseFloat(om[1]) / 1000;
    }
    var entries = [];
    var order = 0;
    var enhanced = false;
    var enhancedSquare = false;
    var lastRawEntries = null;
    var commentRe = /^(?:#|\/\/)/;
    for (i = 0; i < rawLines.length; i += 1) {
      var line = trim(rawLines[i]);
      if (!line) continue;
      if (commentRe.test(line)) continue;
      if (LRC_META_RE.exec(line)) continue;
      var rest = line;
      var stamps = [];
      var m;
      while ((m = LRC_LEAD_STAMP_RE.exec(rest)) !== null) {
        var t = lrcStampSeconds(m[1], m[2], m[3]);
        if (t === null) break;
        stamps.push(t);
        rest = rest.substring(m[0].length);
      }
      if (stamps.length === 0) {
        // SPL：紧跟在原文行后的无时间戳行可作翻译（只在上一行还没有翻译时）
        // 以 [ / < 开头却解析不出时间戳的（非法时间或普通方括号文本）不当作翻译
        if (rest.charAt(0) !== "[" && rest.charAt(0) !== "<" &&
            lastRawEntries && lastRawEntries.length > 0 &&
            !lastRawEntries[0].translation && lastRawEntries[0].role === "lead") {
          var ut = trim(rest);
          if (ut !== "") {
            for (var ue = 0; ue < lastRawEntries.length; ue += 1) {
              if (!lastRawEntries[ue].translation) lastRawEntries[ue].translation = ut;
            }
          }
        }
        lastRawEntries = null;
        continue;
      }
      var translation = "";
      var splitParts = rest.split(translationSep);
      if (splitParts.length > 1) {
        rest = splitParts[0];
        translation = trim(splitParts.slice(1).join(" "));
      }
      var markers = lrcInlineMarkers(rest);
      var baseInfo = null;
      if (markers.length > 0) {
        enhanced = true;
        baseInfo = lrcSplitWords(rest, stamps[0], markers);
        for (var mx = 0; mx < markers.length; mx += 1) {
          if (markers[mx].square) enhancedSquare = true;
        }
      } else if (trim(rest) === "") {
        lastRawEntries = null;
        continue;
      }
      var lineEntries = [];
      for (var si = 0; si < stamps.length; si += 1) {
        var delta = stamps[si] - stamps[0];
        var entry;
        if (baseInfo) {
          var words = [];
          for (var wi = 0; wi < baseInfo.words.length; wi += 1) {
            var bw = baseInfo.words[wi];
            words.push({
              text: bw.text,
              time: bw.time + offsetSec + delta,
              end: (bw.end === undefined || bw.end === null) ? undefined : (bw.end + offsetSec + delta)
            });
          }
          entry = {
            order: order,
            time: stamps[si] + offsetSec,
            text: concatWordText(words),
            translation: translation,
            words: words.length > 0 ? words : null,
            role: "lead"
          };
          if (baseInfo.explicitEnd !== null && baseInfo.explicitEnd + offsetSec + delta > entry.time) {
            entry.end = baseInfo.explicitEnd + offsetSec + delta;
          }
          order += 1;
        } else {
          entry = {
            order: order,
            time: stamps[si] + offsetSec,
            text: trim(rest),
            translation: translation,
            words: null,
            role: "lead"
          };
          order += 1;
        }
        entries.push(entry);
        lineEntries.push(entry);
      }
      lastRawEntries = lineEntries.length > 0 ? lineEntries : null;
    }
    // 稳定按时间排序（同刻保留文件顺序）
    entries.sort(function (a, b) {
      // 老 JScript 的 sort 比较器对小数差值可能按整数 0 处理，必须显式返回 -1/1
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a.order - b.order;
    });
    // 同时间戳的纯文本行 = 上一行的翻译（常见双语 LRC 写法）
    for (i = 0; i < entries.length; i += 1) {
      var cur = entries[i];
      if (out.length > 0 && cur.role === "lead" && (!cur.words || cur.words.length === 0)) {
        var prev = out[out.length - 1];
        if (prev.role === "lead" && !prev.translation && prev.time !== undefined &&
            Math.abs(prev.time - cur.time) < 0.002 && trim(cur.text) !== "") {
          prev.translation = trim(cur.text);
          continue;
        }
      }
      out.push(cur);
    }
    // 词结束时间：下一个词的起点；末词用显式行尾，否则下一行起点（最后一行给 0.32s 兜底）
    for (i = 0; i < out.length; i += 1) {
      var ln = out[i];
      if (!ln.words || ln.words.length === 0) continue;
      var wj;
      for (wj = 0; wj < ln.words.length - 1; wj += 1) {
        if (ln.words[wj].end === undefined || ln.words[wj].end === null) {
          ln.words[wj].end = ln.words[wj + 1].time > ln.words[wj].time
            ? ln.words[wj + 1].time : ln.words[wj].time + 0.02;
        }
      }
      var lastW = ln.words[ln.words.length - 1];
      if (lastW.end === undefined || lastW.end === null) {
        if (ln.end !== undefined && ln.end > lastW.time) lastW.end = ln.end;
        else {
          var nextT = null;
          for (var nx = i + 1; nx < out.length; nx += 1) {
            if (out[nx].time > ln.time + 1e-9) { nextT = out[nx].time; break; }
          }
          lastW.end = (nextT !== null && nextT > lastW.time) ? nextT : lastW.time + 0.32;
        }
      }
    }
    return { meta: meta, lines: out, enhanced: enhanced, enhancedSquare: enhancedSquare };
  }
  /** Salt Player Lyrics：与 LRC 家族同一套解析；单独导出便于调用方明确语义 */
  function parseSpl(text, opts) {
    return parseLrc(text, opts);
  }
  /* SRT / WebVTT / ASS（行级字幕；块内多行时第 2 行起作为翻译，常见双语写法） */
  var CUE_CLOCK_RE = /^(\d+(?::\d+){1,2})(?:[.,](\d{1,3}))?$/;
  var CUE_CUE_RE = /(\d{1,3}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,3}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?)/;
  function cueClockToSec(t) {
    var m = CUE_CLOCK_RE.exec(trim("" + t));
    if (!m) return null;
    var parts = m[1].split(":");
    var total;
    if (parts.length === 2) total = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    else if (parts.length === 3) total = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
    else return null;
    if (m[2]) total += parseInt(m[2], 10) / Math.pow(10, m[2].length);
    return total;
  }
  /** 字幕正文去标记：HTML 标签（<i>/<font>/<c>/<v>/内联时间戳）与 HTML 实体 */
  function stripCueMarkup(s) {
    var t = ("" + s).replace(/<[^>]*>/g, "");
    return ttmlDecodeEntities(t);
  }
  function parseSrt(text) {
    var out = [];
    var normalized = stripBomText(text).replace(/\r\n?/g, "\n");
    var blocks = normalized.split(/\n[ \t]*\n+/);
    var bi, li;
    for (bi = 0; bi < blocks.length; bi += 1) {
      var raw = blocks[bi].split("\n");
      var timingRow = -1;
      for (li = 0; li < raw.length; li += 1) {
        if (raw[li].indexOf("-->") >= 0) { timingRow = li; break; }
      }
      if (timingRow < 0) continue;
      var tm = CUE_CUE_RE.exec(raw[timingRow]);
      if (!tm) continue;
      var start = cueClockToSec(tm[1]);
      var end = cueClockToSec(tm[2]);
      if (start === null) continue;
      var bodyLines = [];
      for (li = timingRow + 1; li < raw.length; li += 1) {
        var s = trim(raw[li]);
        if (!s) continue;
        s = trim(stripCueMarkup(s));
        if (s !== "") bodyLines.push(s);
      }
      if (bodyLines.length === 0) continue;
      out.push({
        time: start,
        end: end,
        text: bodyLines[0],
        translation: trim(bodyLines.slice(1).join(" ")),
        words: null
      });
    }
    out.sort(function (a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
    return { meta: {}, lines: out };
  }
  /** WebVTT：WEBVTT 头 / NOTE 注释块 / cue id / cue settings / <v> <c> 等标签均兼容 */
  function parseVtt(text) {
    var out = [];
    var normalized = stripBomText(text).replace(/\r\n?/g, "\n");
    var blocks = normalized.split(/\n[ \t]*\n+/);
    var bi, li;
    for (bi = 0; bi < blocks.length; bi += 1) {
      var raw = blocks[bi].split("\n");
      if (raw.length === 0) continue;
      var first = trim(raw[0]);
      if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(first)) continue;
      var timingRow = -1;
      for (li = 0; li < raw.length; li += 1) {
        if (raw[li].indexOf("-->") >= 0) { timingRow = li; break; }
      }
      if (timingRow < 0) continue;
      var tm = CUE_CUE_RE.exec(raw[timingRow]);
      if (!tm) continue;
      var start = cueClockToSec(tm[1]);
      var end = cueClockToSec(tm[2]);
      if (start === null) continue;
      var bodyLines = [];
      for (li = timingRow + 1; li < raw.length; li += 1) {
        var s = trim(raw[li]);
        if (!s) continue;
        s = trim(stripCueMarkup(s));
        if (s !== "") bodyLines.push(s);
      }
      if (bodyLines.length === 0) continue;
      out.push({
        time: start,
        end: end,
        text: bodyLines[0],
        translation: trim(bodyLines.slice(1).join(" ")),
        words: null
      });
    }
    out.sort(function (a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
    return { meta: {}, lines: out };
  }
  function assFieldIndex(fields, name) {
    if (!fields) return -1;
    for (var i = 0; i < fields.length; i += 1) {
      if (fields[i] === name) return i;
    }
    return -1;
  }
  function parseAss(text) {
    var out = [];
    var lines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var fields = null;
    var inEvents = false;
    var i;
    for (i = 0; i < lines.length; i += 1) {
      var s = trim(lines[i]);
      if (!s) continue;
      var sectionM = /^\[(.*)\]$/.exec(s);
      if (sectionM) {
        inEvents = trim(sectionM[1]).toLowerCase() === "events";
        if (!inEvents) fields = null;
        continue;
      }
      if (!inEvents) continue;
      if (/^Format\s*:/i.test(s)) {
        var ftext = s.substring(s.indexOf(":") + 1).split(",");
        fields = [];
        for (var f = 0; f < ftext.length; f += 1) fields.push(trim(ftext[f]).toLowerCase());
        continue;
      }
      if (!/^Dialogue\s*:/i.test(s)) continue;
      if (fields) {
        var startFieldIdx = assFieldIndex(fields, "start");
        var textFieldIdx = assFieldIndex(fields, "text");
        if (startFieldIdx < 0 || textFieldIdx < 0) continue;
      }
      var rest = s.substring(s.indexOf(":") + 1);
      var nFields = fields ? fields.length : 10;
      var parts = [];
      var from = 0;
      var broken = false;
      for (var k = 0; k < nFields - 1; k += 1) {
        var comma = rest.indexOf(",", from);
        if (comma < 0) { broken = true; break; }
        parts.push(rest.substring(from, comma));
        from = comma + 1;
      }
      if (broken) continue;
      parts.push(rest.substring(from));
      var startIdx = fields ? assFieldIndex(fields, "start") : 1;
      var endIdx = fields ? assFieldIndex(fields, "end") : 2;
      var textIdx = fields ? assFieldIndex(fields, "text") : nFields - 1;
      if (startIdx < 0 || textIdx < 0 || startIdx >= parts.length || textIdx >= parts.length) continue;
      var start = cueClockToSec(parts[startIdx]);
      if (start === null) continue;
      var end = endIdx >= 0 && endIdx < parts.length ? cueClockToSec(parts[endIdx]) : null;
      var rawText = "" + parts[textIdx];
      if (/\\(?:p|P)\d/.test(rawText)) continue;          // 矢量绘图事件不是歌词
      var body = rawText
        .replace(/\{[^}]*\}/g, "")
        .replace(/\\N/g, "\n")
        .replace(/\\n/g, "\n")
        .replace(/\\h/g, " ");
      body = ttmlDecodeEntities(body);
      var bodyLines = body.split("\n");
      var cleaned = [];
      for (var bi2 = 0; bi2 < bodyLines.length; bi2 += 1) {
        var bl = trim(bodyLines[bi2]);
        if (bl !== "") cleaned.push(bl);
      }
      if (cleaned.length === 0) continue;
      out.push({
        time: start,
        end: end,
        text: cleaned[0],
        translation: trim(cleaned.slice(1).join(" ")),
        words: null
      });
    }
    out.sort(function (a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
    return { meta: {}, lines: out };
  }
  /* YRC / QRC / LYS / LYL / LQE（平台逐词格式；只处理明文，不解密平台加密文件） */
  function markBackgroundWords(words) {
    if (!words || words.length === 0) return false;
    if (!/^[(（]/.test(words[0].text) || !/[）)]$/.test(words[words.length - 1].text)) return false;
    words[0].text = words[0].text.replace(/^[(（]/, "");
    var li = words.length - 1;
    words[li].text = words[li].text.replace(/[）)]$/, "");
    return true;
  }
  /**
   * 背景和声归属：按时间重叠最多的主句配对（QRC/YRC/LYS 常把和声行写在主句之后但时间更早）。
   * 显式 parentOrder 已存在的行不动。
   */
  function finalizeParsedLines(lines) {
    var i, j;
    for (i = 0; i < lines.length; i += 1) {
      if (typeof lines[i].order !== "number") lines[i].order = i;
    }
    for (i = 0; i < lines.length; i += 1) {
      var h = lines[i];
      if (h.role !== "harmony" || h.parentOrder !== undefined) continue;
      var hEnd = (typeof h.end === "number" && h.end > h.time) ? h.end : h.time;
      var best = null;
      var bestOverlap = -Infinity;
      var bestDist = Infinity;
      for (j = 0; j < lines.length; j += 1) {
        var c = lines[j];
        if (c === h || c.role === "harmony" || c.role === "wrap") continue;
        var cEnd = (typeof c.end === "number" && c.end > c.time) ? c.end : c.time;
        var overlap = Math.min(hEnd, cEnd) - Math.max(h.time, c.time);
        var dist = Math.abs(h.time - c.time);
        if (overlap > bestOverlap + 1e-9 ||
            (Math.abs(overlap - bestOverlap) <= 1e-9 && dist < bestDist - 1e-9)) {
          best = c;
          bestOverlap = overlap;
          bestDist = dist;
        }
      }
      if (best) h.parentOrder = best.order;
    }
    lines.sort(function (a, b) {
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a.order - b.order;
    });
    return lines;
  }
  /** 网易云 YRC： [行开始ms,行时长ms](词开始ms,词时长ms,0)词 ... */
  function parseYrc(text) {
    var out = [];
    var order = 0;
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var lineRe = /^\s*\[(\d+),(\d+)\]\s*(.*)$/;
    var wordRe = /\((\d+),(\d+),\d+\)/g;
    var i;
    for (i = 0; i < rawLines.length; i += 1) {
      var s = trim(rawLines[i]);
      if (!s || s.charAt(0) === "{") continue;
      var lm = lineRe.exec(s);
      if (!lm) continue;
      var lineStart = parseInt(lm[1], 10) / 1000;
      var lineDur = parseInt(lm[2], 10) / 1000;
      var lineEnd = lineStart + lineDur;
      var content = lm[3];
      var marks = [];
      var wm;
      wordRe.lastIndex = 0;
      while ((wm = wordRe.exec(content)) !== null) {
        marks.push({
          index: wm.index,
          endIndex: wm.index + wm[0].length,
          time: parseInt(wm[1], 10) / 1000,
          end: (parseInt(wm[1], 10) + parseInt(wm[2], 10)) / 1000
        });
      }
      if (marks.length === 0) {
        var plain = trim(content);
        if (plain === "") continue;
        out.push({
          order: order,
          time: lineStart,
          end: lineEnd,
          text: plain,
          translation: "",
          words: null,
          role: "lead"
        });
        order += 1;
        continue;
      }
      var words = [];
      var prefix = content.substring(0, marks[0].index);
      if (trim(prefix) !== "") {
        words.push({
          text: prefix,
          time: lineStart,
          end: marks[0].time > lineStart ? marks[0].time : lineEnd
        });
      }
      for (var w = 0; w < marks.length; w += 1) {
        var to = w + 1 < marks.length ? marks[w + 1].index : content.length;
        var wt = content.substring(marks[w].endIndex, to);
        if (wt === "") continue;
        words.push({ text: wt, time: marks[w].time, end: marks[w].end });
      }
      if (words.length === 0) continue;
      var isBg = markBackgroundWords(words);
      var joined = concatWordText(words);
      if (trim(joined) === "") continue;
      out.push({
        order: order,
        time: lineStart,
        end: lineEnd,
        text: joined,
        translation: "",
        words: words,
        role: isBg ? "harmony" : "lead"
      });
      order += 1;
    }
    finalizeParsedLines(out);
    return { meta: {}, lines: out };
  }
  function extractQrcContent(text) {
    text = stripBomText(text);
    if (/LyricContent\s*=/i.test(text)) {
      var m = /LyricContent\s*=\s*"([\s\S]*?)"/i.exec(text);
      if (!m) m = /LyricContent\s*=\s*'([\s\S]*?)'/i.exec(text);
      if (m) return ttmlDecodeEntities(m[1]);
    }
    return text;
  }
  /** QQ 音乐明文 QRC： [行开始ms,行时长ms]词(开始ms,时长ms)词(...)；也接受 XML 的 LyricContent 属性 */
  function parseQrc(text) {
    var out = [];
    var order = 0;
    var contentText = extractQrcContent(text);
    var rawLines = ("" + contentText).replace(/\r\n?/g, "\n").split("\n");
    var lineRe = /^\s*\[(\d+),(\d+)\]\s*(.*)$/;
    var wordRe = /(.*?)\((\d+),(\d+)\)/g;
    var i;
    for (i = 0; i < rawLines.length; i += 1) {
      var s = trim(rawLines[i]);
      if (!s) continue;
      var lm = lineRe.exec(s);
      if (!lm) continue;
      var lineStart = parseInt(lm[1], 10) / 1000;
      var lineDur = parseInt(lm[2], 10) / 1000;
      var lineEnd = lineStart + lineDur;
      var content = lm[3];
      var words = [];
      var wm;
      var consumed = 0;
      wordRe.lastIndex = 0;
      while ((wm = wordRe.exec(content)) !== null) {
        var wt = wm[1];
        if (wt === "") continue;
        var ws = parseInt(wm[2], 10) / 1000;
        var wd = parseInt(wm[3], 10) / 1000;
        words.push({ text: wt, time: ws, end: ws + wd });
        consumed = wordRe.lastIndex;
      }
      if (words.length === 0) {
        var plain = trim(content);
        if (plain === "") continue;
        out.push({
          order: order,
          time: lineStart,
          end: lineEnd,
          text: plain,
          translation: "",
          words: null,
          role: "lead"
        });
        order += 1;
        continue;
      }
      // 容错：最后一个时间标签后若还有文字，接到最后一个词尾（覆盖到行尾）
      var leftover = content.substring(consumed);
      if (trim(leftover) !== "") {
        var lastWord = words[words.length - 1];
        var restStart = lastWord.end;
        if (restStart < lineStart) restStart = lineStart;
        words.push({
          text: leftover,
          time: restStart,
          end: lineEnd > restStart ? lineEnd : restStart + 0.1
        });
      }
      var isBg = markBackgroundWords(words);
      var joined = concatWordText(words);
      if (trim(joined) === "") continue;
      out.push({
        order: order,
        time: lineStart,
        end: lineEnd,
        text: joined,
        translation: "",
        words: words,
        role: isBg ? "harmony" : "lead"
      });
      order += 1;
    }
    finalizeParsedLines(out);
    return { meta: {}, lines: out };
  }
  /** Lyricify Syllable（LYS）：[属性0-8]词(开始ms,时长ms)...；属性含背景/对唱左右 */
  function parseLys(text) {
    var out = [];
    var order = 0;
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var propRe = /^\[(\d+)\](.*)$/;
    var wordRe = /(.*?)\((\d+),(\d+)\)/g;
    var i;
    for (i = 0; i < rawLines.length; i += 1) {
      var s = trim(rawLines[i]);
      if (!s) continue;
      var pm = propRe.exec(s);
      if (!pm) continue;
      var content = pm[2];
      var words = [];
      var wm;
      wordRe.lastIndex = 0;
      while ((wm = wordRe.exec(content)) !== null) {
        if (wm[1] === "") continue;
        var ws = parseInt(wm[2], 10) / 1000;
        var wd = parseInt(wm[3], 10) / 1000;
        words.push({ text: wm[1], time: ws, end: ws + wd });
      }
      if (words.length === 0) continue;
      var prop = parseInt(pm[1], 10);
      if (!(prop >= 0 && prop <= 8)) prop = 0;
      var isBG;
      if (prop <= 2) isBG = undefined;
      else isBG = prop >= 6;
      var isDuet = (prop % 3) === 2;
      if (isBG === undefined) isBG = markBackgroundWords(words);
      else if (isBG) markBackgroundWords(words);
      var joined = concatWordText(words);
      if (trim(joined) === "") continue;
      out.push({
        order: order,
        time: words[0].time,
        end: words[words.length - 1].end,
        text: joined,
        translation: "",
        words: words,
        role: isBG ? "harmony" : "lead",
        isDuet: isDuet === true
      });
      order += 1;
    }
    finalizeParsedLines(out);
    return { meta: {}, lines: out };
  }
  /** Lyricify Lines（LYL）：[开始ms,结束ms]整行歌词（行级，无逐词时间） */
  function parseLyl(text) {
    var out = [];
    var order = 0;
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var lineRe = /^\s*\[(\d+),(\d+)\](.*)$/;
    var i;
    for (i = 0; i < rawLines.length; i += 1) {
      var s = trim(rawLines[i]);
      if (!s) continue;
      var lm = lineRe.exec(s);
      if (!lm) continue;
      var textLine = trim(lm[3]);
      if (!textLine) continue;
      var start = parseInt(lm[1], 10) / 1000;
      var end = parseInt(lm[2], 10) / 1000;
      out.push({
        order: order,
        time: start,
        end: end > start ? end : undefined,
        text: textLine,
        translation: "",
        words: null,
        role: "lead"
      });
      order += 1;
    }
    finalizeParsedLines(out);
    return { meta: {}, lines: out };
  }
  function parseTimedTextMap(sectionLines) {
    var map = {};
    var i;
    for (i = 0; i < sectionLines.length; i += 1) {
      var rest = trim(sectionLines[i]);
      if (!rest) continue;
      var stamps = [];
      var m;
      while ((m = LRC_LEAD_STAMP_RE.exec(rest)) !== null) {
        var t = lrcStampSeconds(m[1], m[2], m[3]);
        if (t === null) break;
        stamps.push(t);
        rest = rest.substring(m[0].length);
      }
      if (stamps.length === 0) continue;
      var txt = trim(rest);
      if (txt === "") continue;
      for (var k = 0; k < stamps.length; k += 1) {
        map[Math.round(stamps[k] * 1000)] = txt;
      }
    }
    return map;
  }
  /** Lyricify Quick Export（LQE）：LYRICS(LYS) + translation(LRC) + pronunciation(LRC) 区块组合 */
  function parseLqe(text) {
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var headers = [];
    var headerRe = /^\[([A-Za-z]+):[^\]]*\]$/;
    var i;
    for (i = 0; i < rawLines.length; i += 1) {
      var s = trim(rawLines[i]);
      if (!s) continue;
      var hm = headerRe.exec(s);
      if (!hm) continue;
      var type = hm[1].toLowerCase();
      if (type === "lyrics" || type === "translation" || type === "pronunciation") {
        headers.push({ index: i, type: type });
      }
    }
    headers.push({ index: rawLines.length, type: "end" });
    var lyricHeader = -1;
    for (i = 0; i < headers.length; i += 1) {
      if (headers[i].type === "lyrics") { lyricHeader = i; break; }
    }
    if (lyricHeader < 0) return { meta: {}, lines: [] };
    var lyricStart = headers[lyricHeader].index + 1;
    var lyricStop = headers[lyricHeader + 1].index;
    var lysText = rawLines.slice(lyricStart, lyricStop).join("\n");
    var result = parseLys(lysText);
    var lines = result.lines;
    for (i = 0; i < headers.length - 1; i += 1) {
      var h = headers[i];
      if (h.type !== "translation" && h.type !== "pronunciation") continue;
      var section = rawLines.slice(h.index + 1, headers[i + 1].index);
      var attrMap = parseTimedTextMap(section);
      for (var li = 0; li < lines.length; li += 1) {
        var key = Math.round(lines[li].time * 1000);
        if (attrMap[key] === undefined) continue;
        if (h.type === "translation") lines[li].translation = attrMap[key];
        else lines[li].roman = attrMap[key];
      }
    }
    return { meta: {}, lines: lines };
  }
  function lyricExtOf(name) {
    var m = /\.([^.\/\\]+)$/.exec("" + (name || ""));
    return m ? m[1].toLowerCase() : "";
  }
  /**
   * 内容 + 扩展名自动识别。返回内部格式 id：
   *   ttml / lrc / spl / srt / vtt / ass / yrc / qrc / lys / lyl / lqe
   */
  function detectLyricFormat(text, ext) {
    text = stripBomText(text);
    ext = ("" + (ext || "")).toLowerCase();
    if (ext.charAt(0) === ".") ext = ext.substring(1);
    if (/<(?:tt|ttml)[\s>]/i.test(text) || /<tt\b/i.test(text)) return "ttml";
    if (/<QrcInfos\b|<Lyric_1\b|LyricContent\s*=/i.test(text)) return "qrc";
    if (/^\s*\[Lyricify Quick Export\]/i.test(text) || /^\s*\[lyrics\s*:\s*format@/im.test(text)) return "lqe";
    if (/^\s*WEBVTT(?:\s|$)/.test(text)) return "vtt";
    if (/^\s*\[Events\]\s*$/im.test(text) && /^\s*Dialogue\s*:/im.test(text)) return "ass";
    if (/\[\d+,\d+\]\s*\(\d+,\d+,\d+\)/.test(text)) return "yrc";
    if (/^\s*\[\d+\][^\n]*\(\d+,\d+\)/m.test(text)) return "lys";
    if (/^\[\d+,\d+\][^\n]*\(\d+,\d+\)/m.test(text)) return "qrc";
    if (/^\s*\[type\s*:\s*LyricifyLines\s*\]/im.test(text)) return "lyl";
    if (ext === "yrc") return "yrc";
    if (ext === "qrc") return "qrc";
    if (ext === "lys") return "lys";
    if (ext === "lyl") return "lyl";
    if (ext === "lqe") return "lqe";
    if (ext === "ass" || ext === "ssa") return "ass";
    if (ext === "vtt" || ext === "webvtt") return "vtt";
    if (ext === "srt") return "srt";
    if (ext === "spl") return "spl";
    if (ext === "ttml") return "ttml";
    if (ext === "xml") return "ttml";        // QRC XML 已在上面按内容识别
    if (ext === "lrc" || ext === "alrc") return "lrc";
    if (/^\s*\d{1,3}:\d{2}:\d{2},\d{1,3}\s*-->/m.test(text)) return "srt";
    var cueSepMatch = /^\s*\d{1,3}:\d{2}([.,])\d{1,3}\s*-->/m.exec(text);
    if (cueSepMatch) return cueSepMatch[1] === "," ? "srt" : "vtt";
    if (/-->/.test(text)) return "vtt";
    if (/^\s*\[\d+,\d+\]/m.test(text)) return "lyl";
    if (/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,6})?\]/m.test(text)) return "lrc";
    return "";
  }
  /**
   * 统一入口：解析任意受支持歌词格式，返回
   *   { format, hasCharTiming, meta, lines }
   * format 为展示名（TTML / LRC / LRC A2 / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE）。
   * hasCharTiming = 是否至少有一行带逐词/逐字时间。
   */
  function parseLyricText(text, opts) {
    opts = opts || {};
    text = stripBomText(text);
    var ext = "";
    if (opts.ext) ext = ("" + opts.ext).toLowerCase().replace(/^\./, "");
    else if (opts.fileName || opts.path) ext = lyricExtOf(opts.fileName || opts.path);
    var fmt = opts.format ? ("" + opts.format).toLowerCase() : detectLyricFormat(text, ext);
    if (fmt === "webvtt") fmt = "vtt";
    if (fmt === "alrc") fmt = "lrc";
    if (fmt === "ssa") fmt = "ass";
    var result = null;
    var label = "";
    if (fmt === "ttml") { result = parseTtml(text); label = "TTML"; }
    else if (fmt === "srt") { result = parseSrt(text); label = "SRT"; }
    else if (fmt === "vtt") { result = parseVtt(text); label = "WebVTT"; }
    else if (fmt === "ass") { result = parseAss(text); label = "ASS"; }
    else if (fmt === "yrc") { result = parseYrc(text); label = "YRC"; }
    else if (fmt === "qrc") { result = parseQrc(text); label = "QRC"; }
    else if (fmt === "lys") { result = parseLys(text); label = "LYS"; }
    else if (fmt === "lyl") { result = parseLyl(text); label = "LYL"; }
    else if (fmt === "lqe") { result = parseLqe(text); label = "LQE"; }
    else if (fmt === "lrc" || fmt === "spl") {
      result = parseLrc(text, opts);
      if (fmt === "spl" || ext === "spl") label = "SPL";
      else if (result.enhanced) label = result.enhancedSquare ? "SPL" : "LRC A2";
      else label = "LRC";
    } else {
      throw new Error("无法识别歌词格式。支持：TTML、LRC、增强 LRC（A2）、SPL、SRT、WebVTT、ASS/SSA、YRC、QRC、LYS、LYL、LQE");
    }
    if (!result || !result.lines || result.lines.length === 0) {
      if (fmt === "qrc" && !/\[/.test(text) && /^[A-Za-z0-9+\/=\s]{80,}$/.test(trim(text))) {
        throw new Error("这是一个加密的 QQ 音乐 QRC 文件；本插件只读取明文 QRC，请先用工具导出明文 QRC 或 XML");
      }
      throw new Error(label + " 里没有解析到任何歌词行（请检查文件内容或导出的是否为明文）");
    }
    var hasCharTiming = false;
    for (var i = 0; i < result.lines.length; i += 1) {
      if (result.lines[i].words && result.lines[i].words.length > 0) { hasCharTiming = true; break; }
    }
    return {
      format: label,
      hasCharTiming: hasCharTiming,
      meta: result.meta || {},
      lines: result.lines
    };
  }
  /* TTML 辅助（AMLL v2：翻译/罗马音/和声都是 <p> 内的行内 span） */
  function ttmlParseAttrs(s) {
    var out = {};
    var re = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
    var m;
    while ((m = re.exec(s)) !== null) out[m[1]] = ttmlDecodeEntities(m[2]);
    return out;
  }
  function ttmlParseTime(v) {
    if (v === undefined || v === null) return null;
    v = trim(v);
    if (v === "") return null;
    if (/^\d+(\.\d+)?$/.test(v)) return parseFloat(v);      // 秒
    if (/:/.test(v)) {
      var parts = v.split(":");
      var total = 0;
      for (var i = 0; i < parts.length; i += 1) {
        total = total * 60 + parseFloat(parts[i].replace(/s$/, ""));
      }
      return total;
    }
    var ms = /^([\d.]+)ms$/.exec(v);
    if (ms) return parseFloat(ms[1]) / 1000;
    var s = /^([\d.]+)s$/.exec(v);
    if (s) return parseFloat(s[1]);
    return null;
  }
  function ttmlRoleOf(attrs) {
    return String(attrs["ttm:role"] || attrs["role"] || "").toLowerCase();
  }
  /**
   * 把 <p> 的内容解析成 span 树：只关心 span 标签（其它标签忽略，<br> 记换行）。
   * 用栈处理嵌套，避免正则把 x-bg 里的逐字 span 拆错。
   */
  function ttmlSpanTree(inner) {
    var root = { attrs: {}, texts: [], children: [], items: [] };
    var stack = [root];
    var re = /<[^>]+>|[^<]+/g;
    var mm;
    while ((mm = re.exec(inner)) !== null) {
      var tok = mm[0];
      var cur = stack[stack.length - 1];
      if (tok.charAt(0) !== "<") {
        cur.texts.push(tok);
        cur.items.push({ type: "text", text: tok });
        continue;
      }
      var closeM = /^<\s*\/\s*([\w:.-]+)/.exec(tok);
      if (closeM) {
        if (closeM[1].toLowerCase() === "span" && stack.length > 1) stack.pop();
        continue;
      }
      var openM = /^<\s*([\w:.-]+)([^>]*)>/.exec(tok);
      if (!openM) continue;
      var tag = openM[1].toLowerCase();
      if (tag === "span") {
        var node = { attrs: ttmlParseAttrs(openM[2]), texts: [], children: [], items: [] };
        cur.children.push(node);
        cur.items.push({ type: "child", node: node });
        if (!/\/\s*>$/.test(tok)) stack.push(node);
      } else if (tag === "br") {
        cur.texts.push("\n");
        cur.items.push({ type: "text", text: "\n" });
      }
    }
    return root;
  }
  function ttmlNodeText(node) {
    var s = node.texts.join("");
    for (var i = 0; i < node.children.length; i += 1) s += ttmlNodeText(node.children[i]);
    return s;
  }
  /** 节点子树里是否出现某个 role 关键字（对唱 duet 标记用） */
  function ttmlHasRole(node, keyword) {
    if (ttmlRoleOf(node.attrs).indexOf(keyword) >= 0) return true;
    for (var i = 0; i < node.children.length; i += 1) {
      if (ttmlHasRole(node.children[i], keyword)) return true;
    }
    return false;
  }
  /** TTML 文本空白归一：\s+ → 单个空格（AMLL parser 语义） */
  /**
   * XML 实体解码（TTML 常见 &quot; / &amp;，以及数字实体）。
   * 注意：`&amp;` 必须最后解，避免把 `&amp;quot;` 二次解码成 `"`。
   */
  function ttmlDecodeEntities(s) {
    return ("" + s)
      .replace(/&#x([0-9a-fA-F]+);/g, function (all, hex) {
        var code = parseInt(hex, 16);
        return (isFinite(code) && code > 0 && code < 65536) ? String.fromCharCode(code) : all;
      })
      .replace(/&#(\d+);/g, function (all, dec) {
        var code = parseInt(dec, 10);
        return (isFinite(code) && code > 0 && code < 65536) ? String.fromCharCode(code) : all;
      })
      .replace(/&quot;/g, "\"")
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }
  function ttmlNormalizeSpace(s) {
    return ("" + ttmlDecodeEntities(s)).replace(/\s+/g, " ");
  }
  /**
   * 处理 element 之间的文本节点（AMLL parser 语义）：
   * - 含换行且 trim 为空 = 格式化缩进 → 丢弃；
   * - 纯空白 → 归一成 1 个空格，挂到前一个词的 endsWithSpace；
   * - 其它文本：只保留空白语义（纯文本行不走词解析）。
   */
  function ttmlApplyTextNode(rawText, words) {
    if (rawText.indexOf("\n") >= 0 && trim(rawText) === "") return;
    var norm = ttmlNormalizeSpace(rawText);
    if (trim(norm) !== "") return;
    if (norm !== "" && words.length > 0) words[words.length - 1].endsWithSpace = true;
  }
  /** 把带时间的 span 文本归一成展示词（首尾空格转成相邻词的 endsWithSpace） */
  function ttmlPushWord(words, rawText, b, e) {
    var norm = ttmlNormalizeSpace(rawText);
    if (trim(norm) === "") {
      if (norm !== "" && words.length > 0) words[words.length - 1].endsWithSpace = true;
      return;
    }
    if (/^\s/.test(norm) && words.length > 0) words[words.length - 1].endsWithSpace = true;
    var text = trim(norm);
    if (text === "") return;
    var word = { text: text, time: b, end: e };
    if (/\s$/.test(norm)) word.endsWithSpace = true;
    words.push(word);
  }
  /** 注音词入列（首尾空格按 AMLL 语义转 endsWithSpace） */
  function ttmlPushRubyWord(words, node) {
    var rw = ttmlRubyWord(node);
    if (!rw) return;
    if (rw.leadSpace && words.length > 0) words[words.length - 1].endsWithSpace = true;
    var word = { text: rw.text, time: rw.time, end: rw.end, ruby: rw.ruby };
    if (rw.trailSpace) word.endsWithSpace = true;
    words.push(word);
  }
  /** 词的展示文本拼回整行（endsWithSpace 补 1 个空格，空白归一后 trim） */
  function ttmlJoinWords(words) {
    var s = "";
    for (var i = 0; i < words.length; i += 1) {
      s += words[i].text + (words[i].endsWithSpace === true ? " " : "");
    }
    return trim(ttmlNormalizeSpace(s));
  }
  /**
   * 解析一个 `tts:ruby="container"` 节点成词：
   *   <span tts:ruby="container">
   *     <span tts:ruby="base">所</span>
   *     <span tts:ruby="textContainer">
   *       <span tts:ruby="text" begin end>しょ</span>...
   *   word = {text: 基文本, time/end: ruby 时间跨度（min start / max end；无则 null）,
   *           ruby: [{text, start, end}], leadSpace/trailSpace: 基文本首尾空格}
   */
  function ttmlRubyWord(node) {
    var baseText = "";
    var rubyTags = [];
    var i;
    for (i = 0; i < node.children.length; i += 1) {
      var child = node.children[i];
      var rubyAttr = child.attrs["tts:ruby"];
      if (rubyAttr === "base") {
        baseText = ttmlNodeText(child);
      } else if (rubyAttr === "textContainer") {
        for (var j = 0; j < child.children.length; j += 1) {
          var tNode = child.children[j];
          if (tNode.attrs["tts:ruby"] !== "text") continue;
          var tText = trim(ttmlNodeText(tNode));
          if (tText === "") continue;
          rubyTags.push({
            text: tText,
            start: ttmlParseTime(tNode.attrs["begin"]),
            end: ttmlParseTime(tNode.attrs["end"])
          });
        }
      }
    }
    var normBase = ttmlNormalizeSpace(baseText);
    var wText = trim(normBase);
    if (wText === "") return null;
    var start = null;
    var end = null;
    for (i = 0; i < rubyTags.length; i += 1) {
      if (rubyTags[i].start !== null && (start === null || rubyTags[i].start < start)) start = rubyTags[i].start;
      if (rubyTags[i].end !== null && (end === null || rubyTags[i].end > end)) end = rubyTags[i].end;
    }
    return {
      text: wText,
      time: start,
      end: end,
      ruby: rubyTags,
      leadSpace: /^\s/.test(normBase),
      trailSpace: /\s$/.test(normBase)
    };
  }
  /** 收集节点内部“有时间”的子 span 作为词（x-bg 内部 / 无 role 的容器），保留空格语义 */
  function ttmlCollectWords(node, words) {
    var items = node.items || [];
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (item.type === "text") {
        ttmlApplyTextNode(item.text, words);
        continue;
      }
      var ch = item.node;
      var role = ttmlRoleOf(ch.attrs);
      var b = ttmlParseTime(ch.attrs["begin"]);
      var e = ttmlParseTime(ch.attrs["end"]);
      if (ch.attrs["tts:ruby"] === "container") {
        ttmlPushRubyWord(words, ch);
        continue;
      }
      if (role.indexOf("translation") >= 0 || role.indexOf("roman") >= 0) continue;
      if (role.indexOf("x-bg") >= 0 || role.indexOf("background") >= 0) {
        ttmlCollectWords(ch, words);
        continue;
      }
      if (b !== null && e !== null) {
        ttmlPushWord(words, ttmlNodeText(ch), b, e);
      } else if (ch.children.length > 0) {
        ttmlCollectWords(ch, words);
      }
    }
  }
  /** 解析 head sidecar：<translation>/<transliteration> 下 <text for="itunes:key"> → {key: text}（多语言取第一个） */
  function ttmlParseSidecarMap(text, itemTag) {
    var out = {};
    var re = new RegExp("<" + itemTag + "\\b([^>]*)>([\\s\\S]*?)<\\/" + itemTag + ">", "gi");
    var m;
    while ((m = re.exec(text)) !== null) {
      var inner = m[2];
      var textRe = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
      var tm;
      while ((tm = textRe.exec(inner)) !== null) {
        var ta = ttmlParseAttrs(tm[1]);
        var key = ta["for"];
        if (!key || out[key] !== undefined) continue;
        var v = trim(ttmlNormalizeSpace(tm[2]));
        if (v === "") continue;
        out[key] = v;
      }
    }
    return out;
  }
  /**
   * TTML（AMLL 生态标准，v2 行内写法）：
   *   <p begin end><span begin end>逐字</span>...
   *      <span ttm:role="x-bg" begin end><span begin end>和声字</span>...</span>
   *      <span ttm:role="x-translation">翻译（无时间）</span>
   *      <span ttm:role="x-roman">罗马音（无时间）</span>
   *   </p>
   * 主歌词只取无 role 的有时间 span；翻译/罗马音/和声各自独立。
   * 同时兼容旧写法：独立的 <p ttm:role="x-translation"> / x-bg。
   * 返回 { meta, lines }，lines 按时间排序（同一时间保持文档顺序）。
   */
  function parseTtml(text) {
    var meta = {};
    var leads = [];
    var harmony = [];
    var order = 0;
    var m;
    var mm;
    var metaRe = /<amll:meta\b([^>]*?)\/?>/gi;
    while ((mm = metaRe.exec(text)) !== null) {
      var ma = ttmlParseAttrs(mm[1]);
      if (ma["key"]) meta[ma["key"]] = ma["value"];
    }
    var agents = {};
    var agentCount = 0;
    var agentRe = /<ttm:agent\b([^>]*?)(\/?)>/gi;
    while ((mm = agentRe.exec(text)) !== null) {
      var agentAttrs = ttmlParseAttrs(mm[1]);
      var aid = agentAttrs["xml:id"] || agentAttrs["id"];
      if (!aid) continue;
      var agentObj = { id: aid };
      var agentType = agentAttrs["type"] || agentAttrs["ttm:type"];
      if (agentType) agentObj.type = agentType;
      var agentName = agentAttrs["ttm:name"] || agentAttrs["name"];
      if (agentName) agentObj.name = agentName;
      agents[aid] = agentObj;
      agentCount += 1;
    }
    var agentBlockRe = /<ttm:agent\b([^>]*)>([\s\S]*?)<\/ttm:agent>/gi;
    while ((mm = agentBlockRe.exec(text)) !== null) {
      var blockAttrs = ttmlParseAttrs(mm[1]);
      var blockId = blockAttrs["xml:id"] || blockAttrs["id"];
      if (!blockId) continue;
      var nameM = /<ttm:name\b[^>]*>([\s\S]*?)<\/ttm:name>/i.exec(mm[2]);
      if (!nameM) continue;
      if (!agents[blockId]) {
        agents[blockId] = { id: blockId };
        agentCount += 1;
      }
      if (!agents[blockId].type && blockAttrs["type"]) agents[blockId].type = blockAttrs["type"];
      agents[blockId].name = trim(nameM[1]);
    }
    if (agentCount > 0) meta.agents = agents;
    var sidecarTrans = ttmlParseSidecarMap(text, "translation");
    var sidecarRoman = ttmlParseSidecarMap(text, "transliteration");
    var pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    while ((m = pRe.exec(text)) !== null) {
      var attrs = ttmlParseAttrs(m[1]);
      var inner = m[2];
      var begin = ttmlParseTime(attrs["begin"] !== undefined ? attrs["begin"] : attrs["itunes:start"]);
      var end = ttmlParseTime(attrs["end"] !== undefined ? attrs["end"] : attrs["itunes:end"]);
      var role = ttmlRoleOf(attrs);
      var isTransP = role.indexOf("translation") >= 0;
      var isRomanP = role.indexOf("roman") >= 0;
      var isBgP = role.indexOf("x-bg") >= 0 || role.indexOf("background") >= 0;
      var forcedDuet = role.indexOf("duet") >= 0;
      var pKey = attrs["itunes:key"] || "";
      var tree = ttmlSpanTree(inner);
      if (!forcedDuet && ttmlHasRole(tree, "duet")) forcedDuet = true;
      // 旧写法：整行都是翻译 / 罗马音 → 并到上一行
      if (isTransP || isRomanP) {
        var tText = trim(ttmlNormalizeSpace(ttmlNodeText(tree)));
        if (tText !== "" && leads.length > 0) {
          var prev = leads[leads.length - 1];
          if (isTransP) { if (!prev.translation) prev.translation = tText; }
          else { if (!prev.roman) prev.roman = tText; }
        }
        continue;
      }
      var words = [];
      var transText = "";
      var romanText = "";
      var bgGroups = [];
      var items = tree.items || [];
      for (var ci = 0; ci < items.length; ci += 1) {
        var item = items[ci];
        if (item.type === "text") {
          ttmlApplyTextNode(item.text, words);
          continue;
        }
        var node = item.node;
        var nrole = ttmlRoleOf(node.attrs);
        var nb = ttmlParseTime(node.attrs["begin"]);
        var ne = ttmlParseTime(node.attrs["end"]);
        if (node.attrs["tts:ruby"] === "container") {
          ttmlPushRubyWord(words, node);
          continue;
        }
        if (nrole.indexOf("translation") >= 0) {
          if (!transText) transText = trim(ttmlNormalizeSpace(ttmlNodeText(node)));
          continue;
        }
        if (nrole.indexOf("roman") >= 0) {
          if (!romanText) romanText = trim(ttmlNormalizeSpace(ttmlNodeText(node)));
          continue;
        }
        if (nrole.indexOf("x-bg") >= 0 || nrole.indexOf("background") >= 0) {
          var gw = [];
          ttmlCollectWords(node, gw);
          var gText = ttmlJoinWords(gw);
          if (gText === "") gText = trim(ttmlNormalizeSpace(ttmlNodeText(node)));
          if (gw.length === 0 && gText !== "") gw.push({ text: gText, time: nb, end: ne });
          bgGroups.push({
            begin: nb !== null ? nb : begin,
            end: ne !== null ? ne : end,
            text: gText,
            words: gw
          });
          continue;
        }
        if (nb !== null && ne !== null) {
          ttmlPushWord(words, ttmlNodeText(node), nb, ne);
        } else if (node.children.length > 0) {
          ttmlCollectWords(node, words);   // 无 role 的容器：取里面的逐字 span
        } else {
          ttmlPushWord(words, ttmlNodeText(node), begin, end);
        }
      }
      if (!transText && pKey && sidecarTrans[pKey]) transText = sidecarTrans[pKey];
      if (!romanText && pKey && sidecarRoman[pKey]) romanText = sidecarRoman[pKey];
      // 词时间兜底：注音 ruby 无时间 → 回退到词/行时间
      for (var wx = 0; wx < words.length; wx += 1) {
        var wfix = words[wx];
        if (typeof wfix.time !== "number" || !isFinite(wfix.time)) {
          wfix.time = (begin !== null) ? begin : 0;
        }
        if (typeof wfix.end !== "number" || !isFinite(wfix.end) || wfix.end < wfix.time) {
          wfix.end = (end !== null && end > wfix.time) ? end : wfix.time + 0.1;
        }
        if (wfix.ruby) {
          for (var rx = 0; rx < wfix.ruby.length; rx += 1) {
            var rbx = wfix.ruby[rx];
            if (typeof rbx.start !== "number" || !isFinite(rbx.start)) rbx.start = wfix.time;
            if (typeof rbx.end !== "number" || !isFinite(rbx.end) || rbx.end < rbx.start) rbx.end = wfix.end;
          }
        }
      }
      if (isBgP) {
        var bgText = ttmlJoinWords(words);
        if (bgText === "") bgText = trim(ttmlNormalizeSpace(ttmlNodeText(tree)));
        if (words.length === 0 && bgText !== "") words.push({ text: bgText, time: begin, end: end });
        if (words.length > 0) {
          harmony.push({
            order: order++,
            time: begin === null ? 0 : begin,
            end: end,
            text: bgText,
            role: "harmony",
            words: words
          });
        }
        continue;
      }
      var lineText = ttmlJoinWords(words);
      if (lineText === "") continue;
      var leadOrder = order;
      var leadLine = {
        order: order++,
        time: begin === null ? 0 : begin,
        end: end,
        text: lineText,
        translation: transText,
        roman: romanText,
        role: "lead",
        forceDuet: forcedDuet,
        words: words
      };
      if (attrs["ttm:agent"]) leadLine.agentId = attrs["ttm:agent"];
      leads.push(leadLine);
      // 行内和声 → 独立行（role=harmony；parentOrder = 所属主句的文档 order）
      for (var bi = 0; bi < bgGroups.length; bi += 1) {
        var g = bgGroups[bi];
        if (!g.words || g.words.length === 0) continue;
        harmony.push({
          order: order++,
          parentOrder: leadOrder,
          time: g.begin === null ? (begin === null ? 0 : begin) : g.begin,
          end: g.end === null ? end : g.end,
          text: g.text,
          role: "harmony",
          words: g.words
        });
      }
    }
    // AMLL 对唱判定（amll-converter.ts）：按文档顺序遍历 lead 行；
    // group 不翻转且不改变状态；首个非 group 演唱者是否为 other 决定初始 isDuet；
    // 同 agent 保持；不同 agent 翻转。无 <ttm:agent> 定义时 v1/v2 自然交替。
    var lastPersonAgentId = null;
    var lastPersonIsDuet = false;
    for (var li = 0; li < leads.length; li += 1) {
      var duetLine = leads[li];
      var duetAgentId = duetLine.agentId || "v1";
      var duetAgent = agents[duetAgentId];
      var isGroupAgent = !!(duetAgent && duetAgent.type === "group");
      var isOtherAgent = !!(duetAgent && duetAgent.type === "other");
      var currentIsDuet = false;
      if (isGroupAgent) {
        currentIsDuet = false;
      } else if (lastPersonAgentId === null) {
        currentIsDuet = isOtherAgent;
        lastPersonAgentId = duetAgentId;
        lastPersonIsDuet = currentIsDuet;
      } else if (lastPersonAgentId === duetAgentId) {
        currentIsDuet = lastPersonIsDuet;
      } else {
        currentIsDuet = !lastPersonIsDuet;
        lastPersonAgentId = duetAgentId;
        lastPersonIsDuet = currentIsDuet;
      }
      if (duetLine.forceDuet === true) currentIsDuet = true;
      duetLine.isDuet = currentIsDuet;
      delete duetLine.forceDuet;
      if (duetLine.agentId === undefined) delete duetLine.agentId;
    }
    for (var hi = 0; hi < harmony.length; hi += 1) {
      var hLine = harmony[hi];
      var owner = null;
      if (hLine.parentOrder !== undefined && hLine.parentOrder !== null) {
        for (var lj = 0; lj < leads.length; lj += 1) {
          if (leads[lj].order === hLine.parentOrder) { owner = leads[lj]; break; }
        }
      }
      if (!owner) {
        // 旧式独立 <p ttm:role="x-bg">：继承文档顺序上一条主句
        for (var lk = 0; lk < leads.length; lk += 1) {
          if (leads[lk].order < hLine.order) owner = leads[lk];
          else break;
        }
      }
      if (owner) {
        hLine.agentId = owner.agentId;
        hLine.isDuet = owner.isDuet === true;
      } else {
        hLine.isDuet = false;
      }
      if (hLine.agentId === undefined) delete hLine.agentId;
    }
    var merged = leads.concat(harmony);
    // 稳定排序：先按时间，同一时间保持文档顺序
    merged.sort(function (a, b) {
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a.order - b.order;
    });
    return { meta: meta, lines: merged };
  }
  /* 10. 采样工具（预览用） */
  /**
   * keys 是 [{t, v}]（位置/缩放等）或 [{t, x}]（扫光前沿）的线性插值。
   * field 不传时自动按字段判断，避免把 x 当成 v 读出 NaN（踩过）。
   */
  function sampleKeys(keys, t, field) {
    var m = keys.length;
    if (m === 0) return 0;
    if (!field) field = keys[0].v !== undefined ? "v" : "x";
    if (keys[0][field] === undefined) field = field === "v" ? "x" : "v";
    if (t <= keys[0].t) return keys[0][field];
    if (t >= keys[m - 1].t) return keys[m - 1][field];
    var lo = 0, hi = m - 1;
    while (hi - lo > 1) {
      var midi = (lo + hi) >> 1;
      if (keys[midi].t <= t) lo = midi; else hi = midi;
    }
    var a = keys[lo], b = keys[hi];
    var span = b.t - a.t;
    if (span <= 0) return b[field];
    return a[field] + (b[field] - a[field]) * ((t - a.t) / span);
  }
  /* 10.5 间奏点动画快照（AMLL base/interlude-dots.ts 的 ES3 复刻） */
  /** 三次贝塞尔缓动（与 CSS cubic-bezier(x1,y1,x2,y2) 一致，牛顿 + 二分求解） */
  function makeBezierEasing(x1, y1, x2, y2) {
    var curve = function (a, b, t) {
      var inv = 1 - t;
      return 3 * inv * inv * t * a + 3 * inv * t * t * b + t * t * t;
    };
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      var i;
      for (i = 0; i < 8; i += 1) {
        var err = curve(x1, x2, t) - x;
        if (Math.abs(err) < 1e-6) return curve(y1, y2, t);
        var slope = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
        if (Math.abs(slope) < 1e-6) break;
        t -= err / slope;
      }
      var lo = 0, hi = 1;
      t = x;
      for (i = 0; i < 24; i += 1) {
        var v = curve(x1, x2, t);
        if (Math.abs(v - x) < 1e-6) break;
        if (v > x) hi = t; else lo = t;
        t = (lo + hi) / 2;
      }
      return curve(y1, y2, t);
    };
  }
  var DOTS_ENTER_HOLD_MS = 500;
  var DOTS_ENTER_FADE_MS = 180;
  var DOTS_ENTER_STAGGER_MS = 80;
  var DOTS_ENTER_FADE_DOT_MS = 750;
  var DOTS_ENTER_TOTAL_MS = 910;
  var DOTS_EXIT_PHASE1_MS = 750;
  var DOTS_EXIT_PHASE2_MS = 250;
  var DOTS_EXIT_TOTAL_MS = 1000;
  var DOTS_EXIT_FADE_MS = 250;
  var DOTS_BREATHE_BASE_PERIOD_MS = 4000;
  var DOTS_FALLBACK_HOLD_THRESHOLD_MS = 3000;
  var DOTS_BREATHE_MAX_SCALE = 1.25;
  var DOTS_BREATHE_MIN_SCALE = 0.4;
  var DOTS_INACTIVE_OPACITY = 0.2;
  var DOTS_ACTIVE_OPACITY = 0.9;
  var DOTS_TRAILING_MS = 750;
  var EASE_LIGHTING = makeBezierEasing(0.56, 0.01, 0.45, 1);
  var EASE_ENTER_FADE = makeBezierEasing(0.59, 0.02, 0.07, 1);
  var EASE_EXIT_PHASE1 = makeBezierEasing(0.14, 0.06, 0.25, 1);
  var EASE_EXIT_PHASE2 = makeBezierEasing(0.29, 0.03, 1, 0.38);
  var EASE_EXIT_FADE = makeBezierEasing(0.43, 0.08, 0.83, 0.31);
  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }
  /** AMLL 呼吸曲线（四分之一周期修正项） */
  function breathingProgress(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var angle = 4.0 * Math.PI * t;
    var s = Math.sin(angle);
    var c = Math.cos(angle);
    return t - 0.084 * s + 0.008 * (1 - c) + 0.0046 * s * (c - s);
  }
  /** 点亮分数 → 圆点透明度（未点亮 0.2 → 全亮 0.9） */
  function dotOpacity(fraction) {
    return DOTS_INACTIVE_OPACITY +
      (DOTS_ACTIVE_OPACITY - DOTS_INACTIVE_OPACITY) * clamp01(fraction);
  }
  /** 容器入场淡入系数（前 180ms 0→1） */
  function dotsEnterOpacity(internalMs) {
    return EASE_ENTER_FADE(clamp01(internalMs / DOTS_ENTER_FADE_MS));
  }
  /** 单颗圆点错峰入场系数（每颗延迟 80ms，750ms 内 t² 淡入） */
  function dotEnterAlpha(index, internalMs) {
    var t = clamp01((internalMs - index * DOTS_ENTER_STAGGER_MS) / DOTS_ENTER_FADE_DOT_MS);
    return t * t;
  }
  /** 单颗圆点点亮分数（lighting 缓动 × target） */
  function computeDotFraction(startDelay, duration, internalMs, target) {
    if (internalMs <= startDelay) return 0;
    var localT = (internalMs - startDelay) / duration;
    return EASE_LIGHTING(clamp01(localT)) * target;
  }
  function writeDotOpacities(out, internalMs, f0, f1, f2) {
    out[0] = dotOpacity(f0) * dotEnterAlpha(0, internalMs);
    out[1] = dotOpacity(f1) * dotEnterAlpha(1, internalMs);
    out[2] = dotOpacity(f2) * dotEnterAlpha(2, internalMs);
  }
  /**
   * 间奏点在 t 时刻的渲染快照（严格按 AMLL base/interlude-dots.ts 的时间线）。
   * t / startTime / endTime 单位秒（歌曲时间）。
   * opts: {enterHoldMs}（入场等待，缺省 500；anchorLineIndex=-1 的 intro 缺省 0）
   * 返回 {active, opacity, scale, dotOpacities:[o0,o1,o2]}
   */
  function interludeDotsSnapshot(t, startTime, endTime, anchorLineIndex, opts) {
    var activeFalse = {
      active: false,
      isActive: false,
      opacity: 0,
      scale: 1,
      dotOpacities: [0, 0, 0]
    };
    if (typeof startTime !== "number" || typeof endTime !== "number" || endTime <= startTime) {
      return activeFalse;
    }
    opts = opts || {};
    var hold = opts.enterHoldMs;
    if (hold === undefined || hold === null) hold = (anchorLineIndex === -1) ? 0 : DOTS_ENTER_HOLD_MS;
    var remainingMs = Math.max(0, (endTime - startTime) * 1000);
    var delayEndMs = hold;
    var bodyMs = remainingMs - delayEndMs - DOTS_EXIT_TOTAL_MS;
    if (bodyMs < DOTS_ENTER_TOTAL_MS) return activeFalse;   // 连进退场都不够，不显示
    var bodyEndMs = delayEndMs + bodyMs;
    var totalEndMs = bodyEndMs + DOTS_EXIT_TOTAL_MS;
    var useBreathe = bodyMs >= DOTS_FALLBACK_HOLD_THRESHOLD_MS;
    var breathePeriodMs = DOTS_BREATHE_BASE_PERIOD_MS;
    var segmentMs = 0;
    var dot3DurationMs = 0;
    var dot3Target = 1;
    if (useBreathe) {
      var cycles = Math.floor(bodyMs / DOTS_BREATHE_BASE_PERIOD_MS);
      if (cycles < 1) cycles = 1;
      breathePeriodMs = bodyMs / cycles;
      segmentMs = Math.round((bodyMs + DOTS_TRAILING_MS) / 3);
      dot3DurationMs = bodyMs - segmentMs * 2;
      dot3Target = dot3DurationMs / segmentMs;
    }
    var elapsed = (t - startTime) * 1000;
    if (elapsed < 0) elapsed = 0;
    if (elapsed >= totalEndMs) return activeFalse;
    var dotOpacities = [0, 0, 0];
    if (elapsed < delayEndMs) {
      return { active: true, isActive: true, opacity: 0, scale: 1, dotOpacities: dotOpacities };
    }
    var internalMs = elapsed - delayEndMs;
    // 退场两段：前 750ms 1→1.25 蓄力；后 250ms 1.25→0.4 并渐隐；第三颗 750ms 补齐
    if (elapsed >= bodyEndMs) {
      var exitElapsedMs = elapsed - bodyEndMs;
      var fadeT = clamp01((exitElapsedMs - (DOTS_EXIT_TOTAL_MS - DOTS_EXIT_FADE_MS)) / DOTS_EXIT_FADE_MS);
      var opacity = dotsEnterOpacity(internalMs) * (1 - EASE_EXIT_FADE(fadeT));
      var scale;
      if (exitElapsedMs < DOTS_EXIT_PHASE1_MS) {
        scale = 1 + EASE_EXIT_PHASE1(exitElapsedMs / DOTS_EXIT_PHASE1_MS) *
          (DOTS_BREATHE_MAX_SCALE - 1);
      } else {
        var phase2T = clamp01((exitElapsedMs - DOTS_EXIT_PHASE1_MS) / DOTS_EXIT_PHASE2_MS);
        scale = DOTS_BREATHE_MAX_SCALE -
          EASE_EXIT_PHASE2(phase2T) * (DOTS_BREATHE_MAX_SCALE - DOTS_BREATHE_MIN_SCALE);
      }
      var trailing = clamp01(exitElapsedMs / DOTS_TRAILING_MS);
      var dot3ExitFraction = dot3Target + (1 - dot3Target) * trailing;
      writeDotOpacities(dotOpacities, internalMs, 1, 1, dot3ExitFraction);
      return { active: true, isActive: true, opacity: opacity, scale: scale, dotOpacities: dotOpacities };
    }
    var enterOpacity = dotsEnterOpacity(internalMs);
    if (!useBreathe) {
      writeDotOpacities(dotOpacities, internalMs, 1, 1, 1);
      return { active: true, isActive: true, opacity: enterOpacity, scale: 1, dotOpacities: dotOpacities };
    }
    var cycleT = (internalMs % breathePeriodMs) / breathePeriodMs;
    var progress = breathingProgress(cycleT);
    var breatheScale = progress <= 0.5
      ? 1 + (progress / 0.5) * (DOTS_BREATHE_MAX_SCALE - 1)
      : DOTS_BREATHE_MAX_SCALE - ((progress - 0.5) / 0.5) * (DOTS_BREATHE_MAX_SCALE - 1);
    var f0 = computeDotFraction(0, segmentMs, internalMs, 1);
    var f1 = computeDotFraction(segmentMs, segmentMs, internalMs, 1);
    var f2 = computeDotFraction(segmentMs * 2, dot3DurationMs, internalMs, dot3Target);
    writeDotOpacities(dotOpacities, internalMs, f0, f1, f2);
    return { active: true, isActive: true, opacity: enterOpacity, scale: breatheScale, dotOpacities: dotOpacities };
  }
  /* 11. 导出 */
  return {
    version: VERSION,
    clamp: clamp,
    trim: trim,
    pad2: pad2,
    timeToSeconds: timeToSeconds,
    secondsToTime: secondsToTime,
    deepCopy: deepCopy,
    merge: merge,
    keysOf: keysOf,
    splitGraphemes: splitGraphemes,
    estimateWeight: estimateWeight,
    solveSpring: solveSpring,
    Spring: Spring,
    Tween: Tween,
    computeLayout: computeLayout,
    buildSong: buildSong,
    splitSongByWrap: splitSongByWrap,
    computeWordCharSpans: computeWordCharSpans,
    detectInterludes: detectInterludes,
    interludeDotsSnapshot: interludeDotsSnapshot,
    interludeBodyMs: interludeBodyMs,
    interludeDisplayable: interludeDisplayable,
    simulate: simulate,
    songTimeStates: songTimeStates,
    compress: compress,
    buildWipeMaskKeys: buildWipeMaskKeys,
    buildFloatPlan: buildFloatPlan,
    buildEmphasisPlan: buildEmphasisPlan,
    emphasisEnvelope: emphasisEnvelope,
    computeEmphasisStrength: computeEmphasisStrength,
    parseLrc: parseLrc,
    parseSpl: parseSpl,
    parseSrt: parseSrt,
    parseVtt: parseVtt,
    parseAss: parseAss,
    parseYrc: parseYrc,
    parseQrc: parseQrc,
    parseLys: parseLys,
    parseLyl: parseLyl,
    parseLqe: parseLqe,
    parseTtml: parseTtml,
    detectLyricFormat: detectLyricFormat,
    parseLyricText: parseLyricText,
    applyLineOffsets: applyLineOffsets,
    sampleKeys: sampleKeys,
    PRESETS: PRESETS,
    preset: preset
  };
})();

  /* ===== 内联生成器代码 ===== */
/*
 * 代码结构：
 *   诊断日志 / 文件与 JSON / 歌词导入
 *   AE 基础操作 / 字体模板层 / 命名与建层工具
 *   1. 结构：Master / Lyrics / 主句块 / 文字层
 *   2. 样式 + 测量（含逐字量宽缓存）
 *   2.5 自动换行
 *   3. 布局 + 关键帧（动画器 / 扫光蒙版 / 高光 / 上浮 / 锚点 / 和声 / 注音 / 间奏点）
 *   3.5 增量重算（缓存测量结果 + 参数快照）
 *   4. 对外 API：build / applyExisting 等
 */
var AmllBuild = (function () {
  var PREFIX = "AMLL ";
  var MASTER_NAME = PREFIX + "Master";
  var LYRICS_NAME = PREFIX + "Lyrics";
  var SIGNATURE_KEY = "amllSig:";
var WIPE_MASK_NAME = "AMLL Wipe Mask";
  var STRUCT_VERSION = 5;        // 生成结构版本：不一致时「应用修改」要求重建（v5：扫光改 bright 层矩形蒙版）
  var MASTER_LABEL = 2;
  var LYRICS_LABEL = 2;
  var BLOCK_LABEL = 9;           // 绿：所有主句块空对象统一颜色
  /* 诊断：细粒度步骤写日志（真实 AE 里卡住时，日志文件最后一行就是卡点） */
  function nowMs() { return new Date().getTime(); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function logTrace(ui, msg) {
    try { if (ui && ui.onTrace) ui.onTrace(msg); } catch (eTrace) { }
  }
  function tickPhase(ui, msg) {
    logTrace(ui, msg);
    try { if (ui && ui.onProgressDetail) ui.onProgressDetail(msg); } catch (eTick) { }
  }
  /* 文件 / JSON / 歌词格式 */
  function readTextFile(path) {
    var f = new File(path);
    if (!f.exists) throw new Error("文件不存在: " + path);
    f.encoding = "UTF-8";
    f.open("r");
    var text = f.read();
    f.close();
    return text;
  }
  function writeTextFile(path, text) {
    var f = new File(path);
    f.encoding = "UTF-8";
    f.open("w");
    f.write(text);
    f.close();
  }
  function readJson(path) {
    return eval("(" + readTextFile(path) + ")");
  }
  function quote(s) {
    var out = '"';
    for (var i = 0; i < s.length; i += 1) {
      var c = s.charAt(i);
      var code = s.charCodeAt(i);
      if (c === '"') out += '\\"';
      else if (c === "\\") out += "\\\\";
      else if (c === "\n") out += "\\n";
      else if (c === "\r") out += "\\r";
      else if (c === "\t") out += "\\t";
      else if (code < 32) out += "\\u" + ("0000" + code.toString(16)).slice(-4);
      else out += c;
    }
    return out + '"';
  }
  function jsonStringify(value, indent) {
    indent = indent || "";
    var next = indent + "  ";
    var i;
    if (value === null || value === undefined) return "null";
    var t = typeof value;
    if (t === "number") return isFinite(value) ? String(value) : "null";
    if (t === "boolean") return value ? "true" : "false";
    if (t === "string") return quote(value);
    if (value instanceof Array) {
      if (value.length === 0) return "[]";
      var parts = [];
      for (i = 0; i < value.length; i += 1) parts.push(next + jsonStringify(value[i], next));
      return "[\n" + parts.join(",\n") + "\n" + indent + "]";
    }
    var keys = [];
    for (var k in value) if (value.hasOwnProperty(k)) keys.push(k);
    if (keys.length === 0) return "{}";
    var lines = [];
    for (i = 0; i < keys.length; i += 1) {
      lines.push(next + quote(keys[i]) + ": " + jsonStringify(value[keys[i]], next));
    }
    return "{\n" + lines.join(",\n") + "\n" + indent + "}";
  }
  /**
   * 载入歌词：由 AmllCore.parseLyricText 按内容 + 扩展名自动识别。
   * 支持 TTML、LRC / LRC A2 / SPL、SRT、WebVTT、ASS/SSA、YRC、QRC（明文）、
   * LYS、LYL、LQE。解析后统一转成 song 模型，并带 sourceFormat / hasCharTiming。
   */
  function loadSongFromFile(path) {
    var text = readTextFile(path);
    var parsed = AmllCore.parseLyricText(text, { fileName: path });
    var song = AmllCore.buildSong(parsed.lines, {});
    song.sourceFormat = parsed.format;
    song.hasCharTiming = parsed.hasCharTiming === true;
    song.sourceMeta = parsed.meta || {};
    return song;
  }
  function songSignature(song, selected) {
    var parts = [];
    for (var i = 0; i < song.lines.length; i += 1) {
      var sl = song.lines[i];
      var role = sl.role || "lead";
      // 折行续行必须带 wrapIndex/leadIndex：折行结构变了（哪怕文字相同）也要提示重建
      var wrapSig = (role === "wrap")
        ? ("\u0003W" + (sl.wrapIndex === undefined ? "" : sl.wrapIndex) + "\u0003L" + (sl.leadIndex === undefined ? "" : sl.leadIndex))
        : "";
      parts.push((sl.text || "") + "\u0002" + role + wrapSig +
        (sl.isDuet ? "\u0003D" : "") + (sl.bgFirst ? "\u0003B" : "") +
        ((sl.rubyWords && sl.rubyWords.length) ? ("\u0003R" + sl.rubyWords.length) : ""));
    }
    var sel = [];
    for (var idx in selected) if (selected.hasOwnProperty(idx)) sel.push(idx);
    return SIGNATURE_KEY + "v" + STRUCT_VERSION + ":" + parts.join("\u0001") + "|sel:" + sel.join(",");
  }
  /**
   * 勾选状态：ui.selectedLines 是 {行号: true}。
   * 没传 selectedLines（预览/内部调用）→ 全选；传了（哪怕是空对象）→ 只生成勾选行。
   * 0 勾选时 builder 只建 Master/Lyrics 两个总控空对象。
   */
  function normalizeSelection(song, ui) {
    var selected = {};
    var i;
    if (!ui.selectedLines) {
      for (i = 0; i < song.lines.length; i += 1) selected[i] = true;
      return selected;
    }
    for (i = 0; i < song.lines.length; i += 1) {
      if (ui.selectedLines[i]) selected[i] = true;
    }
    return selected;
  }
  /* AE 基础操作 */
  function prop(layer, name) {
    return layer.property("ADBE Transform Group").property(name);
  }
  function textDocProp(layer) {
    return layer.property("ADBE Text Properties").property("ADBE Text Document");
  }
  function setDoc(layer, mutator) {
    var p = textDocProp(layer);
    var td = p.value;
    mutator(td);
    p.setValue(td);
  }
  function setText(layer, text) { setDoc(layer, function (td) { td.text = text; }); }
  function setFontSize(layer, size) { setDoc(layer, function (td) { td.fontSize = size; }); }
  /** 字体名归一化：去掉非字母数字并小写（AE 可能把 PostScript 名规范化成别的写法） */
  function fontKeyName(s) {
    return ("" + (s || "")).toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  /** 最后一次 setFont 的 AE 读回值（失败时写日志，方便真机定位） */
  var lastFontReadback = "";
  /**
   * 设置字体：AE 遇到不存在的字体名会静默回退默认字体，所以读回校验。
   * names 可以是字符串或候选名数组（PostScript 名 / 族名 / 族名+样式）。
   * 返回实际生效的字体名；全部失败返回 ""。
   */
  function setFont(layer, names) {
    var list = names instanceof Array ? names : [names];
    lastFontReadback = "";
    var i;
    for (i = 0; i < list.length; i += 1) {
      var name = list[i];
      if (!name) continue;
      try {
        setDoc(layer, function (td) { td.font = name; });
      } catch (eSet) { continue; }
      var got = "";
      try { got = String(textDocProp(layer).value.font || ""); } catch (eGet) { got = ""; }
      lastFontReadback = got;
      if (got === "") return name;                       // 读不到就当成功，避免误报
      if (got.toLowerCase() === String(name).toLowerCase()) return got;
      if (fontKeyName(got) === fontKeyName(name)) return got;
    }
    return "";
  }
  /** 一个字体可能的候选名：PostScript 名 → 族名 → 族名+样式（AE 不同版本接受的写法不完全一致） */
  function fontNameCandidates(postScript, family, style) {
    var out = [];
    function push(n) { if (n && out.indexOf(n) < 0) out.push(n); }
    push(postScript);
    if (family) {
      push(family);
      if (style) {
        push(family + " " + style);
        push(family + "-" + style);
      }
    }
    return out;
  }
  function setFill(layer, rgb) {
    setDoc(layer, function (td) {
      td.applyFill = true;
      td.fillColor = rgb;
      td.applyStroke = false;
    });
  }
  /**
   * 样式批量写入（实验 slimWrites / 写入精简）：文字/字号/字距/填充一次 setDoc 写完。
   * 真机 setDoc 每次都要走一遍 AE 文字排版（实测 ~25ms/次），一个文字层原来要 4~5 次。
   */
  function setTextDocBatch(layer, text, size, tracking, fill) {
    setDoc(layer, function (td) {
      td.text = text;
      td.fontSize = size;
      td.tracking = tracking;
      td.applyFill = true;
      td.fillColor = fill;
      td.applyStroke = false;
    });
  }
  /** 精简写线性关键帧（实验 A）：只写值、不设插值（新属性默认线性），用于刚创建的动画器属性 */
  function setLinearKeysRaw(p, keys, valueFn) {
    if (!p || !keys || keys.length === 0) return 0;
    var n = 0;
    for (var i = 0; i < keys.length; i += 1) {
      var v = valueFn(keys[i]);
      if (v === undefined || v === null) continue;
      p.setValueAtTime(keys[i].t, v);
      n += 1;
    }
    return n;
  }
  /** 新建动画器属性写线性键：实验 A 开 → 精简版（不设插值），否则旧行为 */
  function writeAnimKeys(p, keys, valueFn, ui) {
    return (ui && ui.slimWrites === true)
      ? setLinearKeysRaw(p, keys, valueFn)
      : setLinearKeys(p, keys, valueFn);
  }
  /** 两个值是否相同（数字或数组，容差 1e-4；实验 A 位置去重用） */
  function sameKeyValue(a, b) {
    if (a === undefined || b === undefined) return false;
    if (a === b) return true;
    var aArr = (a && a.length !== undefined);
    var bArr = (b && b.length !== undefined);
    if (aArr !== bArr) return false;
    if (!aArr) return Math.abs(a - b) <= 1e-4;
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i += 1) {
      if (Math.abs(a[i] - b[i]) > 1e-4) return false;
    }
    return true;
  }
  function measure(layer) {
    var r = layer.sourceRectAtTime(0, false);
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  /** setValue 会清掉该属性的所有关键帧 —— 用于重新应用时先清再写 */
  function clearKeys(p) {
    try { p.setValue(p.value); } catch (e) { }
  }
  function setLinearKeys(p, keys, valueFn) {
    if (!p || !keys || keys.length === 0) return 0;
    clearKeys(p);
    var count = 0;
    for (var i = 0; i < keys.length; i += 1) {
      var v = valueFn(keys[i]);
      if (v === undefined || v === null) continue;
      p.setValueAtTime(keys[i].t, v);
      count += 1;
    }
    if (count > 1) {
      try {
        for (var k = 1; k <= p.numKeys; k += 1) {
          p.setInterpolationTypeAtKey(k, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
        }
      } catch (e) { }
    }
    return count;
  }
  function clampNum(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  /**
   * 生成 / 应用前的数值检查。数字框允许比滑杆宽得多的手动输入（7 个间距 / 缩进参数 ±99em），
   * 用户明确只要数值安全 / 不导致运行错误，不考虑排版样式，因此解除上一版的几何审美下限：
   *   7 个间距 / 缩进字段都放宽到 ±9999em；行高计算在 lineHeightFor 里另设最小正值保护，
   *   所以极端负间距只让位置重叠 / 偏移，不会产生负行高或运行错误；圆点倒序也允许（纯自定义）。
   * 只处理这 7 个被放宽输入框的数值及 ui.fontSize 的有限性 / 合理范围；其余 addNumberRow 数值由 panel 的
   * sanitizeNumbersBeforeBuild 按各控件 spec.min/max 统一钳制（panel 生成 / 应用前调用）。未设置（undefined/null）的旧预设键不动。
   */
  var NUMERIC_SAFE_BOUNDS = [
    { key: "rubyGapEm", label: "注音上方间距", lo: -9999, hi: 9999 },
    { key: "lineGapEm", label: "行距", lo: -9999, hi: 9999 },
    { key: "wrapLineGapEm", label: "折行间距", lo: -9999, hi: 9999 },
    { key: "translationGapEm", label: "翻译与主行间距", lo: -9999, hi: 9999 },
    { key: "harmonyIndentEm", label: "和声缩进", lo: -9999, hi: 9999 },
    { key: "harmonyGroupGapEm", label: "和声组内间距", lo: -9999, hi: 9999 },
    { key: "interludeDotGapEm", label: "圆点间距", lo: -9999, hi: 9999 }
  ];
  function sanitizeConfigNumbers(cfg, ui) {
    var fixes = [];
    var i;
    if (cfg) {
      for (i = 0; i < NUMERIC_SAFE_BOUNDS.length; i += 1) {
        var b = NUMERIC_SAFE_BOUNDS[i];
        var raw = cfg[b.key];
        if (raw === undefined || raw === null || raw === "") continue;
        var n = Number(raw);
        var nonFinite = isNaN(n);
        if (nonFinite) n = 0;
        var wasOut = n < b.lo || n > b.hi;
        var fixed = clampNum(n, b.lo, b.hi);
        fixed = Math.round(fixed * 1000) / 1000;
        if (fixed !== raw) {
          cfg[b.key] = fixed;
          fixes.push({
            key: b.key, label: b.label, from: raw, to: fixed,
            lo: b.lo, hi: b.hi, reason: nonFinite ? "非有限数重置" : (wasOut ? "超出安全范围" : "精度收敛到0.001")
          });
        }
      }
    }
    if (ui && ui.fontSize !== undefined && ui.fontSize !== null && ui.fontSize !== "") {
      var fsRaw = ui.fontSize;
      var fs = Number(fsRaw);
      var fsNonFinite = isNaN(fs);
      if (fsNonFinite) fs = 64;
      var fsWasOut = fs < 1 || fs > 1000;
      var fsFixed = Math.round(clampNum(fs, 1, 1000) * 1000) / 1000;
      if (fsFixed !== fsRaw) {
        ui.fontSize = fsFixed;
        fixes.push({
          key: "ui.fontSize", label: "字号", from: fsRaw, to: fsFixed,
          lo: 1, hi: 1000, reason: fsNonFinite ? "非有限数重置" : (fsWasOut ? "超出安全范围" : "精度收敛到0.001")
        });
      }
    }
    return fixes;
  }
  /**
   * 总字幕运动（位置/缩放/透明/模糊）专用：少帧 + BEZIER 缓动关键帧。
   * 逐字扫光/上浮/强调必须跟歌曲速度，仍然用 setLinearKeys 的精确线性帧。
   * 参数：cfg.easeLineKeys（开关）/easeIn /easeOut /easeAmount（0-100）/easeKeyStride（秒）。
   */
  function setEasedKeys(p, keys, valueFn, cfg) {
    if (!p || !keys || keys.length === 0) return 0;
    var stride = (cfg && cfg.easeKeyStride !== undefined) ? cfg.easeKeyStride : 0.18;
    var eased = !(cfg && cfg.easeLineKeys === false);
    var picked = [];
    var lastT = -1e9;
    for (var i = 0; i < keys.length; i += 1) {
      var kv = valueFn(keys[i]);
      if (kv === undefined || kv === null) continue;
      var isLast = i === keys.length - 1;
      if (picked.length === 0 || isLast || (keys[i].t - lastT) >= stride) {
        picked.push({ t: keys[i].t, v: kv });
        lastT = keys[i].t;
      }
    }
    if (picked.length === 0) return 0;
    clearKeys(p);
    for (var j = 0; j < picked.length; j += 1) p.setValueAtTime(picked[j].t, picked[j].v);
    if (picked.length > 1 && eased) {
      var inInf = clampNum(cfg.easeIn === undefined ? 33 : cfg.easeIn, 0.1, 100);
      var outInf = clampNum(cfg.easeOut === undefined ? 33 : cfg.easeOut, 0.1, 100);
      var amount = clampNum(cfg.easeAmount === undefined ? 100 : cfg.easeAmount, 0, 100) / 100;
      inInf = clampNum(inInf * amount, 0.1, 100);
      outInf = clampNum(outInf * amount, 0.1, 100);
      // AE 的 setTemporalEaseAtKey：位置/缩放要按维度传（2D 传 2 个 KeyframeEase，标量传 1 个）
      var dim = 1;
      try {
        var sample = p.value;
        if (sample && sample.length !== undefined) dim = sample.length > 0 ? sample.length : 1;
      } catch (eDim) { dim = 1; }
      function makeEaseArr(inf) {
        var arr = [];
        for (var d = 0; d < dim; d += 1) arr.push(new KeyframeEase(0, inf));
        return arr;
      }
      var inArr = [];
      var outArr = [];
      try {
        inArr = makeEaseArr(inInf);
        outArr = makeEaseArr(outInf);
      } catch (eEaseArr) { }
      for (var k = 1; k <= p.numKeys; k += 1) {
        try {
          p.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
        } catch (eType) { }
        try {
          p.setTemporalEaseAtKey(k, inArr, outArr);
        } catch (eEase) { }
      }
    } else {
      for (var k2 = 1; k2 <= p.numKeys; k2 += 1) {
        try { p.setInterpolationTypeAtKey(k2, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eLin) { }
      }
    }
    return picked.length;
  }
  function addTextLayer(comp, text, fontSize, color, name) {
    var layer = comp.layers.addText(text);
    layer.name = name;
    setDoc(layer, function (td) {
      td.text = text;
      td.fontSize = fontSize;
      td.applyFill = true;
      td.fillColor = color;
      td.applyStroke = false;
    });
    return layer;
  }
  /* 字体模板层（绕过 AE 2023 脚本字体 API 对 per-user 字体的限制） */
  var STYLE_TEMPLATE_MARK = "amllStyleTemplate:";
  var STYLE_ROLE_MAIN = "main";
  var STYLE_ROLE_TRANS = "trans";
  var STYLE_ROLE_HARMONY = "harmony";
  var STYLE_ROLE_RUBY = "ruby";
  function textFontOf(layer) {
    try { return String(textDocProp(layer).value.font || ""); } catch (e) { return ""; }
  }
  /** 找指定角色的字体模板层（comment == amllStyleTemplate:<role>） */
  function findStyleTemplate(comp, role) {
    var want = STYLE_TEMPLATE_MARK + role;
    for (var i = 1; i <= comp.layers.length; i += 1) {
      var layer = comp.layer(i);
      var c = "";
      try { c = String(layer.comment || ""); } catch (eC) { c = ""; }
      if (c === want) return layer;
    }
    return null;
  }
  /** 生成前隐藏所有字体模板层（避免示例文字出现在画面里） */
  function hideStyleTemplates(comp, ui) {
    var roles = [STYLE_ROLE_MAIN, STYLE_ROLE_TRANS, STYLE_ROLE_HARMONY, STYLE_ROLE_RUBY];
    var hidden = 0;
    for (var i = 0; i < roles.length; i += 1) {
      var layer = findStyleTemplate(comp, roles[i]);
      if (layer) {
        try { layer.enabled = false; layer.shy = true; hidden += 1; } catch (eH) { }
      }
    }
    if (hidden > 0) logTrace(ui, "已隐藏 " + hidden + " 个字体模板层（示例文字不进入画面）");
    return hidden;
  }
  /** 复制模板层并改写文字/字号/填充（不设 font，保留模板的字体绑定） */
  /** 图层名里附歌词片段，便于在 AE 图层面板里快速定位（截断到 14 字） */
  /* 命名 / 动画参数 / 建层工具 */
  function nameSnippet(text) {
    var s = ("" + (text || "")).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ");
    s = s.replace(/^\s+|\s+$/g, "");
    if (!s) return "";
    if (s.length > 14) s = s.substring(0, 14) + "…";
    return s;
  }
  /** 上下独立的消失轮数（visibleBefore / visibleAfter；兼容旧的 visibleLineRadius） */
  function roundsOf(cfg) {
    var fb = cfg.visibleLineRadius === undefined ? 2 : cfg.visibleLineRadius;
    var before = cfg.visibleBefore === undefined ? fb : cfg.visibleBefore;
    var after = cfg.visibleAfter === undefined ? fb : cfg.visibleAfter;
    return { before: Math.max(0, Math.round(before)), after: Math.max(0, Math.round(after)) };
  }
  /** 主句序号表：和声/折行子行沿用所属主句序号（前置和声/折行行在数组里可能排在主句之后，必须按 leadIndex 取） */
  function leadRankInfo(song) {
    var rankOfPos = [];
    var posOfRank = [];
    var r = -1;
    var i;
    function isSubRow(line) {
      return line.role === "harmony" || line.role === "wrap";
    }
    for (i = 0; i < song.lines.length; i += 1) {
      rankOfPos.push(-1);
      if (!isSubRow(song.lines[i])) { r += 1; posOfRank.push(i); rankOfPos[i] = r; }
    }
    for (i = 0; i < song.lines.length; i += 1) {
      if (!isSubRow(song.lines[i])) continue;
      var li = song.lines[i].leadIndex;
      if (li !== undefined && li !== null && li >= 0 && rankOfPos[li] !== undefined && rankOfPos[li] >= 0) {
        rankOfPos[i] = rankOfPos[li];
      } else {
        rankOfPos[i] = r;
      }
    }
    return { rankOfPos: rankOfPos, posOfRank: posOfRank };
  }
  /** 主 / 翻译 / 和声任一出场动画是否生效（出场需要窗口末尾的边界关键帧） */
  function anyExitEnabled(cfg) {
    return animParams(cfg, "main").exitOn || animParams(cfg, "trans").exitOn || animParams(cfg, "harmony").exitOn;
  }
  /** 角度（0=正上方、90=右、180=正下方、270=左）→ AE 方向向量（y 向下为正） */
  function dirFromAngle(deg) {
    var a = (deg === undefined ? 0 : deg) * Math.PI / 180;
    return [Math.sin(a), -Math.cos(a)];
  }
  /** 主句块空对象名：AMLL 0N anim（N = 主句行号，两位） */
  function animNullName(leadIndex) {
    var idx = (leadIndex + 1 < 10 ? "0" : "") + (leadIndex + 1);
    return PREFIX + idx + " anim";
  }
  /**
   * 入场/出场默认值：**AMLL 原版默认没有逐行入场/出场动画**（歌词一直可见、只随布局滚动）。
   * 这些数值就是"默认设计"（距离 0 + 透明度 1 = 关闭）；改成非中性值即自定义。
   */
  var ANIM_DEFAULTS = {
    main: {
      enterAngle: 180, enterDistEm: 0, enterDur: 0.45, enterOp: 1, enterDelay: 0, enterCurve: 0,
      exitAngle: 0, exitDistEm: 0, exitDur: 0.35, exitOp: 1, exitDelay: 0, exitCurve: 0
    },
    trans: {
      enterAngle: 180, enterDistEm: 0, enterDur: 0.4, enterOp: 1, enterDelay: 0, enterCurve: 0,
      exitAngle: 0, exitDistEm: 0, exitDur: 0.35, exitOp: 1, exitDelay: 0, exitCurve: 0
    },
    harmony: {
      enterAngle: 180, enterDistEm: 0, enterDur: 0.4, enterOp: 1, enterDelay: 0, enterCurve: 0,
      exitAngle: 0, exitDistEm: 0, exitDur: 0.35, exitOp: 1, exitDelay: 0, exitCurve: 0
    }
  };
  /**
   * 入场 / 出场参数：主字幕 / 翻译 / 和声三组独立（不再有"启用"开关）。
   * main 用 cfg.enter* / exit*；trans、harmony 用 cfg.<role>Enter* / <role>Exit*。
   */
  function animParams(cfg, role) {
    var pre = (role === "main") ? "" : role;
    var def = ANIM_DEFAULTS[role] || ANIM_DEFAULTS.main;
    // main 的字段是 enterAngle / enterDistanceEm…；trans/harmony 是 transEnterAngle / harmonyEnterAngle…
    function keyName(suffix) {
      return (role === "main") ? (suffix.charAt(0).toLowerCase() + suffix.substring(1)) : (pre + suffix);
    }
    function num(suffix, defVal) {
      var k = keyName(suffix);
      return cfg[k] === undefined ? defVal : cfg[k];
    }
    var enterDist = num("EnterDistanceEm", def.enterDistEm);
    var enterOp = num("EnterOpacity", def.enterOp);
    var exitDist = num("ExitDistanceEm", def.exitDistEm);
    var exitOp = num("ExitOpacity", def.exitOp);
    return {
      enterAngle: num("EnterAngle", def.enterAngle),
      enterDistEm: enterDist,
      enterDur: num("EnterDurationSec", def.enterDur),
      enterOp: enterOp,
      enterDelay: num("EnterDelaySec", def.enterDelay),
      enterCurve: clampNum(num("EnterCurve", def.enterCurve), 0, 1),
      exitAngle: num("ExitAngle", def.exitAngle),
      exitDistEm: exitDist,
      exitDur: num("ExitDurationSec", def.exitDur),
      exitOp: exitOp,
      exitDelay: num("ExitDelaySec", def.exitDelay),
      exitCurve: clampNum(num("ExitCurve", def.exitCurve), 0, 1),
      // 生效判定：距离 > 0 或透明度 < 1 才算"有动效"（默认值生效，改回中性值即关闭）
      enterOn: enterDist > 0.001 || enterOp < 0.999,
      exitOn: exitDist > 0.001 || exitOp < 0.999
    };
  }
  /**
   * 入场 / 出场偏移（角度 + 距离 + 时长 + 曲线；透明度仍写在文字层）。
   * 曲线：0 = 直线（AMLL 默认轻推）、1 = 最大弧线（与推动 A 同一套二次贝塞尔）。
   * 返回 { on, enterOn, exitOn, enterT0/enterT1/exitT0/exitT1, dx(t), dy(t), op(t), label }
   */
  function animTransform(cfg, ui, startT, endT, role) {
    var p = animParams(cfg, role);
    var em = ui.fontSize || 64;
    var eDir = dirFromAngle(p.enterAngle);
    var xDir = dirFromAngle(p.exitAngle);
    var eVec = [eDir[0] * p.enterDistEm * em, eDir[1] * p.enterDistEm * em];
    var xVec = [xDir[0] * p.exitDistEm * em, xDir[1] * p.exitDistEm * em];
    var zero = [0, 0];
    var cEnter = bezierControl(eVec, zero, p.enterCurve);
    var cExit = bezierControl(zero, xVec, p.exitCurve);
    var enterOn = p.enterOn;
    var exitOn = p.exitOn && endT !== undefined && endT !== null;
    var enterT0 = startT + p.enterDelay;
    var enterT1 = enterT0 + p.enterDur;
    var exitT0 = (endT === undefined || endT === null) ? 0 : (endT - p.exitDur + p.exitDelay);
    var exitT1 = exitT0 + p.exitDur;
    function easeOut(q) {
      if (q <= 0) q = 0;
      if (q >= 1) q = 1;
      return 1 - Math.pow(1 - q, 3);
    }
    function prog(t, t0, dur) {
      if (dur > 0) return easeOut((t - t0) / dur);
      return t >= t0 ? 1 : 0;
    }
    function offAt(t) {
      var x = 0;
      var y = 0;
      if (enterOn) {
        var pe = bezierAt(eVec, cEnter, zero, prog(t, enterT0, p.enterDur));
        x += pe[0];
        y += pe[1];
      }
      if (exitOn) {
        var px = bezierAt(zero, cExit, xVec, prog(t, exitT0, p.exitDur));
        x += px[0];
        y += px[1];
      }
      return [x, y];
    }
    return {
      on: enterOn || exitOn,
      enterOn: enterOn,
      exitOn: exitOn,
      enterT0: enterT0,
      enterT1: enterT1,
      exitT0: exitT0,
      exitT1: exitT1,
      label: (enterOn ? "入场" : "") + (exitOn ? "出场" : ""),
      dx: function (t) { return offAt(t)[0]; },
      dy: function (t) { return offAt(t)[1]; },
      op: function (t) {
        var v = 1;
        if (enterOn) v *= (p.enterOp + (1 - p.enterOp) * prog(t, enterT0, p.enterDur));
        if (exitOn) v *= (1 + (p.exitOp - 1) * prog(t, exitT0, p.exitDur));
        return v;
      }
    };
  }
  /** 二次贝塞尔控制点：p0 → p1，按垂直方向弯 curve*0.5 倍长度（curve=0 即直线） */
  function bezierControl(p0, p1, curve) {
    var mx = (p0[0] + p1[0]) / 2;
    var my = (p0[1] + p1[1]) / 2;
    var dx = p1[0] - p0[0];
    var dy = p1[1] - p0[1];
    return [mx - dy * curve * 0.5, my + dx * curve * 0.5];
  }
  function bezierAt(p0, c, p1, u) {
    var w = 1 - u;
    return [
      w * w * p0[0] + 2 * w * u * c[0] + u * u * p1[0],
      w * w * p0[1] + 2 * w * u * c[1] + u * u * p1[1]
    ];
  }
  /**
   * 单句轨迹（A：相邻句推动），写在块空对象的位置关键帧上：
   *   入场偏移（pushEnterAngle 方向）→ 归位 [0,0] → 出场偏移（pushExitAngle 方向）
   * 两段都走二次贝塞尔：pushCurve = 0 直线/斜线、1 最大弧线；
   * 入场 = 当前句开始时进行到归位，出场 = 当前句结束前推到出场偏移。
   * 不再有开关：pushDistanceEm = 0（默认）= 不生效。
   */
  function pushAnim(cfg, ui, lineStart, lineEnd) {
    var em = ui.fontSize || 64;
    var dist = (cfg.pushDistanceEm === undefined ? 0 : cfg.pushDistanceEm) * em;
    var on = Math.abs(dist) > 0.001;
    var dur = cfg.pushDurationSec === undefined ? 0.5 : cfg.pushDurationSec;
    var curve = clampNum(cfg.pushCurve === undefined ? 0.6 : cfg.pushCurve, 0, 1);
    var eDir = dirFromAngle(cfg.pushEnterAngle === undefined ? 180 : cfg.pushEnterAngle);
    var xDir = dirFromAngle(cfg.pushExitAngle === undefined ? 45 : cfg.pushExitAngle);
    var enterVec = [eDir[0] * dist, eDir[1] * dist];
    var exitVec = [xDir[0] * dist, xDir[1] * dist];
    var zero = [0, 0];
    var cEnter = bezierControl(enterVec, zero, curve);
    var cExit = bezierControl(zero, exitVec, curve);
    var enterT0 = lineStart;
    var enterT1 = lineStart + dur;
    var exitT0 = lineEnd - dur;
    if (exitT0 < enterT1) exitT0 = enterT1;
    var exitT1 = exitT0 + dur;
    function easeOut(q) {
      if (q <= 0) q = 0;
      if (q >= 1) q = 1;
      return 1 - Math.pow(1 - q, 3);
    }
    function at(t) {
      if (!on) return zero;
      if (t <= enterT1) {
        var u1 = dur > 0 ? (t - enterT0) / dur : 1;
        return bezierAt(enterVec, cEnter, zero, easeOut(u1));
      }
      if (t >= exitT0) {
        var u2 = dur > 0 ? (t - exitT0) / dur : 1;
        return bezierAt(zero, cExit, exitVec, easeOut(u2));
      }
      return zero;
    }
    return {
      on: on,
      enterOn: on,
      exitOn: on,
      enterT0: enterT0,
      enterT1: enterT1,
      exitT0: exitT0,
      exitT1: exitT1,
      dx: function (t) { return at(t)[0]; },
      dy: function (t) { return at(t)[1]; }
    };
  }
  /** 当前「在唱」的主句轮次：t 之前最近开始的那一句主句的 rank；还没到第一句返回 -1 */
  function currentLeadRankAt(song, t, rankInfo) {
    // 不再「遇到第一条未来行就 break」：素材里和声行的 start 可能穿插在后面，
    var rank = -1;
    for (var i = 0; i < song.lines.length; i += 1) {
      if (song.lines[i].start > t + 0.001) continue;
      var r = rankInfo.rankOfPos[i];
      if (r !== undefined && r > rank) rank = r;
    }
    return rank;
  }
  /** 阶梯最大影响档数（上下分开；旧预设没有该字段时回退到出现/消失轮数） */
  function adjacentMaxSteps(cfg) {
    var rounds = roundsOf(cfg);
    var up = (cfg.adjacentMaxStepsUp === undefined || cfg.adjacentMaxStepsUp === null)
      ? rounds.before : cfg.adjacentMaxStepsUp;
    var down = (cfg.adjacentMaxStepsDown === undefined || cfg.adjacentMaxStepsDown === null)
      ? rounds.after : cfg.adjacentMaxStepsDown;
    return {
      up: Math.max(1, Math.round(up)),
      down: Math.max(1, Math.round(down))
    };
  }
  /**
   * 相邻句阶梯（偏移 + 旋转 + 独立档数）：
   * 以当前在唱的主句为原点，上下第 k 句：
   *   偏移 = k × 每句递进量（上 prevLineX/YEm，下 nextLineX/YEm），
   *   旋转 = k × 每句角度（上 prevLineRotDeg，下 nextLineRotDeg），
   *   k = min(轮次差, 最大影响档数) —— 档数与「出现/消失轮数」解耦，上下分别设置；
   *   更远的句子统一取最大档。切换句子时从上一句的目标 ease-out 过渡到新目标。
   * 返回 { on, rotOn, label, at(t)->[dx,dy], rotAt(t)->deg }。
   */
  function adjacentLadderFn(cfg, ui, song, leadIndex) {
    var em = ui.fontSize || 64;
    var steps = adjacentMaxSteps(cfg);
    var ramp = cfg.adjacentRampSec === undefined ? 0.25 : cfg.adjacentRampSec;
    var prevX = (cfg.prevLineXEm || 0) * em;
    var prevY = (cfg.prevLineYEm || 0) * em;
    var nextX = (cfg.nextLineXEm || 0) * em;
    var nextY = (cfg.nextLineYEm || 0) * em;
    var prevRot = cfg.prevLineRotDeg || 0;
    var nextRot = cfg.nextLineRotDeg || 0;
    var offOn = Math.abs(prevX) > 0.001 || Math.abs(prevY) > 0.001 ||
      Math.abs(nextX) > 0.001 || Math.abs(nextY) > 0.001;
    var rotOn = Math.abs(prevRot) > 0.0001 || Math.abs(nextRot) > 0.0001;
    var on = offOn || rotOn;
    // 用「主句轮次」而不是数组下标：和声行穿插在歌词里，按数组下标会错位一句
    var rankInfo = leadRankInfo(song);
    var myRank = rankInfo.rankOfPos[leadIndex];
    /** 当前句是 curRank 时，本块的 [dx, dy, rotDeg]（d = 本块 - 当前句 的轮次差；负数 = 上方） */
    function tripleFor(curRank) {
      var d = myRank - curRank;
      if (d === 0) return [0, 0, 0];
      if (d < 0) {
        var k = Math.min(-d, steps.up);
        return [prevX * k, prevY * k, prevRot * k];
      }
      var k2 = Math.min(d, steps.down);
      return [nextX * k2, nextY * k2, nextRot * k2];
    }
    function tripleAt(t) {
      if (!on) return [0, 0, 0];
      var curRank = currentLeadRankAt(song, t, rankInfo);
      if (curRank < 0) return tripleFor(-1);   // 还没到第一句：按"下一句"阶梯先排好
      var from = tripleFor(curRank - 1);
      var to = tripleFor(curRank);
      var startPos = rankInfo.posOfRank[curRank];
      var lineStart = (startPos === undefined) ? 0 : song.lines[startPos].start;
      var p = ramp > 0 ? (t - lineStart) / ramp : 1;
      if (p <= 0) p = 0;
      if (p >= 1) p = 1;
      var e = 1 - Math.pow(1 - p, 3);
      return [
        from[0] + (to[0] - from[0]) * e,
        from[1] + (to[1] - from[1]) * e,
        from[2] + (to[2] - from[2]) * e
      ];
    }
    var labelParts = [];
    if (offOn) {
      labelParts.push("偏移 上(" + round1(prevX) + "," + round1(prevY) + ") 下(" + round1(nextX) + "," + round1(nextY) + ")");
    }
    if (rotOn) {
      labelParts.push("旋转 上" + round1(prevRot) + "° 下" + round1(nextRot) + "°");
    }
    return {
      on: on,
      rotOn: rotOn,
      label: on ? ("阶梯 上最多" + steps.up + "档/下最多" + steps.down + "档 " + labelParts.join(" · ")) : "",
      at: function (t) {
        var v = tripleAt(t);
        return [v[0], v[1]];
      },
      rotAt: function (t) {
        return tripleAt(t)[2];
      }
    };
  }
  /**
   * 相邻句偏移的关键帧时间点：每句主句的开始（切换点）前后 + 过渡段采样。
   * 偏移在每句开始时改变（整条阶梯重新排序），布局关键帧是压缩过的，
   * 不补这些点会在 AE 里被线性插值 → 偏移慢慢漂回原位（实测 4 秒漂 192px）。
   */
  function adjacentKeyTimes(cfg, song, leadIndex, winIn, winOut) {
    var ramp = cfg.adjacentRampSec === undefined ? 0.25 : cfg.adjacentRampSec;
    var raw = [winIn];
    var k;
    for (var i = 0; i < song.lines.length; i += 1) {
      if (song.lines[i].role === "harmony" || song.lines[i].role === "wrap") continue;
      var s = song.lines[i].start;
      if (s - 0.04 > winOut + 0.001 || s + ramp < winIn - 0.001) continue;
      raw.push(s - 0.04, s);
      for (k = 1; k <= 4; k += 1) raw.push(s + ramp * k / 4);
    }
    var kept = [];
    for (k = 0; k < raw.length; k += 1) {
      if (raw[k] >= winIn - 0.001 && raw[k] <= winOut + 0.001) kept.push(raw[k]);
    }
    return kept;
  }
  /**
   * 全局块路径（B）：作用在 AMLL Lyrics 空对象上（整块漂移），与单句轨迹叠加。
   * globalPathMode = "line"（斜线）/ "arc"（弧线）；
   * globalPathDurationSec = 0 → 整首歌时长内漂移完；> 0 → 用该时长（从 0s 起）。
   * 不再有开关：X/Y 都为 0（默认）= 不生效。
   */
  var PATH_BASE_MARK = "amllPathBase:";
  function globalPathInfo(cfg, ui, song) {
    var em = ui.fontSize || 64;
    var x = (cfg.globalPathXEm === undefined ? 0 : cfg.globalPathXEm) * em;
    var y = (cfg.globalPathYEm === undefined ? 0 : cfg.globalPathYEm) * em;
    var on = Math.abs(x) > 0.001 || Math.abs(y) > 0.001;
    var mode = cfg.globalPathMode === "arc" ? "arc" : "line";
    var durCfg = cfg.globalPathDurationSec === undefined ? 0 : cfg.globalPathDurationSec;
    var duration = durCfg > 0 ? durCfg : Math.max(1, song.duration || 1);
    var ctl = mode === "arc" ? bezierControl([0, 0], [x, y], 0.8) : null;
    function at(t) {
      if (!on) return [0, 0];
      var u = t / duration;
      if (u <= 0) u = 0;
      if (u >= 1) u = 1;
      var e = u * u * (3 - 2 * u);   // 整首漂移用 ease-in-out，避免开头/结尾生硬
      if (mode === "arc") return bezierAt([0, 0], ctl, [x, y], e);
      return [x * e, y * e];
    }
    return { on: on, mode: mode, duration: duration, x: x, y: y, at: at };
  }
  /** Lyrics 位置基准存在 layer.comment 里（避免反复「应用修改」时路径越漂越远/复合） */
  function readPathBase(layer) {
    var c = "";
    try { c = layer.comment || ""; } catch (e) { c = ""; }
    var at = c.indexOf(PATH_BASE_MARK);
    if (at < 0) return null;
    var m = /^(-?[0-9.]+),(-?[0-9.]+)/.exec(c.substring(at + PATH_BASE_MARK.length));
    if (!m) return null;
    return { x: parseFloat(m[1]), y: parseFloat(m[2]), comment: c.substring(0, at) };
  }
  function writePathBase(layer, base) {
    var c = "";
    try { c = layer.comment || ""; } catch (e) { c = ""; }
    var at = c.indexOf(PATH_BASE_MARK);
    if (at >= 0) c = c.substring(0, at);
    try {
      layer.comment = c + PATH_BASE_MARK + Math.round(base[0] * 1000) / 1000 + "," + Math.round(base[1] * 1000) / 1000;
    } catch (e2) { }
  }
  /** 全局块路径写到 Lyrics 位置；关闭时还原基准位置（只还原本工具写过的那次） */
  function applyGlobalPath(comp, structure, song, cfg, ui) {
    var lyrics = structure.lyrics;
    if (!lyrics) return null;
    var info = globalPathInfo(cfg, ui, song);
    var pos = prop(lyrics, "ADBE Position");
    var stored = readPathBase(lyrics);
    var base = stored ? [stored.x, stored.y] : null;
    if (!info.on) {
      if (stored) {
        clearKeys(pos);
        try { pos.setValue(base); } catch (eR) { }
        try { lyrics.comment = stored.comment; } catch (eC) { }
        logTrace(ui, "全局块路径：关（已还原 Lyrics 位置）");
      }
      return info;
    }
    if (!base) {
      var cur = [0, 0];
      try { cur = pos.value; } catch (eV) { cur = [0, 0]; }
      base = [cur[0], cur[1]];
      writePathBase(lyrics, base);
    }
    var times = [];
    var samples = 16;
    for (var i = 0; i <= samples; i += 1) times.push({ t: info.duration * i / samples });
    setLinearKeys(pos, times, function (k) {
      var off = info.at(k.t);
      return [base[0] + off[0], base[1] + off[1]];
    });
    logTrace(ui, "全局块路径：开（" + info.mode + "，X " + round1(info.x) + "px / Y " + round1(info.y) +
      "px / " + round1(info.duration) + "s）");
    return info;
  }
  /**
   * 采样时间表：一组动画（入场/出场 + 单句轨迹）的关键时间点（含曲线中间点，
   * 保证弧线在 AE 里也是弧线）。tracks 是同一个 anim 空对象上叠加的动画数组。
   */
  function animKeyTimes(tracks, winIn, winOut) {
    var times = [];
    function add(t) {
      if (t === undefined || t === null || isNaN(t)) return;
      if (t < winIn - 1e-6 || t > winOut + 1e-6) return;
      times.push(t);
    }
    function addSeg(t0, t1, samples) {
      if (t1 <= t0) { add(t0); return; }
      for (var i = 0; i <= samples; i += 1) add(t0 + (t1 - t0) * i / samples);
    }
    add(winIn);
    add(winOut);
    for (var ti = 0; ti < tracks.length; ti += 1) {
      var a = tracks[ti];
      if (!a || !a.on) continue;
      if (a.enterOn) addSeg(a.enterT0, a.enterT1, 8);
      if (a.exitOn) addSeg(a.exitT0, a.exitT1, 8);
    }
    times.sort(function (x, y) { return x - y; });
    var out = [];
    for (var i = 0; i < times.length; i += 1) {
      if (out.length === 0 || times[i] - out[out.length - 1] > 0.012) out.push(times[i]);
    }
    return out;
  }
  /** 按时间线性插值取一条关键帧曲线（{t,v}，v 为数值）的中间值 */
  function sampleTrackValue(keys, t) {
    if (!keys || keys.length === 0) return 0;
    if (t <= keys[0].t) return keys[0].v;
    for (var i = 1; i < keys.length; i += 1) {
      if (t <= keys[i].t) {
        var a = keys[i - 1];
        var b = keys[i];
        var u = (t - a.t) / Math.max(1e-9, b.t - a.t);
        return a.v + (b.v - a.v) * u;
      }
    }
    return keys[keys.length - 1].v;
  }
  /**
   * 把动画段的采样时间并进基础关键帧曲线：入场/出场（尤其带 delay）必须有自己的关键帧，
   * 否则稀疏的布局关键帧（压缩过）表达不出进入/退出的时间点。
   */
  function mergedKeys(keys, extraTimes) {
    if (!extraTimes || extraTimes.length === 0) return keys;
    var out = [];
    var i, j;
    for (i = 0; i < keys.length; i += 1) out.push({ t: keys[i].t, v: keys[i].v });
    for (i = 0; i < extraTimes.length; i += 1) {
      var t = extraTimes[i];
      var dup = false;
      for (j = 0; j < out.length; j += 1) {
        if (Math.abs(out[j].t - t) < 0.01) { dup = true; break; }
      }
      if (!dup) out.push({ t: t, v: sampleTrackValue(keys, t) });
    }
    out.sort(function (x, y) { return x.t - y.t; });
    return out;
  }
  /** 入场 / 出场段的采样时间点（用作额外关键帧） */
  function animSegmentTimes(a, winIn, winOut, samples) {
    var out = [];
    function add(t) {
      if (t < winIn - 1e-6 || t > winOut + 1e-6) return;
      out.push(t);
    }
    function addSeg(t0, t1) {
      if (t1 <= t0) { add(t0); return; }
      for (var i = 0; i <= samples; i += 1) add(t0 + (t1 - t0) * i / samples);
    }
    if (!a || !a.on) return out;
    if (a.enterOn) addSeg(a.enterT0, a.enterT1);
    if (a.exitOn) addSeg(a.exitT0, a.exitT1);
    return out;
  }
  function addTextLayerFromTemplate(comp, templateLayer, text, fontSize, color, name) {
    var layer = templateLayer.duplicate();
    layer.name = name;
    try { layer.enabled = true; } catch (eEn) { }
    try { layer.comment = ""; } catch (eCm) { }
    try { layer.parent = null; } catch (ePt) { }
    try {
      layer.startTime = 0;
      layer.inPoint = 0;
      layer.outPoint = comp.duration;
    } catch (eIo) { }
    setDoc(layer, function (td) {
      td.text = text;
      td.fontSize = fontSize;
      td.applyFill = true;
      td.fillColor = color;
      td.applyStroke = false;
    });
    return layer;
  }
  /* 建层优化（实验 fastCreate） */
  function addTextLayerFromTemplateFast(comp, templateLayer, text, fontSize, color, name, tracking) {
    var layer = templateLayer.duplicate();
    layer.name = name;
    try { layer.enabled = true; } catch (eEn) { }
    try { layer.comment = ""; } catch (eCm) { }
    try { layer.parent = null; } catch (ePt) { }
    setDoc(layer, function (td) {
      td.text = text;
      td.fontSize = fontSize;
      td.tracking = tracking;
      td.applyFill = true;
      td.fillColor = color;
      td.applyStroke = false;
    });
    return layer;
  }
  function addTextLayerFast(comp, text, fontSize, color, name, tracking) {
    var layer = comp.layers.addText(text);
    layer.name = name;
    setDoc(layer, function (td) {
      td.text = text;
      td.fontSize = fontSize;
      td.tracking = tracking;
      td.applyFill = true;
      td.fillColor = color;
      td.applyStroke = false;
    });
    return layer;
  }
  function findLayer(comp, name) {
    for (var i = 1; i <= comp.layers.length; i += 1) {
      var l = comp.layer(i);
      if (l && l.name === name) return l;
    }
    return null;
  }
  /**
   * 确保空对象存在。anchorPt / posPt 可选：用于把锚点/位置放到指定点
   * （Master/Lyrics = 合成中心；主句块 = 对齐边框 + 行中心，位置由 applyPlan 写关键帧）。
   */
  function ensureNull(comp, name, parent, label, anchorPt, posPt) {
    var layer = findLayer(comp, name);
    if (!layer) {
      layer = comp.layers.addNull(comp.duration);
      layer.name = name;
      try { layer.inPoint = 0; layer.outPoint = comp.duration; } catch (e2) { }
    }
    if (parent) {
      try { if (layer.parent !== parent) layer.parent = parent; } catch (e3) { }
    }
    if (label !== undefined && label !== null) {
      try { layer.label = label; } catch (e4) { }
    }
    if (anchorPt) {
      try { prop(layer, "ADBE Anchor Point").setValue(anchorPt); } catch (eA) { }
    }
    if (posPt) {
      try { prop(layer, "ADBE Position").setValue(posPt); } catch (eP) { }
    }
    return layer;
  }
  function removeManaged(comp, warnings) {
    // 按 "AMLL " 前缀删除：文字层 / 主句块 / Master / Lyrics 一并清掉（含旧版 trans anim）
    for (var i = comp.layers.length; i >= 1; i -= 1) {
      var layer = comp.layer(i);
      if (layer && layer.name && layer.name.indexOf(PREFIX) === 0) {
        try { layer.remove(); } catch (e) {
          warnings.push("无法删除旧图层：" + layer.name);
        }
      }
    }
  }
  /* 字体：用 AE 自己的字体表解析 family + style */
  function resolveFontPostScript(ui) {
    if (ui.fontPostScript) return ui.fontPostScript;
    if (!ui.fontFamily) return "";
    try {
      if (app.fonts && app.fonts.getFontsByFamilyNameAndStyleName) {
        var style = ui.fontStyle || "Regular";
        var list = app.fonts.getFontsByFamilyNameAndStyleName(ui.fontFamily, style);
        if (list && list.length > 0 && list[0].postScriptName) return list[0].postScriptName;
        list = app.fonts.getFontsByFamilyNameAndStyleName(ui.fontFamily, "Regular");
        if (list && list.length > 0 && list[0].postScriptName) return list[0].postScriptName;
      }
    } catch (e) { }
    return "";
  }
  /** 翻译层的独立字体（未设置则跟随主字幕字体） */
  function resolveTransFontPostScript(ui) {
    if (!ui) return "";
    if (ui.transFontPostScript) return ui.transFontPostScript;
    if (!ui.transFontFamily) return "";
    try {
      if (app.fonts && app.fonts.getFontsByFamilyNameAndStyleName) {
        var style = ui.transFontStyle || "Regular";
        var list = app.fonts.getFontsByFamilyNameAndStyleName(ui.transFontFamily, style);
        if (list && list.length > 0 && list[0].postScriptName) return list[0].postScriptName;
        list = app.fonts.getFontsByFamilyNameAndStyleName(ui.transFontFamily, "Regular");
        if (list && list.length > 0 && list[0].postScriptName) return list[0].postScriptName;
      }
    } catch (e) { }
    return "";
  }
  /* 1. 结构：Master / Lyrics + 每个"勾选行所属主句"的块空对象 + 勾选行文字层 */
  function ensureStructure(comp, song, cfg, ui, selected, reuse, warnings) {
    var master = null;
    var lyrics = null;
    var rows = [];
    var blocks = [];
    var blockByLead = {};
    var leadOrder = [];
    var compCenter = [comp.width / 2, comp.height / 2];
    var anchorY = comp.height * (cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition);
    var i;
    if (reuse) {
      master = findLayer(comp, MASTER_NAME);
      lyrics = findLayer(comp, LYRICS_NAME);
      if (!master || !lyrics) throw new Error("找不到 " + MASTER_NAME + " / " + LYRICS_NAME + "，请先点「生成歌词」。");
      var sig = "";
      try { sig = master.comment || ""; } catch (e0) { sig = ""; }
      if (sig !== songSignature(song, selected)) {
        if (sig.indexOf(SIGNATURE_KEY + "v" + STRUCT_VERSION + ":") !== 0) {
          throw new Error("检测到旧版本生成的图层结构（当前结构版本 " + STRUCT_VERSION + "），请点「生成歌词」重建。");
        }
        throw new Error("歌词内容或勾选行与已生成图层不一致，请点「生成歌词」重建。");
      }
      logTrace(ui, "复用 AMLL Master / AMLL Lyrics 空对象");
    } else {
      removeManaged(comp, warnings);
      logTrace(ui, "删除旧的 AMLL 图层完成");
      master = ensureNull(comp, MASTER_NAME, null, MASTER_LABEL, compCenter, compCenter);
      lyrics = ensureNull(comp, LYRICS_NAME, master, LYRICS_LABEL, compCenter, compCenter);
      try { master.comment = songSignature(song, selected); } catch (e1) { }
      logTrace(ui, "创建 AMLL Master / AMLL Lyrics 空对象（锚点 = 位置 = 合成中心）");
    }
    // 复用模式也确保总控层锚点/位置落在合成中心（结构版本一致时才走到这里）
    try { prop(master, "ADBE Anchor Point").setValue(compCenter); prop(master, "ADBE Position").setValue(compCenter); } catch (eM0) { }
    try { prop(lyrics, "ADBE Anchor Point").setValue(compCenter); prop(lyrics, "ADBE Position").setValue(compCenter); } catch (eL0) { }
    try { master.label = MASTER_LABEL; } catch (eL0b) { }
    try { lyrics.label = LYRICS_LABEL; } catch (eL1) { }
    try { if (lyrics.parent !== master) lyrics.parent = master; } catch (eP0) { }
    logTrace(ui, "层级：AMLL Master（总控）→ AMLL Lyrics（歌词块）→ AMLL 0N anim（主句块空对象，动态枢轴）→ 文字层");
    logTrace(ui, "标签色按层级统一：Master / Lyrics = 黄(" + MASTER_LABEL + ")，所有主句块 = 绿(" + BLOCK_LABEL + ")");
    // 主句块集合 = 勾选行所属的主句（和声行 / 折行续行 → 其 leadIndex；0 勾选时只有 Master/Lyrics）
    for (i = 0; i < song.lines.length; i += 1) {
      if (!selected[i]) continue;
      var selLine = song.lines[i];
      var selRole = selLine.role;
      var lead = (selRole === "harmony" || selRole === "wrap") ? selLine.leadIndex : i;
      if (lead === undefined || lead === null || lead < 0) lead = i;   // 数据异常：子行没有所属主句 → 当自立一行
      if (!blockByLead[lead]) leadOrder.push(lead);
    }
    if (leadOrder.length === 0) {
      logTrace(ui, "未勾选任何行：只建 Master / Lyrics（不建主句块）");
    }
    for (i = 0; i < leadOrder.length; i += 1) {
      var leadIdx = leadOrder[i];
      if (blockByLead[leadIdx]) continue;
      var blockName = animNullName(leadIdx);
      var blockAnim = reuse ? findLayer(comp, blockName) : null;
      var created = false;
      if (!blockAnim) {
        blockAnim = ensureNull(comp, blockName, lyrics, BLOCK_LABEL, [0, 0], [comp.width / 2, anchorY]);
        created = true;
      }
      try { if (blockAnim.parent !== lyrics) blockAnim.parent = lyrics; } catch (eBp) { }
      try { blockAnim.label = BLOCK_LABEL; } catch (eBl) { }
      var block = { leadIndex: leadIdx, anim: blockAnim, animName: blockName, label: BLOCK_LABEL, rowCount: 0 };
      blockByLead[leadIdx] = block;
      blocks.push(block);
      logTrace(ui, "  " + (reuse ? (created ? "补建" : "复用") : "创建") + " 主句块空对象：" + blockName +
        "（标签色 " + BLOCK_LABEL + "）");
    }
    /* 字体模板层：主字幕 / 翻译 / 和声 / 注音 四个普通文字层（不 K 帧），生成时复制它们并隐藏 */
    hideStyleTemplates(comp, ui);
    var tmplMain = findStyleTemplate(comp, STYLE_ROLE_MAIN);
    var tmplTrans = findStyleTemplate(comp, STYLE_ROLE_TRANS);
    var tmplHarmony = findStyleTemplate(comp, STYLE_ROLE_HARMONY);
    var tmplRuby = findStyleTemplate(comp, STYLE_ROLE_RUBY);
    var legacyMainPs = resolveFontPostScript(ui);
    var legacyTransPs = resolveTransFontPostScript(ui) || legacyMainPs;
    if (tmplMain) {
      logTrace(ui, "主字幕字体模板：" + tmplMain.name + "（" + (textFontOf(tmplMain) || "?") + "）");
    } else {
      logTrace(ui, "未找到主字幕字体模板层：可点面板「生成字体模板层」，在 AE 里改好字体后再生成");
    }
    if (tmplTrans) logTrace(ui, "翻译字体模板：" + tmplTrans.name + "（" + (textFontOf(tmplTrans) || "?") + "）");
    if (tmplHarmony) logTrace(ui, "和声字体模板：" + tmplHarmony.name + "（" + (textFontOf(tmplHarmony) || "?") + "）");
    if (tmplRuby) logTrace(ui, "注音字体模板：" + tmplRuby.name + "（" + (textFontOf(tmplRuby) || "?") + "）");
    for (i = 0; i < song.lines.length; i += 1) {
      if (!selected[i]) continue;
      var line = song.lines[i];
      tickPhase(ui, "建层 " + (i + 1) + "/" + song.lines.length + " 句");
      var isHarmony = line.role === "harmony";
      var isWrap = line.role === "wrap";
      // 和声行 / 折行续行都挂到所属主句块（wrap 的 leadIndex 指向拆分后的第一视觉行）
      var leadForRow = (isHarmony || isWrap) ? line.leadIndex : i;
      if (leadForRow === undefined || leadForRow === null || leadForRow < 0) leadForRow = i;
      var blockForRow = blockByLead[leadForRow];
      var rowAnim = blockForRow ? blockForRow.anim : lyrics;
      var rowAnimName = blockForRow ? blockForRow.animName : LYRICS_NAME;
      var label = isHarmony ? "bg" : "line";
      var idx = (i + 1 < 10 ? "0" : "") + (i + 1);
      var fontSize = ui.fontSize * (isHarmony ? (cfg.harmonyScale || 1) : 1);
      var snip = nameSnippet(line.text);
      var dimName = PREFIX + idx + " " + label + " dim" + (snip ? "｜" + snip : "");
      var brightName = PREFIX + idx + " " + label + " bright" + (snip ? "｜" + snip : "");
      var transSnip = nameSnippet(line.translation);
      var transName = PREFIX + idx + " " + label + " trans" + (transSnip ? "｜" + transSnip : "");
      var tmplRowMain = isHarmony ? (tmplHarmony || tmplMain) : tmplMain;
      var tmplRowTrans = tmplTrans || tmplMain;
      // 实验 fastCreate：新建层时一次 setDoc 写好样式（文字/字号/字距/填充），applyStyle 不再重复写
      var fastCreate = (ui.fastCreate === true && !reuse);
      var rowMainTrk = trackingOf(cfg, isHarmony ? "harmony" : "main");
      var rowLineColor = (isHarmony && cfg.harmonyColor) ? cfg.harmonyColor : null;
      var rowDimFill = rowLineColor || ui.dimColor || [1, 1, 1];
      var rowBrightFill = rowLineColor || ui.brightColor || [1, 1, 1];
      var transSizeCreate = ui.fontSize * (cfg.translationScale || 0.42);
      var dim = reuse ? findLayer(comp, dimName) : null;
      var bright = reuse ? findLayer(comp, brightName) : null;
      var trans = reuse ? findLayer(comp, transName) : null;
      if (reuse && (!dim || !bright)) {
        throw new Error("找不到第 " + (i + 1) + " 行的图层，请点「生成歌词」重建。");
      }
      if (!dim) {
        if (fastCreate) {
          dim = tmplRowMain
            ? addTextLayerFromTemplateFast(comp, tmplRowMain, line.text, fontSize, rowDimFill, dimName, rowMainTrk)
            : addTextLayerFast(comp, line.text, fontSize, rowDimFill, dimName, rowMainTrk);
        } else {
          dim = tmplRowMain
            ? addTextLayerFromTemplate(comp, tmplRowMain, line.text, fontSize, rowDimFill, dimName)
            : addTextLayer(comp, line.text, fontSize, rowDimFill, dimName);
        }
      }
      if (!bright) {
        if (fastCreate) {
          bright = tmplRowMain
            ? addTextLayerFromTemplateFast(comp, tmplRowMain, line.text, fontSize, rowBrightFill, brightName, rowMainTrk)
            : addTextLayerFast(comp, line.text, fontSize, rowBrightFill, brightName, rowMainTrk);
        } else {
          bright = tmplRowMain
            ? addTextLayerFromTemplate(comp, tmplRowMain, line.text, fontSize, rowBrightFill, brightName)
            : addTextLayer(comp, line.text, fontSize, rowBrightFill, brightName);
        }
      }
      var needTrans = cfg.translationEnabled && line.translation;
      if (!trans && needTrans) {
        if (fastCreate) {
          var transFillCreate = cfg.translationColor || ui.dimColor || [1, 1, 1];
          trans = tmplRowTrans
            ? addTextLayerFromTemplateFast(comp, tmplRowTrans, line.translation, transSizeCreate, transFillCreate, transName,
              trackingOf(cfg, "trans"))
            : addTextLayerFast(comp, line.translation, transSizeCreate, transFillCreate, transName, trackingOf(cfg, "trans"));
        } else {
          trans = tmplRowTrans
            ? addTextLayerFromTemplate(comp, tmplRowTrans, line.translation, transSizeCreate, ui.dimColor || [1, 1, 1], transName)
            : addTextLayer(comp, line.translation, transSizeCreate, ui.dimColor || [1, 1, 1], transName);
        }
      }
      if (trans) {
        try { trans.enabled = needTrans; } catch (eTr) { }
        if (!needTrans) trans = null;
      }
      var all = [dim, bright];
      if (trans) all.push(trans);
      for (var p = 0; p < all.length; p += 1) {
        try { all[p].parent = rowAnim; } catch (eParent) { }
      }
      if (blockForRow) blockForRow.rowCount += 1;
      logTrace(ui, "  图层就绪：" + dimName + " / " + brightName + (trans ? " / " + transName : "") +
        "（父级 " + rowAnimName + "）");
      rows.push({
        index: i, lineIndex: i, line: line, fontSize: fontSize, dim: dim, bright: bright, trans: trans,
        isHarmony: isHarmony, isWrap: isWrap, leadIndex: leadForRow,
        anim: rowAnim, animName: rowAnimName, animLabel: BLOCK_LABEL,
        templatedMain: !!tmplRowMain,
        templatedTrans: !!tmplRowTrans,
        freshDoc: fastCreate
      });
    }
    return {
      master: master, lyrics: lyrics, rows: rows, blocks: blocks,
      templatedMain: !!tmplMain, templatedTrans: !!tmplTrans,
      legacyFontPostScript: legacyMainPs,
      legacyTransFontPostScript: legacyTransPs
    };
  }
  /* 2. 样式 + 测量 */
  /** 删除图层上的所有效果（高光层复制亮字层后要先清掉扫光/模糊） */
  function removeAllEffects(layer) {
    var effects = null;
    try { effects = layer.property("ADBE Effect Parade"); } catch (e0) { return; }
    var guard = 0;
    while (guard < 32) {
      guard += 1;
      var n = 0;
      try { n = effects.numProperties; } catch (eN) { n = 0; }
      if (!n) break;
      try { effects.property(1).remove(); } catch (eR) { break; }
    }
  }
  /** 字距（em → AE TextDocument.tracking，单位 1/1000 em） */
  function trackingOf(cfg, role) {
    var em = 0;
    if (role === "trans") em = cfg.trackingTransEm;
    else if (role === "harmony") em = cfg.trackingHarmonyEm;
    else em = cfg.trackingMainEm;
    if (em === undefined || em === null || isNaN(em)) em = 0;
    return Math.round(clampNum(em, -9999, 9999) * 1000);
  }
  function applyTracking(layer, tracking) {
    if (!layer) return;
    try { setDoc(layer, function (td) { td.tracking = tracking; }); } catch (eTrk) { }
  }
  function applyStyle(structure, cfg, ui, warnings) {
    var fontPostScript = resolveFontPostScript(ui);
    var transFontPostScript = resolveTransFontPostScript(ui) || fontPostScript;
    var mainCandidates = fontNameCandidates(fontPostScript,
      ui.fontFamily || ui.transFontFamily, ui.fontStyle || ui.transFontStyle);
    var transCandidates = fontNameCandidates(transFontPostScript,
      ui.transFontFamily || ui.fontFamily, ui.transFontStyle || ui.fontStyle);
    var fontFailed = false;
    var transFontFailed = false;
    var t0 = nowMs();
    for (var i = 0; i < structure.rows.length; i += 1) {
      var row = structure.rows[i];
      var line = row.line;
      var mainSize = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
      row.fontSize = mainSize;
      var roleKey = line.role === "harmony" ? "harmony" : "main";
      var rowTrk = trackingOf(cfg, roleKey);
      var lineColor = (line.role === "harmony" && cfg.harmonyColor) ? cfg.harmonyColor : null;
      var dimFill = lineColor || ui.dimColor || [1, 1, 1];
      var brightFill = lineColor || ui.brightColor || [1, 1, 1];
      if (ui.fastCreate === true && row.freshDoc === true) {
        // 实验 fastCreate：新建层时已经一次 setDoc 写好文字/字号/字距/填充 → 这里只补字体（非模板时）
        if (!row.templatedMain && fontPostScript) {
          if (!setFont(row.dim, mainCandidates)) fontFailed = true;
          if (!setFont(row.bright, mainCandidates)) fontFailed = true;
        }
        if (row.trans && !row.templatedTrans && transFontPostScript) {
          if (!setFont(row.trans, transCandidates)) transFontFailed = true;
        }
      } else if (ui.slimWrites === true) {
        // 实验 slimWrites：每层只写一次文字文档（原来文字/字号/字距/填充各写一次）
        setTextDocBatch(row.dim, line.text, mainSize, rowTrk, dimFill);
        setTextDocBatch(row.bright, line.text, mainSize, rowTrk, brightFill);
        if (!row.templatedMain && fontPostScript) {
          if (!setFont(row.dim, mainCandidates)) fontFailed = true;
          if (!setFont(row.bright, mainCandidates)) fontFailed = true;
        }
        if (row.trans) {
          var transSizeSlim = ui.fontSize * (cfg.translationScale || 0.42);
          setTextDocBatch(row.trans, line.translation, transSizeSlim, trackingOf(cfg, "trans"),
            cfg.translationColor || ui.dimColor || [1, 1, 1]);
          if (!row.templatedTrans && transFontPostScript) {
            if (!setFont(row.trans, transCandidates)) transFontFailed = true;
          }
        }
      } else {
        setText(row.dim, line.text);
        setText(row.bright, line.text);
        setFontSize(row.dim, mainSize);
        setFontSize(row.bright, mainSize);
        applyTracking(row.dim, rowTrk);
        applyTracking(row.bright, rowTrk);
        setFill(row.dim, dimFill);
        setFill(row.bright, brightFill);
        if (!row.templatedMain && fontPostScript) {
          if (!setFont(row.dim, mainCandidates)) fontFailed = true;
          if (!setFont(row.bright, mainCandidates)) fontFailed = true;
        }
        if (row.trans) {
          setText(row.trans, line.translation);
          setFontSize(row.trans, ui.fontSize * (cfg.translationScale || 0.42));
          applyTracking(row.trans, trackingOf(cfg, "trans"));
          setFill(row.trans, cfg.translationColor || ui.dimColor || [1, 1, 1]);
          if (!row.templatedTrans && transFontPostScript) {
            if (!setFont(row.trans, transCandidates)) transFontFailed = true;
          }
        }
      }
    }
    var usedTemplate = false;
    for (var rt = 0; rt < structure.rows.length; rt += 1) {
      if (structure.rows[rt].templatedMain || structure.rows[rt].templatedTrans) { usedTemplate = true; break; }
    }
    if (usedTemplate) {
      logTrace(ui, "字体：使用字体模板层（复制建层，跳过 setFont）");
    } else if (!fontPostScript) {
      warnings.push("未找到字体模板层：本次使用 AE 默认字体。请点面板「生成字体模板层」，" +
        "在 AE 里分别改好主字幕/翻译/和声的字体，再重新生成。");
    }
    var installHint = " —— AE 2023 脚本字体 API 对「仅为当前用户安装」的字体（AppData 下）不生效；" +
      "在该合成里用该字体现打一行字（一次即可），插件会自动检测并复用它（还会保留隐藏模板）；" +
      "或右键字体文件「为所有用户安装」并重启 AE。";
    if (fontFailed) {
      warnings.push("主字幕字体不可用：" + fontPostScript + "（已回退默认字体；AE 读回：" +
        (lastFontReadback || "无") + "）" + installHint);
      logTrace(ui, "字体应用失败：请求 " + fontPostScript + "，AE 读回 " + (lastFontReadback || "空") +
        "；已尝试候选名 " + mainCandidates.join(" / "));
    }
    if (transFontFailed) {
      warnings.push("翻译字体不可用：" + transFontPostScript + "（已回退默认字体；AE 读回：" +
        (lastFontReadback || "无") + "）" + installHint);
      logTrace(ui, "翻译字体应用失败：请求 " + transFontPostScript + "，AE 读回 " +
        (lastFontReadback || "空") + "；已尝试候选名 " + transCandidates.join(" / "));
    }
    logTrace(ui, "样式完成：" + (fontPostScript || "AE 默认字体") +
      (transFontPostScript && transFontPostScript !== fontPostScript ? " / 翻译：" + transFontPostScript : "") +
      " / " + ui.fontSize + "px / " + structure.rows.length + " 行，用时 " + (nowMs() - t0) + "ms");
  }
  /**
   * 测量：高度只依赖字号/角色（点文字不换行），每种角色量一次；宽度/逐字宽度只量选中行。
   * 之前整首 69 行每行 setValue 一次在真机很慢（实测生成一句 16s 的大头）。
   */
  /* 逐字量宽缓存（实验 charWidthCache） */
  var CHAR_WIDTH_CACHE_VERSION = 2;
  var CHAR_WIDTH_CACHE_MAX = 4000;
  function charWidthCachePath(ui) {
    if (!ui || !ui.dataDir) return null;
    return ui.dataDir + "/amll-cache/char-widths.json";
  }
  function newCharWidthCache() {
    return { version: CHAR_WIDTH_CACHE_VERSION, lines: {}, trans: {} };
  }
  function loadCharWidthCache(ui) {
    var p = charWidthCachePath(ui);
    if (!p) return null;
    try {
      if (!(new File(p)).exists) return newCharWidthCache();
      var data = readJson(p);
      if (!data || data.version !== CHAR_WIDTH_CACHE_VERSION) return newCharWidthCache();
      if (!data.lines) data.lines = {};
      if (!data.trans) data.trans = {};
      return data;
    } catch (e) {
      return newCharWidthCache();
    }
  }
  function saveCharWidthCache(ui, cache) {
    var p = charWidthCachePath(ui);
    if (!p || !cache) return;
    try {
      ensureFolderPath(ui.dataDir + "/amll-cache");
      writeTextFile(p, jsonStringify({
        version: CHAR_WIDTH_CACHE_VERSION,
        lines: cache.lines,
        trans: cache.trans
      }));
    } catch (e) { }
  }
  function charWidthCacheKey(role, fontSig, size, tracking, text) {
    return role + "|" + (fontSig || "") + "|" + (Math.round(size * 10) / 10) + "|" + tracking + "|" + ("" + (text || ""));
  }
  function charWidthCacheCount(cache) {
    var n = 0;
    var k;
    for (k in cache.lines) if (cache.lines.hasOwnProperty(k)) n += 1;
    for (k in cache.trans) if (cache.trans.hasOwnProperty(k)) n += 1;
    return n;
  }
  function measureRows(comp, song, cfg, ui, selected, warnings) {
    var heights = [];
    var widths = [];
    var transWidths = [];
    var transHeights = [];
    var i, c;
    // 自动换行：未勾选行的槽高也要按折行后的视觉行计算 → 必须量全部行的整行宽度；
    var wrapAllWidths = (cfg.autoWrapEnabled !== false);
    var fontPostScript = resolveFontPostScript(ui);
    var transFontPostScript = resolveTransFontPostScript(ui) || fontPostScript;
    var harmScale = cfg.harmonyScale || 1;
    var transScale = cfg.translationScale || 0.42;
    var tMeasure = nowMs();
    function measureDoc(tdP, tmp, text, size, ps) {
      var doc = tdP.value;
      doc.fontSize = size;
      doc.text = text;
      tdP.setValue(doc);
      if (ps) {
        try { doc = tdP.value; doc.font = ps; tdP.setValue(doc); } catch (eF) { }
      }
      return tmp.sourceRectAtTime(0, false);
    }
    tickPhase(ui, "创建临时测量层");
    var tmplLead = findStyleTemplate(comp, STYLE_ROLE_MAIN);
    var tmplHarmony = findStyleTemplate(comp, STYLE_ROLE_HARMONY) || tmplLead;
    var tmplTrans = findStyleTemplate(comp, STYLE_ROLE_TRANS) || tmplLead;
    function measureLayer(template, size) {
      return template
        ? addTextLayerFromTemplate(comp, template, "M", size, [1, 1, 1], PREFIX + "measure")
        : addTextLayer(comp, "M", size, [1, 1, 1], PREFIX + "measure");
    }
    var tmpLead = measureLayer(tmplLead, ui.fontSize);
    var tmpHarmony = tmplHarmony === tmplLead ? tmpLead : measureLayer(tmplHarmony, ui.fontSize * harmScale);
    var tmpTrans = (tmplTrans === tmplLead) ? tmpLead : ((tmplTrans === tmplHarmony) ? tmpHarmony : measureLayer(tmplTrans, ui.fontSize * transScale));
    // 测量字距：也要带 tracking，否则排版宽/逐字宽和实际文字层不一致
    applyTracking(tmpLead, trackingOf(cfg, "main"));
    if (tmpHarmony !== tmpLead) applyTracking(tmpHarmony, trackingOf(cfg, "harmony"));
    if (tmpTrans !== tmpHarmony && tmpTrans !== tmpLead) applyTracking(tmpTrans, trackingOf(cfg, "trans"));
    try {
      var tdLead = textDocProp(tmpLead);
      var leadPs = tmplLead ? "" : fontPostScript;
      var harmPs = tmplHarmony ? "" : fontPostScript;
      var transPs = tmplTrans ? "" : transFontPostScript;
      var harmTmp = tmpHarmony === tmpLead ? tmpLead : tmpHarmony;
      var harmTd = textDocProp(harmTmp);
      var transTmp = tmpTrans;
      var transTd = textDocProp(transTmp);
      var leadH = measureDoc(tdLead, tmpLead, "M", ui.fontSize, leadPs).height;
      var harmH = measureDoc(harmTd, harmTmp, "M", ui.fontSize * harmScale, harmPs).height;
      var transH = measureDoc(transTd, transTmp, "M", ui.fontSize * transScale, transPs).height;
      // 实验 charWidthCache：逐字量宽缓存（字体+字号+字距+文本 相同 → 直接复用上次结果）
      var wcache = (ui.charWidthCache === true) ? loadCharWidthCache(ui) : null;
      var cacheHits = 0;
      var cacheMisses = 0;
      var inkWCache = {};
      var inkWMeasures = 0;
      var cacheChanged = false;
      var leadFontSig = tmplLead ? textFontOf(tmplLead) : (fontPostScript || "");
      var harmFontSig = tmplHarmony ? textFontOf(tmplHarmony) : (fontPostScript || "");
      var transFontSig = tmplTrans ? textFontOf(tmplTrans) : (transFontPostScript || "");
      var leadTrk = trackingOf(cfg, "main");
      var harmTrk = trackingOf(cfg, "harmony");
      var transTrk = trackingOf(cfg, "trans");
      var transSize = ui.fontSize * transScale;
      for (i = 0; i < song.lines.length; i += 1) {
        var line = song.lines[i];
        heights.push(line.role === "harmony" ? harmH : leadH);
        transHeights.push((cfg.translationEnabled && line.translation) ? transH : 0);
        widths.push(0);
        transWidths.push(0);
      }
      for (i = 0; i < song.lines.length; i += 1) {
        var isSelected = selected[i] === true;
        if (!isSelected && !wrapAllWidths) continue;
        var selLine = song.lines[i];
        var isHarm = selLine.role === "harmony";
        var size = ui.fontSize * (isHarm ? harmScale : 1);
        var lineRole = isHarm ? "harmony" : "main";
        var lineKey = charWidthCacheKey(lineRole,
          isHarm ? harmFontSig : leadFontSig, size, isHarm ? harmTrk : leadTrk, selLine.text || "");
        var trKey = (selLine.translation && cfg.translationEnabled)
          ? charWidthCacheKey("trans", transFontSig, transSize, transTrk, selLine.translation)
          : null;
        var needTrans = !!(isSelected && cfg.translationEnabled && selLine.translation);
        var hit = wcache ? wcache.lines[lineKey] : null;
        if (hit && hit.w !== undefined && (!needTrans || hit.tw !== undefined)) {
          tickPhase(ui, "测量文字 " + (i + 1) + "/" + song.lines.length + " 句（缓存命中）");
          widths[i] = hit.w;
          if (needTrans) {
            transWidths[i] = (hit.tw !== undefined) ? hit.tw : 0;
          }
          if (isSelected && ui.measureCharWidths !== false && selLine.chars && hit.cw &&
            hit.cw.length === selLine.chars.length) {
            for (c = 0; c < selLine.chars.length; c += 1) {
              if (hit.cw[c] > 0.01) selLine.chars[c].weight = hit.cw[c];
            }
          }
          if (isSelected && selLine.chars && hit.inkR && hit.inkW &&
            hit.inkR.length === selLine.chars.length && hit.inkW.length === selLine.chars.length) {
            for (c = 0; c < selLine.chars.length; c += 1) {
              if (typeof hit.inkR[c] === "number") selLine.chars[c].inkR = hit.inkR[c];
              if (typeof hit.inkW[c] === "number") selLine.chars[c].inkW = hit.inkW[c];
            }
          }
          cacheHits += 1;
          continue;
        }
        tickPhase(ui, "测量文字 " + (i + 1) + "/" + song.lines.length + " 句");
        var r = isHarm
          ? measureDoc(harmTd, harmTmp, selLine.text || "M", size, harmPs)
          : measureDoc(tdLead, tmpLead, selLine.text || "M", size, leadPs);
        widths[i] = r.width;
        if (needTrans) {
          var tr = measureDoc(transTd, transTmp, selLine.translation, transSize, transPs);
          transWidths[i] = tr.width;
        }
        var cwArr = null;
        var inkRArr = null;
        var inkWArr = null;
        if (isSelected && ui.measureCharWidths !== false && selLine.chars && selLine.chars.length > 0) {
          var prefix = "";
          var prevWidth = 0;
          cwArr = [];
          for (c = 0; c < selLine.chars.length; c += 1) {
            prefix += selLine.chars[c].ch;
            var cr = isHarm
              ? measureDoc(harmTd, harmTmp, prefix, size, harmPs)
              : measureDoc(tdLead, tmpLead, prefix, size, leadPs);
            var w = cr.width - prevWidth;
            cwArr.push(w > 0.01 ? w : 0);
            if (w > 0.01) selLine.chars[c].weight = w;
            selLine.chars[c].inkR = cr.left + cr.width;   // 前缀墨迹右缘（扫光蒙版坐标用）
            var chSig = (isHarm ? "h" : "l") + "|" + (Math.round(size * 10) / 10) + "|" + selLine.chars[c].ch;
            var inkW = inkWCache[chSig];
            if (inkW === undefined) {
              var crOne = isHarm
                ? measureDoc(harmTd, harmTmp, selLine.chars[c].ch, size, harmPs)
                : measureDoc(tdLead, tmpLead, selLine.chars[c].ch, size, leadPs);
              inkW = crOne.width > 0.01 ? crOne.width : 0;
              inkWCache[chSig] = inkW;
              inkWMeasures += 1;
            }
            selLine.chars[c].inkW = inkW;
            if (!inkRArr) { inkRArr = []; inkWArr = []; }
            inkRArr.push(selLine.chars[c].inkR);
            inkWArr.push(selLine.chars[c].inkW);
            prevWidth = cr.width;
            if (c % 8 === 0) {
              logTrace(ui, "  逐字量宽：第 " + (i + 1) + " 句 " + (c + 1) + "/" + selLine.chars.length + " 字");
            }
          }
        }
        cacheMisses += 1;
        if (wcache && charWidthCacheCount(wcache) < CHAR_WIDTH_CACHE_MAX) {
          var cacheEntry = { w: r.width, cw: cwArr, tw: needTrans ? transWidths[i] : undefined };
          if (inkRArr) {
            cacheEntry.inkR = inkRArr;
            cacheEntry.inkW = inkWArr;
          }
          wcache.lines[lineKey] = cacheEntry;
          if (trKey) wcache.trans[trKey] = transWidths[i];
          cacheChanged = true;
        }
      }
      if (wcache && cacheChanged) saveCharWidthCache(ui, wcache);
      if (wcache) {
        logTrace(ui, "逐字量宽缓存（实验）：命中 " + cacheHits + " 句 / 未命中 " + cacheMisses + " 句（文件 " +
          charWidthCachePath(ui) + "，共 " + charWidthCacheCount(wcache) + " 条）");
      }
    } catch (eMeasure) {
      warnings.push("测量失败（用估算值）：" + eMeasure.message);
      logTrace(ui, "测量失败：" + eMeasure.message);
    } finally {
      try { if (tmpTrans !== tmpHarmony && tmpTrans !== tmpLead) tmpTrans.remove(); } catch (eRmT) { }
      try { if (tmpHarmony !== tmpLead) tmpHarmony.remove(); } catch (eRmH) { }
      try { tmpLead.remove(); } catch (eRm) { }
    }
    logTrace(ui, "测量完成：" + song.lines.length + " 句，行高 主" + round1(leadH) + "/和声" + round1(harmH) + "/翻译" + round1(transH) +
      "px · 整行宽度 " + (wrapAllWidths ? "全部行（自动换行）" : "仅勾选行") + " · 逐字量宽 " +
      (ui.measureCharWidths !== false ? "开" : "关") + " · 单字墨迹宽测 " + inkWMeasures + " 个，用时 " + (nowMs() - tMeasure) + "ms");
    return { textHeights: heights, transHeights: transHeights, widths: widths, transWidths: transWidths };
  }
  /* 2.5 自动换行（按合成宽度折行） */
  /** 折行配置归一化（缺字段用 core preset 默认值兜底） */
  function wrapCfgOf(cfg) {
    var enabled = (cfg && cfg.autoWrapEnabled === false) ? false : true;
    var maxLines = (cfg && cfg.wrapMaxLines !== undefined && cfg.wrapMaxLines !== null)
      ? Math.round(cfg.wrapMaxLines) : 3;
    if (maxLines < 0) maxLines = 0;      // 0 = 不限
    var gapEm = (cfg && cfg.wrapLineGapEm !== undefined && cfg.wrapLineGapEm !== null)
      ? Number(cfg.wrapLineGapEm) : 0.15;
    if (isNaN(gapEm)) gapEm = 0.15;
    if (gapEm < -9999) gapEm = -9999;
    var pct = (cfg && cfg.wrapWidthPct !== undefined && cfg.wrapWidthPct !== null)
      ? Number(cfg.wrapWidthPct) : 100;
    if (!(pct > 0) || isNaN(pct)) pct = 100;
    if (pct < 1) pct = 1;
    if (pct > 1000) pct = 1000;
    return { enabled: enabled, maxLines: maxLines, lineGapEm: gapEm, widthPct: pct };
  }
  /** 折行之间的额外行距（em，主字号）；lineHeightFor 每行都会调，保持轻量 */
  function wrapLineGapEm(cfg) {
    var g = cfg ? cfg.wrapLineGapEm : undefined;
    if (g === undefined || g === null || isNaN(g)) return 0.15;
    g = Number(g);
    if (g < -9999) g = -9999;
    return g;
  }
  /** 折行可用宽度：合成宽 × 宽度百分比 − 左右边距（边距口径与 autoAlignMargin/alignMarginPx 一致） */
  function wrapAvailWidth(comp, cfg) {
    var wc = wrapCfgOf(cfg);
    var marginCfg = cfg ? cfg.alignMarginPx : 0;
    var margin = (marginCfg === undefined || marginCfg === null || marginCfg <= 0)
      ? autoAlignMargin(comp) : marginCfg;
    var avail = (comp.width || 1920) * wc.widthPct / 100 - margin * 2;
    if (!(avail > 40)) avail = (comp.width || 1920) / 2;
    return avail;
  }
  function wrapIsSpaceChar(ch) {
    if (!ch) return false;
    return ch === " " || ch === "\u3000" || ch === "\t" || ch === "\u00A0";
  }
  /** 避头标点：不允许出现在行首（换行时把它带到上一行末尾） */
  function wrapIsAvoidHeadChar(ch) {
    if (!ch) return false;
    return "、。，．！？；：）〕］｝」』】》〉〙〗…‥ー～,.!?;:)]}»\"'".indexOf(ch) >= 0;
  }
  /** 英文/数字单词字符（英文尽量整词换行；超长单词仍按字符强拆） */
  function wrapIsWordChar(ch) {
    if (!ch) return false;
    if (ch === "'" || ch === "’" || ch === "-") return true;
    var code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) return true;
    if (code >= 65 && code <= 90) return true;
    if (code >= 97 && code <= 122) return true;
    if (code >= 0x00C0 && code <= 0x024F && code !== 0x00D7 && code !== 0x00F7) return true;
    return false;
  }
  /**
   * 取一行的逐字权重（px）：勾选行用实测逐字宽（按整行实测宽缩放，消除 tracking/误差）；
   * 未勾选行用 core 估算权重按实测行宽缩放（= 均分字宽估算），并写回 chars.weight，
   * 保证拆分后的视觉行宽度/注音/高光前缀宽都按同一套权重算。
   */
  function wrapCharWeights(line, lineWidth) {
    var chars = line.chars || [];
    var weights = [];
    var sum = 0;
    var c;
    for (c = 0; c < chars.length; c += 1) {
      var w = chars[c].weight || 0;
      if (!(w > 0)) w = 0;
      weights.push(w);
      sum += w;
    }
    var lineW = (lineWidth > 0.01) ? lineWidth : 0;
    if (sum <= 0.01) {
      var uniform = (lineW > 0.01) ? lineW / chars.length : 1;
      for (c = 0; c < chars.length; c += 1) weights[c] = uniform;
    } else if (lineW > 0.01 && Math.abs(sum - lineW) > 0.5) {
      var scale = lineW / sum;
      for (c = 0; c < chars.length; c += 1) weights[c] = weights[c] * scale;
    }
    for (c = 0; c < chars.length; c += 1) {
      if (weights[c] > 0.01) chars[c].weight = weights[c];
    }
    return weights;
  }
  /** 折行优先断点：字幕文件 span 的词首（首选）+ 空格之后的第一个非空格（等价词首）+ 行尾 */
  function wrapBreakCandidates(line, chars) {
    var n = chars.length;
    var out = [];
    var i;
    var wordSpans = null;
    try { wordSpans = AmllCore.computeWordCharSpans ? AmllCore.computeWordCharSpans(line) : null; } catch (eWS) { wordSpans = null; }
    if (wordSpans) {
      for (i = 0; i < wordSpans.length; i += 1) {
        var ws = wordSpans[i];
        if (!ws || ws.start === undefined || ws.start < 0 || !(ws.count > 0)) continue;
        out.push(ws.start);
      }
    }
    for (i = 0; i < n; i += 1) {
      if (!wrapIsSpaceChar(chars[i].ch)) continue;
      var e = i + 1;
      while (e < n && wrapIsSpaceChar(chars[e].ch)) e += 1;
      if (e < n) out.push(e);     // 空格之后的第一个非空格 = 下一个词首
      i = e - 1;
    }
    out.push(n);
    out.sort(function (a, b) { return a < b ? -1 : (a > b ? 1 : 0); });
    var uniq = [];
    for (i = 0; i < out.length; i += 1) {
      if (uniq.length === 0 || out[i] !== uniq[uniq.length - 1]) uniq.push(out[i]);
    }
    return uniq;
  }
  /** 词首标记：字幕 words 切出来的词首（供折行断点分类用） */
  function wrapSpanStartFlags(line, n) {
    var flags = [];
    var i;
    for (i = 0; i < n; i += 1) flags.push(false);
    var wordSpans = null;
    try { wordSpans = AmllCore.computeWordCharSpans ? AmllCore.computeWordCharSpans(line) : null; } catch (eWS) { wordSpans = null; }
    if (wordSpans) {
      for (i = 0; i < wordSpans.length; i += 1) {
        var ws = wordSpans[i];
        if (!ws || ws.start === undefined) continue;
        if (ws.start > 0 && ws.start < n) flags[ws.start] = true;
      }
    }
    return flags;
  }
  /**
   * 折行断点类型（数字越小越优先）：
   *   1 = 空格之后（字幕里本来就有的空格，最优先）；
   *   2 = words 词首 / 英文词首（词边界，不拆词）；
   *   3 = 按字硬拆（单个词比可用宽还长时的兜底）；
   *   4 = 避头标点落行首（只保留可行性，尽量不用）。
   */
  function wrapBreakKind(chars, pos, spanStarts) {
    var ch = chars[pos].ch;
    if (wrapIsAvoidHeadChar(ch)) return 4;
    if (wrapIsSpaceChar(chars[pos - 1].ch)) return 1;
    if (spanStarts[pos]) return 2;
    if (wrapIsWordChar(ch) && !wrapIsWordChar(chars[pos - 1].ch)) return 2;
    return 3;
  }
  /** 断点惩罚：空格断点零代价（首选）；词边界、硬拆、避头标点逐个加价 */
  function wrapBreakPenalty(kind) {
    if (kind === 1) return 0;
    if (kind === 2) return 0.35;
    if (kind === 3) return 1.5;
    return 6;
  }
  /**
   * 贪心折行（旧算法，仅在 DP 无可行解时兜底）：
   * 优先在字幕文件的词/空格断点折，只有单个词超宽才按字硬拆。
   */
  function wrapBreakRangesGreedy(line, chars, weights, avail, maxLines) {
    var n = chars.length;
    var prefix = [0];
    var i;
    for (i = 0; i < n; i += 1) prefix.push(prefix[i] + weights[i]);
    var candidates = wrapBreakCandidates(line, chars);
    var ranges = [];
    var start = 0;
    var guard = 0;
    function trimStart(s) {
      while (s < n && wrapIsSpaceChar(chars[s].ch)) s += 1;
      return s;
    }
    function trimEnd(s, e) {
      while (e > s && wrapIsSpaceChar(chars[e - 1].ch)) e -= 1;
      return e;
    }
    while (start < n && guard < 128) {
      guard += 1;
      start = trimStart(start);
      if (start >= n) break;
      if (maxLines > 0 && ranges.length >= maxLines - 1) {
        var restEnd = trimEnd(start, n);
        if (restEnd > start) ranges.push({ start: start, end: restEnd });
        break;
      }
      var end = start;
      while (end < n && (prefix[end + 1] - prefix[start]) <= avail + 0.5) end += 1;
      if (end >= n) {
        var fullEnd = trimEnd(start, n);
        if (fullEnd > start) ranges.push({ start: start, end: fullEnd });
        break;
      }
      // 1) 词/空格断点优先：取能放下的最靠后的断点
      var b = -1;
      for (i = candidates.length - 1; i >= 0; i -= 1) {
        var cand = candidates[i];
        if (cand <= start) continue;
        if (cand > end) continue;
        if ((prefix[cand] - prefix[start]) <= avail + 0.5) { b = cand; break; }
      }
      // 避头标点不落行首：断点落在标点上时退到上一个候选
      if (b > start && b < n && wrapIsAvoidHeadChar(chars[b].ch)) {
        var prevCand = -1;
        for (i = candidates.length - 1; i >= 0; i -= 1) {
          var c2 = candidates[i];
          if (c2 <= start) continue;
          if (c2 < b) { prevCand = c2; break; }
        }
        if (prevCand > start) b = prevCand;
      }
      // 2) 兜底：没有词边界可断（单个词超宽）→ 按字硬拆
      if (b < 0) {
        b = end;
        var g2 = 0;
        while (b < n && wrapIsAvoidHeadChar(chars[b].ch) && g2 < 6) { b += 1; g2 += 1; }
        if (b < n && b > start) {
          if (wrapIsWordChar(chars[b].ch) && wrapIsWordChar(chars[b - 1].ch)) {
            var ws = b;
            while (ws > start + 1 && wrapIsWordChar(chars[ws - 1].ch)) ws -= 1;
            if (ws > start) b = ws;
          }
        }
        if (b <= start) b = start + 1;
        var g3 = 0;
        while (b < n && wrapIsSpaceChar(chars[b].ch) && g3 < 6) { b += 1; g3 += 1; }
      }
      if (b <= start) b = start + 1;
      var rowEnd = trimEnd(start, b);
      if (rowEnd <= start) rowEnd = Math.min(n, start + 1);
      ranges.push({ start: start, end: rowEnd });
      start = b;
    }
    if (ranges.length === 0) {
      var s0 = trimStart(0);
      var e0 = trimEnd(s0, n);
      if (e0 > s0) ranges.push({ start: s0, end: e0 });
    }
    return ranges;
  }
  /**
   * 均衡折行：
   * - 首选手册 words / 空格断点：优先取「不拆词、每行都放得下」的最少行数；
   * - 上限内做不到时不硬拆词：用满 maxLines 行，最后一行允许超宽；
   * - 在所有候选断点（每个非空格字符前）里选一组，使
   *     Σ((行宽 − 目标宽) / 可用宽)² + Σ断点惩罚
   *   最小：目标宽 = 整行可视宽 / 行数 → 各行长度尽量接近、优先折在中间；
   * - 断点惩罚：空格后 = 0（最优先），无空格的词边界 0.35，按字硬拆 1.5，避头标点 6；
   * - 被 maxLines 截断时目标宽改为可用宽（前几行尽量填满，末行超宽偏差饱和）；
   * - 避头标点可挂在上一行行尾：判断是否超宽时只算去掉行尾避头标点后的核心宽度。
   * 行首/行尾空格一律丢掉（保证首字符对齐），首尾字符都不带空白。
   * 返回 [{start, end}]（chars 下标区间，左闭右开）。
   */
  function wrapBreakRanges(line, chars, weights, avail, maxLines) {
    var n = chars.length;
    var prefix = [0];
    var i, j, k;
    for (i = 0; i < n; i += 1) prefix.push(prefix[i] + weights[i]);
    function trimStart(s) {
      while (s < n && wrapIsSpaceChar(chars[s].ch)) s += 1;
      return s;
    }
    function trimEnd(s, e) {
      while (e > s && wrapIsSpaceChar(chars[e - 1].ch)) e -= 1;
      return e;
    }
    var s0 = trimStart(0);
    var fullEnd = trimEnd(s0, n);
    if (fullEnd <= s0) return [];
    // 候选「下一行行首」：每个非空格字符 + 行尾哨兵；空格不能作为行首
    var places = [s0];
    var kinds = [0];
    var spanStarts = wrapSpanStartFlags(line, n);
    for (i = s0 + 1; i < n; i += 1) {
      if (wrapIsSpaceChar(chars[i].ch)) continue;
      places.push(i);
      kinds.push(wrapBreakKind(chars, i, spanStarts));
    }
    places.push(n);
    kinds.push(0);
    var q = places.length;
    var last = q - 1;
    // ends[b] = 行尾（去掉下一行行首前被丢弃的空格；末行取全文尾）
    var ends = [];
    for (j = 0; j < last; j += 1) ends.push(trimEnd(places[0], places[j]));
    ends.push(fullEnd);
    // coreEnds[b]：行尾末字若是避头标点，允许它挂在上一行行尾略微超宽
    // （宽度是否超只按去掉末尾这串避头标点后的核心内容判断）
    var coreEnds = [];
    for (j = 0; j < q; j += 1) {
      var ce = ends[j];
      if (j < last) {
        while (ce > places[0] && wrapIsAvoidHeadChar(chars[ce - 1].ch)) ce -= 1;
      }
      coreEnds.push(ce);
    }
    function lineWidth(a, b) {
      return prefix[ends[b]] - prefix[places[a]];
    }
    function coreWidth(a, b) {
      return prefix[coreEnds[b]] - prefix[places[a]];
    }
    var eps = 0.5;
    // maxReach[a] = 不超宽时最远能到的下一行首下标（含避头标点悬挂的宽松判断）
    var maxReach = [];
    var jj = 1;
    for (i = 0; i < q; i += 1) {
      if (jj < i + 1) jj = i + 1;
      while (jj < q && coreWidth(i, jj) <= avail + eps) jj += 1;
      maxReach[i] = jj - 1;
    }
    // 最少行数（所有候选断点都允许、每行都必须不超宽）
    var INF = 1e9;
    var minCnt = [];
    for (i = 0; i < q; i += 1) minCnt.push(INF);
    minCnt[0] = 0;
    for (i = 0; i < last; i += 1) {
      if (minCnt[i] >= INF) continue;
      var reach = maxReach[i];
      for (j = i + 1; j <= reach; j += 1) {
        if (minCnt[i] + 1 < minCnt[j]) minCnt[j] = minCnt[i] + 1;
      }
    }
    var minFit = minCnt[last];
    if (minFit >= INF) return wrapBreakRangesGreedy(line, chars, weights, avail, maxLines);
    // 不拆词的最少行数（只用空格后 / 词边界作断点）：多一行也要先避免把词拆开
    var minClean = [];
    for (i = 0; i < q; i += 1) minClean.push(INF);
    minClean[0] = 0;
    for (i = 0; i < last; i += 1) {
      if (minClean[i] >= INF) continue;
      var cleanReach = maxReach[i];
      for (j = i + 1; j <= cleanReach; j += 1) {
        if (j < last && kinds[j] > 2) continue;
        if (minClean[i] + 1 < minClean[j]) minClean[j] = minClean[i] + 1;
      }
    }
    var cleanFit = minClean[last];
    var lineCount;
    var overflowLast = false;
    if (cleanFit < INF && (maxLines === 0 || cleanFit <= maxLines)) {
      lineCount = cleanFit;                       // 首选：不拆词（空格/词边界）且行数不多余
    } else if (maxLines > 0 && (minFit > maxLines || cleanFit < INF)) {
      // 行数上限内无法「不拆词且每行都放得下」：用满 maxLines、允许末行超宽，
      // 也不为了硬塞进宽度而把词从中间拆开（与旧贪心截断时不一致时也保持不拆词）
      lineCount = maxLines;
      overflowLast = true;
    } else {
      lineCount = minFit;
    }
    if (lineCount <= 1) return [{ start: s0, end: fullEnd }];
    var total = prefix[fullEnd] - prefix[s0];
    // 正常（不超行数）时目标是 total / 行数；被 maxLines 强制截断时最后一行必然超宽、
    // 不可能真正均衡：改成以可用宽为目标，前几行尽量填满，末行的超宽偏差饱和为同一个常数
    var target = overflowLast ? avail : total / lineCount;
    function balanceCost(w) {
      var dev = (w - target) / avail;
      if (overflowLast && dev > 1) dev = 1;
      return dev * dev;
    }
    var dp = [];
    var parent = [];
    for (k = 0; k <= lineCount; k += 1) {
      var rowCost = [];
      var rowParent = [];
      for (j = 0; j < q; j += 1) {
        rowCost.push(INF);
        rowParent.push(-1);
      }
      dp.push(rowCost);
      parent.push(rowParent);
    }
    dp[0][0] = 0;
    for (k = 1; k <= lineCount; k += 1) {
      if (k === lineCount && overflowLast) {
        // 行数被 maxLines 截断：最后一行收下剩余内容，允许超宽
        for (i = 0; i < last; i += 1) {
          if (dp[k - 1][i] >= INF) continue;
          var restW = prefix[fullEnd] - prefix[places[i]];
          var restCost = dp[k - 1][i] + balanceCost(restW);
          if (restCost < dp[k][last]) {
            dp[k][last] = restCost;
            parent[k][last] = i;
          }
        }
        continue;
      }
      for (i = 0; i < last; i += 1) {
        var base = dp[k - 1][i];
        if (base >= INF) continue;
        var lim = maxReach[i];
        if (lim > last) lim = last;
        for (j = i + 1; j <= lim; j += 1) {
          var cost = base + balanceCost(lineWidth(i, j)) + (j < last ? wrapBreakPenalty(kinds[j]) : 0);
          if (cost < dp[k][j]) {
            dp[k][j] = cost;
            parent[k][j] = i;
          }
        }
      }
    }
    if (dp[lineCount][last] >= INF) return wrapBreakRangesGreedy(line, chars, weights, avail, maxLines);
    var cuts = [last];
    var cur = last;
    for (k = lineCount; k >= 1; k -= 1) {
      cur = parent[k][cur];
      if (cur < 0) return wrapBreakRangesGreedy(line, chars, weights, avail, maxLines);
      cuts.push(cur);
    }
    cuts.reverse();
    var ranges = [];
    for (k = 0; k < lineCount; k += 1) {
      var a = places[cuts[k]];
      var b = ends[cuts[k + 1]];
      if (b > a) ranges.push({ start: a, end: b });
    }
    if (ranges.length === 0) return wrapBreakRangesGreedy(line, chars, weights, avail, maxLines);
    return ranges;
  }
  /**
   * 计算折行计划（纯计算，不碰 AE）：
   * 只处理 role="lead" 且超宽的行；wrapInfo[原行下标] = {count, lines:[{text,charStart,charCount,width}]}。
   */
  function computeWrapPlan(song, measure, comp, cfg, ui) {
    var wc = wrapCfgOf(cfg);
    var plan = {
      enabled: wc.enabled, maxLines: wc.maxLines, lineGapEm: wc.lineGapEm, widthPct: wc.widthPct,
      availWidth: wrapAvailWidth(comp, cfg), info: null, splitCount: 0, extraLines: 0
    };
    if (!wc.enabled) return plan;
    var info = {};
    var widths = (measure && measure.widths) ? measure.widths : [];
    var i, c;
    for (i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      if (!line || line.role !== "lead") continue;
      var chars = line.chars || [];
      if (chars.length < 2) continue;
      var lineW = (widths[i] !== undefined) ? widths[i] : 0;
      var weights = wrapCharWeights(line, lineW);
      var total = 0;
      for (c = 0; c < weights.length; c += 1) total += weights[c];
      if (!(total > plan.availWidth + 0.5)) continue;
      var ranges = wrapBreakRanges(line, chars, weights, plan.availWidth, wc.maxLines);
      if (ranges.length < 2) continue;
      var vlines = [];
      for (var k = 0; k < ranges.length; k += 1) {
        var r = ranges[k];
        var text = "";
        var wsum = 0;
        var cc;
        for (cc = r.start; cc < r.end; cc += 1) {
          text += chars[cc].ch;
          wsum += weights[cc];
        }
        text = text.replace(/^\s+|\s+$/g, "");
        if (!text) continue;
        vlines.push({ text: text, charStart: r.start, charCount: r.end - r.start, width: wsum });
      }
      if (vlines.length < 2) continue;
      info[i] = { count: vlines.length, lines: vlines };
      plan.splitCount += 1;
      plan.extraLines += vlines.length - 1;
    }
    if (plan.splitCount > 0) plan.info = info;
    return plan;
  }
  /** 拆分后：新行下标 → 原行下标（core splitSongByWrap 会给每一行写 originIndex） */
  function mapOriginIndexes(song2) {
    var map = [];
    var i;
    for (i = 0; i < song2.lines.length; i += 1) {
      var line = song2.lines[i];
      if (line && line.originIndex !== undefined && line.originIndex !== null) map.push(line.originIndex);
      else map.push(i);
    }
    return map;
  }
  /** ui.selectedLines 是原行下标：按 originIndex 映射成拆分后的勾选集合 */
  function mapSelectionByOrigin(selected, originMap, lineCount) {
    var out = {};
    for (var i = 0; i < lineCount; i += 1) {
      var origin = originMap[i];
      if (origin !== undefined && origin !== null && selected[origin]) out[i] = true;
    }
    return out;
  }
  /** 给拆分后的行打「折行组」标记：lead 行 wrapTotal>1；wrap 行 wrapLast = 本组最后一个视觉行 */
  function markWrapLineFlags(song2) {
    var lines = song2.lines || [];
    var i;
    var childCount = {};
    var maxWrapIndex = {};
    for (i = 0; i < lines.length; i += 1) {
      var ln = lines[i];
      if (ln.role !== "wrap") continue;
      var li = ln.leadIndex;
      if (li === undefined || li === null || li < 0 || li >= lines.length) continue;
      childCount[li] = (childCount[li] || 0) + 1;
      var wi = (ln.wrapIndex === undefined || ln.wrapIndex === null) ? 0 : ln.wrapIndex;
      if (maxWrapIndex[li] === undefined || wi > maxWrapIndex[li]) maxWrapIndex[li] = wi;
    }
    for (i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (line.role === "wrap") {
        var lead = line.leadIndex;
        var n = ((lead !== undefined && lead !== null && childCount[lead]) ? childCount[lead] : 0) + 1;
        line.wrapTotal = n;
        var myWi = (line.wrapIndex === undefined || line.wrapIndex === null) ? 0 : line.wrapIndex;
        line.wrapLast = (myWi === maxWrapIndex[lead]) ? true : false;
      } else if (line.role === "lead" && childCount[i]) {
        line.wrapTotal = childCount[i] + 1;
      }
    }
  }
  /**
   * 折行后重建测量数据（不再碰 AE）：视觉行宽 = 该行 chars 权重之和（拆分时已切好）；
   * 翻译宽/高只留在最后一个视觉行（core 已把 translation 移到最后）。
   */
  function buildSplitMeasure(measure, wrapInfo, song2, originMap) {
    var out = { textHeights: [], transHeights: [], widths: [], transWidths: [] };
    var lines = song2.lines || [];
    var i, c;
    for (i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var origin = (originMap[i] === undefined || originMap[i] === null) ? i : originMap[i];
      var th = (measure.textHeights && measure.textHeights[origin] !== undefined)
        ? measure.textHeights[origin] : 0;
      out.textHeights.push(th);
      var tw = 0;
      var tht = 0;
      if (line.translation && measure.transWidths) {
        tw = measure.transWidths[origin] || 0;
        if (measure.transHeights) tht = measure.transHeights[origin] || 0;
      }
      out.transWidths.push(tw);
      out.transHeights.push(tht);
      var w = 0;
      var isSplitVisual = (line.role === "wrap") ||
        (line.role === "lead" && wrapInfo[origin] && wrapInfo[origin].count > 1);
      if (isSplitVisual) {
        var chars = line.chars || [];
        for (c = 0; c < chars.length; c += 1) w += (chars[c].weight || 0);
      }
      if (!(w > 0)) {
        if (line.role === "wrap" && wrapInfo[origin] && wrapInfo[origin].lines) {
          var wi = (line.wrapIndex === undefined || line.wrapIndex === null) ? 0 : line.wrapIndex;
          var sl = wrapInfo[origin].lines[wi];
          if (sl && sl.width > 0) w = sl.width;
        }
        if (!(w > 0)) w = (measure.widths && measure.widths[origin]) ? (measure.widths[origin] || 0) : 0;
      }
      out.widths.push(w);
    }
    return out;
  }
  /**
   * 自动换行总入口：算折行计划 → core.splitSongByWrap → 重建 selected/measure。
   * core 未提供 splitSongByWrap 时只保留折行计划（不拆分），旧行为不变。
   */
  function splitSongForWrap(comp, song, selected, measure, cfg, ui, warnings) {
    var plan = computeWrapPlan(song, measure, comp, cfg, ui);
    var out = {
      wrap: plan, song: song, selected: selected, measure: measure,
      originMap: null, wrapped: false, selectedCount: 0
    };
    var k;
    for (k in selected) if (selected.hasOwnProperty(k)) out.selectedCount += 1;
    if (!plan.enabled || plan.splitCount === 0 || !plan.info) return out;
    if (typeof AmllCore.splitSongByWrap !== "function") {
      warnings.push("自动换行：当前 core 没有 splitSongByWrap（需要 core 0.2.22+），本次不折行");
      logTrace(ui, "自动换行：core 缺少 splitSongByWrap → 本次不折行");
      return out;
    }
    var song2 = null;
    try {
      song2 = AmllCore.splitSongByWrap(song, plan.info, cfg);
    } catch (eSplit) {
      warnings.push("自动换行：拆分失败（" + eSplit.message + "），本次按单行");
      logTrace(ui, "自动换行：拆分失败：" + eSplit.message);
      return out;
    }
    if (!song2 || song2 === song) return out;
    var originMap = mapOriginIndexes(song2);
    var selected2 = mapSelectionByOrigin(selected, originMap, song2.lines.length);
    var measure2 = buildSplitMeasure(measure, plan.info, song2, originMap);
    markWrapLineFlags(song2);
    out.song = song2;
    out.selected = selected2;
    out.measure = measure2;
    out.originMap = originMap;
    out.wrapped = true;
    out.selectedCount = 0;
    for (k in selected2) if (selected2.hasOwnProperty(k)) out.selectedCount += 1;
    return out;
  }
  /* 3. 布局 + 关键帧 */
  /**
   * 行槽位高度（AMLL 1:1 模型）：
   * - 主句行 = 组上下 padding(lineGapEm 总量，上下各半) + 主字幕行框 + (翻译行框 + 间距)
   * - 和声行 = 组内 gap(harmonyGroupGapEm) + 和声行框
   * - 折行续行(role="wrap") = 注音前置留白 + 行框 + 折行间距；本组最后一行再承担组底部 padding(半行距)
   * 组的重心由 core `computeLayout` 居中到 alignPosition。
   */
  function lineHeightFor(line, cfg, ui) {
    if (line.role === "wrap") {
      var hw = rowPadTop(line, cfg, ui) + rubyHeightFor(line, cfg, ui) + ui.fontSize * cfg.fontLineHeight;
      if (line.wrapLast === true) hw += ui.fontSize * cfg.lineGapEm / 2;
      else hw += ui.fontSize * wrapLineGapEm(cfg);
      if (cfg.translationEnabled && line.translation) {
        hw += ui.fontSize * (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm) +
          ui.fontSize * cfg.translationScale *
          (cfg.translationLineHeight === undefined ? 1.5 : cfg.translationLineHeight);
      }
      return hw > 0.01 ? hw : 0.01;
    }
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    var h = size * cfg.fontLineHeight;
    h += rubyHeightFor(line, cfg, ui);
    if (line.role === "harmony") {
      h += ui.fontSize * (cfg.harmonyGroupGapEm === undefined ? 0.3 : cfg.harmonyGroupGapEm);
    } else {
      if (line.wrapTotal > 1) {
        // 组顶部 padding(半行距) + 与第一个折行续行之间的间距（底部 padding 由最后一条 wrap 行承担）
        h += ui.fontSize * cfg.lineGapEm / 2 + ui.fontSize * wrapLineGapEm(cfg);
      } else {
        h += ui.fontSize * cfg.lineGapEm;
      }
      if (cfg.translationEnabled && line.translation) {
        h += ui.fontSize * (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm) +
          ui.fontSize * cfg.translationScale *
          (cfg.translationLineHeight === undefined ? 1.5 : cfg.translationLineHeight);
      }
    }
    return h > 0.01 ? h : 0.01;
  }
  /**
   * 行的「文字行框」半高（不是实测墨迹半高）。
   * AMLL 的组居中模型按行框排版：主字幕写在行框中心，翻译从主字幕行框底开始，
   * 整组（主+翻译(+和声)）在槽位里垂直居中 → 锚点行有翻译时主字幕略高于 35%。
   */
  function rowBoxHalf(line, cfg, ui) {
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    return size * cfg.fontLineHeight / 2;
  }
  /** 该行是否有注音（TTML tts:ruby）；有注音时行槽在文字上方额外留出注音高度 */
  function hasRuby(line, cfg) {
    return !!(line && line.rubyWords && line.rubyWords.length > 0 && cfg.rubyEnabled !== false);
  }
  /** 注音额外高度（AMLL .rubyWord = 0.5em 字号 × 1em 行高；和声行按和声字号） */
  function rubyHeightFor(line, cfg, ui) {
    if (!hasRuby(line, cfg)) return 0;
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    var scale = cfg.rubyScale === undefined ? 0.5 : cfg.rubyScale;
    return size * scale;
  }
  /** 注音与基字之间的额外间距（px） */
  function rubyGapPx(cfg, ui) {
    return ui.fontSize * (cfg.rubyGapEm === undefined ? 0.05 : cfg.rubyGapEm);
  }
  /** 注音文字层的行框半高（px） */
  function rubyBoxHalf(line, cfg, ui) {
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    var scale = cfg.rubyScale === undefined ? 0.5 : cfg.rubyScale;
    return size * scale / 2;
  }
  /**
   * 折行续行带注音时的上内边距（px）。
   * 折行间距本来只有 wrapLineGapEm（默认 0.15em），而注音层在自身预留槽里还会向上探出正 rubyGapEm，
   * 主字墨迹又因行框半余量低于行框顶；直接叠放会让「上一行主字墨迹底 → 本行注音墨迹顶」比正常
   * 折行行距还小（真机截图里几乎贴上）。这里把这行整体下移：max(0, rubyGap) + (fontLineHeight - 1) × 字号 / 2。
   * 上一行的 wrapLineGap 尾部不变，因此注音与上一行之间的可见留白回到接近无 ruby 折行时的行间留白；
   * 只加在含 ruby 的 wrap 行顶部（该行高度、居中计算共用同一 rowPadTop），不改行内注音与基字间距。
   * rubyGapEm 允许 -0.2~0.4（负值让注音贴近基字）。负 gap 不抵扣顶部留白 → 不会再把续行
   * 注音挤回上一行；顶部留白始终 ≥ 半行框余量（非负）。
   */
  function rubyWrapLeadPad(line, cfg, ui) {
    if (!line || line.role !== "wrap" || !hasRuby(line, cfg)) return 0;
    var halfLeading = ui.fontSize * ((cfg.fontLineHeight || 1.2) - 1) / 2;
    if (!(halfLeading > 0)) halfLeading = 0;
    var positiveGap = rubyGapPx(cfg, ui);
    if (!(positiveGap > 0)) positiveGap = 0;
    return positiveGap + halfLeading;
  }
  /** 行在槽位里的上内边距：主句 = 半行距（组上下 padding 各半）；和声 = 组内 gap；折行续行 = ruby 前置留白（无注音为 0） */
  function rowPadTop(line, cfg, ui) {
    if (line.role === "wrap") return rubyWrapLeadPad(line, cfg, ui);
    if (line.role === "harmony") {
      return ui.fontSize * (cfg.harmonyGroupGapEm === undefined ? 0.3 : cfg.harmonyGroupGapEm);
    }
    return ui.fontSize * cfg.lineGapEm / 2;
  }
  /** 翻译文字的行框半高（字号比例 × 翻译行高倍数 1.5） */
  function transBoxHalf(cfg, ui) {
    return ui.fontSize * (cfg.translationScale || 0.5) *
      (cfg.translationLineHeight === undefined ? 1.5 : cfg.translationLineHeight) / 2;
  }
  /** 子行（翻译/和声）相对主字幕边框的对齐：center/left/right + 水平 offset */
  function subLineX(mode, leadCenter, leadWidth, subWidth, offsetPx) {
    var left = leadCenter - leadWidth / 2;
    var right = leadCenter + leadWidth / 2;
    if (mode === "left") return left + subWidth / 2 + offsetPx;
    if (mode === "right") return right - subWidth / 2 + offsetPx;
    return leadCenter + offsetPx;
  }
  /** 对唱行是否启用（TTML 识别到 isDuet） */
  function isDuetRow(row, cfg) {
    return !!(row && row.line && row.line.isDuet && cfg.duetEnabled !== false);
  }
  /** 对唱对齐方式（默认右对齐，AMLL 原版） */
  function duetAlignOf(cfg) {
    var m = cfg.duetAlignMode;
    return (m === "left" || m === "right") ? m : "center";
  }
  /** 子行对齐：对唱行且「子行跟随对唱」时用对唱对齐，否则用各自配置 */
  function subAlignFor(leadIsDuet, cfg, cfgMode, followCfgKey) {
    if (leadIsDuet && cfg.duetEnabled !== false && cfg[followCfgKey] !== false) return duetAlignOf(cfg);
    return cfgMode || "center";
  }
  /** 按对齐方式算某个宽度的行中心 x；mode = center/left/right */
  function alignXFor(mode, width, comp, cfg, ui, base, indentPx) {
    var marginCfg = cfg.alignMarginPx;
    var margin = (marginCfg === undefined || marginCfg === null || marginCfg <= 0) ? autoAlignMargin(comp) : marginCfg;
    var originX = base ? base.x : comp.width / 2;
    var ind = indentPx || 0;
    var x;
    if (mode === "left") x = base ? (originX + margin + width / 2 + ind) : (margin + width / 2 + ind);
    else if (mode === "right") x = base ? (originX - margin - width / 2 - ind) : (comp.width - margin - width / 2 - ind);
    else x = originX + ind;
    return x;
  }
  function xCenterFor(row, width, comp, cfg, ui, base) {
    var mode = cfg.alignMode || "center";
    var x;
    if (isDuetRow(row, cfg)) {
      x = alignXFor(duetAlignOf(cfg), width, comp, cfg, ui, base,
        (cfg.duetIndentEm === undefined ? 0 : cfg.duetIndentEm) * ui.fontSize);
    } else {
      x = alignXFor(mode, width, comp, cfg, ui, base, 0);
    }
    if (row.line.role === "harmony" && cfg.harmonyIndentEm) x += ui.fontSize * cfg.harmonyIndentEm;
    return x;
  }
  /**
   * 严格边缘吸附：锚点在墨迹边缘（pctX = ±100）时，Position.x 直接 = 目标边缘 − 块基准 x。
   * 因为「目标边缘 = drawX ± width/2」本身就是按对齐公式算出来的精确边框值（左边距/右边框），
   * 这样写出来的关键帧与 measure.widths、AE 实测墨迹宽、词间/行尾空格都无关 →
   * 右对齐的每一折行视觉行右缘严格贴右边框（用户「对唱右边没有严格对齐」的根因修法）。
   * 居中（pctX=0）或自定义锚点百分比时仍按「drawX − 块基准 + 锚点补偿」。
   */
  function edgeAlignedRelX(drawX, width, pctX, blockX, fallbackAnchorDx) {
    if (pctX >= 99.5) return (drawX + width / 2) - blockX;
    if (pctX <= -99.5) return (drawX - width / 2) - blockX;
    return (drawX - blockX) + fallbackAnchorDx;
  }
  /** 找当前选中的空图层（用于「按选中空图层锚点对齐」） */
  function findSelectedNullLayer(comp) {
    try {
      var sel = comp.selectedLayers;
      if (!sel) return null;
      for (var i = 0; i < sel.length; i += 1) {
        var layer = sel[i];
        if (!layer) continue;
        var isNull = false;
        try { isNull = layer.nullLayer === true; } catch (eN) { }
        if (!isNull && layer.name === "Null") isNull = true;   // mock / 兜底
        if (isNull) return layer;
      }
    } catch (eSel) { }
    return null;
  }
  /** 对齐基准：{x, y, name} 或 null（回退画面居中） */
  function resolveAlignBase(comp, cfg, ui, warnings) {
    if (!cfg || cfg.alignToNullLayer !== true) return null;
    var layer = findSelectedNullLayer(comp);
    if (!layer) {
      if (warnings) warnings.push("「对齐到选中空图层」已开，但没有选中空图层 → 回退画面居中");
      logTrace(ui, "对齐：没有选中空图层 → 回退画面居中");
      return null;
    }
    var pos = null;
    try { pos = prop(layer, "ADBE Position").value; } catch (eP) { }
    if (!pos || pos.length < 2) return null;
    logTrace(ui, "对齐基准：选中空图层「" + layer.name + "」(" + Math.round(pos[0]) + ", " + Math.round(pos[1]) + ")");
    return { x: pos[0], y: pos[1], name: layer.name };
  }
  function findEffectByName(layer, name) {
    try {
      var effects = layer.property("ADBE Effect Parade");
      for (var i = 1; i <= effects.numProperties; i += 1) {
        var fx = effects.property(i);
        if (fx && fx.name === name) return fx;
      }
    } catch (e) { }
    return null;
  }
  function addBlur(layer, warnings) {
    var existing = findEffectByName(layer, "AMLL Blur");
    if (existing) return existing;
    var effects = layer.property("ADBE Effect Parade");
    var names = ["ADBE Box Blur2", "ADBE Gaussian Blur 2", "ADBE Fast Blur"];
    for (var n = 0; n < names.length; n += 1) {
      try {
        var added = effects.addProperty(names[n]);
        added.name = "AMLL Blur";
        return added;
      } catch (e) { }
    }
    warnings.push("无法添加模糊效果（" + layer.name + "）→ 关掉景深模糊再生成");
    return null;
  }
  /* 扫光蒙版：bright 层矩形蒙版 + 绝对像素坐标键 */
  function maskGroupOf(layer) {
    try { return layer.property("ADBE Mask Parade"); } catch (e) { return null; }
  }
  function findMaskByName(layer, name) {
    var g = maskGroupOf(layer);
    if (!g) return null;
    var n = 0;
    try { n = g.numProperties; } catch (eN) { n = 0; }
    for (var i = 1; i <= n; i += 1) {
      var m = null;
      try { m = g.property(i); } catch (eM) { m = null; }
      if (!m) continue;
      var nm = "";
      try { nm = m.name; } catch (eNm) { nm = ""; }
      if (nm === name) return m;
    }
    return null;
  }
  function removeMaskByName(layer, name) {
    var m = findMaskByName(layer, name);
    if (!m) return false;
    try { m.remove(); return true; } catch (e) { return false; }
  }
  /** 清掉旧版留在 bright 层上的 Linear Wipe，避免与蒙版双重裁剪 */
  function removeWipeEffect(layer) {
    var e = findEffectByName(layer, "AMLL Wipe");
    if (!e) return false;
    try { e.remove(); return true; } catch (e2) { return false; }
  }
  /** 建扫光蒙版：先删同名旧蒙版再建（应用修改时不残留旧键） */
  function addWipeMask(layer, featherPx, warnings) {
    removeMaskByName(layer, WIPE_MASK_NAME);
    var g = maskGroupOf(layer);
    if (!g) {
      warnings.push("无法添加扫光蒙版（" + layer.name + "）→ 关掉扫光再生成");
      return null;
    }
    try {
      var mask = g.addProperty("ADBE Mask Atom");
      mask.name = WIPE_MASK_NAME;
      try { mask.maskMode = MaskMode.ADD; } catch (eMM) { try { mask.property("ADBE Mask Mode").setValue(1); } catch (eMM2) { } }
      try { mask.property("ADBE Mask Feather").setValue([Math.max(0, featherPx), 0]); } catch (eMF) { }
      return mask;
    } catch (e) {
      warnings.push("无法添加扫光蒙版（" + layer.name + "）→ 关掉扫光再生成");
      return null;
    }
  }
  /**
   * 行内墨迹缘几何（相对「行墨迹左缘」的 px）。
   * inkR = 前缀墨迹右缘、inkW = 单字墨迹宽（测量阶段写入）；
   * 缺测量（旧缓存/关逐字量宽）时退回累计权重近似。
   */
  function wipeRowGeom(line) {
    var chars = line.chars || [];
    if (!chars.length) return null;
    var prefix = [];
    var acc = 0;
    var usedInk = true;
    var i;
    for (i = 0; i < chars.length; i += 1) {
      acc += chars[i].weight || 0;
      prefix.push(acc);
      if (typeof chars[i].inkR !== "number" || typeof chars[i].inkW !== "number") usedInk = false;
    }
    if (!(acc > 0.01)) return null;
    var rowInkLeft = 0;
    if (usedInk) {
      var fw = chars[0].inkW > 0.01 ? chars[0].inkW : (chars[0].weight || 0);
      rowInkLeft = chars[0].inkR - fw;
    }
    function charInkRight(k) {
      if (usedInk) return chars[k].inkR - rowInkLeft;
      return prefix[k];
    }
    function charInkLeft(k) {
      if (usedInk) {
        var w = chars[k].inkW > 0.01 ? chars[k].inkW : (chars[k].weight || 0);
        return charInkRight(k) - w;
      }
      return k === 0 ? 0 : prefix[k - 1];
    }
    function gapLeftOf(k) {
      var j = k - 1;
      while (j >= 0 && chars[j].space === true) j -= 1;
      return j >= 0 ? charInkRight(j) : 0;
    }
    function gapRightOf(k) {
      var j = k + 1;
      while (j < chars.length && chars[j].space === true) j += 1;
      return j < chars.length ? charInkLeft(j) : charInkRight(chars.length - 1);
    }
    var spans = [];
    var words = line.words || [];
    var wordSpans = null;
    try { wordSpans = AmllCore.computeWordCharSpans ? AmllCore.computeWordCharSpans(line) : null; } catch (eWS) { wordSpans = null; }
    if (words.length > 0 && wordSpans && wordSpans.length === words.length) {
      for (var wi = 0; wi < words.length; wi += 1) {
        var w = words[wi];
        var ws = wordSpans[wi];
        if (!ws || ws.start < 0 || !(ws.count > 0)) continue;
        var wText = ("" + ((w && w.text) || "")).replace(/^\s+|\s+$/g, "");
        if (!wText) continue;
        var firstIdx = ws.start;
        var lastIdx = Math.min(chars.length - 1, firstIdx + ws.count - 1);
        var wStart = (w && typeof w.time === "number" && isFinite(w.time)) ? w.time : line.start;
        var wEnd = (w && typeof w.end === "number" && isFinite(w.end) && w.end > wStart) ? w.end : wStart + 0.12;
        spans.push({
          start: wStart,
          end: wEnd,
          inkLeft: charInkLeft(firstIdx),
          inkRight: charInkRight(lastIdx)
        });
      }
    }
    if (spans.length === 0) {
      var lineEnd = (typeof line.end === "number" && line.end > line.start) ? line.end : line.start + 0.12;
      spans.push({ start: line.start, end: lineEnd, inkLeft: 0, inkRight: charInkRight(chars.length - 1) });
    }
    var charsGeom = [];
    for (i = 0; i < chars.length; i += 1) {
      var ch = chars[i];
      var cg;
      if (ch.space === true) {
        cg = { start: ch.start, end: ch.end, inkLeft: gapLeftOf(i), inkRight: gapRightOf(i) };
      } else {
        cg = { start: ch.start, end: ch.end, inkLeft: charInkLeft(i), inkRight: charInkRight(i) };
      }
      if (!(cg.end > cg.start)) cg.end = cg.start + 0.001;
      charsGeom.push(cg);
    }
    return { spans: spans, chars: charsGeom, inkRightLast: charInkRight(chars.length - 1), usedInk: usedInk };
  }
  /** 写一整行的扫光蒙版；返回写入的键数（0 = 没写） */
  function applyWipeMask(comp, row, cfg, ui, winIn, winOut, warnings, opts) {
    opts = opts || {};
    var bright = row.bright;
    if (!bright) return 0;
    if (cfg.karaokeEnabled === false) {
      removeMaskByName(bright, WIPE_MASK_NAME);
      return 0;
    }
    var geom = wipeRowGeom(row.line);
    if (!geom) {
      removeMaskByName(bright, WIPE_MASK_NAME);
      return 0;
    }
    var F = ui.fontSize * ((cfg.karaokeFeatherEm === undefined) ? 0.5 : cfg.karaokeFeatherEm);
    if (!(F >= 0)) F = 0;
    var rb = { left: 0, top: 0, width: 0, height: 0 };
    try { rb = measure(bright); } catch (eRb) { }
    if (!(rb.width > 0)) rb.width = geom.inkRightLast;
    if (!(rb.height > 0)) rb.height = ui.fontSize * 1.2;
    var scale = 1;
    var calcW = geom.inkRightLast;
    if (calcW > 0.5 && rb.width > 0.5 && Math.abs(rb.width - calcW) > 1.5) {
      scale = rb.width / calcW;
      if (!(scale > 0.5) || scale > 2) scale = 1;
      logTrace(ui, "扫光蒙版校正：第 " + (row.lineIndex + 1) + " 句 计算墨迹宽 " + round1(calcW) +
        "px vs 实测 " + round1(rb.width) + "px → 比例 " + (Math.round(scale * 1000) / 1000) +
        (geom.usedInk ? "" : "（无逐字墨迹测量，按权重近似）"));
    }
    var plan = null;
    try {
      plan = AmllCore.buildWipeMaskKeys({
        enabled: true,
        mode: cfg.wipeMode,
        featherPx: F,
        leadSec: (cfg.karaokeLeadSec === undefined) ? 0.3 : cfg.karaokeLeadSec,
        timeOffset: cfg.timeOffsetSec || 0,
        lineStart: row.line.start,
        lineEnd: (typeof row.line.end === "number" && row.line.end > row.line.start) ? row.line.end : row.line.start,
        spans: geom.spans,
        chars: geom.chars
      });
    } catch (ePlan) {
      warnings.push("扫光蒙版计划失败（" + ePlan.message + "）→ 关掉扫光再生成");
      logTrace(ui, "扫光蒙版计划失败：" + ePlan.message);
      removeMaskByName(bright, WIPE_MASK_NAME);
      return 0;
    }
    var keys = (plan && plan.keys) ? plan.keys : [];
    try { keys = sliceKeys(keys, winIn, winOut); } catch (eSlice) { }
    if (!keys || keys.length < 2) {
      removeMaskByName(bright, WIPE_MASK_NAME);
      return 0;
    }
    var padY = ui.fontSize * (((cfg.floatRiseEm === undefined) ? 0.06 : cfg.floatRiseEm) + 0.12) + 8;
    var leftX = rb.left - F - 2;
    var topY = rb.top - padY;
    var bottomY = rb.top + rb.height + padY;
    var mask = addWipeMask(bright, F, warnings);
    if (!mask) return 0;
    var shapeProp = null;
    try { shapeProp = mask.property("ADBE Mask Shape"); } catch (eSp) { shapeProp = null; }
    if (!shapeProp) { removeMaskByName(bright, WIPE_MASK_NAME); return 0; }
    var wrote = 0;
    for (var ki = 0; ki < keys.length; ki += 1) {
      var k = keys[ki];
      if (!k || !isFinite(k.t) || !isFinite(k.p)) continue;
      var xr = rb.left + k.p * scale;
      if (xr < leftX + 0.01) xr = leftX + 0.01;
      var shp = new Shape();
      shp.vertices = [[leftX, topY], [xr, topY], [xr, bottomY], [leftX, bottomY]];
      shp.closed = true;
      try {
        shapeProp.setValueAtTime(k.t, shp);
        wrote += 1;
      } catch (eKey) { }
    }
    if (wrote === 0) { removeMaskByName(bright, WIPE_MASK_NAME); return 0; }
    var nSet = wrote;
    try { nSet = shapeProp.numKeys; } catch (eN2) { nSet = wrote; }
    for (var li2 = 1; li2 <= nSet; li2 += 1) {
      try { shapeProp.setInterpolationTypeAtKey(li2, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eLin) { }
    }
    var easeAmt = (cfg.wipeEaseAmount === undefined) ? 0 : cfg.wipeEaseAmount;
    if (easeAmt > 0) {
      var infIn = clampNum((cfg.wipeEaseIn === undefined ? 33 : cfg.wipeEaseIn) * easeAmt / 100, 0.1, 100);
      var infOut = clampNum((cfg.wipeEaseOut === undefined ? 33 : cfg.wipeEaseOut) * easeAmt / 100, 0.1, 100);
      var easeOk = false;
      try {
        for (var li3 = 1; li3 <= nSet; li3 += 1) {
          shapeProp.setInterpolationTypeAtKey(li3, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
          shapeProp.setTemporalEaseAtKey(li3, [new KeyframeEase(0, infIn)], [new KeyframeEase(0, infOut)]);
        }
        easeOk = true;
      } catch (eEase) { easeOk = false; }
      if (!easeOk) {
        for (var li4 = 1; li4 <= nSet; li4 += 1) {
          try { shapeProp.setInterpolationTypeAtKey(li4, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eLin2) { }
        }
        warnOnce(warnings, "扫光蒙版缓动在本机不支持（蒙版路径拒绝 KeyframeEase）→ 已退回线性");
        logTrace(ui, "扫光蒙版：本机不支持蒙版路径缓动 → 已退回线性");
      }
    }
    /* 诊断 / 回读（抽第 1 句和第一个折行行） */
    var diagTag = null;
    if (opts.firstRow) diagTag = "(第1句)";
    else if (opts.firstWrap) diagTag = "(折行1)";
    if (diagTag) {
      try {
        logTrace(ui, "扫光蒙版诊断" + diagTag + "：第 " + (row.lineIndex + 1) + " 句" +
          (row.isWrap ? "（折行）" : "") + " · rb left=" + round1(rb.left) + " top=" + round1(rb.top) +
          " w=" + round1(rb.width) + " h=" + round1(rb.height) +
          " · F=" + round1(F) + " H=" + round1((plan && plan.H !== undefined) ? plan.H : F / 2) +
          " padY=" + round1(padY) + " · 方式 " + (cfg.wipeMode === "step" ? "逐字整块" : "连续扫光") +
          " · 蒙版键 " + wrote + " · 比例 " + (Math.round(scale * 1000) / 1000) +
          (geom.usedInk ? "" : " · 无逐字墨迹测量（近似）"));
        var kp = [];
        for (var kd = 0; kd < keys.length && kd < 40; kd += 1) {
          if (!keys[kd] || !isFinite(keys[kd].t) || !isFinite(keys[kd].p)) continue;
          kp.push((Math.round(keys[kd].t * 100) / 100) + "s:" + round1(rb.left + keys[kd].p * scale) + "px");
        }
        logTrace(ui, "扫光蒙版键" + diagTag + "：" + kp.join(" "));
        var ep = [];
        for (var sd = 0; sd < geom.spans.length && sd < 8; sd += 1) {
          var sp = geom.spans[sd];
          ep.push("块" + (sd + 1) + " 入" + (Math.round(sp.start * 100) / 100) + "s@" + round1(rb.left + sp.inkLeft * scale) +
            "px 出" + (Math.round(sp.end * 100) / 100) + "s@" + round1(rb.left + sp.inkRight * scale) + "px");
        }
        logTrace(ui, "扫光蒙版边界" + diagTag + "（墨迹缘，未加 H=" + round1((plan && plan.H !== undefined) ? plan.H : F / 2) + "）：" + ep.join(" · "));
        var probes = [];
        for (var pd = 0; pd < keys.length && probes.length < 6; pd += 1) {
          if (keys[pd] && isFinite(keys[pd].t)) probes.push(keys[pd].t);
        }
        var prevT2 = 0;
        try { prevT2 = comp.time; } catch (ePT) { }
        var pr = [];
        for (var pj = 0; pj < probes.length; pj += 1) {
          var pt = probes[pj];
          var gotX = -1;
          var expXv = -1;
          try {
            comp.time = Math.max(0, Math.min((comp.duration || 1000) - 0.001, pt));
            var shpNow = shapeProp.value;
            gotX = shpNow.vertices[1][0];
            expXv = rb.left + AmllCore.sampleKeys(keys, pt, "p") * scale;
          } catch (ePrb) { }
          pr.push((Math.round(pt * 100) / 100) + "s=>" + round1(gotX) + "px(期望" + round1(expXv) + "，Δ" + round1(gotX - expXv) + ")");
        }
        try { comp.time = prevT2; } catch (ePT2) { }
        logTrace(ui, "扫光蒙版回读" + diagTag + "：" + pr.join(" · "));
      } catch (eDiag) { }
    }
    return wrote;
  }
  /**
   * 给一个注音亮字层写扫光蒙版：时间取所属基词 wordStart→wordEnd，
   * 水平方向只扫这层注音自己的墨迹宽（局部坐标 0→width）。
   * 羽化 F 与主字幕一致；渐变在词开始到达 -H、词结束走完 width+H。
   */
  function applyRubyWipeMask(layer, line, rb, cfg, ui, winIn, winOut, warnings) {
    if (!layer) return 0;
    if (cfg.karaokeEnabled === false) {
      removeMaskByName(layer, WIPE_MASK_NAME);
      return 0;
    }
    var rect = { left: 0, top: 0, width: 0, height: 0 };
    try { rect = measure(layer); } catch (eRect) { }
    if (!(rect.width > 0.5) || !(rect.height > 0.5)) {
      removeMaskByName(layer, WIPE_MASK_NAME);
      return 0;
    }
    var wStart = (typeof rb.wordStart === "number" && isFinite(rb.wordStart)) ? rb.wordStart : line.start;
    var wEnd = (typeof rb.wordEnd === "number" && isFinite(rb.wordEnd) && rb.wordEnd > wStart) ?
      rb.wordEnd :
      ((typeof line.end === "number" && isFinite(line.end) && line.end > wStart) ? line.end : wStart + 0.12);
    var F = ui.fontSize * ((cfg.karaokeFeatherEm === undefined) ? 0.5 : cfg.karaokeFeatherEm);
    if (!(F >= 0)) F = 0;
    var plan = null;
    try {
      plan = AmllCore.buildWipeMaskKeys({
        enabled: true,
        mode: cfg.wipeMode,
        featherPx: F,
        leadSec: (cfg.karaokeLeadSec === undefined) ? 0.3 : cfg.karaokeLeadSec,
        timeOffset: cfg.timeOffsetSec || 0,
        lineStart: wStart,
        lineEnd: wEnd,
        spans: [{ start: wStart, end: wEnd, inkLeft: 0, inkRight: rect.width }],
        chars: [{ start: wStart, end: wEnd, inkLeft: 0, inkRight: rect.width }]
      });
    } catch (ePlan) {
      warnings.push("注音扫光蒙版计划失败（" + ePlan.message + "）→ 关掉扫光再生成");
      removeMaskByName(layer, WIPE_MASK_NAME);
      return 0;
    }
    var keys = (plan && plan.keys) ? plan.keys : [];
    try { keys = sliceKeys(keys, winIn, winOut); } catch (eSlice) { }
    if (!keys || keys.length < 2) {
      removeMaskByName(layer, WIPE_MASK_NAME);
      return 0;
    }
    var padY = ui.fontSize * (((cfg.floatRiseEm === undefined) ? 0.06 : cfg.floatRiseEm) + 0.12) + 8;
    var leftX = rect.left - F - 2;
    var topY = rect.top - padY;
    var bottomY = rect.top + rect.height + padY;
    var mask = addWipeMask(layer, F, warnings);
    if (!mask) return 0;
    var shapeProp = null;
    try { shapeProp = mask.property("ADBE Mask Shape"); } catch (eSp) { shapeProp = null; }
    if (!shapeProp) { removeMaskByName(layer, WIPE_MASK_NAME); return 0; }
    var wrote = 0;
    for (var ki = 0; ki < keys.length; ki += 1) {
      var k = keys[ki];
      if (!k || !isFinite(k.t) || !isFinite(k.p)) continue;
      var xr = rect.left + k.p;
      if (xr < leftX + 0.01) xr = leftX + 0.01;
      var shp = new Shape();
      shp.vertices = [[leftX, topY], [xr, topY], [xr, bottomY], [leftX, bottomY]];
      shp.closed = true;
      try {
        shapeProp.setValueAtTime(k.t, shp);
        wrote += 1;
      } catch (eKey) { }
    }
    if (wrote === 0) { removeMaskByName(layer, WIPE_MASK_NAME); return 0; }
    var nSet = wrote;
    try { nSet = shapeProp.numKeys; } catch (eN) { nSet = wrote; }
    for (var li = 1; li <= nSet; li += 1) {
      try { shapeProp.setInterpolationTypeAtKey(li, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eLin) { }
    }
    var easeAmt = (cfg.wipeEaseAmount === undefined) ? 0 : cfg.wipeEaseAmount;
    if (easeAmt > 0) {
      var infIn = clampNum((cfg.wipeEaseIn === undefined ? 33 : cfg.wipeEaseIn) * easeAmt / 100, 0.1, 100);
      var infOut = clampNum((cfg.wipeEaseOut === undefined ? 33 : cfg.wipeEaseOut) * easeAmt / 100, 0.1, 100);
      var easeOk = false;
      try {
        for (var li2 = 1; li2 <= nSet; li2 += 1) {
          shapeProp.setInterpolationTypeAtKey(li2, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
          shapeProp.setTemporalEaseAtKey(li2, [new KeyframeEase(0, infIn)], [new KeyframeEase(0, infOut)]);
        }
        easeOk = true;
      } catch (eEase) { easeOk = false; }
      if (!easeOk) {
        for (var li3 = 1; li3 <= nSet; li3 += 1) {
          try { shapeProp.setInterpolationTypeAtKey(li3, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eLin2) { }
        }
        warnOnce(warnings, "扫光蒙版缓动在本机不支持（蒙版路径拒绝 KeyframeEase）→ 已退回线性");
        logTrace(ui, "注音扫光蒙版：本机不支持蒙版路径缓动 → 已退回线性");
      }
    }
    return wrote;
  }
  /** 清掉指定效果所有关键帧并回到静态值（应用修改时避免旧 K 帧叠加） */
  function clearEffectKeys(layer, effectName, staticValue) {
    var eff = findEffectByName(layer, effectName);
    if (!eff) return false;
    try {
      var p1 = eff.property(1);
      try { p1.setValue(p1.value); } catch (e0) { }
      try { if (staticValue !== undefined) p1.setValue(staticValue); } catch (e1) { }
      return true;
    } catch (e2) { return false; }
  }
  function clearAnimators(layer) {
    try {
      var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
      for (var i = animators.numProperties; i >= 1; i -= 1) {
        var a = animators.property(i);
        if (a && a.name && (a.name.indexOf("AMLL Emph") === 0 || a.name.indexOf("AMLL Float") === 0)) a.remove();
      }
    } catch (e) { }
  }
  /** 只清「AMLL Float」动画器（合并模式回退时用；不能误删强调动画器） */
  function clearFloatAnimators(layer) {
    try {
      var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
      for (var i = animators.numProperties; i >= 1; i -= 1) {
        var a = animators.property(i);
        if (a && a.name && a.name.indexOf("AMLL Float") === 0) a.remove();
      }
    } catch (e) { }
  }
  /** Range Selector 的起始/结束百分比属性（AE 各版本匹配名兜底） */
  function selectorPercentProps(selector) {
    var candidates = [
      ["ADBE Text Percent Start", "ADBE Text Percent End"],
      ["ADBE Text Range Start", "ADBE Text Range End"],
      ["Start", "End"]
    ];
    for (var sc = 0; sc < candidates.length; sc += 1) {
      try {
        var sp = selector.property(candidates[sc][0]);
        var ep = selector.property(candidates[sc][1]);
        if (sp && ep) return [sp, ep];
      } catch (e) { }
    }
    return null;
  }
  /**
   * Range Selector 的「数量」（Amount，0~100%）属性：控制动画器属性作用到选中字的比例。
   * 真机 AE 2023 上它在「高级」组里（ADBE Text Range Advanced → ADBE Text Selector Max Amount）；
   * 不同 AE 版本也可能直接挂在 selector 上，逐个兜底。找不到就返回 null（调用方回退逐字动画器）。
   */
  function selectorAmountProp(selector) {
    var candidates = [
      ["ADBE Text Range Advanced", "ADBE Text Selector Max Amount"],
      ["ADBE Text Range Advanced", "ADBE Text Selector Amount"],
      ["", "ADBE Text Selector Max Amount"],
      ["", "ADBE Text Selector Amount"],
      ["", "Amount"]
    ];
    for (var i = 0; i < candidates.length; i += 1) {
      try {
        var holder = candidates[i][0] ? selector.property(candidates[i][0]) : selector;
        var p = holder.property(candidates[i][1]);
        if (p) return p;
      } catch (e) { }
    }
    return null;
  }
  /** 警告去重（同一句提示只写一次，避免长歌词刷屏） */
  function warnOnce(warnings, msg) {
    for (var i = 0; i < warnings.length; i += 1) {
      if (warnings[i] === msg) return;
    }
    warnings.push(msg);
  }
  /* 表达式选择器（实验 exprFloat）：逐字上浮不再每字一个选择器 */
  /** 表达式选择器的「数量」属性（真机是 `ADBE Text Expressible Amount`；其余候选兜底）
   *  注意：不能退回 Range Selector 的「数量」——那是选择范围强度，不是表达式结果。 */
  function exprSelectorAmountProp(selector) {
    var names = [
      "ADBE Text Expressible Amount",
      "ADBE Text Expressible Max Amount",
      "Amount"
    ];
    for (var i = 0; i < names.length; i += 1) {
      try {
        var p = selector.property(names[i]);
        if (p) return p;
      } catch (e) { }
      try {
        var adv = selector.property("ADBE Text Range Advanced");
        var p2 = adv.property(names[i]);
        if (p2) return p2;
      } catch (e2) { }
    }
    return null;
  }
  /** 数字数组 → 表达式里的 JS 数组字面量（保留 3 位小数） */
  function numArrayLiteral(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i += 1) out.push(String(Math.round(arr[i] * 1000) / 1000));
    return "[" + out.join(",") + "]";
  }
  /**
   * 表达式逐字上浮的「数量」表达式（实验 B）：
   * 每帧按 textIndex 取该字的时间窗，线性 0→100（抬起）→0（回落），与逐字动画器的 3 个关键帧同形。
   * 注意：AE 的 textIndex 是「含空格」的文本字符下标，所以三组数组必须按整行 chars 长度建（空格位 = 0），
   * 不能把非空格字的紧凑数组直接塞给表达式（否则空格之后的字整体错位）。
   */
  function buildFloatExpression(st, pk, en) {
    var lines = [];
    lines.push("var i = textIndex - 1;");
    lines.push("var ST = " + numArrayLiteral(st) + ";");
    lines.push("var PK = " + numArrayLiteral(pk) + ";");
    lines.push("var EN = " + numArrayLiteral(en) + ";");
    lines.push("var a = 0;");
    lines.push("if (i >= 0 && i < ST.length && EN[i] > ST[i] && time > ST[i] && time < EN[i]) {");
    lines.push("  if (time <= PK[i]) a = (time - ST[i]) / Math.max(0.001, PK[i] - ST[i]);");
    lines.push("  else a = 1 - (time - PK[i]) / Math.max(0.001, EN[i] - PK[i]);");
    lines.push("}");
    lines.push("a = Math.min(1, Math.max(0, a));");
    lines.push("a * 100;");
    return lines.join("\n");
  }
  var lastExprError = "";
  function applyEmphasis(row, planLine, cfg, ui, warnings) {
    var bright = row.bright;
    clearAnimators(bright);
    var items = planLine.emphasis || [];
    if (!items.length) return 0;
    var max = ui.maxEmphasisAnimators || 8;
    if (items.length > max) items = items.slice(0, max);
    var animators;
    try {
      animators = bright.property("ADBE Text Properties").property("ADBE Text Animators");
    } catch (e0) {
      warnings.push("无法访问文字动画器组（" + bright.name + "）");
      return 0;
    }
    var charTotal = Math.max(1, row.line.chars.length);
    var applied = 0;
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      try {
        var animator = animators.addProperty("ADBE Text Animator");
        animator.name = "AMLL Emph " + item.charPos;
        var selector = animator.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
        var startProp = null;
        var endProp = null;
        var candidates = [
          ["ADBE Text Percent Start", "ADBE Text Percent End"],
          ["ADBE Text Range Start", "ADBE Text Range End"],
          ["Start", "End"]
        ];
        for (var sc = 0; sc < candidates.length && !startProp; sc += 1) {
          try {
            var sp = selector.property(candidates[sc][0]);
            var ep = selector.property(candidates[sc][1]);
            if (sp && ep) { startProp = sp; endProp = ep; }
          } catch (selErr) { }
        }
        if (!startProp) break;
        try { selector.property("ADBE Text Selector Smoothness").setValue(0); } catch (eSm) { }
        var unit = 100 / charTotal;
        startProp.setValue(item.charPos * unit);
        endProp.setValue((item.charPos + 1) * unit);
        var animProps = animator.property("ADBE Text Animator Properties");
        var scaleProp = null;
        var posProp = null;
        try { scaleProp = animProps.addProperty("ADBE Text Scale 3D"); } catch (eS) {
          try { scaleProp = animProps.addProperty("ADBE Text Scale"); } catch (eS2) { }
        }
        try { posProp = animProps.addProperty("ADBE Text Position 3D"); } catch (eP) {
          try { posProp = animProps.addProperty("ADBE Text Position"); } catch (eP2) { }
        }
        var samples = ui.animatorMerge === true ? 3 : (ui.emphasisSamples || 8);
        var keys = [];
        for (var s = 0; s <= samples; s += 1) {
          keys.push({ t: item.start + (s / samples) * item.duration, env: AmllCore.emphasisEnvelope(s / samples) });
        }
        if (scaleProp) {
          writeAnimKeys(scaleProp, keys, function (k) {
            var v = 100 * (1 + item.scaleGain * k.env);
            return [v, v];
          }, ui);
        }
        if (posProp) {
          writeAnimKeys(posProp, keys, function (k) {
            return [-k.env * item.driftEm * ui.fontSize, -k.env * item.liftEm * ui.fontSize];
          }, ui);
        }
        applied += 1;
      } catch (e) {
        warnings.push("逐字强调动画器创建失败（" + bright.name + " char " + item.charPos + "）：" + e.message);
        break;
      }
    }
    return applied;
  }
  /* 长音高光（Glow） */
  /** 高光层名前缀：例如 `AMLL 02 line glow` / `AMLL 03 bg glow` */
  function glowPrefixForRow(row) {
    var idx = (row.lineIndex + 1 < 10 ? "0" : "") + (row.lineIndex + 1);
    var label = row.isHarmony ? "bg" : "line";
    return PREFIX + idx + " " + label + " glow";
  }
  /** 删除某一行已有的高光层（重新应用时先清后建，避免越叠越多） */
  function removeGlowLayersForRow(comp, row) {
    var marker = PREFIX + ((row.lineIndex + 1 < 10 ? "0" : "") + (row.lineIndex + 1)) + " ";
    var labelWord = (row.isHarmony ? "bg" : "line") + " glow";
    var victims = [];
    var n = 0;
    try { n = comp.layers.length; } catch (e) { n = 0; }
    for (var i = 1; i <= n; i += 1) {
      var layer = null;
      try { layer = comp.layer(i); } catch (e2) { layer = null; }
      if (!layer) continue;
      var nm = "";
      try { nm = String(layer.name || ""); } catch (e3) { nm = ""; }
      if (nm.indexOf(marker) === 0 && nm.indexOf(labelWord) >= 0) victims.push(layer);
    }
    for (var v = 0; v < victims.length; v += 1) {
      try { victims[v].remove(); } catch (eR) { }
    }
    return victims.length;
  }
  /** 注音层名前缀：例如 `AMLL 02 line ruby` / `AMLL 03 bg ruby` */
  function rubyPrefixForRow(row) {
    var idx = (row.lineIndex + 1 < 10 ? "0" : "") + (row.lineIndex + 1);
    return PREFIX + idx + " " + (row.isHarmony ? "bg" : "line") + " ruby";
  }
  /** 删除某一行已有的注音层（重新应用时先清后建） */
  function removeRubyLayersForRow(comp, row) {
    // 亮字层名为 `... ruby｜...`，暗字层为 `... ruby dim｜...`；同一前缀一并清掉。
    var marker = rubyPrefixForRow(row);
    var victims = [];
    var n = 0;
    try { n = comp.layers.length; } catch (e) { n = 0; }
    for (var i = 1; i <= n; i += 1) {
      var layer = null;
      try { layer = comp.layer(i); } catch (e2) { layer = null; }
      if (!layer) continue;
      var nm = "";
      try { nm = String(layer.name || ""); } catch (e3) { nm = ""; }
      if (nm.indexOf(marker) === 0) victims.push(layer);
    }
    for (var v = 0; v < victims.length; v += 1) {
      try { victims[v].remove(); } catch (eR) { }
    }
    return victims.length;
  }
  /**
   * 注音（TTML ruby）：每个注音词建一层小号文字，居中放在基字上方。
   * 位置 = 所属行文字层坐标系（与 dim/bright 相同）；和声行用动态 y（传入 yTimes/ySegs/yFn）。
   * yFn(t) 返回该行主文字中心相对块锚点的 y（主行恒为 0，和声行随「相对动态键」变化）。
   *
   * 缩放同步：Scale 是每行自己的属性，枢轴在 dim/bright 的 Anchor（由对齐方式决定，
   * 不一定在字心，例如左对齐的行枢轴就在行左缘）。ruby 若仍以自己的字心为枢轴缩放，
   * 即使 Scale 数值和关键帧一样，字形也会偏离正在缩放的主字。这里让 ruby 直接沿用
   * 主行的 Position（含和声/折行的相对位移与整句进出场位移），再把自己的 Anchor
   * 从注音字心反向平移 D = 未缩放目标中心 - 主行枢轴。于是
   *   ruby 世界中心 = Pmain + S * D，
   * 与主行字形 Pmain + S * (主字未缩放中心 - 主行 Anchor) 共用同一个枢轴和同一条缩放曲线。
   * 静态主行的 Position 本来就等于枢轴；此时 D 的 x 分量 = wordCenter - anchorM[0]。
   */
  function applyRubyLayers(comp, row, linePlan, cfg, ui, measureData, winIn, winOut, relX,
    yStatic, yTimes, ySegs, yFn, anchorOffsetY, opacityMerged, fuzzyTimes, animRow, warnings, plan,
    rowAnchor, scaleKeysForRow, scaleFoldForRow) {
    if (cfg.rubyEnabled === false) return 0;
    var rubies = (row.line && row.line.rubyWords) ? row.line.rubyWords : null;
    if (!rubies || rubies.length === 0) return 0;
    var lineText = ("" + (row.line.text || ""));
    var chars = (row.line.chars && row.line.chars.length) ? row.line.chars : [];
    var li = row.lineIndex;
    var lineW = (measureData && measureData.widths) ? (measureData.widths[li] || 0) : 0;
    if (!(lineW > 0)) {
      for (var c0 = 0; c0 < chars.length; c0 += 1) lineW += (chars[c0].weight || 0);
    }
    var charW = [];
    var sumCharW = 0;
    var k;
    for (k = 0; k < chars.length; k += 1) {
      var cw = chars[k].weight || 0;
      if (!(cw > 0)) cw = 0;
      charW.push(cw);
      sumCharW += cw;
    }
    var spaceCount = 0;   // 兼容旧 core（chars 不含空格时才会用到空格宽补偿）
    var spaceW = 0;
    var uniformW = lineText.length > 0 ? lineW / lineText.length : 0;
    function charWidthAt(idx) {
      var w = (idx >= 0 && idx < charW.length) ? charW[idx] : 0;
      if (!(w > 0)) w = uniformW;
      return w;
    }
    function prefixWidthForChars(count) {
      var total = 0;
      for (var ci = 0; ci < count; ci += 1) total += charWidthAt(ci);
      return total;
    }
    function graphemeCountAt(text) {
      try { return AmllCore.splitGraphemes(text || "").length; } catch (eGs) { return (text || "").length; }
    }
    var rubyScale = cfg.rubyScale === undefined ? 0.5 : cfg.rubyScale;
    var rubySize = row.fontSize * rubyScale;
    var fill = cfg.rubyColor || ui.brightColor || [1, 1, 1];
    var tmpl = null;
    try {
      // 注音优先用自己的字体模板；旧工程没有注音模板时回退到原来的主字幕（和声行回退和声）模板
      tmpl = findStyleTemplate(comp, STYLE_ROLE_RUBY) ||
        findStyleTemplate(comp, row.isHarmony ? STYLE_ROLE_HARMONY : STYLE_ROLE_MAIN);
    } catch (eT) { tmpl = null; }
    var role = row.isHarmony ? "harmony" : "main";
    var track = trackingOf(cfg, role);
    var opacityCfg = cfg.rubyOpacity === undefined ? 1 : clampNum(cfg.rubyOpacity, 0, 1);
    var rubyOffsetY = -(rowBoxHalf(row.line, cfg, ui) + rubyGapPx(cfg, ui) + rubyBoxHalf(row.line, cfg, ui)) + (anchorOffsetY || 0);
    // 主行 Anchor 的偏移量（applyLayerAnchor 的返回值，不是 Anchor 的绝对坐标）。
    var pivotDx = (rowAnchor && isFinite(rowAnchor[0])) ? rowAnchor[0] : 0;
    var pivotDy = (rowAnchor && isFinite(rowAnchor[1])) ? rowAnchor[1] : 0;
    var rubyScaleKeys = scaleKeysForRow || linePlan.keys.scale;
    var rubyScaleFold = (typeof scaleFoldForRow === "function") ? scaleFoldForRow : null;
    var made = 0;
    var textCursor = 0;
    // sourceRectAtTime 的 width 是墨迹包围盒：chars[c].inkR 是原整行前缀的墨迹右缘，
    // inkW 是单字墨迹宽。折行只改变行首偏移，同一视觉行内各字的相对墨迹位置不变；
    // 用这两个量可直接还原注音基词在本行内的真实中心。
    // 不能继续只按 weight 前缀估算：weight 是原整行相邻前缀的右缘增量（含字距与
    // 前一字形的进距），折行后新行首字不再从原前缀起点起排，累加会让整行注音
    // （尤其折行首词的注音）相对基字偏左。
    function inkCenterOffsetForChars(wordStart, wordCount) {
      var rowFirst = -1;
      var rowLast = -1;
      var wordFirst = -1;
      var wordLast = -1;
      var ci2;
      for (ci2 = 0; ci2 < chars.length; ci2 += 1) {
        var cc = chars[ci2];
        if (!cc || cc.space === true || /^\s+$/.test("" + (cc.ch || ""))) continue;
        if (typeof cc.inkR !== "number" || !isFinite(cc.inkR)) continue;
        if (typeof cc.inkW !== "number" || !isFinite(cc.inkW) || !(cc.inkW > 0.01)) continue;
        if (rowFirst < 0) rowFirst = ci2;
        rowLast = ci2;
        if (ci2 >= wordStart && ci2 < wordStart + wordCount) {
          if (wordFirst < 0) wordFirst = ci2;
          wordLast = ci2;
        }
      }
      if (rowFirst < 0 || rowLast < 0 || wordFirst < 0 || wordLast < 0) return null;
      var rowLeft = chars[rowFirst].inkR - chars[rowFirst].inkW;
      var rowRight = chars[rowLast].inkR;
      var wordLeft = chars[wordFirst].inkR - chars[wordFirst].inkW;
      var wordRight = chars[wordLast].inkR;
      var inkOffset = (wordLeft + wordRight - rowLeft - rowRight) / 2;
      return isFinite(inkOffset) ? inkOffset : null;
    }
    for (var ri = 0; ri < rubies.length; ri += 1) {
      var rb = rubies[ri];
      var baseText = ("" + (rb.text || "")).replace(/^\s+|\s+$/g, "");
      var rubyText = ("" + (rb.rubyText || "")).replace(/^\s+|\s+$/g, "");
      if (!rubyText || !baseText) continue;
      // 基字在整行里的前缀宽度：按 text 前缀字素数定位（text↔chars 一一对应，不再做空格补偿）
      var pos = lineText.indexOf(baseText, textCursor);
      if (pos < 0) pos = lineText.indexOf(baseText);
      var prefixText = pos >= 0 ? lineText.substring(0, pos) : "";
      if (pos >= 0) textCursor = pos + baseText.length;
      var wordCharStart = pos >= 0 ? graphemeCountAt(prefixText) : (rb.charStart || 0);
      var baseCount = graphemeCountAt(baseText);
      var wordWidth = 0;
      for (k = 0; k < baseCount; k += 1) wordWidth += charWidthAt(wordCharStart + k);
      if (!(wordWidth > 0) && uniformW > 0) wordWidth = uniformW * baseText.length;
      var prefixW = prefixWidthForChars(wordCharStart);
      var wordCenter = prefixW + wordWidth / 2 - lineW / 2;
      var inkCenterOffset = inkCenterOffsetForChars(wordCharStart, baseCount);
      if (inkCenterOffset !== null) wordCenter = inkCenterOffset;
      var rubyNameTail = nameSnippet(baseText) + "|" + nameSnippet(rubyText);
      var brightName = rubyPrefixForRow(row) + "｜" + rubyNameTail;
      var dimName = rubyPrefixForRow(row) + " dim｜" + rubyNameTail;
      var rubyDimFactor = clampNum((cfg.karaokeDimAlpha === undefined) ? 0.4 : cfg.karaokeDimAlpha, 0, 1);
      var rubyBrightFactor = clampNum((cfg.karaokeBrightAlpha === undefined) ? 1 : cfg.karaokeBrightAlpha, 0, 1);
      // 一层注音构型只建一次；卡拉 OK 开启时另建底层暗字（同基字的 dim / bright 双层结构）。
      var makeRubyLayer = function (isDim) {
        var layer = null;
        var layerName = isDim ? dimName : brightName;
        try {
          layer = tmpl
            ? addTextLayerFromTemplate(comp, tmpl, rubyText, rubySize, fill, layerName)
            : addTextLayer(comp, rubyText, rubySize, fill, layerName);
        } catch (eAdd) { layer = null; }
        if (!layer) return null;
        try { setFill(layer, fill); } catch (eFill) { }
        applyTracking(layer, track);
        // 再把锚点反向移到主行枢轴的另一侧，使自身 Scale 与主行同枢轴、同方向缩放：
        // 未缩放中心与主行枢轴的位移 D，等于主行 Position 需要额外走的镜像距离；
        var anchorD = [wordCenter - pivotDx, rubyOffsetY - pivotDy];
        try {
          var rr = measure(layer);
          prop(layer, "ADBE Anchor Point").setValue([
            rr.left + rr.width / 2 - anchorD[0],
            rr.top + rr.height / 2 - anchorD[1]
          ]);
        } catch (eAnc) { }
        try { layer.parent = row.anim; } catch (eP) { }
        // Position 必须与主行完全一致（同枢轴）：普通行静态；和声/折行续行随相对布局和整句进出场移动。
        var mainPosX = relX + pivotDx;
        try {
          if (yTimes && yTimes.length > 0) {
            writeComposedPosition(prop(layer, "ADBE Position"), yTimes, ySegs, function (t) {
              return [mainPosX + animRow.dx(t), yFn(t) + pivotDy + animRow.dy(t)];
            }, cfg, ui.slimWrites === true);
          } else {
            prop(layer, "ADBE Position").setValue([mainPosX, pivotDy]);
          }
        } catch (ePosR) { }
        // 缩放 / 透明度 / 模糊 与所属行一致；注音不参与上浮/强调。
        try {
          setEasedKeys(prop(layer, "ADBE Scale"), rubyScaleKeys, function (kk) {
            var sv = kk.v * (rubyScaleFold ? rubyScaleFold(kk.t) : 1);
            return [sv, sv];
          }, cfg);
        } catch (eScR) { }
        try {
          var opKeys = opacityMerged || linePlan.keys.opacity;
          var rubyAlpha = isDim ? rubyDimFactor : rubyBrightFactor;
          var rubyOpacityAt = function (kk) {
            return kk.v * animRow.op(kk.t) * opacityCfg * rubyAlpha * 100;
          };
          if (fuzzyTimes && fuzzyTimes.length > 0) {
            setLinearKeys(prop(layer, "ADBE Opacity"), opKeys, rubyOpacityAt);
          } else {
            setEasedKeys(prop(layer, "ADBE Opacity"), opKeys, rubyOpacityAt, cfg);
          }
        } catch (eOpR) { }
        if (cfg.enableBlur) {
          try {
            var blurR = addBlur(layer, warnings);
            if (blurR) setEasedKeys(blurR.property(1), linePlan.keys.blur, function (kk) { return kk.v; }, cfg);
          } catch (eBlurR) { }
        }
        try {
          if (cfg.trimLayerRange !== false) {
            layer.inPoint = winIn;
            layer.outPoint = winOut;
          }
        } catch (eIOR) { }
        try { layer.moveToBeginning(); } catch (eOrdR) { }
        return layer;
      };
      var rubyBright = makeRubyLayer(false);
      if (!rubyBright) continue;
      var rubyDim = null;
      if (cfg.karaokeEnabled !== false) rubyDim = makeRubyLayer(true);
      // 后建的是 dim，会被移到更上层；再抬一次亮字层，保证亮字始终盖在暗字上。
      if (rubyDim) {
        try { rubyBright.moveToBeginning(); } catch (eOrdB) { }
        made += 1;
        if (plan && plan.rubyLayers) plan.rubyLayers.push(rubyDim);
      }
      made += 1;
      if (plan && plan.rubyLayers) plan.rubyLayers.push(rubyBright);
      // 扫光只加在亮字层：暗字底层全词常驻，亮字层随所属基词的时间从左到右显现。
      try {
        applyRubyWipeMask(rubyBright, row.line, rb, cfg, ui, winIn, winOut, warnings);
      } catch (eRWipe) {
        warnings.push("注音扫光蒙版写入失败（" + eRWipe.message + "）");
        logTrace(ui, "注音扫光蒙版写入失败：" + eRWipe.message);
      }
    }
    return made;
  }
  function setEffectParamByName(effect, names, value) {
    for (var i = 0; i < names.length; i += 1) {
      try {
        var p = effect.property(names[i]);
        if (p) { p.setValue(value); return true; }
      } catch (e) { }
    }
    return false;
  }
  /** 给高光层加 Glow 效果（AE 各版本 matchName 不完全一致，逐个试） */
  function addGlowEffect(layer, cfg, warnings) {
    var existing = findEffectByName(layer, "AMLL Glow");
    if (existing) return existing;
    var effects = null;
    try { effects = layer.property("ADBE Effect Parade"); } catch (e0) { return null; }
    var names = ["ADBE Glow", "ADBE Glo2", "Glow"];
    var added = null;
    for (var i = 0; i < names.length; i += 1) {
      try { added = effects.addProperty(names[i]); break; } catch (eAdd) { added = null; }
    }
    if (!added) {
      warnings.push("无法添加 Glow 效果（" + layer.name + "）→ 高光可能不显示；可关掉「长音高光」");
      return null;
    }
    try { added.name = "AMLL Glow"; } catch (eN) { }
    setEffectParamByName(added, ["Glow Threshold", "Threshold"], cfg.glowThreshold === undefined ? 0.5 : cfg.glowThreshold);
    setEffectParamByName(added, ["Glow Radius", "Radius"], cfg.glowRadiusPx === undefined ? 12 : cfg.glowRadiusPx);
    setEffectParamByName(added, ["Glow Intensity", "Intensity"], cfg.glowIntensity === undefined ? 1.2 : cfg.glowIntensity);
    return added;
  }
  /** 把「第 charPos 个非空格字符」之前的文本切出来（用于没有词时间时按字定位） */
  function prefixForCharPos(text, charPos) {
    var s = "" + (text || "");
    var seen = 0;
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (!/\s/.test(ch)) {
        if (seen === charPos) break;
        seen += 1;
      }
      i += 1;
    }
    return s.substring(0, i);
  }
  function countSpaces(text) {
    var s = "" + (text || "");
    var n = 0;
    for (var i = 0; i < s.length; i += 1) if (/\s/.test(s.charAt(i))) n += 1;
    return n;
  }
  /**
   * 长音高光（词级）：
   * - 有词时间（TTML span / 增强 LRC）→ 一个词建一层、整词一起发光；没有词时间 → 退回逐字。
   * - 位置 = 前缀宽 + 词宽/2 − 整行宽/2，其中「空格宽度」用
   *   （实测整行宽 − 逐字宽之和）/ 空格数 补出来（旧版忽略空格 → 英文越往后越偏，高光盖不住原字）。
   */
  function applyGlowLayers(comp, row, linePlan, cfg, ui, measureData, winIn, winOut, relX, warnings, plan) {
    var minMs = cfg.glowMinDurationMs === undefined ? 1200 : cfg.glowMinDurationMs;
    var fade = cfg.glowFadeSec === undefined ? 0.15 : cfg.glowFadeSec;
    if (!(fade > 0.01)) fade = 0.02;
    var cap = cfg.glowMaxPerLine === undefined ? 8 : Math.max(1, Math.round(cfg.glowMaxPerLine));
    var peakCfg = clampNum(cfg.glowOpacity === undefined ? 0.85 : cfg.glowOpacity, 0, 1);
    var glowCapRef = cfg.emphasisGlowCap || 0.18;
    var line = row.line || {};
    var lineText = ("" + (line.text || ""));
    var words = line.words || [];
    var li = row.lineIndex;
    var tmpl = null;
    try { tmpl = findStyleTemplate(comp, row.isHarmony ? STYLE_ROLE_HARMONY : STYLE_ROLE_MAIN); } catch (eT) { tmpl = null; }
    /* 行内横向几何：逐字实测宽（core 的 chars 含空格、与 line.text 一一对应；宽度直接按 chars 权重求和） */
    var chars = (line && line.chars) ? line.chars : [];
    var charW = [];
    var sumCharW = 0;
    var k;
    for (k = 0; k < chars.length; k += 1) {
      var cw = chars[k].weight || 0;
      if (!(cw > 0)) cw = 0;
      charW.push(cw);
      sumCharW += cw;
    }
    var lineW = (measureData && measureData.widths) ? (measureData.widths[li] || 0) : 0;
    if (!(lineW > 0)) lineW = sumCharW;
    var uniformW = lineText.length > 0 ? lineW / lineText.length : 0;
    function charWidthAt(idx) {
      var w = (idx >= 0 && idx < charW.length) ? charW[idx] : 0;
      if (!(w > 0)) w = uniformW;   // 没逐字量宽：按整行均分
      return w;
    }
    function prefixWidthForChars(count) {
      var total = 0;
      for (var ci = 0; ci < count; ci += 1) total += charWidthAt(ci);
      return total;
    }
    /** 文本前缀里有多少个字素（= chars 下标；text↔chars 一一对应） */
    function graphemeCountAt(text) {
      try { return AmllCore.splitGraphemes(text || "").length; } catch (eGs) { return (text || "").length; }
    }
    /* 词分组：优先 line.words；没有词时间就用 emphasis 计划里的字 */
    var groups = [];
    var wi;
    var charCursor = 0;
    if (words.length > 0) {
      for (wi = 0; wi < words.length; wi += 1) {
        var w = words[wi];
        var wTextTrim = ("" + ((w && w.text) || "")).replace(/^\s+|\s+$/g, "");
        if (!wTextTrim) continue;
        var wStart = (w.time === undefined) ? line.start : w.time;
        var wEnd = (w.end === undefined) ? wStart : w.end;
        if (!(wEnd > wStart)) wEnd = wStart + 0.12;
        var wCount = 0;
        try { wCount = Math.max(1, AmllCore.splitGraphemes(wTextTrim).length); } catch (eGs) { wCount = Math.max(1, wTextTrim.length); }
        groups.push({ isWord: true, text: wTextTrim, start: wStart, end: wEnd, charStart: charCursor, charCount: wCount });
        charCursor += wCount;
      }
    } else {
      var items = (linePlan && linePlan.emphasis) ? linePlan.emphasis : [];
      for (wi = 0; wi < items.length; wi += 1) {
        var it = items[wi];
        if (!it) continue;
        groups.push({
          isWord: false, text: it.charText || "", start: it.start, end: it.start + it.duration,
          charStart: it.charPos, charCount: 1, glowAlpha: it.glowAlpha, scaleGain: it.scaleGain
        });
      }
    }
    var made = 0;
    var put = function (layer) { if (plan && plan.glowLayers) plan.glowLayers.push(layer); };
    var textCursor = 0;
    for (var gi = 0; gi < groups.length && made < cap; gi += 1) {
      var g = groups[gi];
      var durMs = (g.end - g.start) * 1000;
      if (!(durMs >= minMs)) continue;
      if (!g.text) continue;
      // 前缀文本（含空格）→ 字素下标；宽度直接按 chars 权重累加（chars 与 text 一一对应）
      var prefixText;
      var wordCharStart = g.charStart;
      if (g.isWord) {
        var pos = lineText.indexOf(g.text, textCursor);
        if (pos < 0) pos = lineText.indexOf(g.text);
        if (pos < 0) pos = textCursor;
        prefixText = lineText.substring(0, pos);
        textCursor = pos + g.text.length;
        wordCharStart = graphemeCountAt(prefixText);
      } else {
        prefixText = prefixForCharPos(lineText, g.charStart);
      }
      var wordWidth = 0;
      for (k = 0; k < g.charCount; k += 1) wordWidth += charWidthAt(wordCharStart + k);
      if (!(wordWidth > 0) && uniformW > 0) wordWidth = uniformW * g.text.length;
      var prefixW = prefixWidthForChars(wordCharStart);
      var wordCenter = prefixW + wordWidth / 2 - lineW / 2;
      var name = glowPrefixForRow(row) + "｜" + nameSnippet(g.text);
      // 峰值：复用同一套强调强度（词时长 → blur/amount），整词一起亮
      var strength = null;
      try { strength = AmllCore.computeEmphasisStrength(durMs, false, cfg); } catch (eS) { strength = null; }
      var glowAlpha = g.isWord ? (strength ? strength.blur : 0) : (g.glowAlpha || 0);
      var gl = clampNum(glowAlpha / glowCapRef, 0, 1);
      var peak = peakCfg * (0.6 + 0.4 * gl);
      var t0 = Math.max(0, g.start);
      var dur = Math.max(0.05, g.end - g.start);
      function envAt(t) {
        if (t <= t0 || t >= t0 + dur) return 0;
        if (t < t0 + fade) return (t - t0) / fade;
        if (t > t0 + dur - fade) return (t0 + dur - t) / fade;
        return 1;
      }
      // 高光实现：复制「主字幕亮字层」再开洞 —— 文字/字体/字号/位置/缩放关键帧/父级/旋转全部与主字完全一致，
      //   用蒙版只露出当前词。这样无论主字怎么缩放/位移，高光永远和原字重合（不再靠算坐标）。
      var layer = null;
      try {
        if (row.bright) {
          layer = row.bright.duplicate();
          layer.name = name;
          try { layer.parent = row.bright.parent; } catch (ePar) { }
          // 保留复制来的文字动画器（逐字上浮/长音强调）：原字抬起/放大时高光跟着一起动，避免轻微不重叠
          removeAllEffects(layer);
          removeMaskByName(layer, WIPE_MASK_NAME);
          addGlowEffect(layer, cfg, warnings);
          // 蒙版矩形 = 该词在「整行文字」里的横向范围；坐标 = 亮字层墨迹框（与文字层同坐标系）
          var rb = measure(row.bright);
          var padMask = Math.max(4, (cfg.glowRadiusPx === undefined ? 16 : cfg.glowRadiusPx) * 0.8 + row.fontSize * 0.2);
          var mx0 = rb.left + prefixW - padMask * 0.4;
          var mx1 = rb.left + prefixW + wordWidth + padMask * 0.4;
          var my0 = rb.top - padMask;
          var my1 = rb.top + rb.height + padMask;
          try {
            var maskGroup = layer.property("ADBE Mask Parade");
            var maskAtom = maskGroup.addProperty("ADBE Mask Atom");
            var shp = new Shape();
            shp.vertices = [[mx0, my0], [mx1, my0], [mx1, my1], [mx0, my1]];
            shp.closed = true;
            maskAtom.property("ADBE Mask Shape").setValue(shp);
            try { maskAtom.maskMode = MaskMode.ADD; } catch (eMM) { try { maskAtom.property("ADBE Mask Mode").setValue(1); } catch (eMM2) { } }
            try { maskAtom.property("ADBE Mask Feather").setValue([2, 2]); } catch (eMF) { }
          } catch (eMask) {
            warnings.push("高光蒙版创建失败（高光会覆盖整行）：" + eMask.message);
          }
          // 透明度 = 亮字层 opacity(t) × 词包络（复制来的 opacity 关键帧要乘上包络）
          var bop = prop(row.bright, "ADBE Opacity");
          var bTrack = [];
          var bk;
          try {
            if (bop.numKeys > 0) {
              for (bk = 1; bk <= bop.numKeys; bk += 1) bTrack.push({ t: bop.keyTime(bk), v: bop.keyValue(bk) });
            }
          } catch (eBT) { bTrack = []; }
          if (bTrack.length === 0) {
            var bv = 100;
            try { bv = bop.value; } catch (eBV) { bv = 100; }
            bTrack = [{ t: 0, v: bv }];
          }
          var opTimes = [Math.max(0, t0 - 0.001), t0, t0 + fade, t0 + dur - fade, t0 + dur, t0 + dur + 0.001];
          for (bk = 0; bk < bTrack.length; bk += 1) opTimes.push(bTrack[bk].t);
          opTimes.sort(function (a, b) { return a - b; });
          var opKeys = [];
          var lastOpT = -1e9;
          for (bk = 0; bk < opTimes.length; bk += 1) {
            var ot = opTimes[bk];
            if (ot - lastOpT < 1e-4) continue;
            lastOpT = ot;
            opKeys.push({ t: ot, v: sampleNumTrack(bTrack, ot) * envAt(ot) });
          }
          setLinearKeys(prop(layer, "ADBE Opacity"), opKeys, function (kk) { return kk.v; });
          try { layer.inPoint = winIn; layer.outPoint = winOut; } catch (eIO) { }
          try { layer.moveToBeginning(); } catch (eOrd) { }
        }
      } catch (eDup) {
        layer = null;
        warnings.push("高光层复制失败（退回坐标方案）：" + eDup.message);
      }
      // 兜底方案 A：独立建层 + 坐标估算（复制失败时才用）
      if (!layer) {
        try {
          layer = tmpl
            ? addTextLayerFromTemplate(comp, tmpl, g.text, row.fontSize, ui.brightColor || [1, 1, 1], name)
            : addTextLayer(comp, g.text, row.fontSize, ui.brightColor || [1, 1, 1], name);
        } catch (eAdd) { layer = null; }
        if (!layer) continue;
        var inkB = null;
        try {
          var rr = measure(layer);
          prop(layer, "ADBE Anchor Point").setValue([rr.left + rr.width / 2, rr.top + rr.height / 2]);
        } catch (eA) { }
        try { layer.parent = row.anim; } catch (eP) { }
        if (row.bright) {
          try {
            var rb2 = measure(row.bright);
            inkB = [rb2.left + rb2.width / 2, rb2.top + rb2.height / 2];
          } catch (eIB) { inkB = null; }
        }
        if (inkB) {
          try { prop(layer, "ADBE Position").setValue([inkB[0] + wordCenter, inkB[1]]); } catch (ePos2) { }
        } else {
          try { prop(layer, "ADBE Position").setValue([relX + wordCenter, 0]); } catch (ePos) { }
        }
        try { prop(layer, "ADBE Opacity").setValue(0); } catch (eOp0) { }
        applyTracking(layer, trackingOf(cfg, "main"));
        addGlowEffect(layer, cfg, warnings);
        var keys = [];
        keys.push({ t: Math.max(0, t0 - 0.001), v: 0, s: 100 });
        keys.push({ t: t0, v: 0, s: 100 });
        keys.push({ t: t0 + fade, v: peak, s: 100 });
        keys.push({ t: t0 + dur - fade, v: peak, s: 100 });
        keys.push({ t: t0 + dur, v: 0, s: 100 });
        keys.push({ t: t0 + dur + 0.001, v: 0, s: 100 });
        setLinearKeys(prop(layer, "ADBE Opacity"), keys, function (kk) { return kk.v * 100; });
        setLinearKeys(prop(layer, "ADBE Scale"), keys, function (kk) { return [kk.s, kk.s]; });
        try { layer.inPoint = winIn; layer.outPoint = winOut; } catch (eIO2) { }
        try { layer.moveToBeginning(); } catch (eOrd2) { }
      }
      made += 1;
      put(layer);
    }
    return made;
  }
  /**
   * 逐字上浮（AMLL float）：每个字唱到时轻微上浮再回落。
   * 每个字一个文字动画器（Range Selector 限定 1 个字，Position Y 打 3 个关键帧）。
   * 受 ui.maxFloatAnimators 限制（默认 24 字/层），避免长句把 AE 拖慢。
   */
  function applyFloat(layer, charCount, planLine, cfg, ui, warnings, fontSize) {
    var items = planLine.floatKeys || [];
    if (!items.length) return 0;
    var baseSize = fontSize || ui.fontSize || 64;
    var cap = ui.maxFloatAnimators || 24;
    var charTotal = Math.max(1, charCount);
    var unit = 100 / charTotal;
    var animators;
    try {
      animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
    } catch (e0) {
      return 0;
    }
    var applied = 0;
    for (var i = 0; i < items.length && i < cap; i += 1) {
      var item = items[i];
      try {
        var animator = animators.addProperty("ADBE Text Animator");
        animator.name = "AMLL Float " + item.charPos;
        var selector = animator.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
        var startProp = null;
        var endProp = null;
        var candidates = [
          ["ADBE Text Percent Start", "ADBE Text Percent End"],
          ["ADBE Text Range Start", "ADBE Text Range End"],
          ["Start", "End"]
        ];
        for (var sc = 0; sc < candidates.length && !startProp; sc += 1) {
          try {
            var sp = selector.property(candidates[sc][0]);
            var ep = selector.property(candidates[sc][1]);
            if (sp && ep) { startProp = sp; endProp = ep; }
          } catch (eSel) { }
        }
        if (!startProp) break;
        try { selector.property("ADBE Text Selector Smoothness").setValue(0); } catch (eSm) { }
        startProp.setValue(item.charPos * unit);
        endProp.setValue((item.charPos + 1) * unit);
        var animProps = animator.property("ADBE Text Animator Properties");
        var posProp = null;
        try { posProp = animProps.addProperty("ADBE Text Position 3D"); } catch (eP) {
          try { posProp = animProps.addProperty("ADBE Text Position"); } catch (eP2) { }
        }
        if (posProp) {
          var risePx = item.riseEm * baseSize;
          var t0 = item.start;
          var t1 = item.peak;
          var t2 = item.end;
          writeAnimKeys(posProp, [
            { t: t0, v: [0, 0] },
            { t: t1, v: [0, -risePx] },
            { t: t2, v: [0, 0] }
          ], function (k) { return k.v; }, ui);
        }
        applied += 1;
      } catch (e) {
        warnings.push("逐字上浮动画器创建失败（" + layer.name + " char " + item.charPos + "）：" + e.message);
        break;
      }
    }
    return applied;
  }
  /**
   * 逐字上浮：合并模式（性能页「实验功能 → 逐字动画器合并」）。
   *
   * 做法（一个动画器 + 多个 Range Selector）：
   *   · 动画器的 Position 属性 = 常量满幅上浮 [0, -risePx]；
   *   · 每个字一个 Range Selector，百分比范围只选中该字，
   *     再用 Selector「数量」（Amount）打 0 → 100 → 0 的关键帧表达「抬起→回落」脉冲。
   *   等价性：一个动画器里多个 selector 的「数量」是相加的，所以把字按时间窗**分轨**
   *   （同一轨里的字抬起-回落窗口互不重叠）→ 任一时刻最多一个 selector 非 0，
   *   结果与「每字一个动画器」的逐字上浮完全一致。
   *
   * 返回 { animators, selectors }；本机找不到 Selector 数量属性时返回 null（调用方回退逐字动画器）。
   */
  function applyFloatMerged(layer, charCount, planLine, cfg, ui, warnings, fontSize) {
    var items = planLine.floatKeys || [];
    if (!items.length) return { animators: 0, selectors: 0 };
    var baseSize = fontSize || ui.fontSize || 64;
    var cap = ui.maxFloatAnimators || 24;
    var charTotal = Math.max(1, charCount);
    var unit = 100 / charTotal;
    var picked = [];
    var i;
    // 合并模式：保留「每句上限」，避免超长句产生过多 Selector（面板可调大）
    for (i = 0; i < items.length && i < cap; i += 1) picked.push(items[i]);
    var animators;
    try {
      animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
    } catch (e0) {
      return null;
    }
    // 分轨：同一轨里字的「抬起 → 回落」时间窗互不重叠（贪心，按开始时间）
    var tracks = [];
    var p;
    for (p = 0; p < picked.length; p += 1) {
      var it = picked[p];
      var placed = false;
      for (var t = 0; t < tracks.length; t += 1) {
        if (it.start >= tracks[t].lastEnd + 1e-3) {
          tracks[t].items.push(it);
          tracks[t].lastEnd = it.end;
          placed = true;
          break;
        }
      }
      if (!placed) tracks.push({ items: [it], lastEnd: it.end });
    }
    var riseEm = (picked.length > 0 && picked[0].riseEm !== undefined) ? picked[0].riseEm : 0;
    var madeAnimators = 0;
    var madeSelectors = 0;
    var created = [];
    for (t = 0; t < tracks.length; t += 1) {
      var track = tracks[t];
      var animator = null;
      try {
        animator = animators.addProperty("ADBE Text Animator");
        animator.name = "AMLL Float 合并" + (tracks.length > 1 ? (" " + (t + 1)) : "");
        var selectorGroup = animator.property("ADBE Text Selectors");
        var trackSelectors = 0;
        for (var s = 0; s < track.items.length; s += 1) {
          var item = track.items[s];
          var selector = selectorGroup.addProperty("ADBE Text Selector");
          var pcts = selectorPercentProps(selector);
          if (!pcts) break;
          pcts[0].setValue(item.charPos * unit);
          pcts[1].setValue((item.charPos + 1) * unit);
          var amount = selectorAmountProp(selector);
          if (!amount) break;   // 本机 AE 不支持「数量」关键帧 → 外层回退
          writeAnimKeys(amount, [
            { t: item.start, v: 0 },
            { t: item.peak, v: 100 },
            { t: item.end, v: 0 }
          ], function (k) { return k.v; }, ui);
          trackSelectors += 1;
        }
        if (trackSelectors < track.items.length) {
          try { animator.remove(); } catch (eRm) { }
          break;
        }
        var animProps = animator.property("ADBE Text Animator Properties");
        var posProp = null;
        try { posProp = animProps.addProperty("ADBE Text Position 3D"); } catch (eP1) {
          try { posProp = animProps.addProperty("ADBE Text Position"); } catch (eP2) { }
        }
        if (posProp) {
          try { posProp.setValue([0, -riseEm * baseSize]); } catch (eSet) { }
        }
        madeAnimators += 1;
        madeSelectors += trackSelectors;
        created.push(animator);
      } catch (e) {
        try { if (animator) animator.remove(); } catch (eRm2) { }
        warnings.push("逐字上浮合并动画器创建失败（" + layer.name + "）：" + e.message);
        break;
      }
    }
    if (madeSelectors < picked.length) {
      // 部分/全部失败 → 清掉已建的合并动画器，让调用方回退到逐字动画器
      for (var c = 0; c < created.length; c += 1) {
        try { created[c].remove(); } catch (eC) { }
      }
      return null;
    }
    return { animators: madeAnimators, selectors: madeSelectors };
  }
  /**
   * 逐字上浮：表达式选择器模式（实验 exprFloat）。
   * 每层只有 1 个动画器 + 1 个表达式选择器：选择器「数量」用表达式按 textIndex 取该字时间窗，
   * 每帧算 0→100（抬起）→0（回落），与逐字动画器 3 个关键帧同形；把「每字一次写入」变成常数级。
   * 返回 { animators, selectors, expr }；本机不支持表达式选择器时返回 null（调用方回退合并/逐字）。
   */
  function applyFloatExpr(layer, charCount, planLine, cfg, ui, warnings, fontSize) {
    var items = planLine.floatKeys || [];
    if (!items.length) return { animators: 0, selectors: 0, expr: 0, exprChars: 0 };
    var baseSize = fontSize || ui.fontSize || 64;
    var i;
    // 表达式选择器不按 maxFloatAnimators 截断（否则长句末尾的字不会抬起）；
    // 但三组时间数组必须按「含空格的整行字数」建，空格位保持 0（AE textIndex 含空格）。
    var maxPos = -1;
    for (i = 0; i < items.length; i += 1) {
      var cp0 = items[i].charPos;
      if (typeof cp0 === "number" && cp0 > maxPos) maxPos = cp0;
    }
    var charTotal = Math.max(1, (charCount || 0), maxPos + 1);
    var st = [];
    var pk = [];
    var en = [];
    for (i = 0; i < charTotal; i += 1) { st.push(0); pk.push(0); en.push(0); }
    for (i = 0; i < items.length; i += 1) {
      var it = items[i];
      var cp = it.charPos;
      if (typeof cp !== "number" || cp < 0 || cp >= charTotal) continue;
      st[cp] = it.start;
      pk[cp] = it.peak;
      en[cp] = it.end;
    }
    var riseEm = (items.length > 0 && items[0].riseEm !== undefined) ? items[0].riseEm : 0;
    var animators;
    try {
      animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
    } catch (e0) {
      return null;
    }
    var animator = null;
    try {
      animator = animators.addProperty("ADBE Text Animator");
      animator.name = "AMLL Float 表达式";
      var selectorGroup = animator.property("ADBE Text Selectors");
      var exprSelNames = ["ADBE Text Expressible Selector", "ADBE Text Expression Selector", "Expression Selector"];
      var selector = null;
      for (var sn = 0; sn < exprSelNames.length && !selector; sn += 1) {
        try { selector = selectorGroup.addProperty(exprSelNames[sn]); } catch (eSel) { selector = null; }
      }
      if (!selector) throw new Error("无法添加表达式选择器");
      var amount = exprSelectorAmountProp(selector);
      if (!amount) throw new Error("找不到表达式选择器的「数量」属性");
      amount.expression = buildFloatExpression(st, pk, en);
      try { amount.expressionEnabled = true; } catch (eExprEn) { }
      var animProps = animator.property("ADBE Text Animator Properties");
      var posProp = null;
      try { posProp = animProps.addProperty("ADBE Text Position 3D"); } catch (eP1) {
        try { posProp = animProps.addProperty("ADBE Text Position"); } catch (eP2) { }
      }
      if (posProp) {
        try { posProp.setValue([0, -riseEm * baseSize]); } catch (eSet) { }
      }
      return { animators: 1, selectors: 1, expr: 1, exprChars: items.length };
    } catch (e) {
      try { if (animator) animator.remove(); } catch (eRm) { }
      lastExprError = e.message;
      return null;
    }
  }
  /**
   * dim / bright 两层同步做逐字上浮（只在亮字层做会露出下面的灰字残影）。
   * 优先级：实验 B（表达式选择器）→ 实验「合并动画器」（一个动画器 + 多 selector）→ 逐字动画器；
   * 前一种本机不支持时自动往下回退。
   * 返回本行统计 { animators, selectors, merged, expr }，供日志/测试用。
   */
  function applyFloatBoth(dim, bright, charCount, planLine, cfg, ui, warnings, fontSize) {
    var stat = { animators: 0, selectors: 0, merged: false, expr: false };
    if (ui.exprFloat === true) {
      var e1 = applyFloatExpr(dim, charCount, planLine, cfg, ui, warnings, fontSize);
      var e2 = e1 ? applyFloatExpr(bright, charCount, planLine, cfg, ui, warnings, fontSize) : null;
      if (e1 && e2) {
        stat.animators = e1.animators + e2.animators;
        stat.selectors = e1.selectors + e2.selectors;
        stat.expr = true;
        stat.exprChars = e1.exprChars || 0;
        return stat;
      }
      clearFloatAnimators(dim);
      clearFloatAnimators(bright);
      warnOnce(warnings, "表达式逐字上浮在本机 AE 不可用（" + (lastExprError || "表达式选择器创建失败") +
        "）→ 已自动回退；请关掉「性能 → 实验功能 → 表达式逐字上浮」");
      logTrace(ui, "表达式逐字上浮：创建失败（" + (lastExprError || "?") + "）→ 回退" +
        (ui.animatorMerge === true ? "合并模式" : "逐字动画器"));
    }
    if (ui.animatorMerge === true) {
      var m1 = applyFloatMerged(dim, charCount, planLine, cfg, ui, warnings, fontSize);
      var m2 = m1 ? applyFloatMerged(bright, charCount, planLine, cfg, ui, warnings, fontSize) : null;
      if (m1 && m2) {
        stat.animators = m1.animators + m2.animators;
        stat.selectors = m1.selectors + m2.selectors;
        stat.merged = true;
        return stat;
      }
      clearFloatAnimators(dim);
      clearFloatAnimators(bright);
      warnOnce(warnings, "逐字上浮「合并动画器」在本机 AE 不可用（找不到 Range Selector 的「数量」属性）→ 已回退逐字动画器；请关掉「性能 → 实验功能」里的该项");
      logTrace(ui, "逐字上浮合并：本机 AE 不支持 Selector 数量关键帧 → 回退逐字动画器");
    }
    stat.animators = applyFloat(dim, charCount, planLine, cfg, ui, warnings, fontSize) +
      applyFloat(bright, charCount, planLine, cfg, ui, warnings, fontSize);
    stat.selectors = stat.animators;
    return stat;
  }
  /** 只保留 [fromT, toT] 内的关键帧，并带上一帧起点前的值（AE 首帧值会保持） */
  function sliceKeys(keys, fromT, toT) {
    if (!keys || keys.length === 0) return keys;
    var out = [];
    var started = false;
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (!started) {
        if (k.t <= fromT) { out = [k]; continue; }
        started = true;
      }
      if (k.t > toT) break;
      out.push(k);
    }
    if (out.length === 0) out.push(keys[0]);
    return out;
  }
  /** 把整首歌长度的模拟计划裁到本层可见窗口：AE 里关键帧数量直接少一个量级 */
  function windowPlan(plan, fromT, toT) {
    if (!plan) return plan;
    var fields = ["pos", "scale", "opacity", "blur"];
    var out = { index: plan.index, keys: {}, floatKeys: [], emphasis: [] };
    var i;
    for (i = 0; i < fields.length; i += 1) {
      out.keys[fields[i]] = sliceKeys(plan.keys[fields[i]], fromT, toT);
    }
    for (i = 0; i < (plan.floatKeys || []).length; i += 1) {
      var fk = plan.floatKeys[i];
      if (fk.start >= fromT - 0.5 && fk.start <= toT + 0.5) out.floatKeys.push(fk);
    }
    for (i = 0; i < (plan.emphasis || []).length; i += 1) {
      var ek = plan.emphasis[i];
      if (ek.start >= fromT - 0.5 && ek.start <= toT + 0.5) out.emphasis.push(ek);
    }
    return out;
  }
  /** 可见窗口（按主句轮数）→ { inT, outT }；文字层 / 块空对象 / 裁剪共用同一口径 */
  function windowFor(song, cfg, lineIndex) {
    var rounds = roundsOf(cfg);
    var rankInfo = leadRankInfo(song);
    var myR = rankInfo.rankOfPos[lineIndex];
    var padRounds = 1;   // 额外多留 1 轮，确保进入可见范围前图层已存在
    var inRank = Math.max(0, myR - rounds.before - padRounds);
    var inIdx = rankInfo.posOfRank[inRank];
    var inT = Math.max(0, song.lines[inIdx].start - 0.2);
    if (cfg.extendEdges !== false && myR - rounds.before - padRounds <= 0) inT = 0;
    var outT = song.duration + 2;
    var outIdx = rankInfo.posOfRank[myR + rounds.after + padRounds + 1];
    if (outIdx !== undefined) outT = song.lines[outIdx].start + 0.2;
    if (outT <= inT) outT = inT + 1;
    return { inT: inT, outT: outT };
  }
  /**
   * 自动左右边距（alignMarginPx = 0 时）：按合成画幅自动算，让不同分辨率 / 竖屏画幅的左右留白观感一致。
   * 规则：高 × 15%，再夹在「宽 × 5% ~ 宽 × 15%」之间。
   * 例：1920×1080 → 162px；1080×1920（竖屏）→ 162px；1280×720 → 108px；3840×2160 → 324px。
   */
  function autoAlignMargin(comp) {
    var w = comp.width || 1920;
    var h = comp.height || 1080;
    var m = h * 0.15;
    var lo = w * 0.05;
    var hi = w * 0.15;
    if (m < lo) m = lo;
    if (m > hi) m = hi;
    return Math.round(m * 10) / 10;
  }
  /** 块空对象锚点 x = 对齐边框（居中=中线、左对齐=左边距、右对齐=右边距；和声不改这里） */
  function alignBorderX(comp, cfg, alignBase) {
    var mode = cfg.alignMode || "center";
    var marginCfg = cfg.alignMarginPx;
    var margin = (marginCfg === undefined || marginCfg === null || marginCfg <= 0) ? autoAlignMargin(comp) : marginCfg;
    var originX = alignBase ? alignBase.x : comp.width / 2;
    if (mode === "left") return alignBase ? (originX + margin) : margin;
    if (mode === "right") return alignBase ? (originX - margin) : (comp.width - margin);
    return originX;
  }
  /* 锚点对齐：只改缩放/旋转枢轴，绝不改变排版位置 */
  /** 某角色某轴的有效锚点百分比（-100..100） */
  function anchorPctFor(cfg, role, axis, layerAlignMode) {
    var follow = cfg.anchorFollowAlign !== false;
    if (follow) {
      if (axis === "y") return 0;
      return layerAlignMode === "left" ? -100 : (layerAlignMode === "right" ? 100 : 0);
    }
    var key = "anchor" + role + (axis === "y" ? "YPct" : "XPct");
    var v = cfg[key];
    if (v === undefined || v === null || isNaN(v)) return 0;
    return clampNum(v, -100, 100);
  }
  /**
   * 给文字层设置锚点（相对自身墨迹框），返回 Position 需要补偿的 [dx, dy]。
   * 补偿后视觉位置完全不变：锚点从「墨迹中心」偏移 (dx,dy) 时，Position 也加 (dx,dy)。
   */
  function applyLayerAnchor(layer, pctX, pctY) {
    var r = measure(layer);
    var w = r.width || 0;
    var h = r.height || 0;
    var dx = pctX / 100 * (w / 2);
    var dy = pctY / 100 * (h / 2);
    try {
      prop(layer, "ADBE Anchor Point").setValue([r.left + w / 2 + dx, r.top + h / 2 + dy]);
    } catch (eAnc2) { }
    return [dx, dy];
  }
  /** 行的静态水平位置（主字幕 / 和声按所属主句左边缘对齐） */
  /** 折行续行按「设置的对齐方向」对齐 */
  function wrapRowRightAlign(row, cfg) {
    if (isDuetRow(row, cfg)) return duetAlignOf(cfg) === "right";
    return (cfg.alignMode || "center") === "right";
  }
  /** 续行 x = 与第一视觉行同一条边（左对齐→左缘；右对齐→右缘） */
  function wrapAlignedX(firstX, firstW, rowW, rightAlign) {
    if (rightAlign) return (firstX + firstW / 2) - rowW / 2;
    return (firstX - firstW / 2) + rowW / 2;
  }
  /** 把同一逻辑行的折行续行 x 对齐到第一视觉行的同一条边（按设置方向） */
  function alignWrapRowXs(rows, cfg, xOf, wOf, setX) {
    var firstByLead = {};
    var i;
    for (i = 0; i < rows.length; i += 1) {
      var r0 = rows[i];
      if (r0.isHarmony || r0.isWrap) continue;
      firstByLead[r0.leadIndex] = r0;
    }
    for (i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      if (!row.isWrap || row.isHarmony) continue;
      var fr = firstByLead[row.leadIndex];
      if (!fr) continue;
      var fx = xOf(fr);
      var fw = wOf(fr);
      var rw = wOf(row);
      if (!(fw > 0) || !(rw > 0)) continue;
      setX(row, wrapAlignedX(fx, fw, rw, wrapRowRightAlign(row, cfg)));
    }
  }
  function staticRowGeom(structure, measure, comp, cfg, ui, alignBase) {
    var geom = {};
    var i;
    for (i = 0; i < structure.rows.length; i += 1) {
      var row = structure.rows[i];
      var width = measure.widths[row.lineIndex] || 0;
      var xc = xCenterFor(row, width, comp, cfg, ui, alignBase);
      geom[row.lineIndex] = {
        x: xc, w: width, drawX: xc,
        duet: isDuetRow(row, cfg)
      };
    }
    alignWrapRowXs(structure.rows, cfg,
      function (r) { return geom[r.lineIndex] ? geom[r.lineIndex].x : 0; },
      function (r) { return geom[r.lineIndex] ? geom[r.lineIndex].w : 0; },
      function (r, nx) {
        if (!geom[r.lineIndex]) return;
        geom[r.lineIndex].x = nx;
        geom[r.lineIndex].drawX = nx;
      });
    for (i = 0; i < structure.rows.length; i += 1) {
      var hr = structure.rows[i];
      if (!hr.isHarmony) continue;
      var leadIdx = hr.leadIndex;
      var lg = geom[leadIdx];
      var hg = geom[hr.lineIndex];
      if (!hg) continue;
      var leadX = lg ? lg.x : hg.x;
      var leadW = lg ? lg.w : hg.w;
      var leadDuet = !!(lg && lg.duet);
      hg.drawX = subLineX(subAlignFor(leadDuet, cfg, cfg.harmonyAlignMode || "center", "duetFollowSubLines"),
        leadX, leadW, hg.w,
        (cfg.harmonyAlignOffsetEm === undefined ? 0 : cfg.harmonyAlignOffsetEm) * ui.fontSize);
    }
    return geom;
  }
  /** 翻译相对主字幕行框中心的垂直偏移（行框制，与 applyPlan 里一致） */
  function transOffsetFor(line, cfg, ui) {
    var gapEm = (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm);
    return rowBoxHalf(line, cfg, ui) + gapEm * ui.fontSize + transBoxHalf(cfg, ui);
  }
  /** 计算某个主句块的锚点偏移（块坐标）与被锚定后的块位置 x（包围盒含折行续行） */
  function blockAnchorFor(blockRows, leadIdx, song, cfg, ui, measure, geom, blockX) {
    var leadRow = null;
    var harmRows = [];
    var wrapRows = [];
    var i;
    for (i = 0; i < blockRows.length; i += 1) {
      if (blockRows[i].isHarmony) harmRows.push(blockRows[i]);
      else if (blockRows[i].isWrap) wrapRows.push(blockRows[i]);
      else leadRow = blockRows[i];
    }
    if (!leadRow) return { ax: 0, ay: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
    var lg = geom[leadIdx] || { drawX: blockX, w: 0, x: blockX, duet: false };
    var leadDuet = !!lg.duet;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, any = false;
    function add(xc, yc, w, h) {
      if (!(w > 0) || !(h > 0)) return;
      var l = xc - w / 2, r = xc + w / 2;
      var t = yc - h / 2, b = yc + h / 2;
      if (!any) { minX = l; maxX = r; minY = t; maxY = b; any = true; }
      else {
        if (l < minX) minX = l;
        if (r > maxX) maxX = r;
        if (t < minY) minY = t;
        if (b > maxY) maxY = b;
      }
    }
    var leadLine = leadRow.line;
    var mainW = measure.widths[leadIdx] || 0;
    var mainH = measure.textHeights[leadIdx] || 0;
    var leadRubyH = rubyHeightFor(leadLine, cfg, ui);
    // 主字幕文字中心 = 本块坐标原点 (0,0)；行槽顶相对主句槽顶的偏移用于算和声行位置
    var leadCenterY = leadRubyH + rowPadTop(leadLine, cfg, ui) + rowBoxHalf(leadLine, cfg, ui);
    add(lg.drawX - blockX, 0, mainW, mainH);
    if (leadRubyH > 0) {
      add(lg.drawX - blockX,
        -rowBoxHalf(leadLine, cfg, ui) - rubyGapPx(cfg, ui) - rubyBoxHalf(leadLine, cfg, ui),
        mainW, leadRubyH);
    }
    if (leadRow.trans) {
      var tw = (measure.transWidths && measure.transWidths[leadIdx]) ? measure.transWidths[leadIdx] : 0;
      var th = (measure.transHeights && measure.transHeights[leadIdx]) ? measure.transHeights[leadIdx] : 0;
      var tx = subLineX(subAlignFor(leadDuet, cfg, cfg.transAlignMode || "center", "duetFollowSubLines"),
        lg.x, lg.w, tw,
        (cfg.transAlignOffsetEm === undefined ? 0 : cfg.transAlignOffsetEm) * ui.fontSize);
      add(tx - blockX, transOffsetFor(leadLine, cfg, ui), tw, th);
    }
    // 折行续行：视觉顺序在 lead 之后、其余和声之前（槽顶从 lead 槽底开始累计；含 ruby 的 wrap 行有前置留白）
    if (wrapRows.length > 1) {
      wrapRows.sort(function (a, b) {
        var wa = (a.line.wrapIndex === undefined || a.line.wrapIndex === null) ? 0 : a.line.wrapIndex;
        var wb = (b.line.wrapIndex === undefined || b.line.wrapIndex === null) ? 0 : b.line.wrapIndex;
        if (wa !== wb) return wa - wb;
        return a.lineIndex - b.lineIndex;
      });
    }
    var curWrapTop = lineHeightFor(leadLine, cfg, ui);
    for (i = 0; i < wrapRows.length; i += 1) {
      addHarmRow(wrapRows[i], curWrapTop);
      curWrapTop += lineHeightFor(wrapRows[i].line, cfg, ui);
    }
    // 视觉顺序（与 core computeLayout 一致）：bgFirst 的和声行在主句上方；lead → 折行续行 → 其余和声在下方
    var aboveRows = [];
    var belowRows = [];
    for (i = 0; i < harmRows.length; i += 1) {
      var hr0 = harmRows[i];
      if (hr0.line.bgFirst === true && cfg.harmonyBgFirstEnabled !== false && cfg.harmonyAlwaysBelow !== true) {
        aboveRows.push(hr0);
      } else {
        belowRows.push(hr0);
      }
    }
    var aboveTops = [];
    var cur = 0;
    for (i = aboveRows.length - 1; i >= 0; i -= 1) {
      cur -= lineHeightFor(aboveRows[i].line, cfg, ui);
      aboveTops[i] = cur;
    }
    var belowTops = [];
    var curBelow = curWrapTop;
    for (i = 0; i < belowRows.length; i += 1) {
      belowTops[i] = curBelow;
      curBelow += lineHeightFor(belowRows[i].line, cfg, ui);
    }
    function addHarmRow(hr, slotTopRel) {
      var hg = geom[hr.lineIndex] || { drawX: blockX, w: 0, x: blockX };
      var hw = measure.widths[hr.lineIndex] || 0;
      var hh = measure.textHeights[hr.lineIndex] || 0;
      var rh = rubyHeightFor(hr.line, cfg, ui);
      var relCenter = slotTopRel + rh + rowPadTop(hr.line, cfg, ui) + rowBoxHalf(hr.line, cfg, ui) - leadCenterY;
      add(hg.drawX - blockX, relCenter, hw, hh);
      if (rh > 0) {
        add(hg.drawX - blockX,
          relCenter - rowBoxHalf(hr.line, cfg, ui) - rubyGapPx(cfg, ui) - rubyBoxHalf(hr.line, cfg, ui),
          hw, rh);
      }
      if (hr.trans) {
        var htw = (measure.transWidths && measure.transWidths[hr.lineIndex]) ? measure.transWidths[hr.lineIndex] : 0;
        var hth = (measure.transHeights && measure.transHeights[hr.lineIndex]) ? measure.transHeights[hr.lineIndex] : 0;
        var htx = subLineX(subAlignFor(leadDuet, cfg, cfg.transAlignMode || "center", "duetFollowSubLines"),
          hg.x, hg.w, htw,
          (cfg.transAlignOffsetEm === undefined ? 0 : cfg.transAlignOffsetEm) * ui.fontSize);
        add(htx - blockX, relCenter + transOffsetFor(hr.line, cfg, ui), htw, hth);
      }
    }
    for (i = 0; i < aboveRows.length; i += 1) addHarmRow(aboveRows[i], aboveTops[i]);
    for (i = 0; i < belowRows.length; i += 1) addHarmRow(belowRows[i], belowTops[i]);
    if (!any) { minX = 0; maxX = 0; minY = 0; maxY = 0; }
    var cx = (minX + maxX) / 2;
    var cy2 = (minY + maxY) / 2;
    var halfW = (maxX - minX) / 2;
    var halfH = (maxY - minY) / 2;
    var anchorMode = leadDuet ? duetAlignOf(cfg) : (cfg.alignMode || "center");
    var pctX = anchorPctFor(cfg, "Block", "x", anchorMode);
    var pctY = anchorPctFor(cfg, "Block", "y", anchorMode);
    return {
      ax: cx + pctX / 100 * halfW,
      ay: cy2 + pctY / 100 * halfH,
      minX: minX, maxX: maxX, minY: minY, maxY: maxY
    };
  }
  /**
   * 把整首模拟计划裁到本层窗口：
   * - 窗口起点之前残留的边界关键帧移到窗口起点（否则边缘行会从一个莫名位置开始插值）；
   * - 出场需要窗口末尾的边界帧（稀疏关键帧可能到不了 winOut）。
   */
  function fitPlanWindow(plan, winIn, winOut, cfg) {
    if (!plan) return plan;
    var flds = ["pos", "scale", "opacity", "blur"];
    var fi;
    for (fi = 0; fi < flds.length; fi += 1) {
      var arr = plan.keys[flds[fi]];
      if (!arr || arr.length === 0) continue;
      var kept = [];
      var pre = null;
      var ki;
      for (ki = 0; ki < arr.length; ki += 1) {
        if (arr[ki].t >= winIn - 0.001) kept.push(arr[ki]);
        else pre = arr[ki];
      }
      if (pre && (kept.length === 0 || kept[0].t > winIn + 0.001)) {
        pre.t = winIn;
        kept.unshift(pre);
      }
      if (anyExitEnabled(cfg) && kept.length > 0) {
        var lastK = kept[kept.length - 1];
        if (lastK.t < winOut - 0.01) kept.push({ t: winOut, v: lastK.v });
      }
      plan.keys[flds[fi]] = kept;
    }
    return plan;
  }
  /** 时间点并集（排序 + 去重：间隔 < 0.012s 合并） */
  function unionTimes(timesList) {
    var all = [];
    var i, j;
    for (i = 0; i < timesList.length; i += 1) {
      var arr = timesList[i] || [];
      for (j = 0; j < arr.length; j += 1) all.push(arr[j]);
    }
    all.sort(function (a, b) { return a - b; });
    var out = [];
    for (i = 0; i < all.length; i += 1) {
      if (out.length === 0 || all[i] - out[out.length - 1] > 0.012) out.push(all[i]);
    }
    return out;
  }
  /** 动画段（入场/出场区间）列表，用于决定合成关键帧的缓动类型 */
  function animSegments(tracks) {
    var segs = [];
    for (var i = 0; i < tracks.length; i += 1) {
      var a = tracks[i];
      if (!a) continue;
      if (a.enterOn && a.enterT1 > a.enterT0) segs.push([a.enterT0, a.enterT1]);
      if (a.exitOn && a.exitT1 > a.exitT0) segs.push([a.exitT0, a.exitT1]);
    }
    return segs;
  }
  function inAnimSegments(segs, t) {
    for (var i = 0; i < segs.length; i += 1) {
      if (t >= segs[i][0] - 0.01 && t <= segs[i][1] + 0.01) return true;
    }
    return false;
  }
  /** 数值曲线取值（线性插值，plan 的压缩容差内） */
  function sampleNumTrack(keys, t) {
    return sampleTrackValue(keys, t);
  }
  /**
   * 把"基准曲线 + 动画偏移"合成到同一个 Position 属性上：
   * 动效段内用 LINEAR（解析采样已足够密），布局段保留 BEZIER 缓动（少帧手感）。
   * slim = true（实验 A 写入精简）：先去掉与上一帧完全等值的中间键（等值段插值恒定，视觉不变），
   * 少写键就少一批 setValueAtTime / setInterpolationTypeAtKey 调用。
   */
  function writeComposedPosition(p, times, segs, valueFn, cfg, slim) {
    if (!p || !times || times.length === 0) return 0;
    clearKeys(p);
    var i;
    var useTimes = [];
    var useVals = [];
    for (i = 0; i < times.length; i += 1) {
      var v = valueFn(times[i]);
      if (v === undefined || v === null) continue;
      if (slim === true && useVals.length > 0 && i < times.length - 1 &&
        sameKeyValue(v, useVals[useVals.length - 1])) continue;
      useTimes.push(times[i]);
      useVals.push(v);
    }
    var wrote = 0;
    for (i = 0; i < useTimes.length; i += 1) {
      p.setValueAtTime(useTimes[i], useVals[i]);
      wrote += 1;
    }
    if (wrote < 2) {
      try { p.setValue(p.value); } catch (e0) { }
      return wrote;
    }
    var n = p.numKeys;
    var eased = !(cfg && cfg.easeLineKeys === false);
    var inInf = clampNum(cfg && cfg.easeIn === undefined ? 33 : cfg.easeIn, 0.1, 100);
    var outInf = clampNum(cfg && cfg.easeOut === undefined ? 33 : cfg.easeOut, 0.1, 100);
    var amount = clampNum(cfg && cfg.easeAmount === undefined ? 100 : cfg.easeAmount, 0, 100) / 100;
    inInf = clampNum(inInf * amount, 0.1, 100);
    outInf = clampNum(outInf * amount, 0.1, 100);
    var dim = 1;
    try {
      var sample = p.value;
      if (sample && sample.length !== undefined) dim = sample.length > 0 ? sample.length : 1;
    } catch (eDim) { dim = 1; }
    function makeEaseArr(inf) {
      var arr = [];
      for (var d = 0; d < dim; d += 1) arr.push(new KeyframeEase(0, inf));
      return arr;
    }
    function segType(segIndex) {
      if (!eased) return "linear";
      var mid = (useTimes[segIndex - 1] + useTimes[segIndex]) / 2;
      return inAnimSegments(segs, mid) ? "linear" : "bezier";
    }
    var inArr = null;
    var outArr = null;
    try { inArr = makeEaseArr(inInf); outArr = makeEaseArr(outInf); } catch (eArr) { }
    for (var k = 1; k <= n; k += 1) {
      var inType = (k > 1 && segType(k - 1) === "bezier") ? KeyframeInterpolationType.BEZIER : KeyframeInterpolationType.LINEAR;
      var outType = (k < n && segType(k) === "bezier") ? KeyframeInterpolationType.BEZIER : KeyframeInterpolationType.LINEAR;
      try { p.setInterpolationTypeAtKey(k, inType, outType); } catch (eType) { }
      if (inArr && (inType === KeyframeInterpolationType.BEZIER || outType === KeyframeInterpolationType.BEZIER)) {
        try { p.setTemporalEaseAtKey(k, inArr, outArr); } catch (eEase) { }
      }
    }
    return n;
  }
  /* 间奏点（AMLL interlude dots）：长间隔时 3 个圆点依次点亮 / 呼吸 / 退场 */
  function removeInterludeDotLayers(comp) {
    var marker = PREFIX + "dots ";
    var victims = [];
    var n = 0;
    try { n = comp.layers.length; } catch (e) { n = 0; }
    for (var i = 1; i <= n; i += 1) {
      var layer = null;
      try { layer = comp.layer(i); } catch (e2) { layer = null; }
      if (!layer) continue;
      var nm = "";
      try { nm = String(layer.name || ""); } catch (e3) { nm = ""; }
      if (nm.indexOf(marker) === 0) victims.push(layer);
    }
    for (var v = 0; v < victims.length; v += 1) {
      try { victims[v].remove(); } catch (eR) { }
    }
    return victims.length;
  }
  /** 间奏点中心 x：跟随「下一行实际对齐方式」（对唱跟随 duetAlignMode），默认左对齐 */
  function interludeXFor(comp, cfg, ui, alignBase, totalW, mode) {
    var marginCfg = cfg.alignMarginPx;
    var margin = (marginCfg === undefined || marginCfg === null || marginCfg <= 0) ? autoAlignMargin(comp) : marginCfg;
    var originX = alignBase ? alignBase.x : comp.width / 2;
    var left = alignBase ? (alignBase.x + margin) : margin;
    var right = alignBase ? (alignBase.x - margin) : (comp.width - margin);
    var m = mode || "left";
    if (m === "right") return right - totalW / 2;
    if (m === "center") return originX;
    return left + totalW / 2;
  }
  /**
   * 间奏圆点层：优先「纯色层 + 圆形蒙版」（不依赖字体里是否有 ● 字形；
   * 某些 AE 默认/中文字体没有 U+25CF，会生成看不见的文字层）。
   * 失败时回退到文字层 “●”（旧行为）。
   */
  function addDotLayer(comp, dia, color, name, warnings) {
    var layer = null;
    try {
      layer = comp.layers.addSolid(color, name, dia, dia, 1);
    } catch (eSolid) {
      layer = null;
      if (warnings) warnings.push("间奏圆点纯色层创建失败（改为文字回退）：" + eSolid.message);
    }
    if (layer) {
      try { layer.name = name; } catch (eName) { }
      try { prop(layer, "ADBE Anchor Point").setValue([dia / 2, dia / 2]); } catch (eAnc) { }
      try {
        var mg = layer.property("ADBE Mask Parade");
        var atom = mg.addProperty("ADBE Mask Atom");
        var r = dia / 2;
        var kk = r * 0.5522847498;
        var shp = new Shape();
        shp.vertices = [[r, 0], [dia, r], [r, dia], [0, r]];
        shp.inTangents = [[-kk, 0], [0, -kk], [kk, 0], [0, kk]];
        shp.outTangents = [[kk, 0], [0, kk], [-kk, 0], [0, -kk]];
        shp.closed = true;
        atom.property("ADBE Mask Shape").setValue(shp);
        try { atom.maskMode = MaskMode.ADD; } catch (eMM) { try { atom.property("ADBE Mask Mode").setValue(1); } catch (eMM2) { } }
        try { atom.property("ADBE Mask Feather").setValue([0, 0]); } catch (eMF) { }
      } catch (eMask) {
        if (warnings) warnings.push("间奏圆点蒙版创建失败（退化为方块）：" + eMask.message);
      }
      return layer;
    }
    var fallback = null;
    try { fallback = addTextLayer(comp, "●", dia / 0.78, color, name); } catch (eT) { fallback = null; }
    if (fallback) {
      try {
        var rr = measure(fallback);
        prop(fallback, "ADBE Anchor Point").setValue([rr.left + rr.width / 2, rr.top + rr.height / 2]);
      } catch (eA2) { }
    } else if (warnings) {
      warnings.push("间奏圆点层创建失败：solid 与文字层都不可用");
    }
    return fallback;
  }
  function applyInterludeDots(comp, structure, song, cfg, ui, alignBase, alignShiftY, warnings, plan) {
    removeInterludeDotLayers(comp);
    if (cfg.interludeEnabled === false) return 0;
    if (!AmllCore.interludeDotsSnapshot) return 0;
    var ils = song.interludes || [];
    if (ils.length === 0) return 0;
    var hz = cfg.bakeSampleHz || 15;
    if (hz < 10) hz = 10;
    if (hz > 30) hz = 30;
    var dotSizeEm = cfg.interludeDotSizeEm === undefined ? 0.38 : cfg.interludeDotSizeEm;
    var gapEm = cfg.interludeDotGapEm === undefined ? 0.18 : cfg.interludeDotGapEm;
    // AE 的 addSolid 尺寸必须是整数：取整（否则 addSolid 会失败 → 回退文字层「●」，字体缺字形时不可见）
    var dotDia = Math.max(2, Math.round(ui.fontSize * dotSizeEm));
    var gap = ui.fontSize * gapEm;
    var totalW = dotDia * 3 + gap * 2;
    // 间奏点中心：AMLL 焦点 35% 再上移约 0.1em（容器 padding 折算）
    var focusY = comp.height * (cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition) + (alignShiftY || 0) - ui.fontSize * 0.1;
    var color = cfg.interludeDotColor || ui.brightColor || [1, 1, 1];
    // 不透明度只乘到呼吸/入场淡化的输出上，不改 core 时间曲线、几何位置和亮度色值
    var dotOpacityCfg = cfg.interludeDotOpacity === undefined ? 1 : Number(cfg.interludeDotOpacity);
    if (!isFinite(dotOpacityCfg)) dotOpacityCfg = 1;
    dotOpacityCfg = clampNum(dotOpacityCfg, 0, 1);
    var made = 0;
    for (var i = 0; i < ils.length; i += 1) {
      var il = ils[i];
      var start = il.startTime;
      var end = il.endTime;
      if (!(end > start)) continue;
      var delay = il.anchorLineIndex === -1 ? 0 : 500;
      var body = (end - start) * 1000 - delay - 1000;
      if (body < 910) continue;   // 连进退场都不足 → AMLL 直接不显示
      var nextDuet = false;
      var ni = il.anchorLineIndex + 1;
      if (ni >= 0 && ni < song.lines.length) nextDuet = !!(song.lines[ni].isDuet && cfg.duetEnabled !== false);
      // 间奏点跟随「下一句的实际对齐方式」：对唱句用 duetAlignMode（默认右对齐），否则用全局对齐
      var dotAlignMode = cfg.alignMode || "left";
      if (nextDuet && cfg.interludeFollowDuet !== false) dotAlignMode = duetAlignOf(cfg);
      var x = interludeXFor(comp, cfg, ui, alignBase, totalW, dotAlignMode);
      var nn = (i + 1 < 10 ? "0" : "") + (i + 1);
      var animName = PREFIX + "dots " + nn + " anim";
      var anim = ensureNull(comp, animName, structure.lyrics, BLOCK_LABEL, [0, 0], [x, focusY]);
      var dots = [];
      var k;
      for (k = 0; k < 3; k += 1) {
        var dotName = PREFIX + "dots " + nn + " " + (k + 1);
        var dot = null;
        try { dot = addDotLayer(comp, dotDia, color, dotName, warnings); } catch (eDot) { dot = null; }
        if (!dot) continue;
        try { dot.parent = anim; } catch (eDp) { }
        try { prop(dot, "ADBE Position").setValue([(k - 1) * (dotDia + gap), 0]); } catch (eDpos) { }
        try {
          if (cfg.trimLayerRange !== false) {
            dot.inPoint = Math.max(0, start - 0.03);
            dot.outPoint = end + 0.03;
          }
        } catch (eDio) { }
        try { dot.moveToBeginning(); } catch (eDm) { }
        dots.push(dot);
        made += 1;
        if (plan && plan.interludeLayers) plan.interludeLayers.push(dot);
      }
      // 采样动画（opacity/scale/三点各自透明度）
      var times = [];
      var step = 1 / hz;
      var t = start;
      var guard = 0;
      while (t < end - 1e-6 && guard < 6000) {
        times.push(t);
        t += step;
        guard += 1;
      }
      times.push(end);
      var opKeys = [];
      var scKeys = [];
      var dotKeys = [[], [], []];
      for (var ti = 0; ti < times.length; ti += 1) {
        var tt = times[ti];
        var snap = null;
        try { snap = AmllCore.interludeDotsSnapshot(tt, start, end, il.anchorLineIndex, {}); } catch (eSnap) { snap = null; }
        if (!snap) continue;
        opKeys.push({ t: tt, v: (snap.active ? snap.opacity : 0) * 100 * dotOpacityCfg });
        var sc = (snap.active ? snap.scale : 1) * 100;
        scKeys.push({ t: tt, v: [sc, sc] });
        var dops = snap.dotOpacities || [0, 0, 0];
        for (k = 0; k < 3; k += 1) dotKeys[k].push({ t: tt, v: (snap.active ? (dops[k] || 0) : 0) * 100 * dotOpacityCfg });
      }
      if (opKeys.length > 1) {
        try { setLinearKeys(prop(anim, "ADBE Opacity"), opKeys, function (kk) { return kk.v; }); } catch (eAo) { }
        try { setLinearKeys(prop(anim, "ADBE Scale"), scKeys, function (kk) { return kk.v; }); } catch (eAs) { }
        for (k = 0; k < dots.length && k < 3; k += 1) {
          try { setLinearKeys(prop(dots[k], "ADBE Opacity"), dotKeys[k], function (kk) { return kk.v; }); } catch (eDo) { }
        }
      }
      try {
        if (cfg.trimLayerRange !== false) {
          anim.inPoint = Math.max(0, start - 0.03);
          anim.outPoint = end + 0.03;
        }
      } catch (eAio) { }
      // 诊断：回读第 1 组间奏点在 AE 里的真实属性，便于定位「看不到三点」类问题
      if (i === 0 && dots.length > 0) {
        try {
          var ap = prop(anim, "ADBE Position").value;
          var aa = prop(anim, "ADBE Anchor Point").value;
          var aop = prop(anim, "ADBE Opacity");
          var d0 = dots[0];
          var dp = prop(d0, "ADBE Position").value;
          var da = prop(d0, "ADBE Anchor Point").value;
          var dop = prop(d0, "ADBE Opacity");
          var dtxt = "";
          try { dtxt = textDocProp(d0).value.text; } catch (eDt) { }
          // Scale 回读：AE Scale 是百分比，圆点大小 ≈ 直径 × scale%（<10% 只剩几个像素 → 看不见）
          var scNow = -1;
          var prevT3 = 0;
          try { prevT3 = comp.time; } catch (ePT3) { }
          try {
            var probeT3 = Math.min((comp.duration || 1e9) - 0.001, start + Math.min(2, (end - start) / 2));
            if (!(probeT3 > 0)) probeT3 = 0;
            comp.time = probeT3;
            scNow = prop(anim, "ADBE Scale").value[0];
          } catch (eScProbe) { }
          try { comp.time = prevT3; } catch (ePT4) { }
          var fmtPair = function (arr) { return "[" + round1(arr[0]) + "," + round1(arr[1]) + "]"; };
          logTrace(ui, "间奏点诊断(第1组)：anim in/out " + round1(anim.inPoint) + "/" + round1(anim.outPoint) +
            " pos" + fmtPair(ap) + " anchor" + fmtPair(aa) + " opacity键 " + aop.numKeys +
            " · scale@+2s " + round1(scNow) + "%（100% = 原始直径 " + dotDia + "px）" +
            "；dot1 pos" + fmtPair(dp) + " anchor" + fmtPair(da) + " opacity键 " + dop.numKeys +
            " 文本「" + dtxt + "」父级 " + (d0.parent ? d0.parent.name : "?"));
        } catch (eDotsLog) { }
      }
      if (plan && plan.interludeLayers) plan.interludeLayers.push(anim);
      made += 1;
    }
    return made;
  }
  /**
   * 诊断：在 AE 合成标记上标出每句主歌词开始时间（配合音频波形校准时间轴）。
   * - 只标 role="lead" 的行（跳过 wrap 续行/和声/翻译）；
   * - 时间用「首字开始」（<p begin> 可能更早）；
   * - 同一时间的 AE 标记会被覆盖，不主动清旧标记（避免删掉用户自己加的标记）。
   */
  function applyCompMarkers(comp, song, cfg, ui) {
    if (cfg.markersEnabled !== true) return 0;
    var markerProp = null;
    try { markerProp = comp.markerProperty; } catch (eMp0) { markerProp = null; }
    if (!markerProp || !markerProp.setValueAtTime) return 0;
    var made = 0;
    for (var i = 0; i < song.lines.length; i += 1) {
      var ln = song.lines[i];
      if (ln.role !== "lead") continue;
      var t = ln.start;
      if (ln.chars && ln.chars.length > 0 && typeof ln.chars[0].start === "number" && ln.chars[0].start > 0) {
        t = ln.chars[0].start;
      }
      var idx = (i + 1 < 10 ? "0" : "") + (i + 1);
      var label = PREFIX + "mark " + idx + " " + nameSnippet(ln.text);
      try {
        markerProp.setValueAtTime(t, new MarkerValue(label));
        made += 1;
      } catch (eMk) {
        break;
      }
    }
    return made;
  }
  function applyPlan(comp, structure, song, measure, cfg, ui, warnings, reportStep, selected, applyOpts) {
    applyOpts = applyOpts || {};
    var applyMode = applyOpts.mode || "full";
    var onlyLines = applyOpts.onlyLines || null;
    var skipVisuals = (applyMode === "transform");   // 增量：只重写位置/旋转/锚点
    var fps = comp.frameRate || 30;
    var heights = [];
    var i;
    for (i = 0; i < song.lines.length; i += 1) heights.push(lineHeightFor(song.lines[i], cfg, ui));
    // 对齐基准：默认画面居中；开「对齐到选中空图层」且有选中空图层时用它的位置当基准（D5）
    var alignBase = resolveAlignBase(comp, cfg, ui, warnings);
    var alignShiftY = alignBase
      ? (alignBase.y - comp.height * (cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition))
      : 0;
    var blockX = alignBorderX(comp, cfg, alignBase);
    var marginCfg0 = cfg.alignMarginPx;
    var autoMarginOn = (marginCfg0 === undefined || marginCfg0 === null || marginCfg0 <= 0);
    logTrace(ui, "对齐边距：" + (autoMarginOn
      ? ("自动 " + round1(autoAlignMargin(comp)) + "px（画幅 " + comp.width + "×" + comp.height + "：高×15%，限宽 5%~15%）")
      : ("手动 " + round1(marginCfg0) + "px")) + " · 对齐=" + (cfg.alignMode || "center"));
    // 静态水平几何（锚点包围盒 / 和声相对对齐都要用；在写关键帧之前算好）
    var rowGeom = staticRowGeom(structure, measure, comp, cfg, ui, alignBase);
    // 全局块路径（B）：写在 AMLL Lyrics 位置关键帧上（X/Y 都为 0 = 不生效、不碰 Lyrics）
    var pathInfo = applyGlobalPath(comp, structure, song, cfg, ui);
    if (structure.rows.length === 0) {
      logTrace(ui, "没有勾选行：不模拟、不写关键帧（只保留 Master / Lyrics）");
      if (reportStep) reportStep("无勾选行");
      return null;
    }
    // 时间基准：只按歌词文件时间，不依赖合成时长（允许图层/关键帧越界，D2）
    var simDuration = Math.max(4, song.duration + 4);
    var simFrames = Math.ceil((simDuration + 4) * fps);
    tickPhase(ui, "模拟动效：" + round1(simDuration) + "s / 约 " + simFrames + " 帧 @" + fps + "fps");
    var tSim = nowMs();
    var plan = AmllCore.simulate(song, {
      fps: fps,
      config: cfg,
      viewportHeight: comp.height,
      viewportWidth: comp.width,
      lineHeights: heights,
      duration: simDuration,
      sampleHz: cfg.bakeSampleHz,
      activeLines: selected,
      interludeHeight: ui.fontSize * (cfg.interludeHeightEm === undefined ? 2.1 : cfg.interludeHeightEm)
    });
    logTrace(ui, "模拟完成：用时 " + (nowMs() - tSim) + "ms");
    plan.glowLayers = [];        // 长音高光层（下方逐行创建时收集，供返回/统计）
    plan.rubyLayers = [];
    plan.interludeLayers = [];
    // 每行实际 x / 宽度：翻译/和声要相对「主字幕边框」对齐
    var rowX = [];
    var rowW = [];
    var blockInfo = {};
    /* 1) 主句块空对象：Position = 布局位移 + 主入场/出场 + 推动 A */
    for (i = 0; i < structure.blocks.length; i += 1) {
      var blk = structure.blocks[i];
      var leadIdx = blk.leadIndex;
      var leadLine = song.lines[leadIdx];
      var bw = windowFor(song, cfg, leadIdx);
      var leadPlan = fitPlanWindow(windowPlan(plan.lines[leadIdx], bw.inT, bw.outT), bw.inT, bw.outT, cfg);
      // 块位置 = 主字幕文字行框中心（不是槽位中心）：槽顶 + 半行距 + 主字幕行框半高。
      // 槽位在 core 里按「组居中对齐」摆放，所以有翻译/和声时主字幕会自然高于 35% 线（AMLL 行为）。
      var leadBoxTopRel = rubyHeightFor(leadLine, cfg, ui) + rowPadTop(leadLine, cfg, ui) + rowBoxHalf(leadLine, cfg, ui);
      // 锚点对齐：块锚点 = 本块所有子行静态包围盒 × 百分比（只改缩放/旋转中心）；
      // 块 Position 同步加锚点偏移 → 子层相对坐标不用动，排版完全不变。
      var blockRows = [];
      var bri;
      for (bri = 0; bri < structure.rows.length; bri += 1) {
        if (structure.rows[bri].leadIndex === leadIdx) blockRows.push(structure.rows[bri]);
      }
      var anchorInfo = blockAnchorFor(blockRows, leadIdx, song, cfg, ui, measure, rowGeom, blockX);
      var baseTrack = [];
      var baseTimes = [];
      var posKeys = (leadPlan.keys && leadPlan.keys.pos) ? leadPlan.keys.pos : [];
      var bk;
      for (bk = 0; bk < posKeys.length; bk += 1) {
        baseTrack.push({ t: posKeys[bk].t, v: posKeys[bk].v + leadBoxTopRel + alignShiftY });
        baseTimes.push(posKeys[bk].t);
      }
      var blockLineEnd = (leadLine.end !== undefined && leadLine.end > leadLine.start)
        ? leadLine.end
        : ((leadIdx + 1 < song.lines.length) ? song.lines[leadIdx + 1].start : song.duration);
      // 逻辑行结束 = 本块所有视觉行（lead + 折行续行）的最大 end（折行后 lead 的 end 只到第一视觉行末字）
      for (bri = 0; bri < blockRows.length; bri += 1) {
        var brEnd = blockRows[bri].line.end;
        if (brEnd !== undefined && brEnd > blockLineEnd) blockLineEnd = brEnd;
      }
      if (blockLineEnd <= leadLine.start) blockLineEnd = leadLine.start + 0.5;
      var bEnterExit = animTransform(cfg, ui, leadLine.start, bw.outT, "main");
      var bPush = pushAnim(cfg, ui, leadLine.start, blockLineEnd);
      var bAdj = adjacentLadderFn(cfg, ui, song, leadIdx);
      var bTracks = [bEnterExit, bPush];
      var bTimes = unionTimes([baseTimes, animKeyTimes(bTracks, bw.inT, bw.outT),
        adjacentKeyTimes(cfg, song, leadIdx, bw.inT, bw.outT)]);
      var bSegs = animSegments(bTracks);
      // 锚点必须在写关键帧之前设置（块锚点 = 包围盒百分比点）
      try { prop(blk.anim, "ADBE Anchor Point").setValue([anchorInfo.ax, anchorInfo.ay]); } catch (eAnc) { }
      var nBlock = writeComposedPosition(prop(blk.anim, "ADBE Position"), bTimes, bSegs, function (t) {
        var adj = bAdj.at(t);
        return [
          blockX + anchorInfo.ax + bEnterExit.dx(t) + bPush.dx(t) + adj[0],
          sampleNumTrack(baseTrack, t) + anchorInfo.ay + bEnterExit.dy(t) + bPush.dy(t) + adj[1]
        ];
      }, cfg, ui.slimWrites === true);
      // 阶梯旋转：写在块空对象上（整句组绕块锚点旋转）
      var nRot = 0;
      var rotProp = null;
      try { rotProp = prop(blk.anim, "ADBE Rotate Z"); } catch (eRot) { rotProp = null; }
      if (rotProp) {
        if (bAdj.rotOn) {
          nRot = writeComposedPosition(rotProp, bTimes, bSegs, function (t) { return bAdj.rotAt(t); }, cfg, ui.slimWrites === true);
        } else {
          try { rotProp.setValue(0); } catch (eRot0) { }
        }
      }
      blockInfo[leadIdx] = {
        anim: blk.anim, animName: blk.animName, blockX: blockX,
        baseTrack: baseTrack, winIn: bw.inT, winOut: bw.outT
      };
      logTrace(ui, "主句块 " + blk.animName + "：窗口 " + round1(bw.inT) + "s→" + round1(bw.outT) +
        "s · 位置关键帧 " + nBlock + (nRot ? " · 旋转" + nRot : "") +
        (bEnterExit.on ? " · " + bEnterExit.label : "") + (bPush.on ? " · 单句轨迹" : "") +
        (bAdj.on ? " · " + bAdj.label : "") +
        " · 锚点 (" + round1(anchorInfo.ax) + "," + round1(anchorInfo.ay) + ")");
    }
    var wipeFirstWrapLogged = false;
    /* 2) 逐行写文字层（相对位置 / 透明度 / 缩放 / 效果） */
    // 先两遍算好每行 x / 宽度：前置和声行在 array 里排在其主句之前，
    // 逐行边算边取会导致子行对齐拿到 undefined（回退成自身 x，位置错）。
    for (i = 0; i < structure.rows.length; i += 1) {
      var preRow = structure.rows[i];
      var preW = measure.widths[preRow.lineIndex];
      rowX[preRow.lineIndex] = xCenterFor(preRow, preW, comp, cfg, ui, alignBase);
      rowW[preRow.lineIndex] = preW;
    }
    alignWrapRowXs(structure.rows, cfg,
      function (r) { return rowX[r.lineIndex] || 0; },
      function (r) { return rowW[r.lineIndex] || 0; },
      function (r, nx) { rowX[r.lineIndex] = nx; });
    var leadInk = {};
    for (i = 0; i < structure.rows.length; i += 1) {
      var lkRow = structure.rows[i];
      if (lkRow.isHarmony || lkRow.isWrap) continue;
      var lkActualW = 0;
      try { lkActualW = measure(lkRow.dim).width; } catch (eLkW) { lkActualW = 0; }
      if (!(lkActualW > 0)) lkActualW = rowW[lkRow.lineIndex] || 0;
      var lkMode = cfg.alignMode || "center";
      if (isDuetRow(lkRow, cfg)) lkMode = duetAlignOf(cfg);
      var lkPct = anchorPctFor(cfg, "Main", "x", lkMode);
      var lkX = rowX[lkRow.lineIndex] !== undefined ? rowX[lkRow.lineIndex] : 0;
      var lkW = rowW[lkRow.lineIndex] || lkActualW;
      var lkInfo = { left: 0, right: 0, center: 0, w: lkActualW };
      if (lkPct >= 99.5) { lkInfo.right = lkX + lkW / 2; lkInfo.left = lkInfo.right - lkActualW; }
      else if (lkPct <= -99.5) { lkInfo.left = lkX - lkW / 2; lkInfo.right = lkInfo.left + lkActualW; }
      else { lkInfo.left = lkX - lkActualW / 2; lkInfo.right = lkX + lkActualW / 2; }
      lkInfo.center = (lkInfo.left + lkInfo.right) / 2;
      lkInfo.plannedLeft = lkX - lkW / 2;
      lkInfo.plannedRight = lkX + lkW / 2;
      lkInfo.shiftLeft = lkInfo.left - lkInfo.plannedLeft;
      lkInfo.shiftRight = lkInfo.right - lkInfo.plannedRight;
      lkInfo.shiftCenter = lkInfo.center - lkX;
      leadInk[lkRow.lineIndex] = lkInfo;
    }
    for (i = 0; i < structure.rows.length; i += 1) {
      var row = structure.rows[i];
      var li = row.lineIndex;
      // 增量（lines 模式）：不在受影响范围内的行直接跳过，不重写任何属性
      if (onlyLines && !onlyLines[li]) {
        if (reportStep) reportStep("跳过第 " + (li + 1) + " 句（未受影响）");
        continue;
      }
      var w = windowFor(song, cfg, li);
      var winIn = w.inT;
      var winOut = w.outT;
      var linePlan = fitPlanWindow(windowPlan(plan.lines[li], winIn, winOut), winIn, winOut, cfg);
      var info = blockInfo[row.leadIndex];
      var rowBlockX = info ? info.blockX : blockX;
      var rowBlockBase = info ? info.baseTrack : null;
      var width = measure.widths[li];
      var xCenter = rowX[li] === undefined ? xCenterFor(row, width, comp, cfg, ui, alignBase) : rowX[li];
      rowX[li] = xCenter;
      rowW[li] = width;
      // 所属主句是否对唱行（决定和声/翻译子行是否跟随右对齐）
      var rowLeadDuet = false;
      if (row.leadIndex >= 0 && song.lines[row.leadIndex]) {
        rowLeadDuet = !!(song.lines[row.leadIndex].isDuet && cfg.duetEnabled !== false);
      }
      var drawX = xCenter;
      if (row.isHarmony && cfg.harmonyAlignMode) {
        var leadIdx2 = row.leadIndex;
        var leadX = (leadIdx2 >= 0 && rowX[leadIdx2] !== undefined) ? rowX[leadIdx2] : xCenter;
        var leadW = (leadIdx2 >= 0 && rowW[leadIdx2] !== undefined) ? rowW[leadIdx2] : width;
        drawX = subLineX(subAlignFor(rowLeadDuet, cfg, cfg.harmonyAlignMode, "duetFollowSubLines"),
          leadX, leadW, width,
          (cfg.harmonyAlignOffsetEm === undefined ? 0 : cfg.harmonyAlignOffsetEm) * ui.fontSize);
      }
      var dim = row.dim;
      var bright = row.bright;
      var trans = row.trans;
      var rowRole = row.isHarmony ? "harmony" : "main";
      var animRow = animTransform(cfg, ui, row.line.start, winOut, rowRole);
      var animTrans = animTransform(cfg, ui, row.line.start, winOut, "trans");
      var rowExtraTimes = animSegmentTimes(animRow, winIn, winOut, 6);
      var transExtraTimes = animSegmentTimes(animTrans, winIn, winOut, 6);
      var tRow = nowMs();
      // 分项耗时：生成慢在 AE 属性写入次数，按阶段计时便于定位瓶颈
      var tPos = 0;
      var tVis = 0;
      var tTrans = 0;
      var tWipe = 0;
      var tEmph = 0;
      var floatStat = null;
      tickPhase(ui, "写关键帧 " + (i + 1) + "/" + structure.rows.length + "（第 " + (li + 1) + " 句）");
      logTrace(ui, "  第 " + (li + 1) + " 句：窗口 " + round1(winIn) + "s→" + round1(winOut) +
        "s · 所属块 " + row.animName + " · scale " + linePlan.keys.scale.length + " / opacity " + linePlan.keys.opacity.length +
        " · " + (animRow.on ? animRow.label : "无入出场"));
      // 重新应用时先清掉本工具管理的动画器（强调 / 上浮），避免越叠越多
      // 增量更新：transform 模式只改位置/锚点，视觉层与动画器都不动
      if (!skipVisuals) {
        clearAnimators(dim);
        clearAnimators(bright);
      }
      // 锚点对齐：只改缩放/旋转中心，Position 同步补偿 → 排版不变。
      // 主字幕 / 和声用各自的相对对齐方式；翻译用翻译对齐方式；Y 默认居中。
      var mainAnchorMode = row.isHarmony ? (cfg.harmonyAlignMode || "center") : (cfg.alignMode || "center");
      if (isDuetRow(row, cfg)) mainAnchorMode = duetAlignOf(cfg);
      else if (row.isHarmony && rowLeadDuet && cfg.duetFollowSubLines !== false) mainAnchorMode = duetAlignOf(cfg);
      if (row.isWrap && cfg.anchorFollowAlign !== false) {
        mainAnchorMode = wrapRowRightAlign(row, cfg) ? "right" : "left";
      }
      var mainRole = row.isHarmony ? "Harmony" : "Main";
      var mainPctX = anchorPctFor(cfg, mainRole, "x", mainAnchorMode);
      var mainPctY = anchorPctFor(cfg, mainRole, "y", mainAnchorMode);
      var anchorM = applyLayerAnchor(dim, mainPctX, mainPctY);
      applyLayerAnchor(bright, mainPctX, mainPctY);
      var anchorT = [0, 0];
      var tPctX = 0;
      var tPctY = 0;
      if (trans) {
        var transAnchorMode = subAlignFor(rowLeadDuet, cfg, cfg.transAlignMode || "center", "duetFollowSubLines");
        tPctX = anchorPctFor(cfg, "Trans", "x", transAnchorMode);
        tPctY = anchorPctFor(cfg, "Trans", "y", transAnchorMode);
        anchorT = applyLayerAnchor(trans, tPctX, tPctY);
      }
      // 位置：主字幕 / 翻译 = 相对静态；和声行 / 折行续行 = 相对动态（自身槽位中心 − 主句块布局）
      var nPosRel = 0;
      var nHarmPos = 0;
      var relXForRow = drawX - rowBlockX;
      var harmRelYFn = null;       // 和声行 / 折行续行动态 y（注音层跟随用）
      var harmTimesAll = null;
      var harmSegsR = null;
      if (!row.isHarmony && !row.isWrap) {
        var relX = edgeAlignedRelX(drawX, width, mainPctX, rowBlockX, anchorM[0]);
        relXForRow = relX - anchorM[0];   // 注音层按「墨迹中心」相对块定位 → 用实际位置反推中心
        try { prop(dim, "ADBE Position").setValue([relX, anchorM[1]]); } catch (eP1) { }
        try { prop(bright, "ADBE Position").setValue([relX, anchorM[1]]); } catch (eP2) { }
        nPosRel = 1;
      } else {
        var harmTrack = [];
        var harmTimes = [];
        var hk = (linePlan.keys && linePlan.keys.pos) ? linePlan.keys.pos : [];
        var hi;
        for (hi = 0; hi < hk.length; hi += 1) {
          // 文字行框中心 = 自己的槽顶 + 行内上边距 + 行框半高（与主字幕同一套组居中模型）
          harmTrack.push({
            t: hk[hi].t,
            v: hk[hi].v + rubyHeightFor(row.line, cfg, ui) + rowPadTop(row.line, cfg, ui) + rowBoxHalf(row.line, cfg, ui) + alignShiftY
          });
          harmTimes.push(hk[hi].t);
        }
        var leadTimes = [];
        if (rowBlockBase) {
          for (hi = 0; hi < rowBlockBase.length; hi += 1) leadTimes.push(rowBlockBase[hi].t);
        }
        // 这里拿「自身透明度 / 常态背景透明度」当折叠进度 fold∈[0,1]：折叠时 y 收进所属主行中心、
        var foldOn = !!row.isHarmony && cfg.harmonyCollapseWhenPlaying !== false;
        var bgBaseOp = cfg.opacityBackground;
        if (!(bgBaseOp > 0.05)) bgBaseOp = 0.42;
        var opTrackFold = linePlan.keys.opacity || [];
        var foldAt = null;
        var foldTimes = [];
        if (foldOn && opTrackFold.length > 0) {
          foldAt = function (t) {
            var op = sampleNumTrack(opTrackFold, t);
            var f = op / bgBaseOp;
            return f < 0 ? 0 : (f > 1 ? 1 : f);
          };
          for (hi = 0; hi < opTrackFold.length; hi += 1) foldTimes.push(opTrackFold[hi].t);
        }
        var hTimesAll = unionTimes([harmTimes, leadTimes, foldTimes, animKeyTimes([animRow], winIn, winOut)]);
        var hSegs = animSegments([animRow]);
        var harmRelY = function (t) {
          var hv = sampleNumTrack(harmTrack, t);
          var lv = rowBlockBase ? sampleNumTrack(rowBlockBase, t) : 0;
          var rel = hv - lv;
          if (foldAt) rel *= foldAt(t);
          return rel;
        };
        harmRelYFn = harmRelY;
        harmTimesAll = hTimesAll;
        harmSegsR = hSegs;
        var gInk = leadInk[row.leadIndex];
        var harmBaseX = null;
        if (gInk && (row.isWrap || row.isHarmony)) {
          var placeShift = 0;
          if (row.isWrap) {
            placeShift = wrapRowRightAlign(row, cfg) ? gInk.shiftRight : gInk.shiftLeft;
          } else {
            var hSubMode = subAlignFor(rowLeadDuet, cfg, cfg.harmonyAlignMode || "center", "duetFollowSubLines");
            placeShift = hSubMode === "right" ? gInk.shiftRight
              : (hSubMode === "center" ? gInk.shiftCenter : gInk.shiftLeft);
          }
          harmBaseX = edgeAlignedRelX(drawX, width, mainPctX, rowBlockX, anchorM[0]) + placeShift;
        }
        if (harmBaseX === null) harmBaseX = edgeAlignedRelX(drawX, width, mainPctX, rowBlockX, anchorM[0]);
        relXForRow = harmBaseX - anchorM[0];   // 注音层按墨迹中心相对块定位
        nHarmPos = writeComposedPosition(prop(dim, "ADBE Position"), hTimesAll, hSegs, function (t) {
          return [harmBaseX + animRow.dx(t), harmRelY(t) + anchorM[1] + animRow.dy(t)];
        }, cfg, ui.slimWrites === true);
        writeComposedPosition(prop(bright, "ADBE Position"), hTimesAll, hSegs, function (t) {
          return [harmBaseX + animRow.dx(t), harmRelY(t) + anchorM[1] + animRow.dy(t)];
        }, cfg, ui.slimWrites === true);
        nPosRel = nHarmPos;
      }
      tPos = nowMs();
      // 增量更新：transform 模式跳过视觉属性（关键帧保持原样，省掉大量 setValueAtTime）
      var nScale = 0;
      var nScaleB = 0;
      var nOpacity = 0;
      var nOpacityB = 0;
      var scaleKeys = linePlan.keys.scale;
      var scaleFold = null;
      if (row.isHarmony && foldAt) {
        scaleKeys = mergedKeys(linePlan.keys.scale, foldTimes);
        scaleFold = function (t) { return 0.8 + 0.2 * foldAt(t); };
      }
      if (!skipVisuals) {
      nScale = setEasedKeys(prop(dim, "ADBE Scale"), scaleKeys, function (k) {
        var v = k.v * (scaleFold ? scaleFold(k.t) : 1);
        return [v, v];
      }, cfg);
      nScaleB = setEasedKeys(prop(bright, "ADBE Scale"), scaleKeys, function (k) {
        var v = k.v * (scaleFold ? scaleFold(k.t) : 1);
        return [v, v];
      }, cfg);
      var opMerged = rowExtraTimes.length > 0 ? mergedKeys(linePlan.keys.opacity, rowExtraTimes) : linePlan.keys.opacity;
      if (rowExtraTimes.length > 0) {
        nOpacity = setLinearKeys(prop(dim, "ADBE Opacity"), opMerged, function (k) {
          return k.v * animRow.op(k.t) * (cfg.karaokeEnabled ? (cfg.karaokeDimAlpha === undefined ? 0.4 : cfg.karaokeDimAlpha) : 1) * 100;
        });
        nOpacityB = setLinearKeys(prop(bright, "ADBE Opacity"), opMerged, function (k) {
          return k.v * animRow.op(k.t) * (cfg.karaokeBrightAlpha === undefined ? 1 : cfg.karaokeBrightAlpha) * 100;
        });
      } else {
        nOpacity = setEasedKeys(prop(dim, "ADBE Opacity"), linePlan.keys.opacity, function (k) {
          return k.v * animRow.op(k.t) * (cfg.karaokeEnabled ? (cfg.karaokeDimAlpha === undefined ? 0.4 : cfg.karaokeDimAlpha) : 1) * 100;
        }, cfg);
        nOpacityB = setEasedKeys(prop(bright, "ADBE Opacity"), linePlan.keys.opacity, function (k) {
          return k.v * animRow.op(k.t) * (cfg.karaokeBrightAlpha === undefined ? 1 : cfg.karaokeBrightAlpha) * 100;
        }, cfg);
      }
      clearEffectKeys(dim, "AMLL Blur");
      clearEffectKeys(bright, "AMLL Blur");
      removeWipeEffect(bright);
      // 翻译层也使用同一套景深模糊（远处句子的翻译同样虚化）
      if (trans) clearEffectKeys(trans, "AMLL Blur");
      if (cfg.enableBlur) {
        var blurD = addBlur(dim, warnings);
        var blurB = addBlur(bright, warnings);
        if (blurD) setEasedKeys(blurD.property(1), linePlan.keys.blur, function (k) { return k.v; }, cfg);
        if (blurB) setEasedKeys(blurB.property(1), linePlan.keys.blur, function (k) { return k.v; }, cfg);
        if (trans) {
          var blurT = addBlur(trans, warnings);
          if (blurT) setEasedKeys(blurT.property(1), linePlan.keys.blur, function (k) { return k.v; }, cfg);
        }
      }
      }
      tVis = nowMs();
      // 翻译层：位置 = 相对排版 + 翻译入场/出场（含延迟）；透明度在这层
      var nTransPos = 0;
      if (trans) {
        var gapEm = (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm);
        // 翻译相对"本行主字幕行框中心"的偏移 = 主字幕行框半高 + 行框间距 + 翻译行框半高。
        var transOffset = rowBoxHalf(row.line, cfg, ui) + gapEm * ui.fontSize + transBoxHalf(cfg, ui);
        var transW = (measure.transWidths && measure.transWidths[li]) ? measure.transWidths[li] : width;
        // 不能按续行自己参差不齐的右缘，否则续行翻译会跟着续行左右跑。
        var transRefX = xCenter;
        var transRefW = width;
        if (row.isWrap && row.leadIndex >= 0 && rowX[row.leadIndex] !== undefined) {
          transRefX = rowX[row.leadIndex];
          transRefW = rowW[row.leadIndex] !== undefined ? rowW[row.leadIndex] : width;
        }
        var transX = subLineX(subAlignFor(rowLeadDuet, cfg, cfg.transAlignMode || "center", "duetFollowSubLines"),
          transRefX, transRefW, transW,
          (cfg.transAlignOffsetEm === undefined ? 0 : cfg.transAlignOffsetEm) * ui.fontSize);
        var transRelX = edgeAlignedRelX(transX, transW, tPctX, rowBlockX, anchorT[0]);
        var tRefInk = leadInk[row.isWrap ? row.leadIndex : li] || leadInk[row.leadIndex];
        if (tRefInk) {
          if (tPctX >= 99.5) transRelX += tRefInk.shiftRight;
          else if (tPctX <= -99.5) transRelX += tRefInk.shiftLeft;
          else transRelX += tRefInk.shiftCenter;
        }
        if (!row.isHarmony && !row.isWrap) {
          var tTimes = animKeyTimes([animTrans], winIn, winOut);
          var tSegs = animSegments([animTrans]);
          nTransPos = writeComposedPosition(prop(trans, "ADBE Position"), tTimes, tSegs, function (t) {
            return [transRelX + animTrans.dx(t), transOffset + anchorT[1] + animTrans.dy(t)];
          }, cfg, ui.slimWrites === true);
        } else {
          // 和声行 / 折行续行带翻译：位置随该行的相对动态布局 + 翻译 offset
          var htTimes = unionTimes([harmTimes, leadTimes, animKeyTimes([animTrans], winIn, winOut)]);
          var htSegs = animSegments([animTrans]);
          nTransPos = writeComposedPosition(prop(trans, "ADBE Position"), htTimes, htSegs, function (t) {
            return [transRelX + animTrans.dx(t), harmRelY(t) + transOffset + anchorT[1] + animTrans.dy(t)];
          }, cfg, ui.slimWrites === true);
        }
        if (!skipVisuals) {
          var transOpKeys = transExtraTimes.length > 0 ? mergedKeys(linePlan.keys.opacity, transExtraTimes) : linePlan.keys.opacity;
          if (transExtraTimes.length > 0) {
            setLinearKeys(prop(trans, "ADBE Opacity"), transOpKeys, function (k) {
              return k.v * animTrans.op(k.t) * (cfg.translationOpacity === undefined ? 0.82 : cfg.translationOpacity) * 100;
            });
          } else {
            setEasedKeys(prop(trans, "ADBE Opacity"), transOpKeys, function (k) {
              return k.v * animTrans.op(k.t) * (cfg.translationOpacity === undefined ? 0.82 : cfg.translationOpacity) * 100;
            }, cfg);
          }
          setEasedKeys(prop(trans, "ADBE Scale"), linePlan.keys.scale, function (k) { return [k.v, k.v]; }, cfg);
        }
      }
      tTrans = nowMs();
      var nWipe = 0;
      var nEmph = 0;
      if (!skipVisuals) {
      try {
        var wipeOpts = { firstRow: (i === 0), firstWrap: (row.isWrap && !wipeFirstWrapLogged) };
        nWipe = applyWipeMask(comp, row, cfg, ui, winIn, winOut, warnings, wipeOpts);
        if (wipeOpts.firstWrap) wipeFirstWrapLogged = true;
      } catch (eWipeApply) {
        warnings.push("扫光蒙版写入失败（" + eWipeApply.message + "）");
        logTrace(ui, "扫光蒙版写入失败：" + eWipeApply.message);
        nWipe = 0;
      }
      tWipe = nowMs();
      if (cfg.emphasisEnabled && ui.emphasisInAE !== false) {
        nEmph = applyEmphasis(row, linePlan, cfg, ui, warnings);
      } else {
        clearAnimators(bright);
      }
      tEmph = nowMs();
      var nGlow = 0;
      // 逐字上浮：dim/bright 两层同步做，否则亮字浮起时会露出下面的灰字残影（D3）
      // 实验 animatorMerge：一个动画器 + 多 Range Selector（数量关键帧），不支持则自动回退
      if (cfg.floatEnabled !== false && ui.floatInAE !== false) {
        var charCount = (row.line.chars && row.line.chars.length) ? row.line.chars.length : 1;
        floatStat = applyFloatBoth(dim, bright, charCount, linePlan, cfg, ui, warnings, row.fontSize);
      }
      var tFloat = nowMs();
      try { bright.moveToBeginning(); } catch (eM) { }
      }   // end !skipVisuals（wipe/强调/逐字上浮）
      // 长音高光（Glow）：放在「逐字上浮/强调」动画器都加完之后再复制亮字层 →
      // 复制层带同样的上浮/强调关键帧，原字抬起/放大时高光一起动（修「抬起时轻微不重叠」）。
      // 每次应用都先删后建（不受 skipVisuals 影响），避免插件升级后残留旧高光层。
      // 和声行（勾选时）也建高光 —— 复制和声亮字层（带「相对动态键」位置，跟着滚动/折叠走）。
      removeGlowLayersForRow(comp, row);
      // 主字幕与和声行高光各自一个开关（面板「显示 → 长音高光（开关）」；默认都开、互不影响）
      var glowOnForRow = row.isHarmony
        ? (cfg.glowHarmonyEnabled !== false)
        : (cfg.glowEnabled !== false);
      if (glowOnForRow) {
        nGlow = applyGlowLayers(comp, row, linePlan, cfg, ui, measure, winIn, winOut, drawX - rowBlockX, warnings, plan);
      }
      // 注音（TTML ruby）：每个注音词一个小号文字层，放在基字上方；跟随该行缩放/透明度/模糊
      var nRuby = 0;
      removeRubyLayersForRow(comp, row);
      if (cfg.rubyEnabled !== false && row.line.rubyWords && row.line.rubyWords.length > 0) {
        var rubyOpMerged = (typeof opMerged !== "undefined" && opMerged) ? opMerged : linePlan.keys.opacity;
        nRuby = applyRubyLayers(comp, row, linePlan, cfg, ui, measure, winIn, winOut, relXForRow,
          0, harmTimesAll, harmSegsR, harmRelYFn || function () { return 0; }, 0,
          rubyOpMerged, rowExtraTimes, animRow, warnings, plan,
          anchorM, scaleKeys, scaleFold);
      }
      // 合并上浮统计（结束时汇总写一条日志）
      if (floatStat && floatStat.animators > 0) {
        if (!plan.floatMerge) {
          plan.floatMerge = { animators: 0, selectors: 0, legacyAnimators: 0, rows: 0, exprRows: 0, exprChars: 0 };
        }
        plan.floatMerge.rows += 1;
        if (floatStat.expr) {
          plan.floatMerge.exprRows += 1;
          // dim/bright 两层各一个表达式动画器 → 逐字模式需要「每层字数 × 2」个动画器
          plan.floatMerge.exprChars += (floatStat.exprChars || 0) * 2;
        } else if (floatStat.merged) {
          plan.floatMerge.animators += floatStat.animators;
          plan.floatMerge.selectors += floatStat.selectors;
        } else {
          plan.floatMerge.legacyAnimators += floatStat.animators;
        }
      }
      var tEnd = nowMs();
      logTrace(ui, "关键帧完成：第 " + (li + 1) + " 句 位置(相对) " + nPosRel + " / 翻译 " + nTransPos +
        (skipVisuals ? " · 增量：只重写位置/锚点（视觉关键帧保持原样）"
          : (" · scale " + nScale + "/" + nScaleB + " · opacity " + nOpacity + "/" + nOpacityB +
             " · wipe " + nWipe + " · 强调动画器 " + nEmph + " · 高光层 " + nGlow + " · 注音层 " + nRuby +
             (floatStat ? (" · 上浮 " + (floatStat.expr
               ? ("表达式 1 动画器/层（" + floatStat.exprChars + " 字）")
               : floatStat.merged
                 ? ("合并 " + floatStat.animators + " 动画器 / " + floatStat.selectors + " 选择器")
                 : (floatStat.animators + " 动画器"))) : " · 上浮 关"))) +
        " · 分项 位置" + (tPos - tRow) + "/视觉" + (tVis - tPos) + "/翻译" + (tTrans - tVis) +
        "/扫光" + (tWipe - tTrans) + "/强调" + (tEmph - tWipe) + "/上浮" + (tFloat - tEmph) +
        "/高光" + (tEnd - tFloat) + "ms" +
        "，本句用时 " + (tEnd - tRow) + "ms");
      if (reportStep) {
        reportStep("写关键帧 " + (i + 1) + "/" + structure.rows.length + "（第 " + (li + 1) + " 句）");
      }
    }
    var tTrim = nowMs();
    var nDots = 0;
    try {
      nDots = applyInterludeDots(comp, structure, song, cfg, ui, alignBase, alignShiftY, warnings, plan);
      if (nDots > 0) {
        logTrace(ui, "间奏点：共 " + (plan.interludeLayers ? plan.interludeLayers.length : 0) + " 层（" +
          ((song.interludes && song.interludes.length) ? song.interludes.length : 0) + " 段间奏，阈值 " +
          (cfg.interludeMinGapSec === undefined ? 7 : cfg.interludeMinGapSec) + "s）");
      } else if (cfg.interludeEnabled !== false && song.interludes && song.interludes.length > 0) {
        logTrace(ui, "间奏点：有 " + song.interludes.length + " 段间奏但时长不足以显示（AMLL 规则：入场/退场至少约 2s）");
      }
    } catch (eDots) {
      warnings.push("间奏点创建失败：" + eDots.message);
      logTrace(ui, "间奏点创建失败：" + eDots.message);
    }
    if (cfg.trimLayerRange !== false) trimLayers(comp, structure, song, cfg);
    logTrace(ui, "裁剪出入点完成，用时 " + (nowMs() - tTrim) + "ms");
    var nMark = 0;
    try {
      nMark = applyCompMarkers(comp, song, cfg, ui);
      if (nMark > 0) logTrace(ui, "时间标记：已在合成标记上标出 " + nMark + " 个主句开始时间（对照音频波形校准用）");
    } catch (eMark) {
      warnings.push("时间标记创建失败：" + eMark.message);
    }
    if (reportStep) reportStep("裁剪出入点");
    return plan;
  }
  function trimLayers(comp, structure, song, cfg) {
    // 出入点 = 可见窗口（windowFor，同一口径）；不按合成时长截断，时间完全以歌词为准（D2）。
    var r;
    for (r = 0; r < structure.rows.length; r += 1) {
      var row = structure.rows[r];
      var w = windowFor(song, cfg, row.lineIndex);
      var layers = [row.dim, row.bright];
      if (row.trans) layers.push(row.trans);
      for (var l = 0; l < layers.length; l += 1) {
        try {
          layers[l].inPoint = w.inT;
          layers[l].outPoint = w.outT;
        } catch (e) { }
      }
    }
    for (r = 0; r < structure.blocks.length; r += 1) {
      var wb = windowFor(song, cfg, structure.blocks[r].leadIndex);
      try {
        structure.blocks[r].anim.inPoint = wb.inT;
        structure.blocks[r].anim.outPoint = wb.outT;
      } catch (eB) { }
    }
  }
  /* 3.5 增量重算（P8/C）：缓存测量结果 + 参数快照， */
  var APPLY_CACHE_VERSION = 6;   // v6：扫光蒙版（墨迹缘坐标/inkR/inkW 进缓存），旧缓存必须失效
  function ensureFolderPath(path) {
    try {
      var f = new Folder(path);
      if (!f.exists) f.create();
      return f.exists;
    } catch (e) { return false; }
  }
  function applyCacheFolder(ui) {
    if (!ui || !ui.dataDir) return null;
    return ui.dataDir + "/amll-cache";
  }
  function compCacheKey(comp) {
    var raw = "comp";
    try {
      if (comp && comp.id !== undefined && comp.id !== null) raw = String(comp.id);
      else if (comp && comp.name) raw = String(comp.name);
    } catch (e) { raw = String((comp && comp.name) || "comp"); }
    return raw.replace(/[^0-9A-Za-z_\-]/g, "_");
  }
  function applyCachePath(ui, comp) {
    var folder = applyCacheFolder(ui);
    if (!folder) return null;
    return folder + "/apply-" + compCacheKey(comp) + ".json";
  }
  function readApplyCache(ui, comp) {
    var p = applyCachePath(ui, comp);
    if (!p) return null;
    try {
      if (!(new File(p)).exists) return null;
      var data = readJson(p);
      if (!data || data.version !== APPLY_CACHE_VERSION) return null;
      return data;
    } catch (e) { return null; }
  }
  function writeApplyCache(ui, comp, data) {
    var p = applyCachePath(ui, comp);
    if (!p) return;
    try {
      var folder = applyCacheFolder(ui);
      if (!ensureFolderPath(folder)) return;
      data.version = APPLY_CACHE_VERSION;
      data.savedAt = (new Date()).toString();
      writeTextFile(p, jsonStringify(data));
    } catch (e) { }
  }
  function sigNum(v) { return Math.round((Number(v) || 0) * 1000) / 1000; }
  function hashText(text) {
    var h = 5381;
    var s = String(text);
    for (var i = 0; i < s.length; i += 1) { h = ((h * 33) ^ s.charCodeAt(i)) & 0x7fffffff; }
    return h.toString(36);
  }
  /** 歌词内容签名（文本/时间/角色/翻译/字数/对唱/前置和声/注音）：一变就必须重新测量 */
  function songContentSignature(song) {
    var parts = [];
    for (var i = 0; i < song.lines.length; i += 1) {
      var l = song.lines[i];
      var rubySig = "";
      if (l.rubyWords && l.rubyWords.length) {
        var rw = [];
        for (var ri = 0; ri < l.rubyWords.length; ri += 1) {
          var r = l.rubyWords[ri];
          rw.push((r.text || "") + "=" + (r.rubyText || "") + "@" + sigNum(r.wordStart) + "-" + sigNum(r.wordEnd) + "#" + sigNum(r.rubyStart) + "-" + sigNum(r.rubyEnd));
        }
        rubySig = rw.join(",");
      }
      parts.push(i + "|" + (l.role || "lead") + "|" + sigNum(l.start) + "|" + sigNum(l.end || 0) + "|" +
        (l.text || "") + "|" + (l.translation || "") + "|" + ((l.chars && l.chars.length) || 0) +
        "|" + (l.isDuet ? "D" : "") + "|" + (l.bgFirst ? "B" : "") + "|" + sigNum(l.leadIndex) + "|" + rubySig);
    }
    return hashText(parts.join("\n"));
  }
  /** 字体模板签名（模板层字体变了 → 要重新测量） */
  function templateSignature(comp) {
    var parts = [];
    var roles = [STYLE_ROLE_MAIN, STYLE_ROLE_TRANS, STYLE_ROLE_HARMONY, STYLE_ROLE_RUBY];
    for (var r = 0; r < roles.length; r += 1) {
      var t = findStyleTemplate(comp, roles[r]);
      if (!t) { parts.push("-"); continue; }
      var font = "";
      try { font = textDocProp(t).value.font || ""; } catch (e) { }
      parts.push(t.name + "/" + font);
    }
    return hashText(parts.join("|"));
  }
  function selectionSignature(selected) {
    var list = [];
    for (var k in selected) {
      if (selected.hasOwnProperty(k) && selected[k]) list.push(k);
    }
    list.sort();
    return list.join(",");
  }
  /** 测量签名：字号/字体/翻译和声比例/逐字量宽/模板/勾选集合/注音/自动换行配置 任一变化都要重测 */
  function measureSignature(comp, cfg, ui, selected) {
    return hashText([
      String(ui.fontSize),
      String(resolveFontPostScript(ui) || ""),
      String(resolveTransFontPostScript(ui) || ""),
      cfg.translationEnabled !== false ? "1" : "0",
      String(cfg.translationScale),
      String(cfg.harmonyScale),
      cfg.rubyEnabled !== false ? "1" : "0",
      String(cfg.rubyScale),
      String(cfg.rubyGapEm),
      ui.measureCharWidths !== false ? "1" : "0",
      // 自动换行：开关/最大行数/折行间距/宽度百分比 + 合成尺寸/边距（可用宽依赖它们）
      "wrap:" + (cfg.autoWrapEnabled === false ? "0" : "1") + ":" + String(cfg.wrapMaxLines) +
        ":" + String(cfg.wrapLineGapEm) + ":" + String(cfg.wrapWidthPct),
      "comp:" + (comp && comp.width ? comp.width : 0) + "x" + (comp && comp.height ? comp.height : 0) +
        ":m" + String(cfg.alignMarginPx),
      templateSignature(comp),
      selectionSignature(selected)
    ].join("|"));
  }
  /** 把多层对象压平成 "a.b.c" => 字符串，便于逐键 diff */
  function flattenFlat(obj, prefix, out) {
    out = out || {};
    var pre = prefix || "";
    for (var k in obj) {
      if (!obj.hasOwnProperty(k)) continue;
      var key = pre ? (pre + "." + k) : k;
      var v = obj[k];
      if (v === null || v === undefined) { out[key] = ""; continue; }
      if (typeof v === "object") {
        if (v instanceof Array) out[key] = v.join(",");
        else flattenFlat(v, key, out);
      } else if (typeof v !== "function") {
        out[key] = String(v);
      }
    }
    return out;
  }
  function cfgFlat(cfg) { return flattenFlat(cfg, ""); }
  function applyUiFlat(ui) {
    var out = {};
    out["ui.fontSize"] = String(ui.fontSize);
    out["ui.fontPostScript"] = String(ui.fontPostScript || "");
    out["ui.transFontPostScript"] = String(ui.transFontPostScript || "");
    out["ui.brightColor"] = (ui.brightColor || []).join(",");
    out["ui.dimColor"] = (ui.dimColor || []).join(",");
    out["ui.maxFloatAnimators"] = String(ui.maxFloatAnimators === undefined ? "" : ui.maxFloatAnimators);
    out["ui.emphasisInAE"] = (ui.emphasisInAE !== false) ? "1" : "0";
    out["ui.floatInAE"] = (ui.floatInAE !== false) ? "1" : "0";
    out["ui.measureCharWidths"] = (ui.measureCharWidths !== false) ? "1" : "0";
    out["ui.animatorMerge"] = (ui.animatorMerge === true) ? "1" : "0";
    out["ui.exprFloat"] = (ui.exprFloat === true) ? "1" : "0";
    out["ui.slimWrites"] = (ui.slimWrites === true) ? "1" : "0";
    out["ui.charWidthCache"] = (ui.charWidthCache === true) ? "1" : "0";
    out["ui.fastCreate"] = (ui.fastCreate === true) ? "1" : "0";
    out["ui.selectedLines"] = selectionSignature(ui.selectedLines || {});
    flattenFlat(ui.lineOffsets || {}, "ui.lineOffsets", out);
    return out;
  }
  /** 只影响「位置/旋转/锚点」的参数（不重新测量、不重写逐行视觉） */
  var APPLY_TRANSFORM_KEYS = {
    prevLineXEm: 1, prevLineYEm: 1, nextLineXEm: 1, nextLineYEm: 1,
    prevLineRotDeg: 1, nextLineRotDeg: 1,
    adjacentMaxStepsUp: 1, adjacentMaxStepsDown: 1, adjacentRampSec: 1,
    anchorFollowAlign: 1,
    anchorBlockXPct: 1, anchorBlockYPct: 1,
    anchorMainXPct: 1, anchorMainYPct: 1,
    anchorTransXPct: 1, anchorTransYPct: 1,
    anchorHarmonyXPct: 1, anchorHarmonyYPct: 1,
    alignMode: 1, alignMarginPx: 1, alignToNullLayer: 1,
    duetEnabled: 1, duetAlignMode: 1, duetIndentEm: 1, duetFollowSubLines: 1,
    transAlignMode: 1, transAlignOffsetEm: 1,
    harmonyAlignMode: 1, harmonyAlignOffsetEm: 1, harmonyIndentEm: 1
  };
  function diffFlat(oldFlat, newFlat) {
    var changed = [];
    var k;
    for (k in newFlat) {
      if (!newFlat.hasOwnProperty(k)) continue;
      if (String(oldFlat[k]) !== String(newFlat[k])) changed.push(k);
    }
    for (k in oldFlat) {
      if (!oldFlat.hasOwnProperty(k)) continue;
      if (newFlat[k] === undefined) changed.push(k);
    }
    return changed;
  }
  function classifyApplyChanges(changedKeys, changedLineOffsets) {
    if (changedKeys.length === 0) return "noop";
    var allTransform = true;
    var onlyLines = true;
    for (var i = 0; i < changedKeys.length; i += 1) {
      var k = changedKeys[i];
      if (k === "ui.lineOffsets" || k.indexOf("ui.lineOffsets.") === 0) {
        allTransform = false;
        continue;
      }
      onlyLines = false;
      if (!APPLY_TRANSFORM_KEYS[k]) allTransform = false;
    }
    if (allTransform) return "transform";
    if (onlyLines && changedLineOffsets && changedLineOffsets.length > 0) return "lines";
    return "full";
  }
  /**
   * 单句时间偏移变化 → 受影响的行：
   * 只有「窗口里引用了这句开始时间」的行会变：windowFor 的 in 看 rank-before-1、out 看 rank+after+2，
   * 所以受影响轮次 = [c - after - 2, c + before + 1]（含该句自己）。
   */
  function expandChangedLines(song, cfg, changedIdxList) {
    var out = {};
    var rankInfo = leadRankInfo(song);
    var rounds = roundsOf(cfg);
    var i;
    for (i = 0; i < changedIdxList.length; i += 1) {
      var idx = changedIdxList[i];
      var myRank = rankInfo.rankOfPos[idx];
      if (myRank === undefined) { out[idx] = true; continue; }
      var from = myRank - rounds.after - 2;
      var to = myRank + rounds.before + 1;
      for (var j = 0; j < song.lines.length; j += 1) {
        var r = rankInfo.rankOfPos[j];
        if (r >= from && r <= to) out[j] = true;
      }
    }
    return out;
  }
  function changedLineOffsetIdx(oldOffsets, newOffsets) {
    var out = [];
    var k;
    oldOffsets = oldOffsets || {};
    newOffsets = newOffsets || {};
    for (k in newOffsets) {
      if (!newOffsets.hasOwnProperty(k)) continue;
      if (String(oldOffsets[k]) !== String(newOffsets[k])) out.push(parseInt(k, 10));
    }
    for (k in oldOffsets) {
      if (!oldOffsets.hasOwnProperty(k)) continue;
      if (newOffsets[k] === undefined) out.push(parseInt(k, 10));
    }
    return out;
  }
  /** 把缓存里的逐字宽度写回 song（跳过测量后，扫光仍要逐字权重） */
  function restoreCharWeights(song, weights) {
    if (!weights) return;
    for (var i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      var w = weights[i];
      if (!w || !line.chars) continue;
      for (var c = 0; c < line.chars.length && c < w.length; c += 1) {
        if (w[c] > 0.01) line.chars[c].weight = w[c];
      }
    }
  }
  /** 把缓存里的逐字墨迹数据（inkR 前缀墨迹右缘 / inkW 单字墨迹宽）写回 song */
  function restoreCharInk(song, inkR, inkW) {
    if (!inkR && !inkW) return;
    for (var i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      if (!line.chars) continue;
      var rr = inkR ? inkR[i] : null;
      var ww = inkW ? inkW[i] : null;
      for (var c = 0; c < line.chars.length; c += 1) {
        if (rr && rr[c] !== undefined && rr[c] !== null) line.chars[c].inkR = rr[c];
        if (ww && ww[c] !== undefined && ww[c] !== null) line.chars[c].inkW = ww[c];
      }
    }
  }
  function collectCharWeights(song) {
    var out = [];
    for (var i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      var w = [];
      if (line.chars) {
        for (var c = 0; c < line.chars.length; c += 1) w.push(line.chars[c].weight || 0);
      }
      out.push(w);
    }
    return out;
  }
  /** 逐字墨迹数据入缓存（扫光蒙版坐标不能只靠宽度权重缓存） */
  function collectCharInk(song, field) {
    var out = [];
    for (var i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      var arr = [];
      if (line.chars) {
        for (var c = 0; c < line.chars.length; c += 1) {
          var v = line.chars[c][field];
          arr.push(typeof v === "number" ? v : null);
        }
      }
      out.push(arr);
    }
    return out;
  }
  /* 4. 对外 */
  function prepare(comp, song, cfg, ui) {
    ui = ui || {};
    if (!comp) throw new Error("没有目标合成");
    if (!song || !song.lines || song.lines.length === 0) throw new Error("歌词为空");
    ui.fontSize = ui.fontSize || 64;
    ui.brightColor = ui.brightColor || [1, 1, 1];
    ui.dimColor = ui.dimColor || [1, 1, 1];
    cfg = cfg || {};
    // 签名必须在应用「单句时间偏移」之前算（否则改偏移会让缓存整体失效，lines 模式永远命中不了）
    var sigBase = songContentSignature(song);
    if (ui.lineOffsets) song = AmllCore.applyLineOffsets(song, ui.lineOffsets);
    // 间奏点：按当前设置重新检测（默认 7s；intro 也算，无片尾）
    if (AmllCore.detectInterludes) {
      song.interludes = AmllCore.detectInterludes(song, cfg.interludeMinGapSec === undefined ? 7 : cfg.interludeMinGapSec);
    } else {
      song.interludes = song.interludes || [];
    }
    return { comp: comp, song: song, cfg: cfg, ui: ui, warnings: [], songSigBase: sigBase };
  }
  function run(ctx, reuse) {
    var comp = ctx.comp;
    var song = ctx.song;
    var cfg = ctx.cfg;
    var ui = ctx.ui;
    var warnings = ctx.warnings;
    var made = [];
    var i;
    var songOrig = song;   // 应用「单句时间偏移」后的原 song（自动换行拆分前的行下标基准）
    var selected = normalizeSelection(song, ui);
    var selectedCount = 0;
    for (var sk in selected) if (selected.hasOwnProperty(sk)) selectedCount += 1;
    /* 自动换行配置 / 增量缓存（读缓存用于「复用测量」与模式判定） */
    var wrapCfg = wrapCfgOf(cfg);
    var wrapAvail = wrapAvailWidth(comp, cfg);
    var applyMode = "full";
    var applyChangedLines = null;
    var applyCache = null;
    var cacheContentOk = false;
    var cacheMeasureOk = false;
    var structMismatch = false;
    var sigSong = ctx.songSigBase || songContentSignature(song);
    var sigMeasure = measureSignature(comp, cfg, ui, selected);
    if (reuse) {
      // 旧结构版本：先提示重建（避免白测一遍）
      var preMaster = findLayer(comp, MASTER_NAME);
      if (preMaster) {
        var preSig = "";
        try { preSig = String(preMaster.comment || ""); } catch (ePreSig) { preSig = ""; }
        if (preSig && preSig.indexOf(SIGNATURE_KEY + "v" + STRUCT_VERSION + ":") !== 0) {
          throw new Error("检测到旧版本生成的图层结构（当前结构版本 " + STRUCT_VERSION + "），请点「生成歌词」重建。");
        }
      }
      if (ui.incrementalApply !== false && ui.dataDir) {
        applyCache = readApplyCache(ui, comp);
        if (applyCache && applyCache.songSig === sigSong) {
          cacheContentOk = true;
          cacheMeasureOk = !!(applyCache.measure && applyCache.measureSig === sigMeasure);
        }
      }
    }
    var totalSteps = 5 + selectedCount;
    var currentStep = 0;
    var tStart = nowMs();
    var phaseStart = tStart;
    var phase = "准备";
    function reportStep(label) {
      currentStep += 1;
      var ms = nowMs() - phaseStart;
      phaseStart = nowMs();
      logTrace(ui, "✔ [" + currentStep + "/" + totalSteps + "] " + label + "（本步 " + ms + "ms）");
      if (ui.onProgress) {
        try { ui.onProgress(currentStep, totalSteps, label); } catch (eStep) { }
      }
    }
    logTrace(ui, "===== " + (reuse ? "应用修改" : "生成") + "开始：勾选 " + selectedCount + "/" + song.lines.length + " 行，合成「" + comp.name + "」" +
      comp.width + "x" + comp.height + " @" + (comp.frameRate || 30) + "fps " + round1(comp.duration) + "s =====");
    var roundsInfo = roundsOf(cfg);
    var rgMain = animParams(cfg, "main");
    var rgTrans = animParams(cfg, "trans");
    var rgHarm = animParams(cfg, "harmony");
    logTrace(ui, "设置：字号 " + ui.fontSize + "px · 轮数 上" + roundsInfo.before + "/下" + roundsInfo.after +
      " · 边缘延长 " + (cfg.extendEdges !== false ? "开" : "关") +
      " · 主入场 " + (rgMain.enterOn ? "开(角度" + rgMain.enterAngle + "/" + round1(rgMain.enterDistEm) + "em/曲线" + rgMain.enterCurve + ")" : "关") +
      "/出场 " + (rgMain.exitOn ? "开" : "关") +
      " · 翻译入场 " + (rgTrans.enterOn ? "开" : "关") + "/出场 " + (rgTrans.exitOn ? "开" : "关") +
      " · 和声入场 " + (rgHarm.enterOn ? "开" : "关") + "/出场 " + (rgHarm.exitOn ? "开" : "关") +
      " · 相邻句推动 " + ((cfg.pushDistanceEm === undefined ? 0 : cfg.pushDistanceEm) > 0 ? "开" : "关") +
      " · 相邻句偏移 " + ((cfg.prevLineXEm || cfg.prevLineYEm || cfg.nextLineXEm || cfg.nextLineYEm)
        ? ("开 上(" + (cfg.prevLineXEm || 0) + "," + (cfg.prevLineYEm || 0) + ") 下(" + (cfg.nextLineXEm || 0) + "," + (cfg.nextLineYEm || 0) + ")em/过渡" +
          round1(cfg.adjacentRampSec === undefined ? 0.25 : cfg.adjacentRampSec) + "s") : "关") +
      " · 全局块路径 " + ((cfg.globalPathXEm || cfg.globalPathYEm) ? ((cfg.globalPathMode === "arc" ? "弧线" : "斜线") + "(" + (cfg.globalPathXEm || 0) + "," + (cfg.globalPathYEm || 0) + "em)") : "关") +
      " · 扫光 " + (cfg.karaokeEnabled !== false ? "开" : "关") +
      " (" + (cfg.wipeMode === "sweep" ? "连续扫光" : "逐字整块") + ")" +
      " · 逐字上浮 " + (cfg.floatEnabled !== false ? "开" : "关") +
      " · 强调 " + (cfg.emphasisEnabled !== false ? "开" : "关") + " · 裁剪 " + (cfg.trimLayerRange !== false ? "开" : "关"));
    // 时间基准诊断：扫光/上浮整体比音频早/晚时，先对照这里的值与 样式 → 时间轴 → 全局偏移 s
    var firstLead = null;
    for (var fli = 0; fli < song.lines.length; fli += 1) { if (song.lines[fli].role === "lead") { firstLead = song.lines[fli]; break; } }
    var firstCharStart = "";
    if (firstLead && firstLead.chars && firstLead.chars.length) firstCharStart = round1(firstLead.chars[0].start) + "s";
    logTrace(ui, "时间基准：合成 0s 起点 · 时长 " + round1(comp.duration) + "s · " + round1(comp.frameRate || 30) + "fps · 全局偏移 " +
      (cfg.timeOffsetSec === undefined ? 0 : cfg.timeOffsetSec) + "s · 首句 start " +
      (firstLead ? round1(firstLead.start) + "s" : "?") + "（首字 " + firstCharStart + "）· 首句行微调 " +
      ((ui.lineOffsets && ui.lineOffsets[0]) ? (ui.lineOffsets[0] + "s") : "0s") +
      "；若整体比音频晚/早，请用「样式 → 时间轴 → 全局偏移 s」校准（预览工具的手动偏移不会写进 TTML）");
    app.beginUndoGroup(reuse ? "AMLL 应用修改" : "AMLL 生成歌词");
    try {
      /* 1) 测量（自动换行必须在建层之前：折行结果决定行数/行名） */
      phase = "测量文字";
      var measureOrig;
      if (cacheMeasureOk) {
        measureOrig = applyCache.measure;
        restoreCharWeights(song, applyCache.charWeights);
        restoreCharInk(song, applyCache.charInkR, applyCache.charInkW);
        tickPhase(ui, "▶ 测量文字（复用缓存，跳过临时测量层）");
        logTrace(ui, "测量：复用缓存（跳过临时测量层与逐字量宽）");
      } else {
        tickPhase(ui, "▶ 测量文字（" + song.lines.length + " 句的高度" +
          (wrapCfg.enabled ? " + 全部行的整行宽度" : "") + " + 勾选行的逐字宽度）");
        measureOrig = measureRows(comp, song, cfg, ui, selected, warnings);
      }
      /* 2) 自动换行：按合成宽度把超宽主歌词行拆成多个视觉行（role="wrap"） */
      var wrapSetup = splitSongForWrap(comp, song, selected, measureOrig, cfg, ui, warnings);
      var wrapPlan = wrapSetup.wrap;
      var originMap = wrapSetup.originMap;
      var measure = wrapSetup.measure;
      if (wrapSetup.wrapped) {
        song = wrapSetup.song;
        selected = wrapSetup.selected;
        selectedCount = wrapSetup.selectedCount;
        totalSteps = 5 + selectedCount;
        // 间奏点在拆分后的 song 上重算（组内 wrap 子行并入组）
        if (AmllCore.detectInterludes) {
          song.interludes = AmllCore.detectInterludes(song, cfg.interludeMinGapSec === undefined ? 7 : cfg.interludeMinGapSec);
        }
      }
      logTrace(ui, "自动换行：" + (wrapCfg.enabled ? "开" : "关") + " · 最大 " +
        (wrapCfg.maxLines === 0 ? "不限" : (wrapCfg.maxLines + " 行")) + " · 可用宽 " + round1(wrapAvail) + "px" +
        " · 折行 " + wrapPlan.splitCount + " 句/+" + wrapPlan.extraLines + " 行" +
        (wrapSetup.wrapped ? "（拆分后 " + song.lines.length + " 行）" : ""));
      reportStep("测量文字");
      /* 3) 增量模式判定（在拆分后的 song/selected 上） */
      if (reuse && ui.incrementalApply !== false && ui.dataDir) {
        if (cacheContentOk) {
          var structSig = songSignature(song, selected);
          if (applyCache.structSig === structSig) {
            var changedCfgKeys = diffFlat(applyCache.cfgFlat || {}, cfgFlat(cfg));
            var changedUiKeys = diffFlat(applyCache.uiFlat || {}, applyUiFlat(ui));
            var changedKeys = changedCfgKeys.concat(changedUiKeys);
            var changedOffsets = changedLineOffsetIdx(applyCache.lineOffsets || {}, ui.lineOffsets || {});
            applyMode = classifyApplyChanges(changedKeys, changedOffsets);
            if (applyMode === "noop") { logTrace(ui, "增量重算：参数/勾选无变化 → 快速重算位置（不重写视觉）"); applyMode = "transform"; }
            if (applyMode === "lines") {
              var changedOrig = expandChangedLines(songOrig, cfg, changedOffsets);
              applyChangedLines = {};
              for (var cj = 0; cj < song.lines.length; cj += 1) {
                var oj = originMap ? originMap[cj] : cj;
                if (changedOrig[oj]) applyChangedLines[cj] = true;
              }
            }
            logTrace(ui, "增量重算：变化 " + changedKeys.length + " 项 → 模式 " + applyMode +
              (changedKeys.length ? "（" + changedKeys.slice(0, 6).join(", ") + (changedKeys.length > 6 ? " …" : "") + "）" : "") +
              " · 测量缓存 " + (cacheMeasureOk ? "可用" : "失效"));
          } else {
            structMismatch = true;
            logTrace(ui, "增量重算：折行结构变了（换行配置/画幅/勾选行）→ 需要重新生成");
          }
        } else {
          logTrace(ui, "增量重算：无可用缓存（首次应用 / 歌词或字体变了）→ 全量重算");
        }
      } else if (reuse) {
        logTrace(ui, "增量重算：已关闭（或没有数据目录）→ 全量重算");
      }
      if (structMismatch) {
        throw new Error("自动换行结构变了（折行行数/宽度/勾选行），请点「生成歌词」重建。");
      }
      /* 4) 建层 / 样式 / 布局 */
      phase = "准备图层";
      tickPhase(ui, "▶ 准备图层（旧层清理 / Master / Lyrics / 勾选行建层）");
      var structure = ensureStructure(comp, song, cfg, ui, selected, reuse, warnings);
      reportStep("准备图层");
      phase = "字体与样式";
      tickPhase(ui, "▶ 应用字体与样式（" + (structure.rows.length) + " 行）");
      applyStyle(structure, cfg, ui, warnings);
      reportStep("字体与样式");
      phase = "模拟与写关键帧";
      var plan = applyPlan(comp, structure, song, measure, cfg, ui, warnings, reportStep, selected,
        { mode: applyMode, onlyLines: applyChangedLines });
      for (i = 0; i < structure.rows.length; i += 1) {
        var row = structure.rows[i];
        made.push(row.dim, row.bright);
        if (row.trans) made.push(row.trans);
      }
      for (i = 0; i < structure.blocks.length; i += 1) {
        if (structure.blocks[i].anim) made.push(structure.blocks[i].anim);
      }
      var glowLayers = (plan && plan.glowLayers) ? plan.glowLayers : [];
      for (i = 0; i < glowLayers.length; i += 1) made.push(glowLayers[i]);
      var rubyLayers = (plan && plan.rubyLayers) ? plan.rubyLayers : [];
      for (i = 0; i < rubyLayers.length; i += 1) made.push(rubyLayers[i]);
      var dotLayers = (plan && plan.interludeLayers) ? plan.interludeLayers : [];
      for (i = 0; i < dotLayers.length; i += 1) made.push(dotLayers[i]);
      var glowAnyOn = (cfg.glowEnabled !== false) || (cfg.glowHarmonyEnabled !== false);
      if (glowAnyOn) {
        if (glowLayers.length > 0) {
          var glowNames = [];
          var glowLead = 0;
          var glowHarm = 0;
          for (i = 0; i < glowLayers.length; i += 1) {
            if (String(glowLayers[i].name || "").indexOf(" bg glow") >= 0) glowHarm += 1;
            else glowLead += 1;
            if (i < 4) glowNames.push(glowLayers[i].name);
          }
          logTrace(ui, "长音高光（词级）：共 " + glowLayers.length + " 层（主字幕 " + glowLead + " / 和声 " + glowHarm + "）· " +
            glowNames.join(" / ") + (glowLayers.length > 4 ? " …" : ""));
        } else {
          var glowMinMs = cfg.glowMinDurationMs === undefined ? 1200 : cfg.glowMinDurationMs;
          logTrace(ui, "长音高光（词级）：本曲没有 >= " + glowMinMs + "ms 的长音词 → 不建高光层（可调低「长音判定 ms」）");
          warnings.push("长音高光：没有达到判定时长的长音词，本曲不建高光层（动效 → 长音高光 可调低判定时长）");
        }
      } else {
        logTrace(ui, "长音高光：主字幕 / 和声两个开关都关（显示 → 长音高光（开关））→ 不建高光层");
      }
      if (plan && plan.floatMerge) {
        var fm = plan.floatMerge;
        if (fm.exprRows > 0) {
          logTrace(ui, "表达式逐字上浮（实验）：本次 " + fm.exprRows + " 行 → 每层 1 个动画器 + 1 个表达式选择器（" +
            fm.exprChars + " 字），逐字模式需要 " + fm.exprChars + " 个动画器");
        }
        if (fm.animators > 0) {
          logTrace(ui, "逐字上浮合并（实验）：本次 " + fm.rows + " 行使用合并模式 → 动画器 " + fm.animators +
            " 个 / 选择器 " + fm.selectors + " 个（逐字模式需要 " + fm.selectors + " 个动画器，省 " +
            (fm.selectors - fm.animators) + " 个）");
        }
        if (fm.legacyAnimators > 0) {
          logTrace(ui, "逐字上浮：仍有 " + fm.legacyAnimators + " 个逐字动画器走非合并模式（本机不支持合并或该层无字）");
        }
      }
      if (ui.slimWrites === true) {
        logTrace(ui, "写入精简（实验）：开启（样式每层 1 次 setDoc、动画器键不逐键设插值、位置等值键去重）");
      }
      if (ui.fastCreate === true) {
        logTrace(ui, "建层优化（实验）：开启（新建层一次 setDoc 写完样式，applyStyle 跳过重复写入）");
      }
      made.push(structure.master, structure.lyrics);
      while (currentStep < totalSteps) reportStep("收尾");
      // 写回增量缓存（只写插件文件同目录的 amll-cache/）
      if (ui.dataDir) {
        writeApplyCache(ui, comp, {
          songSig: sigSong,                                  // 原 song 内容签名（折行/偏移前）
          structSig: songSignature(song, selected),          // 拆分后结构签名（折行结果/勾选行）
          measureSig: sigMeasure,
          measure: measureOrig,                              // 原行下标（折行前）的测量数据；下次复用后重新拆行
          charWeights: collectCharWeights(songOrig),
          charInkR: collectCharInk(songOrig, "inkR"),
          charInkW: collectCharInk(songOrig, "inkW"),
          cfgFlat: cfgFlat(cfg),
          uiFlat: applyUiFlat(ui),
          lineOffsets: ui.lineOffsets || {}
        });
      }
      if (reuse) {
        logTrace(ui, "增量重算：本次模式 " + applyMode + (applyMode === "full" ? "（全量）" : "（快速）"));
      }
      logTrace(ui, "===== " + (reuse ? "应用修改" : "生成") + "完成：总用时 " + (nowMs() - tStart) + "ms =====");
      if (ui.onProgress) {
        try { ui.onProgress(totalSteps, totalSteps, "完成"); } catch (ePr) { }
      }
      return {
        layers: made, warnings: warnings, plan: plan,
        master: structure.master, lyrics: structure.lyrics,
        glow: glowLayers.length, ruby: rubyLayers.length, dots: dotLayers.length,
        rows: structure.rows.length,
        originMap: originMap || [],   // 拆分后行下标 → 原行下标（未折行时为空数组）
        wrap: {
          enabled: wrapPlan.enabled, maxLines: wrapPlan.maxLines, lineGapEm: wrapPlan.lineGapEm,
          widthPct: wrapPlan.widthPct, availWidth: wrapPlan.availWidth,
          splitLines: wrapPlan.splitCount, extraLines: wrapPlan.extraLines,
          totalVisualLines: song.lines.length
        }
      };
    } catch (eRun) {
      logTrace(ui, "✘ " + (reuse ? "应用修改" : "生成") + "失败于阶段「" + phase + "」：" + eRun.message +
        (eRun.line ? "（脚本第 " + eRun.line + " 行）" : "") + "；已用时 " + (nowMs() - tStart) + "ms");
      throw eRun;
    } finally {
      app.endUndoGroup();
    }
  }
  function build(comp, song, cfg, ui) {
    sanitizeConfigNumbers(cfg, ui);
    return run(prepare(comp, song, cfg, ui), false);
  }
  /** 原地更新：复用已有图层，只重写受控属性（保留用户手加的其它效果/遮罩等） */
  function applyExisting(comp, song, cfg, ui) {
    sanitizeConfigNumbers(cfg, ui);
    return run(prepare(comp, song, cfg, ui), true);
  }
  return {
    PREFIX: PREFIX,
    MASTER_NAME: MASTER_NAME,
    LYRICS_NAME: LYRICS_NAME,
    readTextFile: readTextFile,
    writeTextFile: writeTextFile,
    readJson: readJson,
    jsonStringify: jsonStringify,
    loadSongFromFile: loadSongFromFile,
    build: build,
    applyExisting: applyExisting,
    sanitizeConfigNumbers: sanitizeConfigNumbers,
    setLinearKeys: setLinearKeys,
    setEasedKeys: setEasedKeys,
    resolveFontPostScript: resolveFontPostScript,
    resolveTransFontPostScript: resolveTransFontPostScript,
    sliceKeys: sliceKeys,
    windowPlan: windowPlan
  };
})();

  /* ===== 内联区结束 ===== */
  if (typeof AmllCore === "undefined" || typeof AmllBuild === "undefined") {
    alert("AMLL 歌词面板加载失败：运行代码不完整。\n请重新下载完整的 AMLLyricPanel.jsx。");
    return;
  }
  cleanupLegacyFontsIndex();
  /* 状态 */
  var cfg = AmllCore.preset("appleMusic");
  /** 面板 UI 状态的默认值（「恢复全部默认设置」用它整体重置） */
  function defaultUi() {
    return {
      fontSize: 64,
      fontFamily: "",
      fontStyle: "",
      fontPostScript: "",
      transFontFamily: "",
      transFontStyle: "",
      transFontPostScript: "",
      useTransFont: false,
      brightColor: [1, 1, 1],
      dimColor: [1, 1, 1],
      measureCharWidths: true,
      incrementalApply: true,
      logEnabled: false,
      animatorMerge: false,
      exprFloat: false,
      slimWrites: false,
      charWidthCache: false,
      fastCreate: false,
      emphasisInAE: true,
      maxEmphasisAnimators: 8,
      maxFloatAnimators: 24,
      lineOffsets: {},
      selectedLines: {},
      onProgress: null
    };
  }
  var ui = defaultUi();
  var song = null;
  var songPath = "";
  /* 小工具 */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function round2(v) { return Math.round(v * 100) / 100; }
  /** 数字输入统一收敛到 0.001 精度，避免超长小数 / 极端浮点误差进入配置与 AE 属性。 */
  function round3(v) {
    var r = Math.round(v * 1000) / 1000;
    return r === 0 ? 0 : r;
  }
  function getPath(obj, path) {
    var parts = path.split(".");
    var cur = obj;
    for (var i = 0; i < parts.length; i += 1) cur = cur[parts[i]];
    return cur;
  }
  function setPath(obj, path, value) {
    var parts = path.split(".");
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i += 1) cur = cur[parts[i]];
    cur[parts[parts.length - 1]] = value;
  }
  function hexToRgb(hex) {
    hex = String(hex).replace(/^#/, "");
    if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    var r = parseInt(hex.substring(0, 2), 16) / 255;
    var g = parseInt(hex.substring(2, 4), 16) / 255;
    var b = parseInt(hex.substring(4, 6), 16) / 255;
    return [isNaN(r) ? 1 : r, isNaN(g) ? 1 : g, isNaN(b) ? 1 : b];
  }
  function rgbToHex(rgb) {
    var out = "#";
    for (var i = 0; i < 3; i += 1) {
      var v = Math.round(clamp(rgb[i], 0, 1) * 255);
      out += (v < 16 ? "0" : "") + v.toString(16);
    }
    return out.toUpperCase();
  }
  function fmtTime(sec) { return AmllCore.secondsToTime(isFinite(sec) ? sec : 0); }
  function activeComp() {
    var item = app.project ? app.project.activeItem : null;
    if (!item || !(item instanceof CompItem)) return null;
    return item;
  }
  /* 窗口骨架 */
  var win = new Window("palette", "AMLL 歌词字幕  v" + VERSION, undefined, { resizeable: true });
  win.orientation = "column";
  win.alignChildren = ["fill", "top"];
  win.spacing = 5;
  win.margins = 8;
  var header = win.add("group");
  header.alignment = ["fill", "top"];
  var statusText = header.add("statictext", undefined, "未载入歌词");
  statusText.alignment = ["left", "center"];
  statusText.characters = 30;
  var btnDiag = null;   // 环境诊断按钮在「性能」页
  /* 顶部操作区（放在最上面，窗口矮也不被裁掉） */
  var topbar = win.add("panel");
  topbar.orientation = "column";
  topbar.alignChildren = ["fill", "top"];
  topbar.margins = 8;
  topbar.spacing = 4;
  var rowA = topbar.add("group");
  rowA.alignment = ["fill", "top"];
  var btnImport = null;
  var btnGenerate = rowA.add("button", undefined, "生成歌词");
  var btnUpdate = rowA.add("button", undefined, "应用修改");
  btnUpdate.helpTip = "不重建图层，只把当前参数应用到已生成的 AMLL 图层（保留手加的效果/遮罩）";
  var rowB = topbar.add("group");
  rowB.alignment = ["fill", "top"];
  var btnSavePreset = rowB.add("button", undefined, "保存预设");
  var btnLoadPreset = rowB.add("button", undefined, "载入预设");
  var btnReset = rowB.add("button", undefined, "恢复默认");
  var btnExportLog = null;   // 导出日志按钮在「性能」页
  var progressRow = topbar.add("group");
  progressRow.alignment = ["left", "center"];
  progressRow.spacing = 6;
  var progressBar = null;
  try {
    progressBar = progressRow.add("progressbar", undefined, 100);
    progressBar.preferredSize = [150, 12];
    progressBar.minvalue = 0;
    progressBar.maxvalue = 100;
    progressBar.value = 0;
  } catch (ePb) {
    progressBar = null;
  }
  var stepText = progressRow.add("statictext", undefined, "就绪");
  stepText.characters = 28;
  stepText.alignment = ["left", "center"];
  var logBox = null;
  var LOG_MAX = 12;
  var LOG_FILE_MAX = 600;
  var logLines = [];
  var fileLogLines = [];
  var configReady = false;
  var prevLogLoaded = false;
  function ensureConfigFolder() {
    if (configReady) return;
    try {
      var folder = new Folder(dataRoot);
      if (!folder.exists) folder.create();
      configReady = true;
    } catch (e) { }
  }
  /** 日志目录（脚本同目录的 amll-logs/，不可写时已回退）不存在就创建 */
  var logFolderReady = false;
  function ensureLogFolder() {
    if (logFolderReady) return;
    try {
      var folder = new Folder(logRootPath);
      if (!folder.exists) folder.create();
      logFolderReady = true;
    } catch (eLogFold) { }
  }
  /** 上次会话的日志也保留在文件里：新会话接着写，方便「卡死 → 重启 → 看日志」 */
  /** 日志开关（性能 → 日志）；默认关闭，只有显式开启才记录、写文件 */
  function loggingOn() { return ui.logEnabled === true; }
  function ensureLogLoaded() {
    if (prevLogLoaded) return;
    prevLogLoaded = true;
    if (!loggingOn() || !logFilePath) return;
    try {
      var f = new File(logFilePath);
      if (!f.exists) return;
      f.encoding = "UTF-8";
      f.open("r");
      var text = f.read();
      f.close();
      var old = ("" + text).split(/\r?\n/);
      var start = old.length > 260 ? old.length - 260 : 0;
      for (var i = start; i < old.length; i += 1) if (old[i]) fileLogLines.push(old[i]);
      fileLogLines.push("===== 新会话 " + new Date().toString() + " =====");
    } catch (eLoad) { }
  }
  function writeLogFile() {
    if (!loggingOn() || !logFilePath) return;
    ensureLogFolder();
    try {
      var f = new File(logFilePath);
      f.encoding = "UTF-8";
      f.open("w");
      f.write(fileLogLines.join("\n") + "\n");
      f.close();
    } catch (eW) { }
  }
  function appendFileLog(line) {
    if (!loggingOn()) return;
    ensureLogLoaded();
    fileLogLines.push(line);
    while (fileLogLines.length > LOG_FILE_MAX) fileLogLines.shift();
    writeLogFile();
  }
  function stampNow() {
    try { return fmtTime(new Date().getTime() / 1000 % 3600); } catch (eSt) { return ""; }
  }
  /** 面板日志：界面倒序 + 写文件 */
  function log(msg) {
    if (!loggingOn()) {
      if (logBox) logBox.text = "（日志已关闭：性能 → 日志）";
      return;
    }
    ensureLogLoaded();
    var line = "[" + stampNow() + "] " + msg;
    logLines.unshift(line);                  // 最新在最上面
    while (logLines.length > LOG_MAX) logLines.pop();
    if (logBox) logBox.text = logLines.join("\n");
    appendFileLog(line);
  }
  /** 详细进度：只写文件（不刷面板日志框），卡住时这里能看到最后一步 */
  function trace(msg) {
    if (!loggingOn()) return;
    appendFileLog("[" + stampNow() + "] " + msg);
  }
  /** 包一层 try/catch：真实 ScriptUI 里 event handler 抛错时至少能留下日志 */
  function safeHandler(label, fn) {
    return function () {
      try {
        fn.apply(null, arguments);
      } catch (eH) {
        trace(label + " 异常：" + eH.message);
        try { alert(label + " 异常：\n" + eH.message + "\n\n日志：" + logPathText()); } catch (eA) { }
      }
    };
  }
  /* 参数控件 */
  var ctlRegistry = [];
  var numericInputSpecs = [];
  // 未列出的字段回退到原 spec.min..spec.max。距离类放宽到 -9999..9999（需配合 builder 正行高保护）。
  var NUMERIC_SAFE_OVERRIDES = {
    alignMarginPx: [0, 9999],
    timeOffsetSec: [-9999, 9999],
    lineGapEm: [-9999, 9999],
    fontLineHeight: [0.01, 100],
    trackingMainEm: [-9999, 9999],
    trackingTransEm: [-9999, 9999],
    trackingHarmonyEm: [-9999, 9999],
    wrapWidthPct: [1, 1000],
    wrapMaxLines: [0, 50],
    wrapLineGapEm: [-9999, 9999],
    "posSpring.damping": [0.1, 500], "posSpring.stiffness": [1, 5000], "posSpring.mass": [0.1, 100],
    "scaleSpring.damping": [0.1, 500], "scaleSpring.stiffness": [1, 5000],
    prevLineXEm: [-9999, 9999], prevLineYEm: [-9999, 9999],
    nextLineXEm: [-9999, 9999], nextLineYEm: [-9999, 9999],
    prevLineRotDeg: [-36000, 36000], nextLineRotDeg: [-36000, 36000],
    adjacentMaxStepsUp: [1, 50], adjacentMaxStepsDown: [1, 50],
    adjacentRampSec: [0, 9999],
    cascadeBaseDelay: [0, 9999], cascadeDecay: [1, 10], cascadeMaxDelay: [0, 9999],
    enterAngle: [-36000, 36000], exitAngle: [-36000, 36000],
    pushEnterAngle: [-36000, 36000], pushExitAngle: [-36000, 36000],
    enterDistanceEm: [-9999, 9999], exitDistanceEm: [-9999, 9999], pushDistanceEm: [-9999, 9999],
    enterDurationSec: [0.001, 9999], exitDurationSec: [0.001, 9999], pushDurationSec: [0.001, 9999],
    enterCurve: [-100, 100], exitCurve: [-100, 100], pushCurve: [-100, 100],
    globalPathXEm: [-9999, 9999], globalPathYEm: [-9999, 9999], globalPathDurationSec: [0, 9999],
    emphasisMinDurationMs: [0, 999999], emphasisScaleGain: [-100, 100],
    floatRiseEm: [-9999, 9999], floatLeadMs: [-999999, 999999],
    "ui.maxFloatAnimators": [0, 1000],
    glowMinDurationMs: [0, 999999], glowRadiusPx: [0, 1000], glowIntensity: [0, 100],
    glowThreshold: [-10, 10], glowFadeSec: [0.001, 9999], glowMaxPerLine: [1, 500],
    karaokeFeatherEm: [0, 100], karaokeLeadSec: [-9999, 9999],
    scaleSinging: [1, 10000], scalePresented: [1, 10000], scaleBackground: [1, 10000],
    blurPerIndex: [0, 1000], blurMax: [0, 1000],
    visibleBefore: [0, 1000], visibleAfter: [0, 1000],
    duetIndentEm: [-9999, 9999],
    rubyScale: [0.01, 10], rubyGapEm: [-9999, 9999],
    translationScale: [0.01, 10], translationLineHeight: [0.01, 100],
    translationGapEm: [-9999, 9999], transAlignOffsetEm: [-9999, 9999],
    harmonyScale: [0.01, 10], harmonyIndentEm: [-9999, 9999],
    harmonyGroupGapEm: [-9999, 9999], harmonyAlignOffsetEm: [-9999, 9999],
    interludeMinGapSec: [0, 999999], interludeDotSizeEm: [0.001, 5],
    interludeDotGapEm: [-9999, 9999], bakeSampleHz: [1, 120]
  };
  function numericSafeRange(sp) {
    var k = sp.k;
    if (Object.prototype.hasOwnProperty.call(NUMERIC_SAFE_OVERRIDES, k)) return NUMERIC_SAFE_OVERRIDES[k];
    var m = /^(?:trans|harmony)(?:Enter|Exit)(Angle|DistanceEm|DurationSec|DelaySec|Curve)$/.exec(k);
    if (m) {
      if (m[1] === "Angle") return [-36000, 36000];
      if (m[1] === "DistanceEm") return [-9999, 9999];
      if (m[1] === "DurationSec") return [0.001, 9999];
      if (m[1] === "DelaySec") return [-9999, 9999];
      if (m[1] === "Curve") return [-100, 100];
    }
    if (sp.safeMin !== undefined || sp.safeMax !== undefined) {
      return [(sp.safeMin === undefined ? sp.min : sp.safeMin), (sp.safeMax === undefined ? sp.max : sp.safeMax)];
    }
    return [sp.min, sp.max];
  }
  function getSpecValue(spec) {
    if (spec.ui) return ui[spec.k.replace(/^ui\./, "")];
    return getPath(cfg, spec.k);
  }
  function setSpecValue(spec, value) {
    if (spec.ui) ui[spec.k.replace(/^ui\./, "")] = value;
    else setPath(cfg, spec.k, value);
  }
  function addNumberRow(parent, spec) {
    var row = parent.add("group");
    row.orientation = "row";
    row.alignment = ["left", "top"];
    row.alignChildren = ["left", "center"];
    row.spacing = 4;
    try { row.preferredSize.width = 340; } catch (eRw) { }
    var label = row.add("statictext", undefined, spec.label);
    try { label.preferredSize = [155, 22]; } catch (eLb) { }
    // 真正生成 / 应用前由 sanitizeNumbersBeforeBuild 按各 spec 安全范围钳制，并统一收敛到 0.001 精度。
    var WIDE_INPUT_LIMIT = 9999;
    numericInputSpecs.push(spec);
    var editMin = (spec.inputMin === undefined || spec.inputMin === null) ? -WIDE_INPUT_LIMIT : Number(spec.inputMin);
    if (isNaN(editMin) || editMin > spec.min) editMin = spec.min;
    var editMax = (spec.inputMax === undefined || spec.inputMax === null) ? WIDE_INPUT_LIMIT : Number(spec.inputMax);
    if (isNaN(editMax) || editMax < spec.max) editMax = spec.max;
    var slider = row.add("slider", undefined, clamp(getSpecValue(spec), spec.min, spec.max), spec.min, spec.max);
    try { slider.preferredSize = [100, 20]; } catch (eSl) { }
    var edit = row.add("edittext", undefined, String(round3(getSpecValue(spec))));
    try { edit.preferredSize = [56, 22]; edit.alignment = ["left", "center"]; } catch (eEd) { }
    if (editMin < spec.min || editMax > spec.max) {
      var negTip = "可直接输入 " + round3(editMin) + " ~ " + round3(editMax) +
        (editMin < 0 ? "（支持负数）" : "") + "；滑杆范围仍为 " +
        round3(spec.min) + " ~ " + round3(spec.max) + "。越界值生成前会安全钳制。";
      try { edit.helpTip = negTip; slider.helpTip = negTip; } catch (eNegTip) { }
    }
    var applying = false;
    var isInt = spec.integer === true || (typeof spec.step === "number" && spec.step >= 1 && Math.abs(spec.step - Math.round(spec.step)) < 1e-9);
    function writeControls(value) {
      try { slider.value = clamp(value, spec.min, spec.max); } catch (eSl2) { }
      edit.text = String(round3(value));
    }
    function apply(value, fromSlider) {
      if (applying) return;
      applying = true;
      value = clamp(value, fromSlider ? spec.min : editMin, fromSlider ? spec.max : editMax);
      if (isInt) value = Math.round(value);
      else value = round3(value);
      // 滑块与输入框始终同步（输入越界/带小数时显示规范化后的值）
      writeControls(value);
      setSpecValue(spec, value);
      applying = false;
    }
    // 真实 ScriptUI 里拖动时可能只有 onChanging（有的版本只有 onChange），两个都接
    slider.onChanging = function () { apply(slider.value, true); };
    slider.onChange = function () { apply(slider.value, true); };
    edit.onChange = function () {
      var v = parseFloat(edit.text);
      if (!isNaN(v)) apply(v, false);
      else edit.text = String(round3(getSpecValue(spec)));
    };
    var numCtl = {
      refresh: function () {
        var v = getSpecValue(spec);
        writeControls(v);
        if (spec.enabledWhen) {
          var en = true;
          try { en = spec.enabledWhen() !== false; } catch (eEn) { en = true; }
          try { slider.enabled = en; edit.enabled = en; } catch (eEn2) { }
        }
      }
    };
    ctlRegistry.push(numCtl);
    // 初始就把「随开关灰显」应用到真实 ScriptUI 控件（首屏无需等一次刷新）。
    numCtl.refresh();
    return row;
  }
  /** 把开关放进对应的参数分组里（不再单独一个「总开关」栏） */
  function addSectionTitle(parent, text) {
    var title = parent.add("statictext", undefined, "— " + text);
    try { title.preferredSize = [320, 20]; } catch (eSt0) { }
    return title;
  }
  function addCheckboxTo(parent, labelText, getFn, setFn, enabledWhen) {
    var cb = parent.add("checkbox", undefined, labelText);
    cb.value = getFn();
    function syncEnabled() {
      if (!enabledWhen) return;
      var en = true;
      try { en = enabledWhen() !== false; } catch (eCbEn) { en = true; }
      try { cb.enabled = en; } catch (eCbEn2) { }
    }
    cb.onClick = function () {
      setFn(cb.value);
      // 开关可能控制同组的其它参数（启用 / 灰显），点击后立即同步。
      try { refreshAllControls(); } catch (eCbR) { }
    };
    ctlRegistry.push({ refresh: function () { cb.value = getFn(); syncEnabled(); } });
    syncEnabled();
    return cb;
  }
  function rgbToHsv(rgb) {
    var r = rgb[0], g = rgb[1], b = rgb[2];
    var mx = Math.max(r, Math.max(g, b));
    var mn = Math.min(r, Math.min(g, b));
    var d = mx - mn;
    var h = 0;
    if (d > 1e-9) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = h / 6;
      if (h < 0) h += 1;
    }
    return { h: h, s: mx <= 0 ? 0 : d / mx, v: mx };
  }
  function hsvToRgb(h, s, v) {
    h = ((h % 1) + 1) % 1;
    var i = Math.floor(h * 6);
    var f = h * 6 - i;
    var p = v * (1 - s);
    var q = v * (1 - f * s);
    var t = v * (1 - (1 - f) * s);
    var r, g, b;
    switch (i % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      default: r = v; g = p; b = q;
    }
    return [r, g, b];
  }
  /** 取色器：色相 / 饱和 / 亮度 三个滑条 + 色卡预览 + 色号（AE 没有原生取色器 API） */
  function openColorPicker(initialRgb, onPick) {
    try {
      var hsv = rgbToHsv(initialRgb || [1, 1, 1]);
      var dlg = new Window("dialog", "选择颜色");
      dlg.orientation = "column";
      dlg.alignChildren = ["fill", "top"];
      dlg.margins = 10;
      dlg.spacing = 6;
      var preview = dlg.add("panel");
      preview.preferredSize = [300, 46];
      var hexE = null;
      function curRgb() { return hsvToRgb(hS.value / 360, sS.value / 100, vS.value / 100); }
      function paint() {
        try {
          var rgb = curRgb();
          preview.graphics.backgroundColor = preview.graphics.newBrush(
            preview.graphics.BrushType.SOLID_COLOR, [rgb[0], rgb[1], rgb[2], 1]);
          if (hexE) hexE.text = rgbToHex(rgb);
        } catch (eP) { }
      }
      function addRow(labelText, from, to, value) {
        var row = dlg.add("group");
        row.orientation = "row";
        row.alignChildren = ["left", "center"];
        row.spacing = 4;
        var lb = row.add("statictext", undefined, labelText);
        try { lb.preferredSize = [80, 18]; } catch (eL) { }
        var sl = row.add("slider", undefined, value, from, to);
        try { sl.preferredSize = [170, 18]; } catch (eS) { }
        var ed = row.add("edittext", undefined, String(Math.round(value)));
        try { ed.preferredSize = [46, 18]; } catch (eE) { }
        sl.onChanging = function () { ed.text = String(Math.round(sl.value)); paint(); };
        sl.onChange = function () { ed.text = String(Math.round(sl.value)); paint(); };
        ed.onChange = function () {
          var v = parseFloat(ed.text);
          if (!isNaN(v)) { sl.value = clamp(v, from, to); paint(); }
        };
        return sl;
      }
      var hS = addRow("色相", 0, 360, hsv.h * 360);
      var sS = addRow("饱和", 0, 100, hsv.s * 100);
      var vS = addRow("亮度", 0, 100, hsv.v * 100);
      var hexRow = dlg.add("group");
      hexRow.orientation = "row";
      hexRow.alignChildren = ["left", "center"];
      hexRow.add("statictext", undefined, "色号");
      hexE = hexRow.add("edittext", undefined, rgbToHex(initialRgb || [1, 1, 1]));
      try { hexE.preferredSize = [80, 18]; } catch (eHex) { }
      hexE.onChange = function () {
        var rgb = hexToRgb(hexE.text);
        var h2 = rgbToHsv(rgb);
        hS.value = h2.h * 360; sS.value = h2.s * 100; vS.value = h2.v * 100;
        paint();
      };
      var btns = dlg.add("group");
      btns.alignment = ["right", "top"];
      var okB = btns.add("button", undefined, "确定", { name: "ok" });
      var cancelB = btns.add("button", undefined, "取消", { name: "cancel" });
      okB.onClick = function () { try { onPick(curRgb()); } catch (eO) { } dlg.close(); };
      cancelB.onClick = function () { dlg.close(); };
      paint();
      dlg.show();
    } catch (eDlg) {
      log("取色器打开失败：" + eDlg.message);
    }
  }
  function addColorRow(parent, spec) {
    var row = parent.add("group");
    row.orientation = "row";
    row.alignment = ["left", "top"];
    row.alignChildren = ["left", "center"];
    row.spacing = 4;
    try { row.preferredSize.width = 320; } catch (eRw) { }
    var label = row.add("statictext", undefined, spec.label);
    try { label.preferredSize = [100, 22]; } catch (eLb) { }
    /** 当前颜色；预设里缺该键时先按白色显示（正常由 core preset 提供） */
    function curRgb() {
      var v = getSpecValue(spec);
      return (v && v.length === 3) ? v : [1, 1, 1];
    }
    // 当前颜色的小预览块（自绘矩形，刷新时重画）
    var preview = row.add("panel");
    try { preview.preferredSize = [18, 18]; } catch (ePv) { }
    function drawPreview() {
      try {
        var rgb = curRgb();
        var g = preview.graphics;
        if (!g) return;
        var w = (preview.size && preview.size[0]) ? preview.size[0] : 18;
        var h = (preview.size && preview.size[1]) ? preview.size[1] : 18;
        g.newPath();
        g.rectPath(0, 0, w, h);
        g.fillPath(g.newBrush(g.BrushType.SOLID_COLOR, [rgb[0], rgb[1], rgb[2], 1]));
      } catch (eP) { }
    }
    preview.onDraw = drawPreview;
    var edit = row.add("edittext", undefined, rgbToHex(curRgb()));
    try { edit.preferredSize = [70, 22]; edit.alignment = ["left", "center"]; } catch (eEd) { }
    // 取色按钮（原样式色块）
    var swatch = row.add("button", undefined, "取色");
    try { swatch.preferredSize = [44, 22]; } catch (eSw) { }
    function paintSwatch() {
      try {
        swatch.graphics.backgroundColor = swatch.graphics.newBrush(swatch.graphics.BrushType.SOLID_COLOR,
          curRgb());
      } catch (eP) { }
      drawPreview();
    }
    function applyRgb(rgb) {
      setSpecValue(spec, rgb);
      edit.text = rgbToHex(rgb);
      paintSwatch();
    }
    edit.onChange = function () { applyRgb(hexToRgb(edit.text)); };
    swatch.onClick = safeHandler("取色", function () {
      openColorPicker(curRgb(), function (rgb) { applyRgb(rgb); });
    });
    var colorCtl = {
      refresh: function () {
        edit.text = rgbToHex(curRgb());
        paintSwatch();
        if (spec.enabledWhen) {
          var en = true;
          try { en = spec.enabledWhen() !== false; } catch (eColorEn) { en = true; }
          try { edit.enabled = en; swatch.enabled = en; preview.enabled = en; } catch (eColorEn2) { }
        }
      }
    };
    ctlRegistry.push(colorCtl);
    colorCtl.refresh();
    return row;
  }
  /**
   * 可折叠分组：
   *  - 默认折叠（AE 停靠面板没有滚动条，展开太多会把后面的设置推到看不见的地方）；
   *  - 同一选项卡内「手风琴」：展开一个会自动折叠同组其它 → 保证展开后的内容一定能看到。
   */
  var collapseSections = {};
  var currentUiSection = "style";
  function addCollapsible(parent, title, collapsed) {
    var wrap = parent.add("group");
    wrap.orientation = "column";
    wrap.alignment = ["left", "top"];
    wrap.alignChildren = ["left", "top"];
    wrap.spacing = 2;
    var head = wrap.add("button", undefined, (collapsed ? "▶ " : "▼ ") + title);
    head.alignment = ["left", "top"];
    try { head.preferredSize = [330, 22]; } catch (eHd) { }
    var body = wrap.add("group");
    body.orientation = "column";
    body.alignment = ["left", "top"];
    body.alignChildren = ["left", "top"];
    body.spacing = 2;
    var savedPref = null;
    var opened = !collapsed;
    var sectionKey = currentUiSection;
    var entry = { section: sectionKey };
    function collapseBody() {
      try { savedPref = body.preferredSize; } catch (eS1) { savedPref = null; }
      for (var i = 0; i < body.children.length; i += 1) {
        try { body.children[i].visible = false; } catch (eK) { }
      }
      body.visible = false;
      // AE 自动布局才会真的让出空间：把 body 压到 1px
      try { body.maximumSize = [10000, 1]; body.preferredSize = [300, 1]; } catch (eS2) { }
      head.text = "▶ " + title;
      opened = false;
    }
    function expandBody() {
      body.visible = true;
      for (var j = 0; j < body.children.length; j += 1) {
        try { body.children[j].visible = true; } catch (eK2) { }
      }
      try { body.maximumSize = [10000, 10000]; } catch (eS3) { }
      var restored = false;
      try {
        if (savedPref && savedPref[1] > 2) { body.preferredSize = savedPref; restored = true; }
      } catch (eS4) { }
      if (!restored) {
        try { body.preferredSize = null; } catch (eS5) { }
      }
      head.text = "▼ " + title;
      opened = true;
    }
    function afterToggle() {
      try { refreshAllControls(); } catch (eRc) { }
      relayoutWindow();
    }
    entry.isOpen = function () { return opened; };
    entry.close = function () { if (opened) collapseBody(); };
    if (!collapseSections[sectionKey]) collapseSections[sectionKey] = [];
    collapseSections[sectionKey].push(entry);
    if (collapsed) collapseBody();
    head.onClick = function () {
      try {
        if (opened) {
          collapseBody();
          afterToggle();
          return;
        }
        // 手风琴：先折叠同选项卡里的其它分组，避免展开后超出面板高度
        var list = collapseSections[sectionKey] || [];
        for (var m = 0; m < list.length; m += 1) {
          if (list[m] !== entry && list[m].isOpen) list[m].close();
        }
        expandBody();
        afterToggle();
      } catch (e) {
        log("折叠切换失败：" + e.message);
      }
    };
    return body;
  }
  /**
   * 原「锚点」独立选项卡的内容：跟随总对齐 + 四类图层各自的 X/Y 百分比。
   * 起撤回单选下拉，按原控件原样收进样式页的默认折叠分组。
   */
  function addAnchorControls(panel) {
    var hint = panel.add("statictext", undefined,
      "锚点决定缩放与旋转的中心，不影响排版位置。\n" +
      "启用「跟随总对齐」时按各层对齐方式自动取锚点；\n" +
      "取消后使用下方百分比：-100% 为左/上边缘，0 为中心，+100% 为右/下边缘。");
    try { hint.preferredSize = [340, 54]; } catch (eAh0) { }
    addCheckboxTo(panel, "跟随总对齐（勾选时忽略下方百分比）",
      function () { return cfg.anchorFollowAlign !== false; },
      function (v) {
        cfg.anchorFollowAlign = v;
        log("锚点：跟随总对齐 " + (v ? "开（按各层对齐方式）" : "关（用下面的 X/Y 百分比）"));
      });
    function anchorItem(key, label) {
      return {
        k: key, label: label, min: -100, max: 100, step: 1, labelChars: 21,
        enabledWhen: function () { return cfg.anchorFollowAlign === false; }
      };
    }
    addSectionTitle(panel, "主控空对象");
    addNumberRow(panel, anchorItem("anchorBlockXPct", "锚点 X %"));
    addNumberRow(panel, anchorItem("anchorBlockYPct", "锚点 Y %"));
    addSectionTitle(panel, "主字幕图层");
    addNumberRow(panel, anchorItem("anchorMainXPct", "锚点 X %"));
    addNumberRow(panel, anchorItem("anchorMainYPct", "锚点 Y %"));
    addSectionTitle(panel, "翻译图层");
    addNumberRow(panel, anchorItem("anchorTransXPct", "锚点 X %"));
    addNumberRow(panel, anchorItem("anchorTransYPct", "锚点 Y %"));
    addSectionTitle(panel, "和声图层");
    addNumberRow(panel, anchorItem("anchorHarmonyXPct", "锚点 X %"));
    addNumberRow(panel, anchorItem("anchorHarmonyYPct", "锚点 Y %"));
  }
  /** 对齐控件（样式 → 排版 / 对齐；锚点在独立的默认折叠组） */
  function addAlignControls(parent) {
    var alignRow = parent.add("group");
    alignRow.orientation = "row";
    alignRow.alignChildren = ["left", "center"];
    var alLabel = alignRow.add("statictext", undefined, "对齐");
    try { alLabel.preferredSize = [110, 22]; } catch (eAl) { }
    alignDrop = alignRow.add("dropdownlist", undefined, ["居中", "左对齐", "右对齐"]);
    try { alignDrop.preferredSize = [100, 22]; } catch (eAd) { }
    alignDrop.selection = alignDrop.items[cfg.alignMode === "left" ? 1 : (cfg.alignMode === "right" ? 2 : 0)];
    alignDrop.onChange = function () {
      cfg.alignMode = alignDrop.selection.index === 1 ? "left" : (alignDrop.selection.index === 2 ? "right" : "center");
      log("对齐方式：" + alignDrop.selection.text + "（点「应用修改」或「生成歌词」生效）");
    };
    ctlRegistry.push({
      refresh: function () {
        alignDrop.selection = alignDrop.items[cfg.alignMode === "left" ? 1 : (cfg.alignMode === "right" ? 2 : 0)];
      }
    });
    addNumberRow(parent, {
      k: "alignMarginPx", label: "左右边距 px", min: 0, max: 800, step: 10
    });
    var cbAlignNull = parent.add("checkbox", undefined, "对齐到选中空图层的锚点");
    cbAlignNull.value = cfg.alignToNullLayer === true;
    cbAlignNull.onClick = function () {
      cfg.alignToNullLayer = cbAlignNull.value;
      log("对齐到选中空图层：" + (cbAlignNull.value ? "开（生成前先选中一个空图层）" : "关"));
    };
    ctlRegistry.push({ refresh: function () { cbAlignNull.value = cfg.alignToNullLayer === true; } });
    var alignHint2 = parent.add("statictext", undefined,
      "默认左对齐。整组（主字幕、翻译、和声）重心位于 35% 视高；\n" +
      "Master 控制整体位置，Lyrics 控制歌词块位置。");
    try { alignHint2.preferredSize = [330, 36]; } catch (eAh) { }
    return parent;
  }
  function addGroup(parent, title, items) {
    var panel = addCollapsible(parent, title, true);
    for (var i = 0; i < items.length; i += 1) {
      if (items[i].kind === "title") addSectionTitle(panel, items[i].text);
      else if (items[i].kind === "color") addColorRow(panel, items[i]);
      else addNumberRow(panel, items[i]);
    }
    return panel;
  }
  /* Tabs */
  var tabs = win.add("tabbedpanel");
  tabs.alignment = ["fill", "top"];
  tabs.preferredSize.height = 300;
  // 切 tab 也刷新一次：AE 停靠面板切换 tab 后偶尔不重绘，数值框会显示为空
  try {
    tabs.onChange = safeHandler("切换选项卡", function () {
      try { refreshAllControls(); } catch (e1) { }
      relayoutWindow();
    });
  } catch (eTabs) { }
  var tabLyrics = tabs.add("tab", undefined, "歌词");
  var tabStyle = tabs.add("tab", undefined, "样式");
  var tabDisplay = tabs.add("tab", undefined, "显示");
  var tabMotion = tabs.add("tab", undefined, "动效");
  var tabPerf = tabs.add("tab", undefined, "性能");
  var tabAbout = tabs.add("tab", undefined, "关于");   // 关于页放最后（动效后面）
  var listbox = null;
  var infoText = null;
  var selectionInfo = null;
  var nudgeInfo = null;
  var alignDrop = null;
  function selectedLineIndex() {
    if (!song || !listbox || !listbox.selection) return -1;
    var sel = listbox.selection;
    var it = null;
    try {
      if (sel instanceof Array) it = sel.length ? sel[0] : null;
      else if (sel.index === undefined && sel.length !== undefined) it = sel.length ? sel[0] : null;
      else it = sel;
    } catch (e0) { it = null; }
    if (!it) return -1;
    return it.index === undefined ? -1 : it.index;
  }
  function isLineSelected(i) { return !!(ui.selectedLines && ui.selectedLines[i]); }
  function selectedLineCount() {
    var n = 0;
    if (ui.selectedLines) for (var k in ui.selectedLines) if (ui.selectedLines.hasOwnProperty(k)) n += 1;
    return n;
  }
  function updateSelectionInfo() {
    if (!selectionInfo || !song) return;
    var n = selectedLineCount();
    selectionInfo.text = "已勾选 " + n + " / " + song.lines.length + " 行";
  }
  function offsetTag(i) {
    var off = ui.lineOffsets && ui.lineOffsets[i];
    if (!off) return "";
    return "  (" + (off > 0 ? "+" : "") + off + "s)";
  }
  function lineItemText(i) {
    var line = song.lines[i];
    var tag = line.role === "harmony" ? " [和声]" : "";
    if (line.translation) tag += " [译]";
    return fmtTime(line.start) + "  " + line.text + tag + offsetTag(i);
  }
  var suppressSelEvents = false;
  function setItemChecked(i, on) {
    if (!listbox || !listbox.items || i < 0 || i >= listbox.items.length) return;
    try { listbox.items[i].checked = !!on; } catch (eChk) { }
  }
  /** 用 ListItem.checked（AE ListBox 原生勾选框）显示勾选状态 */
  function syncChecksFromUI() {
    if (!listbox || !listbox.items) return;
    for (var i = 0; i < listbox.items.length; i += 1) setItemChecked(i, isLineSelected(i));
  }
  /**
   * 勾选联动规则（和声行必须有所属主句块）：
   * - 勾和声行 → 自动带勾所属主句；
   * - 取消主句 → 连带取消它的和声行；
   * - 取消和声行不影响主句。
   */
  function syncHarmonyLeadsFor(changedIdx) {
    if (!song || !song.lines || !song.lines[changedIdx]) return;
    var line = song.lines[changedIdx];
    var lead = line.leadIndex;
    if (line.role === "harmony") {
      if (ui.selectedLines[changedIdx] && lead !== undefined && lead !== null && lead >= 0 &&
        lead !== changedIdx && !ui.selectedLines[lead]) {
        ui.selectedLines[lead] = true;
        setItemChecked(lead, true);
        log("已自动勾选所属主句第 " + (lead + 1) + " 句（和声行需要主句块）");
      }
      return;
    }
    if (!ui.selectedLines[changedIdx]) {
      var removed = 0;
      for (var j = 0; j < song.lines.length; j += 1) {
        if (song.lines[j].role === "harmony" && song.lines[j].leadIndex === changedIdx && ui.selectedLines[j]) {
          delete ui.selectedLines[j];
          setItemChecked(j, false);
          removed += 1;
        }
      }
      if (removed > 0) log("已连带取消 " + removed + " 个和声行（主句取消）");
    }
  }
  /** 批量操作后兜底：所有勾选的和声行都必须带勾所属主句 */
  function enforceHarmonyLeads() {
    if (!song || !song.lines) return 0;
    var added = 0;
    for (var i = 0; i < song.lines.length; i += 1) {
      var line = song.lines[i];
      if (line.role !== "harmony" || !ui.selectedLines[i]) continue;
      var lead = line.leadIndex;
      if (lead !== undefined && lead !== null && lead >= 0 && lead !== i && !ui.selectedLines[lead]) {
        ui.selectedLines[lead] = true;
        added += 1;
      }
    }
    if (added > 0) log("已自动补勾 " + added + " 个和声行所属的主句");
    return added;
  }
  /** 点击行：ListBox 没有 onClick，只有 onChange；切换该行勾选 */
  function onListSelectionChanged() {
    if (suppressSelEvents) return;
    var idx = selectedLineIndex();
    if (idx < 0) return;
    if (!ui.selectedLines) ui.selectedLines = {};
    var on = !ui.selectedLines[idx];
    if (on) ui.selectedLines[idx] = true;
    else delete ui.selectedLines[idx];
    setItemChecked(idx, on);
    syncHarmonyLeadsFor(idx);
    updateSelectionInfo();
    log("第 " + (idx + 1) + " 行 → " + (on ? "☑ 生成" : "☐ 不生成"));
  }
  function selectAllLines() {
    if (!song) { log("先把歌词载入进来"); return; }
    ui.selectedLines = {};
    var n = Math.min(song.lines.length, 300);
    for (var i = 0; i < n; i += 1) ui.selectedLines[i] = true;
    syncChecksFromUI();
    updateSelectionInfo();
    log("全选：" + selectedLineCount() + " 行");
  }
  function clearLineSelection() {
    ui.selectedLines = {};
    syncChecksFromUI();
    updateSelectionInfo();
    log("全不选");
  }
  function invertLineSelection() {
    if (!song) { log("先把歌词载入进来"); return; }
    var n = Math.min(song.lines.length, 300);
    var next = {};
    for (var i = 0; i < n; i += 1) if (!isLineSelected(i)) next[i] = true;
    ui.selectedLines = next;
    enforceHarmonyLeads();
    syncChecksFromUI();
    updateSelectionInfo();
    log("反选：" + selectedLineCount() + " 行");
  }
  function refreshList() {
    if (!listbox) return;
    try {
      var curIdx = selectedLineIndex();   // 重建前记住当前行（微调/双击用）
      listbox.removeAll();
      var count = 0;
      if (ui.lineOffsets) for (var key in ui.lineOffsets) if (ui.lineOffsets.hasOwnProperty(key)) count += 1;
      if (nudgeInfo) nudgeInfo.text = count ? ("当前：" + count + " 行有微调") : "当前：无微调";
      if (!song) {
        if (infoText) infoText.text = "尚未导入字幕";
        if (selectionInfo) selectionInfo.text = "点击行可切换勾选";
        return;
      }
      if (infoText) {
        infoText.text = "格式 " + (song.sourceFormat || "字幕") + "　行数 " + song.lines.length + "　时长 " + fmtTime(song.duration);
      }
      updateSelectionInfo();
      var listed = Math.min(song.lines.length, 300);
      for (var i = 0; i < listed; i += 1) {
        var item = listbox.add("item", lineItemText(i));
        item.lineIndex = i;
        try { item.checked = isLineSelected(i); } catch (eChk) { }
      }
      // 恢复当前行：优先原来的行，否则第一条勾选行（程序设置 selection 会触发 onChange，需屏蔽）
      var target = -1;
      if (curIdx >= 0 && curIdx < listbox.items.length) target = curIdx;
      else {
        for (var s = 0; s < listed; s += 1) if (isLineSelected(s)) { target = s; break; }
      }
      var prevSuppress = suppressSelEvents;
      suppressSelEvents = true;
      try {
        if (target >= 0) listbox.selection = listbox.items[target];
        else listbox.selection = null;
      } catch (eSel2) { }
      suppressSelEvents = prevSuppress;
      trace("列表已刷新：" + listed + " 行，勾选 " + selectedLineCount());
    } catch (eRef) {
      trace("刷新行列表失败：" + eRef.message);
      try { alert("刷新歌词行列表失败：\n" + eRef.message); } catch (eAlt) { }
    }
  }
  function nudgeLine(delta) {
    if (!song) { log("还没有歌词"); return; }
    var idx = selectedLineIndex();
    if (idx < 0) { log("先在行列表里选中一行"); return; }
    if (!ui.lineOffsets) ui.lineOffsets = {};
    if (delta === null) {
      delete ui.lineOffsets[idx];
      log("第 " + (idx + 1) + " 行微调已重置");
    } else {
      var v = round2((ui.lineOffsets[idx] || 0) + delta);
      if (Math.abs(v) < 0.001) delete ui.lineOffsets[idx];
      else ui.lineOffsets[idx] = v;
      log("第 " + (idx + 1) + " 行时间 " + (v >= 0 ? "+" : "") + v + "s");
    }
    refreshList();
  }
  /* Tab：歌词（导入 / 行列表 / 逐行微调） */
  function buildLyricsTab(tab) {
    currentUiSection = "lyrics";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var importRow = tab.add("group");
    importRow.alignment = ["fill", "top"];
    btnImport = importRow.add("button", undefined, "导入歌词…");
    btnImport.helpTip = "导入 TTML / LRC / 增强 LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE 歌词；行级格式自动关闭逐字特效。";
    var info = tab.add("panel", undefined, "歌词信息");
    info.orientation = "column";
    info.alignChildren = ["fill", "top"];
    info.margins = 8;
    infoText = info.add("statictext", undefined, "尚未导入字幕");
    infoText.characters = 40;
    selectionInfo = info.add("statictext", undefined, "点击行可切换勾选");
    selectionInfo.characters = 40;
    var listPanel = tab.add("panel", undefined, "行列表（双击定位时间）");
    listPanel.orientation = "column";
    listPanel.alignChildren = ["fill", "top"];
    listPanel.margins = 8;
    listbox = listPanel.add("listbox", undefined, []);
    listbox.preferredSize.height = 130;
    listbox.alignment = ["fill", "fill"];
    // ListBox 没有 onClick，只有 onChange：点行时切换该行勾选
    try { listbox.onChange = safeHandler("点击歌词行", onListSelectionChanged); } catch (eChange) { log("绑定行点击失败：" + eChange.message); }
    var pickRow = tab.add("group");
    pickRow.alignment = ["fill", "top"];
    var bAll = pickRow.add("button", undefined, "全选");
    var bNone = pickRow.add("button", undefined, "全不选");
    var bInvert = pickRow.add("button", undefined, "反选");
    bAll.onClick = safeHandler("全选", selectAllLines);
    bNone.onClick = safeHandler("全不选", clearLineSelection);
    bInvert.onClick = safeHandler("反选", invertLineSelection);
    var nudge = tab.add("panel", undefined, "逐行时间微调");
    nudge.orientation = "column";
    nudge.alignChildren = ["fill", "top"];
    nudge.margins = 8;
    nudge.spacing = 3;
    var row1 = nudge.add("group");
    var b1 = row1.add("button", undefined, "−0.20s");
    var b2 = row1.add("button", undefined, "−0.05s");
    var b3 = row1.add("button", undefined, "+0.05s");
    var b4 = row1.add("button", undefined, "+0.20s");
    var row2 = nudge.add("group");
    var bResetLine = row2.add("button", undefined, "重置本行");
    var bResetAll = row2.add("button", undefined, "清空全部");
    nudgeInfo = nudge.add("statictext", undefined, "当前：无微调");
    b1.onClick = function () { nudgeLine(-0.2); };
    b2.onClick = function () { nudgeLine(-0.05); };
    b3.onClick = function () { nudgeLine(0.05); };
    b4.onClick = function () { nudgeLine(0.2); };
    bResetLine.onClick = function () { nudgeLine(null); };
    bResetAll.onClick = function () { ui.lineOffsets = {}; refreshList(); };
    listbox.onDoubleClick = function () {
      if (!song) return;
      var sel = selectedLineIndex();
      if (sel < 0 || !song.lines[sel]) return;
      var comp = activeComp();
      if (!comp) return;
      var off = (ui.lineOffsets && ui.lineOffsets[sel]) || 0;
      comp.time = song.lines[sel].start + off + (cfg.timeOffsetSec || 0);
      log("跳到 " + fmtTime(comp.time) + "：" + song.lines[sel].text);
    };
    // 时间设置从旧「样式 → 时间轴」移入歌词页：全局偏移和每句标记跟着行微调走。
    var timePanel = addCollapsible(tab, "时间设置", true);
    var timeHint = timePanel.add("statictext", undefined,
      "全局偏移作用于所有行；逐行微调只改勾选行的显示与生成时间。");
    try { timeHint.preferredSize = [330, 20]; } catch (eTimeHint) { }
    addNumberRow(timePanel, {
      k: "timeOffsetSec", label: "全局偏移 s", min: -3, max: 3, step: 0.01, labelChars: 21
    });
    addCheckboxTo(timePanel, "每句开头添加合成标记",
      function () { return cfg.markersEnabled === true; },
      function (v) { cfg.markersEnabled = v; });
    var markHint = timePanel.add("statictext", undefined,
      "勾选后在合成标记上标出每句首字时间，\n可对照音频波形检查扫光 / 上浮的整体偏移。");
    try { markHint.preferredSize = [330, 36]; } catch (eMarkHint) { }
  }
  /* Tab：样式（字体模板层 / 排版 / 颜色 / 翻译 / 和声） */
  /* 字体模板层（静态示例层，不 K 帧；生成时复制并隐藏） */
  var fontTemplateInfo = null;
  var btnMakeFontTemplates = null;
  var btnShowFontTemplates = null;
  function templateFontOf(layer) {
    try { return String(layer.property("ADBE Text Properties").property("ADBE Text Document").value.font || ""); }
    catch (eTf) { return ""; }
  }
  function findTemplateLayer(comp, role) {
    var want = "amllStyleTemplate:" + role;
    for (var i = 1; i <= comp.layers.length; i += 1) {
      var layer = comp.layer(i);
      var c = "";
      try { c = String(layer.comment || ""); } catch (eTl) { c = ""; }
      if (c === want) return layer;
    }
    return null;
  }
  function setTemplateTextDoc(layer, text, size, color) {
    var td = layer.property("ADBE Text Properties").property("ADBE Text Document");
    var doc = td.value;
    doc.text = text;
    doc.fontSize = size;
    doc.applyFill = true;
    doc.fillColor = color;
    doc.applyStroke = false;
    td.setValue(doc);
  }
  /** 刷新「模板字体：…」提示（读取四个模板层当前的字体） */
  /** 字体名过长时截断，避免静态文本溢出 */
  function shortName(s) {
    s = "" + (s || "");
    return s.length > 20 ? (s.substring(0, 18) + "…") : s;
  }
  function refreshFontTemplateInfo() {
    if (!fontTemplateInfo) return;
    var comp = activeComp();
    if (!comp) { fontTemplateInfo.text = "模板字体：未打开合成"; return; }
    var roles = [["main", "主字幕"], ["trans", "翻译"], ["harmony", "和声"], ["ruby", "注音"]];
    var lines = [];
    for (var i = 0; i < roles.length; i += 1) {
      var layer = findTemplateLayer(comp, roles[i][0]);
      lines.push(roles[i][1] + "：" + (layer ? shortName(templateFontOf(layer) || "默认字体") : "无模板"));
    }
    fontTemplateInfo.text = lines.join("\n");
  }
  /** 生成 / 刷新四个字体模板层（普通文字层，不 K 帧，供用户在 AE 里改字体） */
  function makeFontTemplates() {
    var comp = activeComp();
    if (!comp) { alert("先在合成里打开/选中一个合成"); return; }
    var specs = [
      { role: "main", name: "字体模板·主字幕", text: "主字幕示例 Main 123", size: ui.fontSize, color: ui.dimColor || [1, 1, 1] },
      { role: "trans", name: "字体模板·翻译", text: "翻译示例 Translation 123", size: Math.max(12, ui.fontSize * 0.42), color: cfg.translationColor || [1, 1, 1] },
      { role: "harmony", name: "字体模板·和声", text: "和声示例 Harmony 123", size: Math.max(12, ui.fontSize * (cfg.harmonyScale || 1)), color: cfg.harmonyColor || [1, 1, 1] },
      { role: "ruby", name: "字体模板·注音", text: "注音示例 Ruby 123", size: Math.max(12, ui.fontSize * (cfg.rubyScale || 0.5)), color: cfg.rubyColor || [1, 1, 1] }
    ];
    try { app.beginUndoGroup("AMLL 字体模板层"); } catch (eUg) { }
    try {
      for (var i = 0; i < specs.length; i += 1) {
        var sp = specs[i];
        var layer = findTemplateLayer(comp, sp.role);
        if (!layer) {
          layer = comp.layers.addText(sp.text);
          try { layer.comment = "amllStyleTemplate:" + sp.role; } catch (eCmt) { }
        }
        layer.name = sp.name;
        try { layer.enabled = true; } catch (eEn) { }
        try { layer.startTime = 0; layer.inPoint = 0; layer.outPoint = comp.duration; } catch (eIo) { }
        setTemplateTextDoc(layer, sp.text, sp.size, sp.color);
        try {
          layer.property("ADBE Transform Group").property("ADBE Position").setValue(
            [comp.width / 2, comp.height / 2 + (i - (specs.length - 1) / 2) * sp.size * 1.8]);
        } catch (ePos) { }
        try { layer.selected = true; } catch (eSel) { }
      }
      log("已生成/显示字体模板层：主字幕 / 翻译 / 和声 / 注音（用 AE 字符面板改好字体后点生成）");
    } catch (eMk) {
      log("生成字体模板层失败：" + eMk.message);
      alert("生成字体模板层失败：\n" + eMk.message);
    }
    try { app.endUndoGroup(); } catch (eEnd) { }
    refreshFontTemplateInfo();
  }
  /** 显示 / 隐藏四个字体模板层（切换） */
  function showFontTemplates() {
    var comp = activeComp();
    if (!comp) { alert("先在合成里打开/选中一个合成"); return; }
    var roles = ["main", "trans", "harmony", "ruby"];
    var layers = [];
    var anyOn = false;
    for (var i = 0; i < roles.length; i += 1) {
      var layer = findTemplateLayer(comp, roles[i]);
      if (layer) {
        layers.push(layer);
        try { if (layer.enabled) anyOn = true; } catch (eOn) { }
      }
    }
    if (layers.length === 0) { alert("还没有字体模板层，请先点「① 生成 / 刷新字体模板层」"); return; }
    for (var j = 0; j < layers.length; j += 1) {
      try { layers[j].enabled = !anyOn; layers[j].shy = anyOn; } catch (eSh) { }
    }
    log((anyOn ? "已隐藏" : "已显示") + "字体模板层（" + layers.length + " 个）");
    refreshFontTemplateInfo();
  }
  function buildStyleTab(tab) {
    currentUiSection = "style";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var fontPanel = addCollapsible(tab, "字体（模板层）", true);
    var fontHint = fontPanel.add("statictext", undefined,
      "字体由模板层决定：生成模板层 → 在 AE 中设置字体，\n再生成歌词。");
    try { fontHint.preferredSize = [330, 36]; } catch (eFh) { }
    btnMakeFontTemplates = fontPanel.add("button", undefined, "① 生成 / 刷新字体模板层");
    try { btnMakeFontTemplates.preferredSize = [330, 22]; } catch (eBm) { }
    btnMakeFontTemplates.helpTip = "在合成中创建主字幕 / 翻译 / 和声 / 注音四个文字层；在 AE 字符面板中设置字体后生成歌词。";
    btnMakeFontTemplates.onClick = safeHandler("生成字体模板层", makeFontTemplates);
    btnShowFontTemplates = fontPanel.add("button", undefined, "② 显示字体模板层（编辑字体）");
    try { btnShowFontTemplates.preferredSize = [330, 22]; } catch (eBs) { }
    btnShowFontTemplates.helpTip = "显示或隐藏字体模板层；修改字体后重新生成歌词，模板层会自动隐藏。";
    btnShowFontTemplates.onClick = safeHandler("显示字体模板层", showFontTemplates);
    fontTemplateInfo = fontPanel.add("statictext", undefined, "模板字体：未检测到");
    try { fontTemplateInfo.preferredSize = [330, 72]; } catch (eFti) { }
    var fsRow = fontPanel.add("group");
    try { fsRow.preferredSize.width = 300; } catch (eW) { }
    fsRow.orientation = "row";
    fsRow.alignChildren = ["left", "center"];
    var fsLabel = fsRow.add("statictext", undefined, "字号");
    try { fsLabel.preferredSize = [110, 22]; } catch (eFl) { }
    var fsEdit = fsRow.add("edittext", undefined, String(ui.fontSize));
    try { fsEdit.preferredSize = [56, 22]; } catch (eFe) { }
    fsEdit.onChange = function () {
      var v = parseFloat(fsEdit.text);
      if (!isNaN(v)) {
        ui.fontSize = round3(clamp(v, -9999, 9999));
        fsEdit.text = String(ui.fontSize);
      }
      else fsEdit.text = String(ui.fontSize);
    };
    ctlRegistry.push({ refresh: function () { fsEdit.text = String(ui.fontSize); refreshFontTemplateInfo(); } });
    var layoutPanel = addGroup(tab, "排版 / 对齐", [
      { kind: "title", text: "文字排版" },
      { k: "lineGapEm", label: "行距 em", min: 0, max: 1.2, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999 },
      { k: "fontLineHeight", label: "行高倍数", min: 1, max: 2, step: 0.01, labelChars: 21 },
      // 三种字幕各自的字距（em → AE tracking），排版/对齐相关
      { k: "trackingMainEm", label: "主字幕字距 em", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { k: "trackingTransEm", label: "翻译字距 em", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { k: "trackingHarmonyEm", label: "和声字距 em", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { kind: "title", text: "位置对齐" }
    ]);
    addAlignControls(layoutPanel);
    // 原「锚点」选项卡的内容原样放进独立分组：菜单标题可见，默认仍 ▶ 折叠
    var anchorPanel = addGroup(tab, "锚点", []);
    addAnchorControls(anchorPanel);
    // 自动换行：可用宽度按合成宽度百分比计算，超出折行（仅主歌词；和声/翻译暂不折）
    var wrapPanel = addCollapsible(tab, "自动换行", true);
    var autoWrapOn = function () { return cfg.autoWrapEnabled !== false; };
    addCheckboxTo(wrapPanel, "启用自动换行",
      autoWrapOn,
      function (v) { cfg.autoWrapEnabled = v; });
    addNumberRow(wrapPanel, {
      k: "wrapWidthPct", label: "可用宽度 %", min: 50, max: 100, step: 1, labelChars: 21,
      enabledWhen: autoWrapOn
    });
    addNumberRow(wrapPanel, {
      k: "wrapMaxLines", label: "最多行数", min: 1, max: 8, step: 1, labelChars: 21,
      enabledWhen: autoWrapOn
    });
    addNumberRow(wrapPanel, {
      k: "wrapLineGapEm", label: "折行间距 em", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: autoWrapOn
    });
    var wrapHint = wrapPanel.add("statictext", undefined,
      "可用宽度 = 合成宽 × 百分比 − 左右边距；\n" +
      "超出时优先在字幕空格处折行，并尽量让各行等长（仅主歌词，和声/翻译暂不折）。");
    try { wrapHint.preferredSize = [330, 54]; } catch (eWh) { }
    addGroup(tab, "颜色", [
      { kind: "title", text: "字幕颜色" },
      { k: "ui.brightColor", label: "亮字颜色", kind: "color", ui: true },
      { k: "ui.dimColor", label: "暗字颜色", kind: "color", ui: true },
      { k: "translationColor", label: "翻译字幕颜色", kind: "color" },
      { k: "harmonyColor", label: "和声字幕颜色", kind: "color" },
      { kind: "title", text: "亮度" },
      { k: "karaokeDimAlpha", label: "未唱字亮度", min: 0.05, max: 0.8, step: 0.01 },
      { k: "karaokeBrightAlpha", label: "已唱字亮度", min: 0.2, max: 1, step: 0.01 }
    ]);
    buildExtraTab(tab);
  }
  /* Tab：动效 */
  function buildMotionTab(tab, displayTab) {
    currentUiSection = "motion";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    addGroup(tab, "行级弹簧", [
      { k: "posSpring.damping", label: "位置阻尼", min: 2, max: 40, step: 0.5, labelChars: 21 },
      { k: "posSpring.stiffness", label: "位置刚度", min: 20, max: 300, step: 5, labelChars: 21 },
      { k: "posSpring.mass", label: "位置质量", min: 0.2, max: 4, step: 0.1, labelChars: 21 },
      { k: "scaleSpring.damping", label: "缩放阻尼", min: 4, max: 60, step: 1, labelChars: 21 },
      { k: "scaleSpring.stiffness", label: "缩放刚度", min: 20, max: 300, step: 5, labelChars: 21 }
    ]);
    // 相邻句相对位置（播放中）：阶梯递进（每远 1 句加 1 档），写进主句块空对象 → 翻译/和声一起跟。
    // 语义 = 「每句递进量」：以在唱句为 0，上下第 k 句 = k × 该值。
    // 档数与可见轮数解耦（上下分开设置），档数用「滑块 + 输入框」整数控件。
    currentUiSection = "motion";
    var adjPanel = addGroup(tab, "相邻句（播放中）", [
      { kind: "title", text: "位置与旋转" },
      { k: "prevLineXEm", label: "每上句 X em", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "prevLineYEm", label: "每上句 Y em", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "prevLineRotDeg", label: "每上句旋转 °", min: -15, max: 15, step: 0.1, labelChars: 21 },
      { k: "nextLineXEm", label: "每下句 X em", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "nextLineYEm", label: "每下句 Y em", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "nextLineRotDeg", label: "每下句旋转 °", min: -15, max: 15, step: 0.1, labelChars: 21 },
      { kind: "title", text: "影响范围" },
      { k: "adjacentMaxStepsUp", label: "上句最多行数", min: 1, max: 8, step: 1, labelChars: 21 },
      { k: "adjacentMaxStepsDown", label: "下句最多行数", min: 1, max: 8, step: 1, labelChars: 21 },
      { k: "adjacentRampSec", label: "过渡时长 s", min: 0, max: 2, step: 0.05, labelChars: 21 }
    ]);
    var adjHint = adjPanel.add("statictext", undefined,
      "以当前演唱行为基准，每间隔一行累加一档偏移与旋转；\n" +
      "超过上 / 下句最多行数的远句不再继续递进；旋转中心在样式页「排版 / 对齐」中设置。");
    try { adjHint.preferredSize = [330, 36]; } catch (eAdj) { }
    addGroup(tab, "级联延迟", [
      { k: "cascadeBaseDelay", label: "基准延迟 s", min: 0, max: 0.3, step: 0.005, labelChars: 21 },
      { k: "cascadeDecay", label: "衰减系数", min: 1, max: 2, step: 0.01, labelChars: 21 },
      { k: "cascadeMaxDelay", label: "最大延迟 s", min: 0, max: 1, step: 0.01, labelChars: 21 }
    ]);
    var mainAnimPanel = addCollapsible(tab, "主字幕入场 / 出场", true);
    var mainAnimHint = mainAnimPanel.add("statictext", undefined,
      "作用于主字幕块。距离 0、不透明度 1 时为关闭；修改数值即启用。");
    try { mainAnimHint.preferredSize = [330, 20]; } catch (eMh) { }
    addSectionTitle(mainAnimPanel, "入场");
    addNumberRow(mainAnimPanel, { k: "enterAngle", label: "角度°", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterDistanceEm", label: "偏移 em", min: 0, max: 6, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterDurationSec", label: "时长 s", min: 0.05, max: 2, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterOpacity", label: "不透明度", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterCurve", label: "弧度", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addSectionTitle(mainAnimPanel, "出场");
    addNumberRow(mainAnimPanel, { k: "exitAngle", label: "角度°", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitDistanceEm", label: "偏移 em", min: 0, max: 6, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitDurationSec", label: "时长 s", min: 0.05, max: 2, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitOpacity", label: "不透明度", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitCurve", label: "弧度", min: 0, max: 1, step: 0.01, labelChars: 21 });
    var transAnimPanel = addCollapsible(tab, "翻译入场 / 出场", true);
    var transHint = transAnimPanel.add("statictext", undefined,
      "块内相对偏移。延迟表示晚于主字幕的时间。");
    try { transHint.preferredSize = [330, 20]; } catch (eTh) { }
    addEnterExitRows(transAnimPanel, "trans");
    var harmAnimPanel = addCollapsible(tab, "和声入场 / 出场", true);
    var harmHint = harmAnimPanel.add("statictext", undefined,
      "块内相对偏移，跟随所属主句块。");
    try { harmHint.preferredSize = [330, 20]; } catch (eHh) { }
    addEnterExitRows(harmAnimPanel, "harmony");
    var pushPanel = addCollapsible(tab, "相邻句推动", true);
    var pushHint = pushPanel.add("statictext", undefined,
      "单句轨迹：入场偏移 → 归位 → 出场偏移，支持弧度。\n距离 0 为关闭。");
    try { pushHint.preferredSize = [330, 36]; } catch (ePh) { }
    addNumberRow(pushPanel, { k: "pushEnterAngle", label: "入场方向角°", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushExitAngle", label: "出场方向角°", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushDistanceEm", label: "偏移 em", min: 0, max: 8, step: 0.1, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushDurationSec", label: "单段时长 s", min: 0.05, max: 3, step: 0.05, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushCurve", label: "弧度", min: 0, max: 1, step: 0.01, labelChars: 21 });
    var pathPanel = addCollapsible(tab, "全局块路径", true);
    var pathHint = pathPanel.add("statictext", undefined,
      "整块歌词漂移，与单句轨迹叠加。\nX、Y 均为 0 时关闭。");
    try { pathHint.preferredSize = [330, 36]; } catch (ePah) { }
    addChoiceRow(pathPanel, "globalPathMode", "路径", ["line", "arc"], ["斜线", "弧线"]);
    addNumberRow(pathPanel, { k: "globalPathXEm", label: "总位移 X em", min: -12, max: 12, step: 0.1, labelChars: 21 });
    addNumberRow(pathPanel, { k: "globalPathYEm", label: "总位移 Y em", min: -12, max: 12, step: 0.1, labelChars: 21 });
    addNumberRow(pathPanel, { k: "globalPathDurationSec", label: "完成时长 s", min: 0, max: 300, step: 0.5, labelChars: 21 });
    var easePanel = addCollapsible(tab, "总字幕缓动", true);
    addCheckboxTo(easePanel, "启用缓动帧", function () { return cfg.easeLineKeys !== false; },
      function (v) { cfg.easeLineKeys = v; log("缓动关键帧：" + (v ? "开" : "关")); });
    addNumberRow(easePanel, { k: "easeIn", label: "缓入", min: 0, max: 100, step: 1, labelChars: 21 });
    addNumberRow(easePanel, { k: "easeOut", label: "缓出", min: 0, max: 100, step: 1, labelChars: 21 });
    addNumberRow(easePanel, { k: "easeAmount", label: "缓动幅度", min: 0, max: 100, step: 1, labelChars: 21 });
    var emphPanel = addCollapsible(tab, "逐字强调与上浮", true);
    addSectionTitle(emphPanel, "逐字强调");
    var emphasisOn = function () { return cfg.emphasisEnabled !== false; };
    addCheckboxTo(emphPanel, "启用逐字强调", emphasisOn,
      function (v) { cfg.emphasisEnabled = v; });
    addNumberRow(emphPanel, {
      k: "emphasisMinDurationMs", label: "触发时长 ms", min: 600, max: 2500, step: 50, labelChars: 21,
      enabledWhen: emphasisOn
    });
    addNumberRow(emphPanel, {
      k: "emphasisScaleGain", label: "缩放增益", min: 0, max: 0.08, step: 0.001, labelChars: 21,
      enabledWhen: emphasisOn
    });
    addCheckboxTo(emphPanel, "烘焙长音强调", emphasisOn,
      function () { return ui.emphasisInAE !== false; }, function (v) { ui.emphasisInAE = v; });
    addSectionTitle(emphPanel, "逐字上浮");
    var floatOn = function () { return cfg.floatEnabled !== false; };
    addCheckboxTo(emphPanel, "启用逐字上浮", floatOn,
      function (v) { cfg.floatEnabled = v; });
    addNumberRow(emphPanel, {
      k: "floatRiseEm", label: "幅度 em", min: 0, max: 0.3, step: 0.005, labelChars: 21,
      enabledWhen: floatOn
    });
    addNumberRow(emphPanel, {
      k: "floatLeadMs", label: "提前 ms", min: 0, max: 400, step: 10, labelChars: 21,
      enabledWhen: floatOn
    });
    addNumberRow(emphPanel, {
      k: "ui.maxFloatAnimators", ui: true, label: "每句最多字数", min: 0, max: 80, step: 4, labelChars: 21,
      enabledWhen: floatOn
    });
    // 长音高光：开关和参数合并为一个折叠组。高光层由该行亮字层复制，加蒙版与 Glow 效果。
    var glowPanel = addCollapsible(tab, "长音高光", true);
    var glowAnyOn = function () { return cfg.glowEnabled !== false || cfg.glowHarmonyEnabled !== false; };
    addCheckboxTo(glowPanel, "主字幕高光",
      function () { return cfg.glowEnabled !== false; },
      function (v) { cfg.glowEnabled = v; }, glowAnyOn);
    addCheckboxTo(glowPanel, "和声高光",
      function () { return cfg.glowHarmonyEnabled !== false; },
      function (v) { cfg.glowHarmonyEnabled = v; }, glowAnyOn);
    addNumberRow(glowPanel, {
      k: "glowMinDurationMs", label: "长音判定 ms", min: 400, max: 4000, step: 50, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowRadiusPx", label: "光晕半径 px", min: 0, max: 60, step: 1, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowIntensity", label: "光晕强度", min: 0, max: 4, step: 0.05, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowThreshold", label: "光晕阈值", min: 0, max: 1, step: 0.02, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowOpacity", label: "峰值不透明度", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowFadeSec", label: "淡入淡出 s", min: 0.02, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowMaxPerLine", label: "每句最多字数", min: 1, max: 24, step: 1, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    var glowHint = glowPanel.add("statictext", undefined,
      "高光层由该行亮字层复制，加蒙版与 Glow 效果；\n随整句块运动。两个高光开关都关闭时，以下参数灰显。");
    try { glowHint.preferredSize = [330, 36]; } catch (eGlow) { }
    // 扫光 / K 歌：原先散落在「显示」页的可见范围和 K 歌扫光统一收进动效页。
    var wipePanel = addCollapsible(tab, "扫光 / K 歌", true);
    var wipeOn = function () { return cfg.karaokeEnabled !== false; };
    addCheckboxTo(wipePanel, "启用 K 歌扫光", wipeOn,
      function (v) { cfg.karaokeEnabled = v; });
    addChoiceRow(wipePanel, "wipeMode", "扫光方式", ["sweep", "step"], ["连续扫光", "逐字整块"], wipeOn);
    addNumberRow(wipePanel, {
      k: "karaokeFeatherEm", label: "羽化 em", min: 0, max: 1.5, step: 0.05, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "karaokeLeadSec", label: "提前量 s", min: -0.5, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseIn", label: "缓入", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseOut", label: "缓出", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseAmount", label: "缓动幅度", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addCheckboxTo(wipePanel, "边缘行延长到整段", function () { return cfg.extendEdges !== false; },
      function (v) { cfg.extendEdges = v; });
    var wipeModeHint = wipePanel.add("statictext", undefined,
      "连续扫光 = 按字幕 span 的出入点连续推进；\n" +
      "逐字整块 = 每字开始后约 20ms 填满整字；\n" +
      "缓入 / 缓出 / 缓动幅度 0 = 线性。关闭 K 歌扫光时相关参数灰显。");
    try { wipeModeHint.preferredSize = [330, 54]; } catch (eWmHint) { }
    /* 显示页 */
    currentUiSection = "display";
    var scalePanel = addCollapsible(displayTab, "缩放 / 透明度", true);
    var scaleOn = function () { return cfg.enableScale !== false; };
    addCheckboxTo(scalePanel, "启用行级缩放", scaleOn,
      function (v) { cfg.enableScale = v; });
    addSectionTitle(scalePanel, "缩放");
    addNumberRow(scalePanel, {
      k: "scaleSinging", label: "在唱 %", min: 100, max: 115, step: 0.5, labelChars: 21,
      enabledWhen: scaleOn
    });
    addNumberRow(scalePanel, {
      k: "scalePresented", label: "已展示 %", min: 100, max: 110, step: 0.5, labelChars: 21,
      enabledWhen: scaleOn
    });
    addNumberRow(scalePanel, {
      k: "scaleBackground", label: "背景和声 %", min: 40, max: 100, step: 1, labelChars: 21,
      enabledWhen: scaleOn
    });
    addSectionTitle(scalePanel, "不透明度");
    addNumberRow(scalePanel, { k: "opacityPresented", label: "已展示", min: 0.2, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(scalePanel, { k: "opacityPast", label: "已唱过", min: 0.1, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(scalePanel, { k: "opacityFuture", label: "未唱", min: 0.05, max: 1, step: 0.01, labelChars: 21 });
    var blurPanel = addCollapsible(displayTab, "景深模糊", true);
    var blurOn = function () { return cfg.enableBlur !== false; };
    addCheckboxTo(blurPanel, "启用景深模糊", blurOn,
      function (v) { cfg.enableBlur = v; });
    addNumberRow(blurPanel, {
      k: "blurPerIndex", label: "每行递增模糊 px", min: 0, max: 1.2, step: 0.01, labelChars: 21,
      enabledWhen: blurOn
    });
    addNumberRow(blurPanel, {
      k: "blurMax", label: "最大模糊 px", min: 0, max: 12, step: 0.1, labelChars: 21,
      enabledWhen: blurOn
    });
    var viewPanel = addCollapsible(displayTab, "可见范围", true);
    addNumberRow(viewPanel, { k: "visibleBefore", label: "上方保留行数", min: 0, max: 10, step: 1, labelChars: 21 });
    addNumberRow(viewPanel, { k: "visibleAfter", label: "下方保留行数", min: 0, max: 10, step: 1, labelChars: 21 });
    addNumberRow(viewPanel, { k: "farOpacity", label: "范围外透明度", min: 0, max: 1, step: 0.01 });
  }
  /* 翻译 / 和声（整合进「样式」tab，可折叠） */
  /**
   * 通用单选下拉行：getIndex/setIndex 由调用方提供，方便把旧的两个布尔字段
   * 映射成一个三选一（如和声前置方式 / 逐字动画方式）。
   * enabledWhen 返回 false 时整行灰显但保留当前值，重新开启后恢复。
   */
  function addOptionRow(parent, labelText, labels, getIndex, setIndex, enabledWhen) {
    var row = parent.add("group");
    row.orientation = "row";
    row.alignChildren = ["left", "center"];
    try { row.preferredSize.width = 340; } catch (eRw) { }
    var lb = row.add("statictext", undefined, labelText);
    try { lb.preferredSize = [155, 22]; } catch (eLb) { }
    var drop = row.add("dropdownlist", undefined, labels);
    try { drop.preferredSize = [165, 22]; } catch (eDp) { }
    function sync() {
      var idx = 0;
      try { idx = getIndex(); } catch (eGet) { idx = 0; }
      idx = Number(idx);
      if (isNaN(idx) || idx < 0 || idx >= drop.items.length) idx = 0;
      drop.selection = drop.items[idx];
      if (enabledWhen) {
        var en = true;
        try { en = enabledWhen() !== false; } catch (eOptEn) { en = true; }
        try { drop.enabled = en; } catch (eOptEn2) { }
      }
    }
    drop.onChange = function () {
      if (!drop.selection) return;
      setIndex(drop.selection.index);
    };
    var optCtl = { refresh: sync };
    ctlRegistry.push(optCtl);
    sync();
    return drop;
  }
  function addAlignOptionRow(parent, cfgKey, labelText, enabledWhen) {
    return addOptionRow(parent, labelText, ["居中", "左对齐", "右对齐"],
      function () { return cfg[cfgKey] === "left" ? 1 : (cfg[cfgKey] === "right" ? 2 : 0); },
      function (idx) { cfg[cfgKey] = ["center", "left", "right"][idx] || "center"; },
      enabledWhen);
  }
  /** 通用下拉行：cfg 里直接存字符串值 */
  function addChoiceRow(parent, cfgKey, labelText, values, labels, enabledWhen) {
    return addOptionRow(parent, labelText, labels,
      function () {
        for (var i = 0; i < values.length; i += 1) if (cfg[cfgKey] === values[i]) return i;
        return 0;
      },
      function (idx) { cfg[cfgKey] = values[idx] || values[0]; },
      enabledWhen);
  }
  /**
   * 翻译 / 和声共用的一组「入场 / 出场」控件。
   * keyPrefix = "trans" | "harmony"：cfg.<prefix>EnterAngle / DistanceEm / …
   * 距离 0 + 不透明度 1 = 关闭；改数值即自定义。
   */
  function addEnterExitRows(parent, keyPrefix) {
    addSectionTitle(parent, "入场");
    addNumberRow(parent, {
      k: keyPrefix + "EnterAngle", label: "角度°",
      min: 0, max: 360, step: 15, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDistanceEm", label: "偏移 em", min: 0, max: 6, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDurationSec", label: "时长 s", min: 0.05, max: 2, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterOpacity", label: "不透明度", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDelaySec", label: "延迟 s", min: 0, max: 3, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterCurve", label: "弧度", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addSectionTitle(parent, "出场");
    addNumberRow(parent, {
      k: keyPrefix + "ExitAngle", label: "角度°",
      min: 0, max: 360, step: 15, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDistanceEm", label: "偏移 em", min: 0, max: 6, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDurationSec", label: "时长 s", min: 0.05, max: 2, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitOpacity", label: "不透明度", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDelaySec", label: "延迟 s", min: 0, max: 3, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitCurve", label: "弧度", min: 0, max: 1, step: 0.01, labelChars: 21
    });
  }
  function buildExtraTab(tab) {
    currentUiSection = "style";
    // 对唱：由 TTML ttm:agent 识别，对唱行按指定边框对齐
    var duetGroup = addCollapsible(tab, "对唱字幕", true);
    var duetOn = function () { return cfg.duetEnabled !== false; };
    addCheckboxTo(duetGroup, "启用对唱识别", duetOn,
      function (v) { cfg.duetEnabled = v; });
    addChoiceRow(duetGroup, "duetAlignMode", "对唱对齐", ["right", "left", "center"], ["右对齐", "左对齐", "居中"], duetOn);
    addNumberRow(duetGroup, {
      k: "duetIndentEm", label: "额外缩进 em", min: -4, max: 4, step: 0.1, labelChars: 21,
      enabledWhen: duetOn
    });
    addCheckboxTo(duetGroup, "翻译与和声跟随对唱对齐",
      function () { return cfg.duetFollowSubLines !== false; },
      function (v) { cfg.duetFollowSubLines = v; }, duetOn);
    var duetHint = duetGroup.add("statictext", undefined,
      "对唱由 TTML ttm:agent 识别（v1/v2、person/group/other）。\n关闭识别后，本组其余参数灰显。");
    try { duetHint.preferredSize = [330, 36]; } catch (eDuh) { }
    // 注音 / 假名：TTML ruby 注音显示在主字上方
    var rubyGroup = addCollapsible(tab, "注音 / 假名", true);
    var rubyOn = function () { return cfg.rubyEnabled !== false; };
    addCheckboxTo(rubyGroup, "启用注音", rubyOn,
      function (v) { cfg.rubyEnabled = v; });
    addNumberRow(rubyGroup, {
      k: "rubyScale", label: "字号比例", min: 0.2, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: rubyOn
    });
    addNumberRow(rubyGroup, {
      k: "rubyGapEm", label: "上方间距 em", min: 0, max: 0.4, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: rubyOn
    });
    addNumberRow(rubyGroup, {
      k: "rubyOpacity", label: "不透明度", min: 0.2, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: rubyOn
    });
    addColorRow(rubyGroup, { k: "rubyColor", label: "颜色", enabledWhen: rubyOn });
    // 翻译字幕：先开关，再外观、对齐
    var transGroup = addCollapsible(tab, "翻译字幕", true);
    var transOn = function () { return cfg.translationEnabled !== false; };
    addCheckboxTo(transGroup, "启用翻译字幕", transOn,
      function (v) { cfg.translationEnabled = v; });
    addSectionTitle(transGroup, "外观");
    addNumberRow(transGroup, {
      k: "translationScale", label: "字号比例", min: 0.25, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationLineHeight", label: "行高倍数", min: 1, max: 2, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationOpacity", label: "不透明度", min: 0.2, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationGapEm", label: "与主行间距 em", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: transOn
    });
    addSectionTitle(transGroup, "对齐");
    addAlignOptionRow(transGroup, "transAlignMode", "相对主字幕", transOn);
    addNumberRow(transGroup, {
      k: "transAlignOffsetEm", label: "水平偏移 em", min: -5, max: 5, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    // 和声 / 背景人声：开关置顶，位置二选一改成单个下拉
    var harmGroup = addCollapsible(tab, "和声 / 背景人声", true);
    var harmOn = function () { return cfg.harmonyEnabled !== false; };
    addCheckboxTo(harmGroup, "启用和声字幕", harmOn,
      function (v) { cfg.harmonyEnabled = v; });
    addSectionTitle(harmGroup, "外观");
    addNumberRow(harmGroup, {
      k: "harmonyScale", label: "字号比例", min: 0.3, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyOpacity", label: "不透明度", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyIndentEm", label: "缩进 em", min: 0, max: 2, step: 0.05, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyGroupGapEm", label: "组内间距 em", min: 0, max: 1, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: harmOn
    });
    addSectionTitle(harmGroup, "对齐");
    addAlignOptionRow(harmGroup, "harmonyAlignMode", "相对主字幕", harmOn);
    addNumberRow(harmGroup, {
      k: "harmonyAlignOffsetEm", label: "水平偏移 em", min: -5, max: 5, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addSectionTitle(harmGroup, "位置");
    addOptionRow(harmGroup, "提前主句时", ["显示在上方", "始终后置"],
      function () {
        return (cfg.harmonyBgFirstEnabled !== false && cfg.harmonyAlwaysBelow !== true) ? 0 : 1;
      },
      function (idx) {
        if (idx === 1) {
          cfg.harmonyBgFirstEnabled = false;
          cfg.harmonyAlwaysBelow = true;
        } else {
          cfg.harmonyBgFirstEnabled = true;
          cfg.harmonyAlwaysBelow = false;
        }
      }, harmOn);
    addCheckboxTo(harmGroup, "播放时折叠未聚焦和声",
      function () { return cfg.harmonyCollapseWhenPlaying !== false; },
      function (v) { cfg.harmonyCollapseWhenPlaying = v; }, harmOn);
    var harmPosHint = harmGroup.add("statictext", undefined,
      "位置：和声早于所属主句开始时，选择显示在上方还是始终后置。\n" +
      "折叠：播放中未聚焦的和声行收进所属主句并淡出（AMLL 行为）。\n关闭和声开关后，本组参数灰显。");
    try { harmPosHint.preferredSize = [330, 54]; } catch (eHph) { }
    var interludeGroup = addCollapsible(tab, "间奏点", true);
    var ilOn = function () { return cfg.interludeEnabled !== false; };
    addCheckboxTo(interludeGroup, "启用间奏点", ilOn,
      function (v) { cfg.interludeEnabled = v; });
    addSectionTitle(interludeGroup, "显示条件");
    addNumberRow(interludeGroup, {
      k: "interludeMinGapSec", label: "最小间奏 s", min: 1, max: 30, step: 0.5, labelChars: 21,
      enabledWhen: ilOn
    });
    addSectionTitle(interludeGroup, "样式");
    addNumberRow(interludeGroup, {
      k: "interludeDotSizeEm", label: "圆点直径 em", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: ilOn
    });
    addNumberRow(interludeGroup, {
      k: "interludeDotGapEm", label: "圆点间距 em", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: ilOn
    });
    addColorRow(interludeGroup, { k: "interludeDotColor", label: "圆点颜色", enabledWhen: ilOn });
    addNumberRow(interludeGroup, {
      k: "interludeDotOpacity", label: "不透明度", min: 0, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: ilOn
    });
    addSectionTitle(interludeGroup, "位置");
    var interludeFollowOn = function () { return ilOn() && cfg.duetEnabled !== false; };
    addCheckboxTo(interludeGroup, "下一句对唱时右对齐",
      function () { return cfg.interludeFollowDuet !== false; },
      function (v) { cfg.interludeFollowDuet = v; }, interludeFollowOn);
    var interludeHint = interludeGroup.add("statictext", undefined,
      "间奏达到「最小间奏 s」时显示圆点；\n下一句是对唱行（且启用对唱识别）时，勾选后圆点右对齐。");
    try { interludeHint.preferredSize = [330, 36]; } catch (eIlh) { }
  }
  /* Tab：性能（采样率 / 实验开关 / 日志 / 清理 / 诊断） */
  function buildPerformanceTab(tab) {
    currentUiSection = "perf";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var bakePanel = addGroup(tab, "烘焙与缓存", [
      { k: "bakeSampleHz", label: "采样 Hz", min: 6, max: 30, step: 1, labelChars: 21 }
    ]);
    addCheckboxTo(bakePanel, "裁剪图层出入点",
      function () { return cfg.trimLayerRange !== false; }, function (v) { cfg.trimLayerRange = v; });
    addCheckboxTo(bakePanel, "逐字量宽",
      function () { return ui.measureCharWidths !== false; }, function (v) { ui.measureCharWidths = v; });
    addCheckboxTo(bakePanel, "应用修改增量重算",
      function () { return ui.incrementalApply !== false; }, function (v) { ui.incrementalApply = v; });
    var incHint = bakePanel.add("statictext", undefined,
      "增量重算：仅位置、旋转或旋转中心变化时只重写位置；\n" +
      "仅单句时间变化时只重算该句及相邻句；其余参数变化则全量重算。");
    try { incHint.preferredSize = [340, 36]; } catch (eInc) { }
    // 实验功能独立一组（默认关），与常规性能选项分开，避免误开
    var expPanel = addGroup(tab, "实验功能", []);
    addSectionTitle(expPanel, "逐字动画");
    addOptionRow(expPanel, "逐字动画方式", ["标准", "动画器合并", "表达式上浮"],
      function () {
        if (ui.exprFloat === true) return 2;
        if (ui.animatorMerge === true) return 1;
        return 0;
      },
      function (idx) {
        // 两种旧实验开关互斥：表达式上浮优先于动画器合并（与旧行为一致）。
        ui.animatorMerge = idx === 1;
        ui.exprFloat = idx === 2;
      });
    var animModeHint = expPanel.add("statictext", undefined,
      "标准：逐字分别建动画器（默认）。\n" +
      "动画器合并：每个动画器承载多个文字，减少动画器数量；同时降低强调采样（扫光键不受影响）。\n" +
      "表达式上浮：以表达式选择器替代逐字关键帧。");
    try { animModeHint.preferredSize = [340, 54]; } catch (eAnimMode) { }
    addSectionTitle(expPanel, "写入与建层");
    addCheckboxTo(expPanel, "写入精简",
      function () { return ui.slimWrites === true; }, function (v) { ui.slimWrites = v; });
    var slimHint = expPanel.add("statictext", undefined,
      "减少 AE 属性写入次数，不改变观感。");
    try { slimHint.preferredSize = [340, 20]; } catch (eSlim) { }
    addCheckboxTo(expPanel, "逐字量宽缓存",
      function () { return ui.charWidthCache === true; }, function (v) { ui.charWidthCache = v; });
    var cacheHint = expPanel.add("statictext", undefined,
      "按字体、字号、字距与文本缓存逐字宽度；\n同一素材再次生成时跳过测量。");
    try { cacheHint.preferredSize = [340, 36]; } catch (eCacheHint) { }
    addCheckboxTo(expPanel, "建层优化",
      function () { return ui.fastCreate === true; }, function (v) { ui.fastCreate = v; });
    var createHint = expPanel.add("statictext", undefined,
      "建层时一次写入样式，跳过重复写入；\n生成结果与关闭时一致。");
    try { createHint.preferredSize = [340, 36]; } catch (eCreateHint) { }
    var logPanel = addGroup(tab, "日志", []);
    addCheckboxTo(logPanel, "启用日志",
      function () { return ui.logEnabled === true; },
      function (v) {
        ui.logEnabled = v;
        if (!v) {
          if (logBox) logBox.text = "（日志已关闭）";
        } else {
          log("日志已开启");
        }
      });
    var logPathLabel = logPanel.add("statictext", undefined, "日志文件");
    try { logPathLabel.preferredSize = [340, 20]; } catch (eLpl) { }
    var logPathText2 = logPanel.add("edittext", undefined, logPathText());
    try { logPathText2.preferredSize = [340, 22]; } catch (eLph) { }
    logPathText2.editable = false;
    logBox = logPanel.add("edittext", undefined, "", { multiline: true });
    try { logBox.preferredSize = [340, 120]; } catch (eLb) { }
    logBox.alignment = ["fill", "top"];
    logBox.editable = false;
    btnExportLog = logPanel.add("button", undefined, "导出日志…");
    try { btnExportLog.preferredSize = [130, 22]; } catch (eEl) { }
    btnExportLog.onClick = safeHandler("导出日志", exportLog);
    btnExportLog.helpTip = "将当前日志另存为文本文件。";
    var envPanel = addGroup(tab, "环境与清理", []);
    btnDiag = envPanel.add("button", undefined, "环境诊断");
    try { btnDiag.preferredSize = [150, 22]; } catch (eDg) { }
    btnDiag.onClick = safeHandler("环境诊断", runDiagnostics);
    btnDiag.helpTip = "检查文字层、文字动画器、模糊、扫光与字体等 AE 能力，并列出数据目录。";
    var btnClean = envPanel.add("button", undefined, "一键清理缓存与日志");
    try { btnClean.preferredSize = [180, 22]; } catch (eCl) { }
    btnClean.onClick = safeHandler("清理缓存与日志", cleanCacheAndLogs);
    btnClean.helpTip = "删除 amll-cache/ 与 amll-logs/，保留预设与插件文件；下次使用时自动重建。";
    var cleanHint = envPanel.add("statictext", undefined,
      "清理范围：amll-cache/、amll-logs/ 与旧版 fonts.json；\n预设与插件文件保留。");
    try { cleanHint.preferredSize = [340, 36]; } catch (eCh) { }
    if (!loggingOn() && logBox) logBox.text = "（日志已关闭：性能 → 日志）";
  }
  /* Tab：关于（放在最后，动效后面） */
  function buildAboutTab(tab) {
    currentUiSection = "about";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var title = tab.add("statictext", undefined, "AMLL 歌词字幕 · After Effects 面板");
    try { title.preferredSize = [380, 24]; } catch (eTt) { }
    var ver = tab.add("statictext", undefined,
      "面板版本 v" + VERSION + "　core " + AmllCore.version);
    try { ver.preferredSize = [380, 22]; } catch (eVr) { }
    var intro = tab.add("statictext", undefined,
      "将 TTML / LRC / SRT / YRC / QRC / LYS 等歌词生成为可编辑的 AE 歌词图层与关键帧。\n" +
      "默认预设与部分动效实现参考 AMLL，各项参数均可自行调整。");
    try { intro.preferredSize = [380, 40]; } catch (eIn) { }
    var creditTitle = tab.add("statictext", undefined, "参考与致谢");
    try { creditTitle.preferredSize = [380, 22]; } catch (eCt0) { }
    var creditText = tab.add("statictext", undefined,
      "· AMLL（Apple Music-like Lyrics）：部分核心动效、布局与 Spring 封装移植来源\n" +
      "· pushkine：解析式弹簧解算器（MIT）\n" +
      "· Twilight_Echo：ES3 动效移植与调参参考");
    try { creditText.preferredSize = [360, 82]; } catch (eCt) { }
    var legalTitle = tab.add("statictext", undefined, "许可与声明");
    try { legalTitle.preferredSize = [380, 22]; } catch (eLt) { }
    var legalText = tab.add("statictext", undefined,
      "本插件是独立项目，与 AMLL 项目及其维护者无隶属或背书关系。\n" +
      "本插件代码依 AGPL-3.0-only 发布，详见随附 LICENSE 与 THIRD_PARTY_NOTICES。");
    try { legalText.preferredSize = [360, 64]; } catch (eLg) { }
    var editionText = tab.add("statictext", undefined,
      "英文版（面板与文档）为 AI 翻译，中文版为原文；\n如译文有歧义，以中文版为准。");
    try { editionText.preferredSize = [360, 36]; } catch (eEdLg) { }
    var row = tab.add("group");
    row.orientation = "row";
    row.alignChildren = ["left", "center"];
    var btnAboutReset = row.add("button", undefined, "恢复全部默认设置");
    try { btnAboutReset.preferredSize = [140, 22]; } catch (eBr) { }
    btnAboutReset.onClick = safeHandler("恢复全部默认设置", resetPreset);
    var aboutHint = tab.add("statictext", undefined,
      "参数在面板关闭时自动保存至 panel-preset.json。");
    try { aboutHint.preferredSize = [340, 24]; } catch (eAh) { }
  }
  /* UI 刷新 / 重排 / 提示样式 */
  function refreshAllControls() {
    for (var i = 0; i < ctlRegistry.length; i += 1) ctlRegistry[i].refresh();
  }
  /* 提示文字统一样式 */
  var HINT_FONT_FAMILY = "dialog";
  var HINT_FONT_FALLBACKS = ["Microsoft YaHei", "Segoe UI"];
  var HINT_FONT_SIZE = 11;
  var HINT_LINE_HEIGHT = 21;
  var HINT_EXTRA_HEIGHT = 14;
  var HINT_MIN_WIDTH = 340;
  var HINT_TEXT_INSET = 18;
  function hintFontString(family) { return family + ":" + HINT_FONT_SIZE; }
  function applyHintFont(el) {
    var fonts = [hintFontString(HINT_FONT_FAMILY)];
    for (var i = 0; i < HINT_FONT_FALLBACKS.length; i += 1) {
      fonts.push(hintFontString(HINT_FONT_FALLBACKS[i]));
    }
    for (var f = 0; f < fonts.length; f += 1) {
      try { el.graphics.font = fonts[f]; return; } catch (eF) { }
    }
  }
  /** 估算一段文字的像素宽度：CJK/全角按 1em，其余按 0.56em */
  function estimateTextPx(txt, size) {
    var w = 0;
    for (var i = 0; i < txt.length; i += 1) {
      var code = txt.charCodeAt(i);
      if (code > 0x2E80) w += size;
      else w += size * 0.56;
    }
    return w;
  }
  /** 一段文字在给定宽度下的显示行数（优先用 ScriptUI 实测宽度，拿不到则估算） */
  function wrappedLineCount(el, txt, widthPx) {
    var avail = Math.max(60, widthPx - HINT_TEXT_INSET);
    var w = -1;
    try {
      if (el.graphics && el.graphics.measureString) {
        var r = el.graphics.measureString(txt);
        if (r !== undefined && r !== null) {
          if (r.length !== undefined && r[0] !== undefined) w = r[0];
          else if (r.width !== undefined) w = r.width;
        }
      }
    } catch (eM) { w = -1; }
    if (!(w > 0)) w = estimateTextPx(txt, HINT_FONT_SIZE);
    return Math.max(1, Math.ceil(w / avail));
  }
  /** 提示文本的「显示行数」：逐段算折行再相加 */
  function hintDisplayLines(el, txt, widthPx) {
    var segs = String(txt).split("\n");
    var total = 0;
    for (var i = 0; i < segs.length; i += 1) total += wrappedLineCount(el, segs[i], widthPx);
    return Math.max(1, total);
  }
  function polishHintTexts(root) {
    var kids = [];
    try { kids = (root && root.children) ? root.children : []; } catch (eK) { kids = []; }
    for (var i = 0; i < kids.length; i += 1) {
      var el = kids[i];
      if (!el) continue;
      try {
        if (el.children && el.children.length > 0) polishHintTexts(el);
      } catch (eRec) { }
      try {
        if (el.type !== "statictext") continue;
        var txt = String(el.text === undefined || el.text === null ? "" : el.text);
        if (!txt) continue;
        var hardLines = txt.split("\n").length;
        // 只处理「提示」：多行，或明显较长的单行说明（参数标签很短，不动）
        if (hardLines < 2 && txt.length < 16) continue;
        var w = HINT_MIN_WIDTH;
        try {
          var ps = el.preferredSize;
          if (ps) {
            if (ps[0] !== undefined && ps[0] > 200) w = ps[0];
            else if (ps.width !== undefined && ps.width > 200) w = ps.width;
          }
        } catch (ePS) { }
        applyHintFont(el);   // 先换字号再量宽度，折行行数才准
        el.preferredSize = [w, hintDisplayLines(el, txt, w) * HINT_LINE_HEIGHT + HINT_EXTRA_HEIGHT];
      } catch (eEl) { }
    }
  }
  /** 重排一次窗口：停靠面板第一次显示时，不重排会出现数值/控件错位或空白 */
  function relayoutWindow() {
    try { polishHintTexts(win); } catch (ePolish) { }
    try {
      if (win.layout) {
        if (win.layout.resize) win.layout.resize();
        if (win.layout.layout) win.layout.layout(true);
      }
      // 停靠面板折叠/切 tab 后必须 update 一次，否则会留下旧高度（后面的控件看不见）
      if (win.update) win.update();
    } catch (eRl) { }
  }
  /* 动作 */
  function importSong() {
    var file = File.openDialog("选择歌词文件（TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE）",
      "*.ttml;*.xml;*.lrc;*.alrc;*.spl;*.srt;*.vtt;*.ass;*.ssa;*.yrc;*.qrc;*.lys;*.lyl;*.lqe");
    if (!file) return;
    var t0 = new Date().getTime();
    log("开始载入：" + file.fsName);
    try {
      song = AmllBuild.loadSongFromFile(file.fsName);
      var parseMs = new Date().getTime() - t0;
      songPath = file.fsName;
      ui.selectedLines = {};          // 默认不选，按需选中后再生成
      trace("解析完成：" + song.lines.length + " 行，时长 " + round2(song.duration) + "s，用时 " + parseMs + "ms");
      trace("格式：" + (song.sourceFormat || "?") + " · 逐字时间：" + (song.hasCharTiming === false ? "无（行级字幕）" : "有") + " · 首行：" + (song.lines[0].text || ""));
      refreshList();
      var shownName = String(file.name || "");
      if (shownName.length > 24) shownName = shownName.substring(0, 22) + "…";
      statusText.text = "已载入 " + song.lines.length + " 行 · " + shownName;
      var fmt = song.sourceFormat || "字幕";
      if (song.hasCharTiming === false) {
        cfg.karaokeEnabled = false;
        cfg.floatEnabled = false;
        cfg.emphasisEnabled = false;
        log("检测到行级字幕（" + fmt + "，无逐字时间）：已自动关闭扫光 / 逐字上浮 / 长音强调（可在面板手动再开）");
      } else {
        cfg.karaokeEnabled = true;
        cfg.floatEnabled = true;
        cfg.emphasisEnabled = true;
      }
      refreshAllControls();
      log("载入歌词：" + file.name + "（" + fmt + "，" + song.lines.length + " 行，用时 " + ((new Date().getTime() - t0) / 1000).toFixed(1) + "s）");
    } catch (e) {
      log("载入失败：" + e.message + (e && e.line ? "（脚本第 " + e.line + " 行）" : ""));
      alert("载入失败：\n" + e.message + "\n\n日志：" + logPathText());
    }
  }
  /** 任务进度：step/total + 当前步骤说明 */
  var lastProgress = { step: 0, total: 0 };
  var lastUiTick = 0;
  function progressHandler(step, total, label) {
    lastProgress.step = step;
    lastProgress.total = total;
    if (progressBar) {
      try {
        progressBar.maxvalue = total;
        progressBar.value = step;
      } catch (eBar) { }
    }
    stepText.text = (label || "处理中") + "   " + step + " / " + total;
    statusText.text = "处理中 " + step + "/" + total;
    try { if (win.update) win.update(); } catch (e) { }
  }
  /** 更细的子步骤（比如「测量 17/57 句」）：节流刷新界面 */
  function progressDetail(label) {
    if (!stepText) return;
    stepText.text = label + "   " + lastProgress.step + " / " + lastProgress.total;
    var t = new Date().getTime();
    if (t - lastUiTick > 150) {
      lastUiTick = t;
      try { if (win.update) win.update(); } catch (eD) { }
    }
  }
  function resetProgress() {
    lastProgress.step = 0;
    lastProgress.total = 0;
    if (progressBar) {
      try { progressBar.value = 0; } catch (eR) { }
    }
    stepText.text = "就绪   0 / 0";
  }
  /** 生成 / 应用前把数字框放大的极端输入钳制到安全几何范围，并让界面显示钳制后的真实值。 */
  function sanitizeNumbersBeforeBuild() {
    var fixes = [];
    try {
      if (typeof AmllBuild.sanitizeConfigNumbers === "function") {
        fixes = fixes.concat(AmllBuild.sanitizeConfigNumbers(cfg, ui) || []);
      }
    } catch (eSan) {
      log("数值检查失败：" + eSan.message);
    }
    // 所有 addNumberRow 数值项：滑杆不动，但数字框可输入更宽；生成前按 spec 的安全范围钳制并收敛到 0.001。
    for (var ns = 0; ns < numericInputSpecs.length; ns += 1) {
      var sp = numericInputSpecs[ns];
      var raw = getSpecValue(sp);
      if (raw === undefined || raw === null || raw === "") continue;
      var n = Number(raw);
      var nonFinite = isNaN(n);
      if (nonFinite) n = 0;
      var safeRange = numericSafeRange(sp);
      var safeLo = safeRange[0];
      var safeHi = safeRange[1];
      var wasOut = n < safeLo || n > safeHi;
      var fixed = clamp(n, safeLo, safeHi);
      var intSpec = sp.integer === true || (typeof sp.step === "number" && sp.step >= 1 &&
        Math.abs(sp.step - Math.round(sp.step)) < 1e-9);
      fixed = intSpec ? Math.round(fixed) : round3(fixed);
      if (fixed !== raw) {
        setSpecValue(sp, fixed);
        fixes.push({
          key: sp.k, label: sp.label, from: raw, to: fixed, lo: safeLo, hi: safeHi,
          reason: nonFinite ? "非有限数重置" : (wasOut ? "超出安全范围" : "精度收敛到0.001")
        });
      }
    }
    if (fixes.length > 0) {
      var noteLines = [];
      for (var si = 0; si < fixes.length; si += 1) {
        var fx = fixes[si];
        log("数值检查：" + fx.label + "（" + fx.key + "）" + fx.from + " → " + fx.to +
          "（安全范围 " + fx.lo + "~" + fx.hi + "，" + fx.reason + "）");
        if (noteLines.length < 12) {
          noteLines.push("• " + fx.label + "：" + fx.from + " → " + fx.to +
            "（安全 " + fx.lo + "~" + fx.hi + "，" + fx.reason + "）");
        }
      }
      try { refreshAllControls(); } catch (eRef) { }
      try { statusText.text = "数值检查：已自动钳制 " + fixes.length + " 项"; } catch (eSt2) { }
      if (fixes.length > noteLines.length) noteLines.push("…另有 " + (fixes.length - noteLines.length) + " 项已钳制");
      try {
        alert("数值检查：检测到极端值 / 超范围数值，已自动安全钳制后再生成。\n\n" +
          noteLines.join("\n") + "\n\n滑杆范围未改变；如需调整，请直接修改右侧数字框。");
      } catch (eNote) { }
    }
    return fixes;
  }
  function generate() {
    if (!song || !song.lines || song.lines.length === 0) { alert("先导入歌词文件（TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE）"); return; }
    var comp = activeComp();
    if (!comp) { alert("请先打开一个合成"); return; }
    if (!ui.selectedLines) ui.selectedLines = {};
    if (enforceHarmonyLeads() > 0) syncChecksFromUI();
    resetProgress();
    ui.onProgress = progressHandler;
    ui.onProgressDetail = progressDetail;
    ui.onTrace = trace;
    var t0 = new Date().getTime();
    log("生成开始：合成「" + comp.name + "」" + comp.width + "×" + comp.height + " @" + comp.frameRate + "fps，时长 " + round2(comp.duration) + "s");
    sanitizeNumbersBeforeBuild();
    if (selectedLineCount() === 0) {
      log("没有勾选任何行：只生成 AMLL Master / AMLL Lyrics 两个总控空对象");
    } else {
      log("歌词 " + song.lines.length + " 行，勾选 " + selectedLineCount() + " 行（只建勾选行所属的主句块 + 文字层，默认 AMLL 原版：不逐行入场/出场，没唱到的行也可见）");
    }
    try {
      ui.dataDir = dataRoot;   // 增量缓存只写插件同目录 amll-cache/
      var res;
      try { res = AmllBuild.build(comp, song, cfg, ui); } finally { ui.dataDir = null; }
      var elapsed = (new Date().getTime() - t0) / 1000;
      log("生成完成：" + res.layers.length + " 个图层（" + selectedLineCount() + " 行，含总控/主句块；长音高光 " + (res.glow || 0) + " 层），用时 " + elapsed.toFixed(1) + "s");
      refreshFontTemplateInfo();
      for (var i = 0; i < res.warnings.length && i < 6; i += 1) log("  ⚠ " + res.warnings[i]);
      statusText.text = "已生成 · " + comp.name;
    } catch (e) {
      var where = e && e.line ? "（脚本第 " + e.line + " 行）" : "";
      log("生成失败：" + e.message + where);
      alert("生成失败：\n" + e.message + where + "\n\n日志已写到：\n" + logPathText());
    } finally {
      ui.onProgress = null;
      ui.onProgressDetail = null;
      ui.onTrace = null;
    }
  }
  function applyUpdate() {
    if (!song || !song.lines || song.lines.length === 0) { alert("先导入歌词文件（TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE）"); return; }
    if (!ui.selectedLines) ui.selectedLines = {};
    if (enforceHarmonyLeads() > 0) syncChecksFromUI();
    var comp = activeComp();
    if (!comp) { alert("请先打开一个合成"); return; }
    resetProgress();
    ui.onProgress = progressHandler;
    ui.onProgressDetail = progressDetail;
    ui.onTrace = trace;
    var t0 = new Date().getTime();
    log("应用修改开始：合成「" + comp.name + "」，勾选 " + selectedLineCount() + " 行");
    sanitizeNumbersBeforeBuild();
    try {
      ui.dataDir = dataRoot;   // 增量缓存只写插件同目录 amll-cache/
      var res;
      try { res = AmllBuild.applyExisting(comp, song, cfg, ui); } finally { ui.dataDir = null; }
      var elapsed = (new Date().getTime() - t0) / 1000;
      log("已应用修改：" + res.layers.length + " 个图层（未重建；长音高光 " + (res.glow || 0) + " 层），用时 " + elapsed.toFixed(1) + "s");
      refreshFontTemplateInfo();
      for (var i = 0; i < res.warnings.length && i < 6; i += 1) log("  ⚠ " + res.warnings[i]);
      statusText.text = "已应用修改 · " + comp.name;
    } catch (e) {
      var where = e && e.line ? "（脚本第 " + e.line + " 行）" : "";
      log("应用修改失败：" + e.message + where);
      alert("应用修改失败：\n" + e.message + where + "\n\n如果歌词/勾选变了，请点「生成歌词」重建。\n日志：" + logPathText());
    } finally {
      ui.onProgress = null;
      ui.onProgressDetail = null;
      ui.onTrace = null;
    }
  }
  function runDiagnostics() {
    var comp = activeComp();
    log("=== 环境诊断 ===");
    log("数据目录（全部只写插件同目录）：" + dataRoot + (dataWritable ? "（可写）" : "（不可写！）"));
    log("  预设 " + dataPath("panel-preset.json"));
    log("  日志 " + logPathText());
    log("  增量缓存 " + cacheRootPath);
    if (!comp) { log("没有活动合成"); return; }
    log("合成：" + comp.name + " " + comp.width + "×" + comp.height + " @" + comp.frameRate + "fps");
    var layer = null;
    try {
      layer = comp.layers.addText("AMLL 诊断 ABC");
      var tdProp = layer.property("ADBE Text Properties").property("ADBE Text Document");
      var td = tdProp.value;
      td.fontSize = 40;
      tdProp.setValue(td);
      var r = layer.sourceRectAtTime(0, false);
      log("✔ 文字层：OK（" + Math.round(r.width) + "×" + Math.round(r.height) + " px）");
      try {
        var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
        var animator = animators.addProperty("ADBE Text Animator");
        var selector = animator.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
        var animProps = animator.property("ADBE Text Animator Properties");
        var names = [];
        try { animProps.addProperty("ADBE Text Scale 3D"); names.push("Scale 3D"); } catch (e1) { }
        try { animProps.addProperty("ADBE Text Position 3D"); names.push("Position 3D"); } catch (e2) { }
        try { animProps.addProperty("ADBE Text Opacity"); names.push("Opacity"); } catch (e3) { }
        var selOk = false;
        try {
          selector.property("ADBE Text Percent Start").setValue(0);
          selector.property("ADBE Text Percent End").setValue(10);
          selOk = true;
        } catch (e4) { }
        log((names.length ? "✔" : "✘") + " 文字动画器：" + (names.length ? "OK" : "FAILED") +
          "（" + names.join(" / ") + "，百分比选择器=" + (selOk ? "OK" : "失败") + "）");
      } catch (animErr) {
        log("✘ 文字动画器：" + animErr.message);
      }
      var blurUsed = null;
      var blurNames = ["ADBE Box Blur2", "ADBE Gaussian Blur 2", "ADBE Fast Blur"];
      for (var bi = 0; bi < blurNames.length && !blurUsed; bi += 1) {
        try { blurUsed = layer.property("ADBE Effect Parade").addProperty(blurNames[bi]); } catch (eB) { blurUsed = null; }
      }
      log((blurUsed ? "✔" : "✘") + " 模糊：" + (blurUsed ? blurNames[bi - 1] + " OK" : "FAILED"));
      try {
        var wipeMask = layer.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        var wipeShape = wipeMask.property("ADBE Mask Shape");
        var wipeFeather = wipeMask.property("ADBE Mask Feather");
        log("✔ 扫光蒙版：" + (wipeMask && wipeShape && wipeFeather ? "OK（Mask Atom + Shape + Feather）" : "FAILED"));
      } catch (eW) {
        log("✘ 扫光蒙版：" + eW.message);
      }
    } catch (e) {
      log("✘ 诊断中断：" + e.message);
    } finally {
      if (layer) { try { layer.remove(); } catch (eR) { } }
    }
    log("=== 诊断结束 ===");
  }
  /** 预设里不能带函数（onProgress / onTrace / onProgressDetail） */
  function presetPayload() {
    var payload = { version: VERSION, cfg: cfg, ui: {} };
    for (var k in ui) {
      if (!ui.hasOwnProperty(k)) continue;
      if (k.indexOf("on") === 0) continue;   // 回调函数不写进预设
      payload.ui[k] = ui[k];
    }
    return payload;
  }
  /* 旧预设迁移 */
  /** 版本号比较：a>b 返回 1、a<b 返回 -1、相等返回 0 */
  function compareVersion(a, b) {
    var pa = String(a === undefined || a === null || a === "" ? "0" : a).split(".");
    var pb = String(b === undefined || b === null || b === "" ? "0" : b).split(".");
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i += 1) {
      var na = parseInt(pa[i], 10) || 0;
      var nb = parseInt(pb[i], 10) || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }
  /** 起日志默认关闭：旧版会把默认开启的 true 自动存进预设，载入旧预设时一次性关闭 */
  function resetLegacyLogDefault(presetVersion) {
    return compareVersion(presetVersion, "0.6.17") < 0;
  }
  /**
   * 旧预设迁移（< 0.5.35）：逐行入场/出场重置为 **AMLL 原版默认**（不滑入、不淡入）。
   * 早期默认的「轻推 + 入场透明度 0」会让还没唱到的行完全不可见（看起来像出现轮数失效）。
   * 只迁移一次（迁移后版本号写成当前值）。
   */
  function migratePresetAnims(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.35") >= 0) return false;
    // 主 / 翻译 / 和声三组入场出场字段（main 无前缀、trans/harmony 带前缀）
    var animKeys = [
      ["enterDistanceEm", "enterOpacity", "enterDelaySec", "exitDistanceEm", "exitOpacity", "exitDelaySec",
        "enterCurve", "exitCurve"],
      ["transEnterDistanceEm", "transEnterOpacity", "transEnterDelaySec", "transExitDistanceEm", "transExitOpacity",
        "transExitDelaySec", "transEnterCurve", "transExitCurve"],
      ["harmonyEnterDistanceEm", "harmonyEnterOpacity", "harmonyEnterDelaySec", "harmonyExitDistanceEm",
        "harmonyExitOpacity", "harmonyExitDelaySec", "harmonyEnterCurve", "harmonyExitCurve"]
    ];
    var neutral = [0, 1, 0, 0, 1, 0, 0, 0];
    var i;
    var j;
    for (i = 0; i < animKeys.length; i += 1) {
      for (j = 0; j < animKeys[i].length; j += 1) cfg[animKeys[i][j]] = neutral[j];
    }
    cfg.prevLineXEm = 0;
    cfg.prevLineYEm = 0;
    cfg.nextLineXEm = 0;
    cfg.nextLineYEm = 0;
    cfg.adjacentRampSec = 0.25;
    cfg.pushDistanceEm = 0;
    return true;
  }
  /**
   * 旧预设迁移（< 0.5.36）：对齐改成 **AMLL 播放器那样左对齐**，翻译/和声跟随左对齐，
   * 翻译行框额外间距归 0（AMLL 靠行框留白，不额外加间隙）。
   */
  function migratePresetLayout(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.36") >= 0) return false;
    cfg.alignMode = "left";
    cfg.transAlignMode = "left";
    cfg.harmonyAlignMode = "left";
    cfg.translationGapEm = 0;
    cfg.harmonyIndentEm = 0;
    return true;
  }
  /**
   * 旧预设迁移（< 0.5.37）：
   * ① 版式/字号按 AMLL 1:1（行高 1.2、组间 padding 0.8em、翻译 0.5em/行高 1.5、和声 0.7em/0.4、
   *    组内和声间隙 0.3em）；② 相邻句偏移语义从「点偏移」改成「每句递进的阶梯」，旧值不再等效 → 重置为关。
   */
  function migratePresetMetric(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.37") >= 0) return false;
    cfg.fontLineHeight = 1.2;
    cfg.lineGapEm = 0.8;
    cfg.translationScale = 0.5;
    cfg.translationLineHeight = 1.5;
    cfg.translationGapEm = 0;
    cfg.harmonyScale = 0.7;
    cfg.harmonyOpacity = 0.4;
    cfg.harmonyGroupGapEm = 0.3;
    cfg.prevLineXEm = 0;
    cfg.prevLineYEm = 0;
    cfg.nextLineXEm = 0;
    cfg.nextLineYEm = 0;
    return true;
  }
  /**
   * 旧预设迁移（< 0.5.38）：
   * ① 相邻句阶梯的「最大影响档数」从「出现/消失轮数」拆出来（保持旧观感：按轮数初始化）；
   * ② 新增阶梯旋转（默认 0 = 关）、锚点对齐（默认跟随总对齐、百分比 0）。
   */
  function migratePresetAdjacentAnchor(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.38") >= 0) return false;
    var rBefore = (cfg.visibleBefore === undefined) ? 2 : cfg.visibleBefore;
    var rAfter = (cfg.visibleAfter === undefined) ? 2 : cfg.visibleAfter;
    cfg.adjacentMaxStepsUp = Math.max(1, Math.round(rBefore));
    cfg.adjacentMaxStepsDown = Math.max(1, Math.round(rAfter));
    cfg.prevLineRotDeg = 0;
    cfg.nextLineRotDeg = 0;
    cfg.anchorFollowAlign = true;
    cfg.anchorBlockXPct = 0; cfg.anchorBlockYPct = 0;
    cfg.anchorMainXPct = 0; cfg.anchorMainYPct = 0;
    cfg.anchorTransXPct = 0; cfg.anchorTransYPct = 0;
    cfg.anchorHarmonyXPct = 0; cfg.anchorHarmonyYPct = 0;
    return true;
  }
  function savePreset() {
    var target = File.saveDialog("保存预设", "amll-preset.json");
    if (!target) return;
    AmllBuild.writeTextFile(target.fsName, AmllBuild.jsonStringify(presetPayload()));
    log("预设已保存：" + target.fsName);
  }
  function loadPreset() {
    var file = File.openDialog("载入预设（.json）");
    if (!file) return;
    try {
      var data = AmllBuild.readJson(file.fsName);
      if (data.cfg) cfg = AmllCore.merge(AmllCore.preset("appleMusic"), data.cfg);
      if (migratePresetAnims(data.version)) {
        log("旧预设迁移：逐行入场/出场已重置为 AMLL 原版默认（不滑入/不淡入）");
      }
      if (migratePresetLayout(data.version)) {
        log("旧预设迁移：对齐改为 AMLL 左对齐（翻译/和声也左对齐、翻译额外间距归 0）");
      }
      if (migratePresetMetric(data.version)) {
        log("旧预设迁移：字号/行距按 AMLL 1:1（翻译 0.5em/行高1.5、和声 0.7em/0.4、行高1.2、组间0.8em）；相邻句偏移改为阶梯语义已重置");
      }
      if (migratePresetAdjacentAnchor(data.version)) {
        log("旧预设迁移：相邻句阶梯档数改为独立参数（按原轮数初始化）、阶梯旋转 0、锚点跟随总对齐");
      }
      var resetLegacyLog = resetLegacyLogDefault(data.version);
      if (data.ui) for (var k in data.ui) {
        if (!data.ui.hasOwnProperty(k) || k.indexOf("on") === 0) continue;
        ui[k] = data.ui[k];
      }
      if (resetLegacyLog) ui.logEnabled = false;
      if (!ui.lineOffsets) ui.lineOffsets = {};
      if (!ui.selectedLines) ui.selectedLines = {};
      refreshAllControls();
      relayoutWindow();
      refreshList();
      log("预设已载入：" + file.name);
    } catch (e) {
      log("预设载入失败：" + e.message);
    }
  }
  /** 恢复全部默认设置：参数（cfg）、面板状态（ui，含颜色/字号/实验开关/勾选/微调）一起重置 */
  function resetPreset() {
    cfg = AmllCore.preset("appleMusic");
    ui = defaultUi();
    refreshAllControls();
    relayoutWindow();
    refreshList();
    log("已恢复全部默认设置（参数、颜色、字号、实验开关、勾选与逐行微调）");
  }
  /**
   * 一键清理缓存与日志。
   * 只删插件目录里「生成的」内容：amll-cache/、amll-logs/、旧版残留 fonts.json；
   * 不删预设 panel-preset.json、不删插件本体。返回删掉的文件数。
   */
  function removeFolderTree(folder) {
    if (!folder || !folder.exists) return 0;
    var removed = 0;
    var items = [];
    try { items = folder.getFiles("*"); } catch (eGf) { items = []; }
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (item instanceof Folder) {
        removed += removeFolderTree(item);
      } else {
        try { item.remove(); removed += 1; } catch (eRf) { }
      }
    }
    try { folder.remove(); } catch (eRd) { }
    return removed;
  }
  function cleanCacheAndLogs() {
    var removed = 0;
    removed += removeFolderTree(new Folder(dataRoot + "/amll-cache"));
    removed += removeFolderTree(new Folder(logRootPath));
    try {
      var legacy = new File(dataRoot + "/fonts.json");
      if (legacy.exists) { legacy.remove(); removed += 1; }
    } catch (eLg) { }
    // 重置日志状态（文件已删，下次写会重新建目录）
    logLines = [];
    fileLogLines = [];
    prevLogLoaded = true;
    logFolderReady = false;
    if (logBox) logBox.text = ui.logEnabled === false ? "（日志已关闭：性能 → 日志）" : "";
    log("已清理缓存与日志：删除 " + removed + " 个文件（amll-cache/、amll-logs/）");
    try {
      alert("已清理缓存与日志：共删除 " + removed + " 个文件。\\n\\n已删除：amll-cache/、amll-logs/、旧版 fonts.json\\n保留：panel-preset.json（预设）、插件本体\\n\\n下次生成会自动重建。" +
        (ui.logEnabled === false ? "\\n\\n提示：日志当前是关闭状态。" : ""));
    } catch (eAl) { }
  }
  function exportLog() {
    var target = File.saveDialog("保存 AMLL 日志", "amll-panel.log");
    if (!target) return;
    try {
      AmllBuild.writeTextFile(target.fsName, fileLogLines.join("\n") + "\n");
      log("日志已导出：" + target.fsName);
    } catch (e) {
      alert("导出日志失败：" + e.message);
    }
  }
  /* 组装 */
  buildLyricsTab(tabLyrics);
  buildStyleTab(tabStyle);
  buildMotionTab(tabMotion, tabDisplay);
  buildPerformanceTab(tabPerf);
  buildAboutTab(tabAbout);
  btnImport.onClick = safeHandler("导入歌词", importSong);
  btnGenerate.onClick = safeHandler("生成歌词", generate);
  btnUpdate.onClick = safeHandler("应用修改", applyUpdate);
  btnSavePreset.onClick = safeHandler("保存预设", savePreset);
  btnLoadPreset.onClick = safeHandler("载入预设", loadPreset);
  btnReset.onClick = safeHandler("恢复默认", resetPreset);
  try { win.preferredSize = [430, 760]; } catch (prefErr) { }
  try { win.minimumSize = [360, 500]; } catch (minErr) { }
  // 恢复上次预设
  try {
    ensureConfigFolder();
    if (new File(configPath).exists) {
      var saved = AmllBuild.readJson(configPath);
      if (saved.cfg) cfg = AmllCore.merge(AmllCore.preset("appleMusic"), saved.cfg);
      var migratedAnims = migratePresetAnims(saved.version);
      var migratedLayout = migratePresetLayout(saved.version);
      var migratedMetric = migratePresetMetric(saved.version);
      var migratedAdj = migratePresetAdjacentAnchor(saved.version);
      var resetLegacyLog = resetLegacyLogDefault(saved.version);
      var migrated = migratedAnims || migratedLayout || migratedMetric || migratedAdj || resetLegacyLog;
      if (migratedAnims) {
        log("旧预设迁移：逐行入场/出场已重置为 AMLL 原版默认（不滑入/不淡入；需要的话在动效 tab 改数值）");
      }
      if (migratedLayout) {
        log("旧预设迁移：对齐改为 AMLL 左对齐（翻译/和声也左对齐、翻译额外间距归 0）");
      }
      if (migratedMetric) {
        log("旧预设迁移：字号/行距按 AMLL 1:1（翻译 0.5em/行高1.5、和声 0.7em/0.4、行高1.2、组间0.8em）；相邻句偏移改为阶梯语义已重置");
      }
      if (migratedAdj) {
        log("旧预设迁移：相邻句阶梯档数改为独立参数（按原轮数初始化）、阶梯旋转 0、锚点跟随总对齐");
      }
      if (saved.ui) for (var k2 in saved.ui) {
        if (!saved.ui.hasOwnProperty(k2) || k2.indexOf("on") === 0) continue;
        ui[k2] = saved.ui[k2];
      }
      if (resetLegacyLog) ui.logEnabled = false;
      if (!ui.lineOffsets) ui.lineOffsets = {};
      if (!ui.selectedLines) ui.selectedLines = {};
      trace("已恢复上次预设：" + configPath);
      refreshAllControls();
      relayoutWindow();
      // 迁移后立刻把新预设写回（版本号更新，避免每次启动都重复迁移）
      if (migrated) {
        try { AmllBuild.writeTextFile(configPath, AmllBuild.jsonStringify(presetPayload())); } catch (eMigSave) { }
      }
    }
  } catch (autoErr) {
    log("自动恢复预设失败：" + autoErr.message);
  }
  win.onClose = function () {
    try {
      AmllBuild.writeTextFile(configPath, AmllBuild.jsonStringify(presetPayload()));
    } catch (e) { }
  };
  refreshList();
  relayoutWindow();
  log("AMLL 面板 v" + VERSION + " 已就绪（core " + AmllCore.version + "）");
  log("AE " + (app.version === undefined ? "?" : app.version) + " · 插件目录：" + (scriptFolder() ? scriptFolder().fsName : "?"));
  log("日志文件：" + logPathText());
  log("数据目录（全部在此，不写其它位置）：预设 panel-preset.json · 日志 amll-logs/ · 增量缓存 amll-cache/");
  if (!dataWritable) log("⚠ 插件目录不可写：预设/日志/缓存都不会落盘（也不会写到其它目录）；建议把插件放到有写权限的目录。");
  // 旧版曾把数据写到 %APPDATA%\\AMLLyricPanel；本版不读写，仅提示可手动删除
  try {
    var legacyDir = new Folder(Folder.userData.fsName + "/AMLLyricPanel");
    if (legacyDir.exists) log("提示：旧版数据目录 " + legacyDir.fsName + " 已不再使用（本版不读写），可手动删除。");
  } catch (eLegacy) { }
  try {
    log("面板 v" + VERSION + " · AE " + app.version + " · 数据目录：" + dataRoot);
  } catch (eStart) { }
  trace("启动：系统 " + ($.os || "?") + "；合成=" + (function () {
    var c = activeComp();
    return c ? (c.name + " " + c.width + "x" + c.height + " @" + c.frameRate + "fps " + round2(c.duration) + "s") : "无";
  })());
  tabs.selection = tabLyrics;
  try { win.layout.layout(true); } catch (layoutErr) { }
  win.show();
  try {
    win.bounds = [win.bounds[0], win.bounds[1], win.bounds[0] + 680, win.bounds[1] + 760];
    win.layout.layout(true);
  } catch (resizeErr) { }
})();
