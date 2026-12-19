/*
 * AMLLyricPanel.en.jsx — AMLL-style lyric animation panel for After Effects (English edition)
 * Original author: AlwaysDcw
 * Repository: https://github.com/AlwaysDcw/AMLL-AE-ScriptUI-Panels
 * License: AGPL-3.0-only (see LICENSE)
 * The original project's code was developed by AI; review it before use.
 *
 * ENGLISH EDITION — AI TRANSLATION NOTICE
 * This English edition is an AI translation of the Chinese edition (AMLLyricPanel.jsx).
 * The Chinese edition is the source text. If the translation is ambiguous or differs
 * from the original, the Chinese edition and its accompanying documentation prevail.
 */
(function amllPanelMain() {
var VERSION = "0.6.28";
   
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
   
  var dataRoot = scriptFolder() ? scriptFolder().fsName : ".";
  var dataWritable = canWriteTo(dataRoot);
  var cacheRootPath = dataRoot + "/amll-cache";
  function dataPath(rel) { return dataRoot + "/" + rel; }
  var configPath = dataPath("panel-preset.json");
   
  var logRootPath = dataRoot + "/amll-logs";
  var logFilePath = dataWritable ? (logRootPath + "/amll-panel.log") : null;
  function logPathText() { return logFilePath || "(Plugin folder is not writable; log shown in panel only)"; }
   
  function cleanupLegacyFontsIndex() {
    try {
      var f = new File(dataRoot + "/fonts.json");
      if (f.exists) { try { f.remove(); } catch (eR) { } }
    } catch (e) { }
  }
   
 




var AmllCore = (function () {
  var VERSION = "0.2.31";
   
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
   
  function timeToSeconds(stamp) {
    var m = /^\s*(\d+):(\d+(?:\.\d+)?)\s*$/.exec(stamp);
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseFloat(m[2]);
  }
   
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
   



  function deepCopy(obj) {
    return copyValue(obj, 0);
  }
  function copyValue(value, depth) {
    if (value === null || typeof value !== "object") return value;
    if (depth > 12) return value; 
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
   
  function cloneLine(line) {
    var chars = [];
    var i;
    if (line.chars) {
      for (i = 0; i < line.chars.length; i += 1) {
        var c = line.chars[i];
        var ccopy = { ch: c.ch, start: c.start, end: c.end, weight: c.weight };
        if (c.space === true) ccopy.space = true;
        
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
   
  var COMBINING = /^[\u0300-\u036f\ufe00-\ufe0f\u20d0-\u20ff]$/;
  function isHighSurrogate(code) {
    return code >= 0xd800 && code <= 0xdbff;
  }
  function isLowSurrogate(code) {
    return code >= 0xdc00 && code <= 0xdfff;
  }
   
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
   
  function isSpaceChar(c) {
    if (!c) return false;
    if (c.space === true) return true;
    return SPACE_RE.test(c.ch);
  }
   
  function estimateWeight(ch) {
    if (SPACE_RE.test(ch)) return 0.32;
    if (CJK_RE.test(ch)) return 1;
    if (/^[,.;:!?'"()[\]{}<>\/\\|`~@#$%^&*_+=–—-]$/.test(ch)) return 0.45;
    return 0.55;
  }
   
  var SPRING_EPS = 0.01;
  var DERIV_STEP = 0.001;
   



  function solveSpring(from, velocity, to, params) {
    params = params || {};
    var soft = params.soft === true;
    var stiffness = params.stiffness === undefined ? 100 : params.stiffness;
    var damping = params.damping === undefined ? 10 : params.damping;
    var mass = params.mass === undefined ? 1 : params.mass;
    var delta = to - from;
    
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
   
  var PRESET_APPLE_MUSIC = {
    name: "Apple Music (AMLL)",
    posSpring: { mass: 0.9, damping: 13, stiffness: 90 },
    scaleSpring: { mass: 2, damping: 25, stiffness: 100 },
    alignPosition: 0.35,
    
    alignMode: "left",      
    alignMarginPx: 0,       
    alignToNullLayer: false, 
    
    duetEnabled: true,
    duetAlignMode: "right",
    duetIndentEm: 0,         
    duetFollowSubLines: true,
    visibleLineRadius: 2,   
    visibleBefore: 2,       
    visibleAfter: 2,        
    
    
    
    
    enterAngle: 180,        
    enterDistanceEm: 0,     
    enterDurationSec: 0.45, 
    enterOpacity: 1,        
    enterCurve: 0,          
    exitAngle: 0,           
    exitDistanceEm: 0,      
    exitDurationSec: 0.35,  
    exitOpacity: 1,         
    exitCurve: 0,           
    
    transEnterAngle: 180,
    transEnterDistanceEm: 0,
    transEnterDurationSec: 0.4,
    transEnterOpacity: 1,
    transEnterDelaySec: 0,  
    transEnterCurve: 0,
    transExitAngle: 0,
    transExitDistanceEm: 0,
    transExitDurationSec: 0.35,
    transExitOpacity: 1,
    transExitDelaySec: 0,
    transExitCurve: 0,
    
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
    
    pushEnterAngle: 180,     
    pushExitAngle: 45,       
    pushDistanceEm: 0,       
    pushDurationSec: 0.5,    
    pushCurve: 0.6,          
    
    
    
    prevLineXEm: 0,
    prevLineYEm: 0,
    nextLineXEm: 0,
    nextLineYEm: 0,
    adjacentMaxStepsUp: 2,   
    adjacentMaxStepsDown: 2, 
    prevLineRotDeg: 0,       
    nextLineRotDeg: 0,       
    adjacentRampSec: 0.25,   
    
    
    
    anchorFollowAlign: true,
    anchorBlockXPct: 0,
    anchorBlockYPct: 0,
    anchorMainXPct: 0,
    anchorMainYPct: 0,
    anchorTransXPct: 0,
    anchorTransYPct: 0,
    anchorHarmonyXPct: 0,
    anchorHarmonyYPct: 0,
    
    globalPathMode: "line",  
    globalPathXEm: 0,        
    globalPathYEm: 0,        
    globalPathDurationSec: 0, 
    farOpacity: 0,          
    trimLayerRange: true,   
    extendEdges: true,      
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
    wipeMode: "sweep",      
    wipeEaseIn: 0,          
    wipeEaseOut: 0,         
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
    
    glowEnabled: true,          
    glowMinDurationMs: 1200,
    glowRadiusPx: 16,           
    glowIntensity: 1.5,
    glowThreshold: 0.5,         
    glowOpacity: 0.85,          
    glowFadeSec: 0.15,          
    glowMaxPerLine: 8,
    glowHarmonyEnabled: true,   
    
    trackingMainEm: 0,
    trackingTransEm: 0,
    trackingHarmonyEm: 0,
    
    floatEnabled: true,
    floatRiseEm: 0.06,     
    floatLeadMs: 20,       
    floatPeakDelaySec: 0.03, 
    floatFallSec: 0.25,    
    translationEnabled: true,
    translationScale: 0.5,         
    translationLineHeight: 1.5,    
    translationOpacity: 0.82,
    translationOffsetEm: 0.18,
    translationDelaySec: 0.06,
    translationGapEm: 0,           
    translationColor: [1, 1, 1],   
    transAlignMode: "left",        
    transAlignOffsetEm: 0,         
    rubyEnabled: true,
    rubyScale: 0.5,            
    rubyGapEm: 0.05,           
    rubyOpacity: 1,
    rubyColor: [1, 1, 1],
    interludeEnabled: true,
    interludeMinGapSec: 7,
    interludeDotSizeEm: 0.38,  
    interludeDotGapEm: 0.18,   
    interludeDotColor: [1, 1, 1],
    interludeDotOpacity: 1,    
    interludeFollowDuet: true, 
    harmonyEnabled: true,
    harmonyScale: 0.7,             
    harmonyOpacity: 0.4,           
    harmonyIndentEm: 0,            
    harmonyColor: [1, 1, 1],       
    harmonyAlignMode: "left",      
    harmonyAlignOffsetEm: 0,       
    harmonyGroupGapEm: 0.3,        
    harmonyCollapseWhenPlaying: true,
    harmonyOffsetEm: 0.1,
    harmonyBgFirstEnabled: true,   
    harmonyAlwaysBelow: false,     
    timeOffsetSec: 0,
    leadInSec: 0,
    bakeFps: 0,
    bakeSampleHz: 15,
    
    
    easeLineKeys: true,
    easeKeyStride: 0.18, 
    easeIn: 33,          
    easeOut: 33,         
    easeAmount: 100,     
    posTolerance: 0.25,  
    scaleTolerance: 0.05,
    opacityTolerance: 0.004,
    blurTolerance: 0.05,
    
    lineGapEm: 0.8,
    fontLineHeight: 1.2,
    maxVisibleLines: 99,
    
    autoWrapEnabled: true,
    wrapMaxLines: 3,
    wrapLineGapEm: 0.15,
    wrapWidthPct: 100,
    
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
   
  var LYRIC_OPACITY_HIDDEN = 0.00001;
   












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
    
    var forceBelow = cfg.harmonyAlwaysBelow === true || cfg.harmonyBgFirstEnabled === false;
    
    var isIncludedRow = function (i) {
      if (!isBackground(i)) return true;
      if (!isPlaying || !collapseBg) return true;
      return hot[i] === true || presented[i] === true;
    };
    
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
        if (leadOfRow >= 0) continue;   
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
    
    for (i = 0; i < n; i += 1) {
      if (!emitted[i]) {
        visual.push(i);
        emitted[i] = true;
      }
    }
    var visualIndexOf = [];
    for (i = 0; i < n; i += 1) visualIndexOf.push(-1);
    for (i = 0; i < visual.length; i += 1) visualIndexOf[visual[i]] = i;
    
    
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
      
      groupTop = focusY + interludeH / 2;
    } else if (useInterlude) {
      
      groupTop = focusY - interludeH / 2 - groupH;
      shiftAfterGroup = interludeH;
    } else {
      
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
      
      
      var collapsedBg = collapseBg && isPlaying && bg && !focused;
      var opacity;
      if (singing) opacity = cfg.opacitySinging;
      else if (isPresented) opacity = cfg.opacityPresented;
      else if (idx < anchorLineIdx) opacity = cfg.opacityPast * dim;
      else opacity = cfg.opacityFuture * dim;
      if (bg && !focused) opacity = collapsedBg ? 0 : cfg.opacityBackground;
      
      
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
      
      if (curPos >= 0 && !isSeeking && i >= anchorVisual) {
        if (!bg) delay = Math.min(cfg.cascadeMaxDelay, delay + baseDelay);
        baseDelay /= cfg.cascadeDecay;
      }
    }
    return results;
  }
   
   
  function firstTimeOfLine(line) {
    if (line.words && line.words.length > 0) {
      var t = line.words[0].time;
      if (typeof t === "number" && isFinite(t)) return t;
    }
    return line.start;
  }
   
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
   







  function buildSong(rawLines, opts) {
    opts = opts || {};
    var lines = [];
    var parentOrderOf = [];    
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
    
    var wordCharStarts = [];   
    for (i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var explicitEnd = line.end;
      var j;
      if (line.words && line.words.length > 0) {
        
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
      
      var joinedText = "";
      for (j = 0; j < line.chars.length; j += 1) joinedText += line.chars[j].ch;
      line.text = joinedText;
      if (explicitEnd && explicitEnd > line.start) line.end = explicitEnd;
    }
    
    for (i = 0; i < lines.length; i += 1) {
      if (lines[i].role !== "lead") continue;
      var nextLeadStart = -1;
      for (var nj = i + 1; nj < lines.length; nj += 1) {
        if (lines[nj].role === "lead") { nextLeadStart = lines[nj].start; break; }
      }
      if (nextLeadStart > 0 && lines[i].end > nextLeadStart) {
        lines[i].end = nextLeadStart;
        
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
        
        if (target >= 0 && lines[target].start > lines[i].start + 1e-9) {
          for (var qn = target + 1; qn < lines.length; qn += 1) {
            if (!isBgLine(lines[qn])) { target = qn; break; }
          }
        }
      }
      lines[i].leadIndex = target;
    }
    
    for (i = 0; i < lines.length; i += 1) {
      if (!isBgLine(lines[i])) continue;
      var leadRef = (lines[i].leadIndex >= 0) ? lines[lines[i].leadIndex] : null;
      if (!leadRef) continue;
      lines[i].bgFirst = firstTimeOfLine(lines[i]) < firstTimeOfLine(leadRef);
    }
    
    for (i = 0; i < lines.length; i += 1) {
      lines[i].rubyWords = computeRubyWords(lines[i], wordCharStarts[i]);
    }
    var song = { lines: lines, duration: duration };
    song.interludes = detectInterludes(song, opts.minInterludeGapSec);
    return song;
  }
   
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
   
  function findInterludeAt(interludes, t) {
    if (!interludes) return null;
    for (var i = 0; i < interludes.length; i += 1) {
      var it = interludes[i];
      if (t >= it.startTime && t < it.endTime) return it;
    }
    return null;
  }
   



  function interludeBodyMs(interlude) {
    if (!interlude) return 0;
    var remaining = Math.max(0, (interlude.endTime - interlude.startTime) * 1000);
    var delay = interlude.anchorLineIndex === -1 ? 0 : 500;
    return remaining - delay - 1000;
  }
  function interludeDisplayable(interlude) {
    return interludeBodyMs(interlude) >= 910;
  }
   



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
   
   
  var INTERLUDE_LAYOUT_HEIGHT = 80;
  function songTimeStates(song, t) {
    
    
    
    
    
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
        
        isHot = false;
        isPresented = false;
      } else {
        
        isHot = t >= line.start - 0.02 && t <= line.end + 0.05;
        isPresented = false;
      }
      hot.push(isHot);
      presented.push(isPresented);
    }
    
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
   





  function simulate(song, opts) {
    var cfg = opts.config || PRESET_APPLE_MUSIC;
    var fps = opts.fps || 30;
    var dt = 1 / fps;
    var lines = song.lines;
    var n = lines.length;
    if (n === 0) return { fps: fps, duration: 0, lines: [] };
    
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
        
        floatKeys: (active && cfg.floatEnabled !== false) ? buildFloatPlan(lines[i], cfg, timeOffset) : [],
        emphasis: (active && (cfg.emphasisEnabled || cfg.glowEnabled || cfg.glowHarmonyEnabled))
          ? buildEmphasisPlan(lines[i], cfg, timeOffset) : []
      });
    }
    return { fps: fps, duration: duration, lines: out };
  }
   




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
        
        out.push({ t: samples[i].t, v: v });
        lastT = samples[i].t;
        lastV = v;
      }
    }
    return out;
  }
   
  function isFiniteNum(v) {
    return typeof v === "number" && isFinite(v);
  }
   
  function pushWipeKey(keys, t, p) {
    if (!isFiniteNum(t) || !isFiniteNum(p)) return;
    keys.push({ t: t, p: p });
  }
   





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
   
  function isValidWipeSpan(s) {
    return !!s && isFiniteNum(s.start) && isFiniteNum(s.end) &&
      isFiniteNum(s.inkLeft) && isFiniteNum(s.inkRight);
  }
   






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
      var overlap = outA > inB;                       
      var mid = (outA + inB) / 2;
      if (sameTime) {
        
        pushWipeKey(keys, A.end + timeOffset, overlap ? mid : inB);
      } else if (overlap) {
        
        pushWipeKey(keys, A.end + timeOffset, mid);
        pushWipeKey(keys, B.start + timeOffset, mid);
      } else {
        pushWipeKey(keys, A.end + timeOffset, outA);
        pushWipeKey(keys, B.start + timeOffset, inB);
      }
    }
    
    pushWipeKey(keys, spans[0].start + timeOffset, spans[0].inkLeft - H);
    pushWipeKey(keys, spans[n - 1].end + timeOffset, spans[n - 1].inkRight + H);
    result.keys = normalizeWipeKeys(keys);
    return result;
  }
   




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
   



  function buildEmphasisPlan(line, cfg, timeOffset) {
    var out = [];
    var chars = line.chars;
    if (!chars || chars.length === 0) return out;
    
    var groups = [];
    var i;
    if (line.words && line.words.length > 0) {
      var charCursor = 0;
      for (i = 0; i < line.words.length; i += 1) {
        var wText = trim(line.words[i].text);
        if (!wText) continue;
        var wChars = splitGraphemes(wText);
        
        while (charCursor < chars.length && isSpaceChar(chars[charCursor])) charCursor += 1;
        groups.push({ startIdx: charCursor, count: wChars.length, start: line.words[i].time, end: line.words[i].end });
        charCursor += wChars.length;
      }
    } else {
      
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
   
  function emphasisEnvelope(x) {
    return EMPHASIS_EASING(clamp(x, 0, 1));
  }
   
  var LRC_META_RE = /^\[([A-Za-z][A-Za-z0-9_-]*):([^\]]*)\]$/;
  var LRC_LEAD_STAMP_RE = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?\]/;
   
  var LRC_INLINE_RE = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?>|\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,6}))?\]/g;
  function stripBomText(text) {
    text = "" + text;
    if (text.charCodeAt(0) === 0xFEFF) text = text.substring(1);
    return text;
  }
   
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
   






  function parseLrc(text, opts) {
    opts = opts || {};
    var translationSep = opts.translationSeparator || /\s*[|｜]\s*|\s*\/\/\s*/;
    var out = [];
    var meta = {};
    var rawLines = stripBomText(text).replace(/\r\n?/g, "\n").split("\n");
    var i;
    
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
    
    entries.sort(function (a, b) {
      
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a.order - b.order;
    });
    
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
   
  function parseSpl(text, opts) {
    return parseLrc(text, opts);
  }
   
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
      if (/\\(?:p|P)\d/.test(rawText)) continue;          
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
   
  function markBackgroundWords(words) {
    if (!words || words.length === 0) return false;
    if (!/^[(（]/.test(words[0].text) || !/[）)]$/.test(words[words.length - 1].text)) return false;
    words[0].text = words[0].text.replace(/^[(（]/, "");
    var li = words.length - 1;
    words[li].text = words[li].text.replace(/[）)]$/, "");
    return true;
  }
   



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
    if (ext === "xml") return "ttml";        
    if (ext === "lrc" || ext === "alrc") return "lrc";
    if (/^\s*\d{1,3}:\d{2}:\d{2},\d{1,3}\s*-->/m.test(text)) return "srt";
    var cueSepMatch = /^\s*\d{1,3}:\d{2}([.,])\d{1,3}\s*-->/m.exec(text);
    if (cueSepMatch) return cueSepMatch[1] === "," ? "srt" : "vtt";
    if (/-->/.test(text)) return "vtt";
    if (/^\s*\[\d+,\d+\]/m.test(text)) return "lyl";
    if (/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,6})?\]/m.test(text)) return "lrc";
    return "";
  }
   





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
      throw new Error("Unable to detect the lyric format. Supported: TTML, LRC, Enhanced LRC (A2), SPL, SRT, WebVTT, ASS/SSA, YRC, QRC, LYS, LYL, LQE");
    }
    if (!result || !result.lines || result.lines.length === 0) {
      if (fmt === "qrc" && !/\[/.test(text) && /^[A-Za-z0-9+\/=\s]{80,}$/.test(trim(text))) {
        throw new Error("This is an encrypted QQ Music QRC file. This plugin only reads plaintext QRC; export a plaintext QRC or XML with a suitable tool first.");
      }
      throw new Error(label + " contains no lyric lines (check the file contents, or whether the export is plaintext)");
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
    if (/^\d+(\.\d+)?$/.test(v)) return parseFloat(v);      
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
   
  function ttmlHasRole(node, keyword) {
    if (ttmlRoleOf(node.attrs).indexOf(keyword) >= 0) return true;
    for (var i = 0; i < node.children.length; i += 1) {
      if (ttmlHasRole(node.children[i], keyword)) return true;
    }
    return false;
  }
   
   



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
   





  function ttmlApplyTextNode(rawText, words) {
    if (rawText.indexOf("\n") >= 0 && trim(rawText) === "") return;
    var norm = ttmlNormalizeSpace(rawText);
    if (trim(norm) !== "") return;
    if (norm !== "" && words.length > 0) words[words.length - 1].endsWithSpace = true;
  }
   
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
   
  function ttmlPushRubyWord(words, node) {
    var rw = ttmlRubyWord(node);
    if (!rw) return;
    if (rw.leadSpace && words.length > 0) words[words.length - 1].endsWithSpace = true;
    var word = { text: rw.text, time: rw.time, end: rw.end, ruby: rw.ruby };
    if (rw.trailSpace) word.endsWithSpace = true;
    words.push(word);
  }
   
  function ttmlJoinWords(words) {
    var s = "";
    for (var i = 0; i < words.length; i += 1) {
      s += words[i].text + (words[i].endsWithSpace === true ? " " : "");
    }
    return trim(ttmlNormalizeSpace(s));
  }
   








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
          ttmlCollectWords(node, words);   
        } else {
          ttmlPushWord(words, ttmlNodeText(node), begin, end);
        }
      }
      if (!transText && pKey && sidecarTrans[pKey]) transText = sidecarTrans[pKey];
      if (!romanText && pKey && sidecarRoman[pKey]) romanText = sidecarRoman[pKey];
      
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
    
    merged.sort(function (a, b) {
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a.order - b.order;
    });
    return { meta: meta, lines: merged };
  }
   
   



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
   
  function breathingProgress(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var angle = 4.0 * Math.PI * t;
    var s = Math.sin(angle);
    var c = Math.cos(angle);
    return t - 0.084 * s + 0.008 * (1 - c) + 0.0046 * s * (c - s);
  }
   
  function dotOpacity(fraction) {
    return DOTS_INACTIVE_OPACITY +
      (DOTS_ACTIVE_OPACITY - DOTS_INACTIVE_OPACITY) * clamp01(fraction);
  }
   
  function dotsEnterOpacity(internalMs) {
    return EASE_ENTER_FADE(clamp01(internalMs / DOTS_ENTER_FADE_MS));
  }
   
  function dotEnterAlpha(index, internalMs) {
    var t = clamp01((internalMs - index * DOTS_ENTER_STAGGER_MS) / DOTS_ENTER_FADE_DOT_MS);
    return t * t;
  }
   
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
    if (bodyMs < DOTS_ENTER_TOTAL_MS) return activeFalse;   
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

   
 










var AmllBuild = (function () {
  var PREFIX = "AMLL ";
  var MASTER_NAME = PREFIX + "Master";
  var LYRICS_NAME = PREFIX + "Lyrics";
  var SIGNATURE_KEY = "amllSig:";
var WIPE_MASK_NAME = "AMLL Wipe Mask";
  var STRUCT_VERSION = 5;        
  var MASTER_LABEL = 2;
  var LYRICS_LABEL = 2;
  var BLOCK_LABEL = 9;           
   
  function nowMs() { return new Date().getTime(); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function logTrace(ui, msg) {
    try { if (ui && ui.onTrace) ui.onTrace(msg); } catch (eTrace) { }
  }
  function tickPhase(ui, msg) {
    logTrace(ui, msg);
    try { if (ui && ui.onProgressDetail) ui.onProgressDetail(msg); } catch (eTick) { }
  }
   
  function readTextFile(path) {
    var f = new File(path);
    if (!f.exists) throw new Error("File not found: " + path);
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
   
  function fontKeyName(s) {
    return ("" + (s || "")).toLowerCase().replace(/[^a-z0-9]/g, "");
  }
   
  var lastFontReadback = "";
   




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
      if (got === "") return name;                       
      if (got.toLowerCase() === String(name).toLowerCase()) return got;
      if (fontKeyName(got) === fontKeyName(name)) return got;
    }
    return "";
  }
   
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
   
  function writeAnimKeys(p, keys, valueFn, ui) {
    return (ui && ui.slimWrites === true)
      ? setLinearKeysRaw(p, keys, valueFn)
      : setLinearKeys(p, keys, valueFn);
  }
   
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
   







  var NUMERIC_SAFE_BOUNDS = [
    { key: "rubyGapEm", label: "Gap above ruby", lo: -9999, hi: 9999 },
    { key: "lineGapEm", label: "Line spacing", lo: -9999, hi: 9999 },
    { key: "wrapLineGapEm", label: "Wrap spacing", lo: -9999, hi: 9999 },
    { key: "translationGapEm", label: "Translation to main line gap", lo: -9999, hi: 9999 },
    { key: "harmonyIndentEm", label: "Harmony indent", lo: -9999, hi: 9999 },
    { key: "harmonyGroupGapEm", label: "Harmony group spacing", lo: -9999, hi: 9999 },
    { key: "interludeDotGapEm", label: "Dot spacing", lo: -9999, hi: 9999 }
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
            lo: b.lo, hi: b.hi, reason: nonFinite ? "non-finite value reset" : (wasOut ? "outside safe range" : "rounded to 0.001 precision")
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
          key: "ui.fontSize", label: "Font size", from: fsRaw, to: fsFixed,
          lo: 1, hi: 1000, reason: fsNonFinite ? "non-finite value reset" : (fsWasOut ? "outside safe range" : "rounded to 0.001 precision")
        });
      }
    }
    return fixes;
  }
   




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
   
  var STYLE_TEMPLATE_MARK = "amllStyleTemplate:";
  var STYLE_ROLE_MAIN = "main";
  var STYLE_ROLE_TRANS = "trans";
  var STYLE_ROLE_HARMONY = "harmony";
  var STYLE_ROLE_RUBY = "ruby";
  function textFontOf(layer) {
    try { return String(textDocProp(layer).value.font || ""); } catch (e) { return ""; }
  }
   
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
   
  function hideStyleTemplates(comp, ui) {
    var roles = [STYLE_ROLE_MAIN, STYLE_ROLE_TRANS, STYLE_ROLE_HARMONY, STYLE_ROLE_RUBY];
    var hidden = 0;
    for (var i = 0; i < roles.length; i += 1) {
      var layer = findStyleTemplate(comp, roles[i]);
      if (layer) {
        try { layer.enabled = false; layer.shy = true; hidden += 1; } catch (eH) { }
      }
    }
    if (hidden > 0) logTrace(ui, "Hidden " + hidden + " font template layers (sample text is kept out of the render)");
    return hidden;
  }
   
   
   
  function nameSnippet(text) {
    var s = ("" + (text || "")).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ");
    s = s.replace(/^\s+|\s+$/g, "");
    if (!s) return "";
    if (s.length > 14) s = s.substring(0, 14) + "…";
    return s;
  }
   
  function roundsOf(cfg) {
    var fb = cfg.visibleLineRadius === undefined ? 2 : cfg.visibleLineRadius;
    var before = cfg.visibleBefore === undefined ? fb : cfg.visibleBefore;
    var after = cfg.visibleAfter === undefined ? fb : cfg.visibleAfter;
    return { before: Math.max(0, Math.round(before)), after: Math.max(0, Math.round(after)) };
  }
   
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
   
  function anyExitEnabled(cfg) {
    return animParams(cfg, "main").exitOn || animParams(cfg, "trans").exitOn || animParams(cfg, "harmony").exitOn;
  }
   
  function dirFromAngle(deg) {
    var a = (deg === undefined ? 0 : deg) * Math.PI / 180;
    return [Math.sin(a), -Math.cos(a)];
  }
   
  function animNullName(leadIndex) {
    var idx = (leadIndex + 1 < 10 ? "0" : "") + (leadIndex + 1);
    return PREFIX + idx + " anim";
  }
   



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
   



  function animParams(cfg, role) {
    var pre = (role === "main") ? "" : role;
    var def = ANIM_DEFAULTS[role] || ANIM_DEFAULTS.main;
    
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
      
      enterOn: enterDist > 0.001 || enterOp < 0.999,
      exitOn: exitDist > 0.001 || exitOp < 0.999
    };
  }
   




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
      label: (enterOn ? "Enter " : "") + (exitOn ? "Exit " : ""),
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
   
  function currentLeadRankAt(song, t, rankInfo) {
    
    var rank = -1;
    for (var i = 0; i < song.lines.length; i += 1) {
      if (song.lines[i].start > t + 0.001) continue;
      var r = rankInfo.rankOfPos[i];
      if (r !== undefined && r > rank) rank = r;
    }
    return rank;
  }
   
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
    
    var rankInfo = leadRankInfo(song);
    var myRank = rankInfo.rankOfPos[leadIndex];
     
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
      if (curRank < 0) return tripleFor(-1);   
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
      labelParts.push("Offset above (" + round1(prevX) + "," + round1(prevY) + ") below (" + round1(nextX) + "," + round1(nextY) + ")");
    }
    if (rotOn) {
      labelParts.push("Rotation above " + round1(prevRot) + "° below " + round1(nextRot) + "°");
    }
    return {
      on: on,
      rotOn: rotOn,
      label: on ? ("Steps max above " + steps.up + "/ max below " + steps.down + " steps " + labelParts.join(" · ")) : "",
      at: function (t) {
        var v = tripleAt(t);
        return [v[0], v[1]];
      },
      rotAt: function (t) {
        return tripleAt(t)[2];
      }
    };
  }
   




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
      var e = u * u * (3 - 2 * u);   
      if (mode === "arc") return bezierAt([0, 0], ctl, [x, y], e);
      return [x * e, y * e];
    }
    return { on: on, mode: mode, duration: duration, x: x, y: y, at: at };
  }
   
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
        logTrace(ui, "Global block path: off (Lyrics position restored)");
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
    logTrace(ui, "Global block path: on (" + info.mode + ", X " + round1(info.x) + "px / Y " + round1(info.y) +
      "px / " + round1(info.duration) + "s)");
    return info;
  }
   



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
    
    for (var i = comp.layers.length; i >= 1; i -= 1) {
      var layer = comp.layer(i);
      if (layer && layer.name && layer.name.indexOf(PREFIX) === 0) {
        try { layer.remove(); } catch (e) {
          warnings.push("Could not delete old layers: " + layer.name);
        }
      }
    }
  }
   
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
      if (!master || !lyrics) throw new Error("Could not find " + MASTER_NAME + " / " + LYRICS_NAME + ". Click Generate Lyrics first.");
      var sig = "";
      try { sig = master.comment || ""; } catch (e0) { sig = ""; }
      if (sig !== songSignature(song, selected)) {
        if (sig.indexOf(SIGNATURE_KEY + "v" + STRUCT_VERSION + ":") !== 0) {
          throw new Error("Layers generated by an older version were detected (current structure version " + STRUCT_VERSION + "). Click Generate Lyrics to rebuild.");
        }
        throw new Error("The lyrics or selected lines no longer match the generated layers. Click Generate Lyrics to rebuild.");
      }
      logTrace(ui, "Reusing the AMLL Master / AMLL Lyrics nulls");
    } else {
      removeManaged(comp, warnings);
      logTrace(ui, "Removed old AMLL layers");
      master = ensureNull(comp, MASTER_NAME, null, MASTER_LABEL, compCenter, compCenter);
      lyrics = ensureNull(comp, LYRICS_NAME, master, LYRICS_LABEL, compCenter, compCenter);
      try { master.comment = songSignature(song, selected); } catch (e1) { }
      logTrace(ui, "Creating AMLL Master / AMLL Lyrics nulls (anchor = position = comp center)");
    }
    
    try { prop(master, "ADBE Anchor Point").setValue(compCenter); prop(master, "ADBE Position").setValue(compCenter); } catch (eM0) { }
    try { prop(lyrics, "ADBE Anchor Point").setValue(compCenter); prop(lyrics, "ADBE Position").setValue(compCenter); } catch (eL0) { }
    try { master.label = MASTER_LABEL; } catch (eL0b) { }
    try { lyrics.label = LYRICS_LABEL; } catch (eL1) { }
    try { if (lyrics.parent !== master) lyrics.parent = master; } catch (eP0) { }
    logTrace(ui, "Hierarchy: AMLL Master (global controller) → AMLL Lyrics (lyric block) → AMLL 0N anim (lead-line block null, dynamic pivot) → text layers");
    logTrace(ui, "Label colors by hierarchy: Master / Lyrics = yellow (" + MASTER_LABEL + "), all lead-line blocks = green (" + BLOCK_LABEL + ")");
    
    for (i = 0; i < song.lines.length; i += 1) {
      if (!selected[i]) continue;
      var selLine = song.lines[i];
      var selRole = selLine.role;
      var lead = (selRole === "harmony" || selRole === "wrap") ? selLine.leadIndex : i;
      if (lead === undefined || lead === null || lead < 0) lead = i;   
      if (!blockByLead[lead]) leadOrder.push(lead);
    }
    if (leadOrder.length === 0) {
      logTrace(ui, "No lines selected: only Master / Lyrics will be created (no lead-line blocks)");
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
      logTrace(ui, "  " + (reuse ? (created ? "Added" : "Reused") : "Created") + " lead-line block null: " + blockName +
        " (label color " + BLOCK_LABEL + ")");
    }
     
    hideStyleTemplates(comp, ui);
    var tmplMain = findStyleTemplate(comp, STYLE_ROLE_MAIN);
    var tmplTrans = findStyleTemplate(comp, STYLE_ROLE_TRANS);
    var tmplHarmony = findStyleTemplate(comp, STYLE_ROLE_HARMONY);
    var tmplRuby = findStyleTemplate(comp, STYLE_ROLE_RUBY);
    var legacyMainPs = resolveFontPostScript(ui);
    var legacyTransPs = resolveTransFontPostScript(ui) || legacyMainPs;
    if (tmplMain) {
      logTrace(ui, "Main lyric font template: " + tmplMain.name + " (" + (textFontOf(tmplMain) || "?") + ")");
    } else {
      logTrace(ui, "Main lyric font template layer not found: click Create Font Template Layers in the panel, set the fonts in AE, then generate again");
    }
    if (tmplTrans) logTrace(ui, "Translation font template: " + tmplTrans.name + " (" + (textFontOf(tmplTrans) || "?") + ")");
    if (tmplHarmony) logTrace(ui, "Harmony font template: " + tmplHarmony.name + " (" + (textFontOf(tmplHarmony) || "?") + ")");
    if (tmplRuby) logTrace(ui, "Ruby font template: " + tmplRuby.name + " (" + (textFontOf(tmplRuby) || "?") + ")");
    for (i = 0; i < song.lines.length; i += 1) {
      if (!selected[i]) continue;
      var line = song.lines[i];
      tickPhase(ui, "Creating line " + (i + 1) + "/" + song.lines.length + "");
      var isHarmony = line.role === "harmony";
      var isWrap = line.role === "wrap";
      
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
        throw new Error("Cannot find the layers for line " + (i + 1) + ". Click Generate Lyrics to rebuild.");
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
      logTrace(ui, "  Layers ready: " + dimName + " / " + brightName + (trans ? " / " + transName : "") +
        " (parent " + rowAnimName + ")");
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
        
        if (!row.templatedMain && fontPostScript) {
          if (!setFont(row.dim, mainCandidates)) fontFailed = true;
          if (!setFont(row.bright, mainCandidates)) fontFailed = true;
        }
        if (row.trans && !row.templatedTrans && transFontPostScript) {
          if (!setFont(row.trans, transCandidates)) transFontFailed = true;
        }
      } else if (ui.slimWrites === true) {
        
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
      logTrace(ui, "Fonts: using font template layers (layers built by copying; skip setFont)");
    } else if (!fontPostScript) {
      warnings.push("No font template layers found: using AE default fonts this time. Click Create Font Template Layers in the panel," +
        " set the Main, Translation, and Harmony fonts in AE, then generate again.");
    }
    var installHint = " — the AE 2023 script font API does not support fonts installed for the current user only (under AppData);" +
      "type one line with that font in this composition (once is enough); the plugin detects and reuses it automatically (it also keeps a hidden template);" +
      "or right-click the font file, choose Install for All Users, and restart AE.";
    if (fontFailed) {
      warnings.push("Main lyric font unavailable: " + fontPostScript + " (falling back to the default font; AE read back: " +
        (lastFontReadback || "none") + ")" + installHint);
      logTrace(ui, "Font apply failed: requested " + fontPostScript + ", AE read back " + (lastFontReadback || "empty") +
        "; candidate names tried: " + mainCandidates.join(" / "));
    }
    if (transFontFailed) {
      warnings.push("Translation font unavailable: " + transFontPostScript + " (falling back to the default font; AE read back: " +
        (lastFontReadback || "none") + ")" + installHint);
      logTrace(ui, "Translation font apply failed: requested " + transFontPostScript + ", AE read back " +
        (lastFontReadback || "empty") + "; candidate names tried: " + transCandidates.join(" / "));
    }
    logTrace(ui, "Styling complete: " + (fontPostScript || "AE default fonts") +
      (transFontPostScript && transFontPostScript !== fontPostScript ? " / translation: " + transFontPostScript : "") +
      " / " + ui.fontSize + "px / " + structure.rows.length + " lines, elapsed " + (nowMs() - t0) + "ms");
  }
   



   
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
    tickPhase(ui, "Creating temporary measurement layer");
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
          tickPhase(ui, "Measuring text: " + (i + 1) + "/" + song.lines.length + " lines (cache hit)");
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
        tickPhase(ui, "Measuring text: " + (i + 1) + "/" + song.lines.length + " lines");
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
            selLine.chars[c].inkR = cr.left + cr.width;   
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
              logTrace(ui, "  Per-character widths: line " + (i + 1) + ", character " + (c + 1) + "/" + selLine.chars.length + "");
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
        logTrace(ui, "Per-character width cache (experimental): hits " + cacheHits + " lines / misses " + cacheMisses + " lines (file " +
          charWidthCachePath(ui) + ", total " + charWidthCacheCount(wcache) + " entries)");
      }
    } catch (eMeasure) {
      warnings.push("Measurement failed (using estimates): " + eMeasure.message);
      logTrace(ui, "Measurement failed: " + eMeasure.message);
    } finally {
      try { if (tmpTrans !== tmpHarmony && tmpTrans !== tmpLead) tmpTrans.remove(); } catch (eRmT) { }
      try { if (tmpHarmony !== tmpLead) tmpHarmony.remove(); } catch (eRmH) { }
      try { tmpLead.remove(); } catch (eRm) { }
    }
    logTrace(ui, "Measurement complete: " + song.lines.length + " lines, line height main " + round1(leadH) + "/harmony " + round1(harmH) + "/translation " + round1(transH) +
      "px · full-line width " + (wrapAllWidths ? "all lines (auto-wrap)" : "selected lines only") + " · per-character widths " +
      (ui.measureCharWidths !== false ? "on" : "off") + " · single-glyph ink width measurements " + inkWMeasures + ", elapsed " + (nowMs() - tMeasure) + "ms");
    return { textHeights: heights, transHeights: transHeights, widths: widths, transWidths: transWidths };
  }
   
   
  function wrapCfgOf(cfg) {
    var enabled = (cfg && cfg.autoWrapEnabled === false) ? false : true;
    var maxLines = (cfg && cfg.wrapMaxLines !== undefined && cfg.wrapMaxLines !== null)
      ? Math.round(cfg.wrapMaxLines) : 3;
    if (maxLines < 0) maxLines = 0;      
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
   
  function wrapLineGapEm(cfg) {
    var g = cfg ? cfg.wrapLineGapEm : undefined;
    if (g === undefined || g === null || isNaN(g)) return 0.15;
    g = Number(g);
    if (g < -9999) g = -9999;
    return g;
  }
   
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
   
  function wrapIsAvoidHeadChar(ch) {
    if (!ch) return false;
    return "、。，．！？；：）〕］｝」』】》〉〙〗…‥ー～,.!?;:)]}»\"'".indexOf(ch) >= 0;
  }
   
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
      if (e < n) out.push(e);     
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
   






  function wrapBreakKind(chars, pos, spanStarts) {
    var ch = chars[pos].ch;
    if (wrapIsAvoidHeadChar(ch)) return 4;
    if (wrapIsSpaceChar(chars[pos - 1].ch)) return 1;
    if (spanStarts[pos]) return 2;
    if (wrapIsWordChar(ch) && !wrapIsWordChar(chars[pos - 1].ch)) return 2;
    return 3;
  }
   
  function wrapBreakPenalty(kind) {
    if (kind === 1) return 0;
    if (kind === 2) return 0.35;
    if (kind === 3) return 1.5;
    return 6;
  }
   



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
      
      var b = -1;
      for (i = candidates.length - 1; i >= 0; i -= 1) {
        var cand = candidates[i];
        if (cand <= start) continue;
        if (cand > end) continue;
        if ((prefix[cand] - prefix[start]) <= avail + 0.5) { b = cand; break; }
      }
      
      if (b > start && b < n && wrapIsAvoidHeadChar(chars[b].ch)) {
        var prevCand = -1;
        for (i = candidates.length - 1; i >= 0; i -= 1) {
          var c2 = candidates[i];
          if (c2 <= start) continue;
          if (c2 < b) { prevCand = c2; break; }
        }
        if (prevCand > start) b = prevCand;
      }
      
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
    
    var ends = [];
    for (j = 0; j < last; j += 1) ends.push(trimEnd(places[0], places[j]));
    ends.push(fullEnd);
    
    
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
    
    var maxReach = [];
    var jj = 1;
    for (i = 0; i < q; i += 1) {
      if (jj < i + 1) jj = i + 1;
      while (jj < q && coreWidth(i, jj) <= avail + eps) jj += 1;
      maxReach[i] = jj - 1;
    }
    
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
      lineCount = cleanFit;                       
    } else if (maxLines > 0 && (minFit > maxLines || cleanFit < INF)) {
      
      
      lineCount = maxLines;
      overflowLast = true;
    } else {
      lineCount = minFit;
    }
    if (lineCount <= 1) return [{ start: s0, end: fullEnd }];
    var total = prefix[fullEnd] - prefix[s0];
    
    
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
   
  function mapSelectionByOrigin(selected, originMap, lineCount) {
    var out = {};
    for (var i = 0; i < lineCount; i += 1) {
      var origin = originMap[i];
      if (origin !== undefined && origin !== null && selected[origin]) out[i] = true;
    }
    return out;
  }
   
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
      warnings.push("Auto-wrap: this core has no splitSongByWrap (core 0.2.22+ required); skipping wrapping");
      logTrace(ui, "Auto-wrap: core is missing splitSongByWrap → skipping wrapping");
      return out;
    }
    var song2 = null;
    try {
      song2 = AmllCore.splitSongByWrap(song, plan.info, cfg);
    } catch (eSplit) {
      warnings.push("Auto-wrap: split failed (" + eSplit.message + "); using a single line");
      logTrace(ui, "Auto-wrap: split failed: " + eSplit.message);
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
   




  function rowBoxHalf(line, cfg, ui) {
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    return size * cfg.fontLineHeight / 2;
  }
   
  function hasRuby(line, cfg) {
    return !!(line && line.rubyWords && line.rubyWords.length > 0 && cfg.rubyEnabled !== false);
  }
   
  function rubyHeightFor(line, cfg, ui) {
    if (!hasRuby(line, cfg)) return 0;
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    var scale = cfg.rubyScale === undefined ? 0.5 : cfg.rubyScale;
    return size * scale;
  }
   
  function rubyGapPx(cfg, ui) {
    return ui.fontSize * (cfg.rubyGapEm === undefined ? 0.05 : cfg.rubyGapEm);
  }
   
  function rubyBoxHalf(line, cfg, ui) {
    var size = ui.fontSize * (line.role === "harmony" ? (cfg.harmonyScale || 1) : 1);
    var scale = cfg.rubyScale === undefined ? 0.5 : cfg.rubyScale;
    return size * scale / 2;
  }
   









  function rubyWrapLeadPad(line, cfg, ui) {
    if (!line || line.role !== "wrap" || !hasRuby(line, cfg)) return 0;
    var halfLeading = ui.fontSize * ((cfg.fontLineHeight || 1.2) - 1) / 2;
    if (!(halfLeading > 0)) halfLeading = 0;
    var positiveGap = rubyGapPx(cfg, ui);
    if (!(positiveGap > 0)) positiveGap = 0;
    return positiveGap + halfLeading;
  }
   
  function rowPadTop(line, cfg, ui) {
    if (line.role === "wrap") return rubyWrapLeadPad(line, cfg, ui);
    if (line.role === "harmony") {
      return ui.fontSize * (cfg.harmonyGroupGapEm === undefined ? 0.3 : cfg.harmonyGroupGapEm);
    }
    return ui.fontSize * cfg.lineGapEm / 2;
  }
   
  function transBoxHalf(cfg, ui) {
    return ui.fontSize * (cfg.translationScale || 0.5) *
      (cfg.translationLineHeight === undefined ? 1.5 : cfg.translationLineHeight) / 2;
  }
   
  function subLineX(mode, leadCenter, leadWidth, subWidth, offsetPx) {
    var left = leadCenter - leadWidth / 2;
    var right = leadCenter + leadWidth / 2;
    if (mode === "left") return left + subWidth / 2 + offsetPx;
    if (mode === "right") return right - subWidth / 2 + offsetPx;
    return leadCenter + offsetPx;
  }
   
  function isDuetRow(row, cfg) {
    return !!(row && row.line && row.line.isDuet && cfg.duetEnabled !== false);
  }
   
  function duetAlignOf(cfg) {
    var m = cfg.duetAlignMode;
    return (m === "left" || m === "right") ? m : "center";
  }
   
  function subAlignFor(leadIsDuet, cfg, cfgMode, followCfgKey) {
    if (leadIsDuet && cfg.duetEnabled !== false && cfg[followCfgKey] !== false) return duetAlignOf(cfg);
    return cfgMode || "center";
  }
   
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
   






  function edgeAlignedRelX(drawX, width, pctX, blockX, fallbackAnchorDx) {
    if (pctX >= 99.5) return (drawX + width / 2) - blockX;
    if (pctX <= -99.5) return (drawX - width / 2) - blockX;
    return (drawX - blockX) + fallbackAnchorDx;
  }
   
  function findSelectedNullLayer(comp) {
    try {
      var sel = comp.selectedLayers;
      if (!sel) return null;
      for (var i = 0; i < sel.length; i += 1) {
        var layer = sel[i];
        if (!layer) continue;
        var isNull = false;
        try { isNull = layer.nullLayer === true; } catch (eN) { }
        if (!isNull && layer.name === "Null") isNull = true;   
        if (isNull) return layer;
      }
    } catch (eSel) { }
    return null;
  }
   
  function resolveAlignBase(comp, cfg, ui, warnings) {
    if (!cfg || cfg.alignToNullLayer !== true) return null;
    var layer = findSelectedNullLayer(comp);
    if (!layer) {
      if (warnings) warnings.push("\"Align to selected null layer\" is on, but no null layer is selected → falling back to frame center");
      logTrace(ui, "Alignment: no null layer selected → falling back to frame center");
      return null;
    }
    var pos = null;
    try { pos = prop(layer, "ADBE Position").value; } catch (eP) { }
    if (!pos || pos.length < 2) return null;
    logTrace(ui, "Alignment reference: selected null layer \"" + layer.name + "\" (" + Math.round(pos[0]) + ", " + Math.round(pos[1]) + ")");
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
    warnings.push("Could not add the blur effect (" + layer.name + ") → turn off depth blur and generate again");
    return null;
  }
   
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
   
  function removeWipeEffect(layer) {
    var e = findEffectByName(layer, "AMLL Wipe");
    if (!e) return false;
    try { e.remove(); return true; } catch (e2) { return false; }
  }
   
  function addWipeMask(layer, featherPx, warnings) {
    removeMaskByName(layer, WIPE_MASK_NAME);
    var g = maskGroupOf(layer);
    if (!g) {
      warnings.push("Could not add the wipe mask (" + layer.name + ") → turn off karaoke wipe and generate again");
      return null;
    }
    try {
      var mask = g.addProperty("ADBE Mask Atom");
      mask.name = WIPE_MASK_NAME;
      try { mask.maskMode = MaskMode.ADD; } catch (eMM) { try { mask.property("ADBE Mask Mode").setValue(1); } catch (eMM2) { } }
      try { mask.property("ADBE Mask Feather").setValue([Math.max(0, featherPx), 0]); } catch (eMF) { }
      return mask;
    } catch (e) {
      warnings.push("Could not add the wipe mask (" + layer.name + ") → turn off karaoke wipe and generate again");
      return null;
    }
  }
   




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
      logTrace(ui, "Wipe mask calibration: line " + (row.lineIndex + 1) + " computed ink width " + round1(calcW) +
        "px vs measured " + round1(rb.width) + "px → ratio " + (Math.round(scale * 1000) / 1000) +
        (geom.usedInk ? "" : " (no per-character ink measurements; approximated by weights)"));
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
      warnings.push("Wipe mask planning failed (" + ePlan.message + ") → turn off karaoke wipe and generate again");
      logTrace(ui, "Wipe mask planning failed: " + ePlan.message);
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
        warnOnce(warnings, "Wipe mask easing is unsupported on this machine (the mask path rejected KeyframeEase) → falling back to linear");
        logTrace(ui, "Wipe mask: this machine does not support mask path easing → falling back to linear");
      }
    }
     
    var diagTag = null;
    if (opts.firstRow) diagTag = " (line 1)";
    else if (opts.firstWrap) diagTag = " (wrap 1)";
    if (diagTag) {
      try {
        logTrace(ui, "Wipe mask diagnostics" + diagTag + ": line " + (row.lineIndex + 1) + "" +
          (row.isWrap ? " (wrapped)" : "") + " · rb left=" + round1(rb.left) + " top=" + round1(rb.top) +
          " w=" + round1(rb.width) + " h=" + round1(rb.height) +
          " · F=" + round1(F) + " H=" + round1((plan && plan.H !== undefined) ? plan.H : F / 2) +
          " padY=" + round1(padY) + " · mode " + (cfg.wipeMode === "step" ? "Per-character block" : "Continuous wipe") +
          " · mask keys " + wrote + " · ratio " + (Math.round(scale * 1000) / 1000) +
          (geom.usedInk ? "" : " · no per-character ink measurements (approximate)"));
        var kp = [];
        for (var kd = 0; kd < keys.length && kd < 40; kd += 1) {
          if (!keys[kd] || !isFinite(keys[kd].t) || !isFinite(keys[kd].p)) continue;
          kp.push((Math.round(keys[kd].t * 100) / 100) + "s:" + round1(rb.left + keys[kd].p * scale) + "px");
        }
        logTrace(ui, "Wipe mask keys" + diagTag + ": " + kp.join(" "));
        var ep = [];
        for (var sd = 0; sd < geom.spans.length && sd < 8; sd += 1) {
          var sp = geom.spans[sd];
          ep.push("block" + (sd + 1) + " in " + (Math.round(sp.start * 100) / 100) + "s@" + round1(rb.left + sp.inkLeft * scale) +
            "px out " + (Math.round(sp.end * 100) / 100) + "s@" + round1(rb.left + sp.inkRight * scale) + "px");
        }
        logTrace(ui, "Wipe mask bounds" + diagTag + " (ink edges; H not added: H=" + round1((plan && plan.H !== undefined) ? plan.H : F / 2) + "): " + ep.join(" · "));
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
          pr.push((Math.round(pt * 100) / 100) + "s=>" + round1(gotX) + "px (expected " + round1(expXv) + ", Δ" + round1(gotX - expXv) + ")");
        }
        try { comp.time = prevT2; } catch (ePT2) { }
        logTrace(ui, "Wipe mask readback" + diagTag + ": " + pr.join(" · "));
      } catch (eDiag) { }
    }
    return wrote;
  }
   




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
      warnings.push("Ruby wipe mask planning failed (" + ePlan.message + ") → turn off karaoke wipe and generate again");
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
        warnOnce(warnings, "Wipe mask easing is unsupported on this machine (the mask path rejected KeyframeEase) → falling back to linear");
        logTrace(ui, "Ruby wipe mask: this machine does not support mask path easing → falling back to linear");
      }
    }
    return wrote;
  }
   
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
   
  function clearFloatAnimators(layer) {
    try {
      var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
      for (var i = animators.numProperties; i >= 1; i -= 1) {
        var a = animators.property(i);
        if (a && a.name && a.name.indexOf("AMLL Float") === 0) a.remove();
      }
    } catch (e) { }
  }
   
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
   
  function warnOnce(warnings, msg) {
    for (var i = 0; i < warnings.length; i += 1) {
      if (warnings[i] === msg) return;
    }
    warnings.push(msg);
  }
   
   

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
   
  function numArrayLiteral(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i += 1) out.push(String(Math.round(arr[i] * 1000) / 1000));
    return "[" + out.join(",") + "]";
  }
   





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
      warnings.push("Cannot access the text animators group (" + bright.name + ")");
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
        warnings.push("Failed to create a per-character emphasis animator (" + bright.name + " char " + item.charPos + "): " + e.message);
        break;
      }
    }
    return applied;
  }
   
   
  function glowPrefixForRow(row) {
    var idx = (row.lineIndex + 1 < 10 ? "0" : "") + (row.lineIndex + 1);
    var label = row.isHarmony ? "bg" : "line";
    return PREFIX + idx + " " + label + " glow";
  }
   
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
   
  function rubyPrefixForRow(row) {
    var idx = (row.lineIndex + 1 < 10 ? "0" : "") + (row.lineIndex + 1);
    return PREFIX + idx + " " + (row.isHarmony ? "bg" : "line") + " ruby";
  }
   
  function removeRubyLayersForRow(comp, row) {
    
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
    var spaceCount = 0;   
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
      
      tmpl = findStyleTemplate(comp, STYLE_ROLE_RUBY) ||
        findStyleTemplate(comp, row.isHarmony ? STYLE_ROLE_HARMONY : STYLE_ROLE_MAIN);
    } catch (eT) { tmpl = null; }
    var role = row.isHarmony ? "harmony" : "main";
    var track = trackingOf(cfg, role);
    var opacityCfg = cfg.rubyOpacity === undefined ? 1 : clampNum(cfg.rubyOpacity, 0, 1);
    var rubyOffsetY = -(rowBoxHalf(row.line, cfg, ui) + rubyGapPx(cfg, ui) + rubyBoxHalf(row.line, cfg, ui)) + (anchorOffsetY || 0);
    
    var pivotDx = (rowAnchor && isFinite(rowAnchor[0])) ? rowAnchor[0] : 0;
    var pivotDy = (rowAnchor && isFinite(rowAnchor[1])) ? rowAnchor[1] : 0;
    var rubyScaleKeys = scaleKeysForRow || linePlan.keys.scale;
    var rubyScaleFold = (typeof scaleFoldForRow === "function") ? scaleFoldForRow : null;
    var made = 0;
    var textCursor = 0;
    
    
    
    
    
    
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
        
        
        var anchorD = [wordCenter - pivotDx, rubyOffsetY - pivotDy];
        try {
          var rr = measure(layer);
          prop(layer, "ADBE Anchor Point").setValue([
            rr.left + rr.width / 2 - anchorD[0],
            rr.top + rr.height / 2 - anchorD[1]
          ]);
        } catch (eAnc) { }
        try { layer.parent = row.anim; } catch (eP) { }
        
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
      
      if (rubyDim) {
        try { rubyBright.moveToBeginning(); } catch (eOrdB) { }
        made += 1;
        if (plan && plan.rubyLayers) plan.rubyLayers.push(rubyDim);
      }
      made += 1;
      if (plan && plan.rubyLayers) plan.rubyLayers.push(rubyBright);
      
      try {
        applyRubyWipeMask(rubyBright, row.line, rb, cfg, ui, winIn, winOut, warnings);
      } catch (eRWipe) {
        warnings.push("Failed to write the ruby wipe mask (" + eRWipe.message + ")");
        logTrace(ui, "Ruby wipe mask write failed: " + eRWipe.message);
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
      warnings.push("Could not add the Glow effect (" + layer.name + ") → the glow may not appear; try turning off Long-Note Glow");
      return null;
    }
    try { added.name = "AMLL Glow"; } catch (eN) { }
    setEffectParamByName(added, ["Glow Threshold", "Threshold"], cfg.glowThreshold === undefined ? 0.5 : cfg.glowThreshold);
    setEffectParamByName(added, ["Glow Radius", "Radius"], cfg.glowRadiusPx === undefined ? 12 : cfg.glowRadiusPx);
    setEffectParamByName(added, ["Glow Intensity", "Intensity"], cfg.glowIntensity === undefined ? 1.2 : cfg.glowIntensity);
    return added;
  }
   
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
      
      
      var layer = null;
      try {
        if (row.bright) {
          layer = row.bright.duplicate();
          layer.name = name;
          try { layer.parent = row.bright.parent; } catch (ePar) { }
          
          removeAllEffects(layer);
          removeMaskByName(layer, WIPE_MASK_NAME);
          addGlowEffect(layer, cfg, warnings);
          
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
            warnings.push("Glow mask creation failed (glow would cover the entire line): " + eMask.message);
          }
          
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
        warnings.push("Failed to copy the glow layer (falling back to coordinate positioning): " + eDup.message);
      }
      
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
        warnings.push("Failed to create a per-character float animator (" + layer.name + " char " + item.charPos + "): " + e.message);
        break;
      }
    }
    return applied;
  }
   












  function applyFloatMerged(layer, charCount, planLine, cfg, ui, warnings, fontSize) {
    var items = planLine.floatKeys || [];
    if (!items.length) return { animators: 0, selectors: 0 };
    var baseSize = fontSize || ui.fontSize || 64;
    var cap = ui.maxFloatAnimators || 24;
    var charTotal = Math.max(1, charCount);
    var unit = 100 / charTotal;
    var picked = [];
    var i;
    
    for (i = 0; i < items.length && i < cap; i += 1) picked.push(items[i]);
    var animators;
    try {
      animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
    } catch (e0) {
      return null;
    }
    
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
        animator.name = "AMLL Float Merge" + (tracks.length > 1 ? (" " + (t + 1)) : "");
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
          if (!amount) break;   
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
        warnings.push("Failed to create a merged per-character float animator (" + layer.name + "): " + e.message);
        break;
      }
    }
    if (madeSelectors < picked.length) {
      
      for (var c = 0; c < created.length; c += 1) {
        try { created[c].remove(); } catch (eC) { }
      }
      return null;
    }
    return { animators: madeAnimators, selectors: madeSelectors };
  }
   





  function applyFloatExpr(layer, charCount, planLine, cfg, ui, warnings, fontSize) {
    var items = planLine.floatKeys || [];
    if (!items.length) return { animators: 0, selectors: 0, expr: 0, exprChars: 0 };
    var baseSize = fontSize || ui.fontSize || 64;
    var i;
    
    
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
      animator.name = "AMLL Float Expression";
      var selectorGroup = animator.property("ADBE Text Selectors");
      var exprSelNames = ["ADBE Text Expressible Selector", "ADBE Text Expression Selector", "Expression Selector"];
      var selector = null;
      for (var sn = 0; sn < exprSelNames.length && !selector; sn += 1) {
        try { selector = selectorGroup.addProperty(exprSelNames[sn]); } catch (eSel) { selector = null; }
      }
      if (!selector) throw new Error("Could not add the expression selector");
      var amount = exprSelectorAmountProp(selector);
      if (!amount) throw new Error("Could not find the expression selector's \"Amount\" property");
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
      warnOnce(warnings, "Expression per-character float is unavailable in this AE installation (" + (lastExprError || "expression selector creation failed") +
        ") → automatically fell back; turn off Performance → Experimental Features → Expression float");
      logTrace(ui, "Expression per-character float: creation failed (" + (lastExprError || "?") + ") → falling back" +
        (ui.animatorMerge === true ? "merge mode" : "per-character animators"));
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
      warnOnce(warnings, "Per-character float's merged animator is unavailable in this AE installation (could not find the Range Selector's \"Amount\" property) → fell back to per-character animators; turn off this option under Performance → Experimental Features");
      logTrace(ui, "Per-character float merge: this AE installation does not support Selector Amount keyframes → falling back to per-character animators");
    }
    stat.animators = applyFloat(dim, charCount, planLine, cfg, ui, warnings, fontSize) +
      applyFloat(bright, charCount, planLine, cfg, ui, warnings, fontSize);
    stat.selectors = stat.animators;
    return stat;
  }
   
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
   
  function windowFor(song, cfg, lineIndex) {
    var rounds = roundsOf(cfg);
    var rankInfo = leadRankInfo(song);
    var myR = rankInfo.rankOfPos[lineIndex];
    var padRounds = 1;   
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
   
  function alignBorderX(comp, cfg, alignBase) {
    var mode = cfg.alignMode || "center";
    var marginCfg = cfg.alignMarginPx;
    var margin = (marginCfg === undefined || marginCfg === null || marginCfg <= 0) ? autoAlignMargin(comp) : marginCfg;
    var originX = alignBase ? alignBase.x : comp.width / 2;
    if (mode === "left") return alignBase ? (originX + margin) : margin;
    if (mode === "right") return alignBase ? (originX - margin) : (comp.width - margin);
    return originX;
  }
   
   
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
   
   
  function wrapRowRightAlign(row, cfg) {
    if (isDuetRow(row, cfg)) return duetAlignOf(cfg) === "right";
    return (cfg.alignMode || "center") === "right";
  }
   
  function wrapAlignedX(firstX, firstW, rowW, rightAlign) {
    if (rightAlign) return (firstX + firstW / 2) - rowW / 2;
    return (firstX - firstW / 2) + rowW / 2;
  }
   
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
   
  function transOffsetFor(line, cfg, ui) {
    var gapEm = (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm);
    return rowBoxHalf(line, cfg, ui) + gapEm * ui.fontSize + transBoxHalf(cfg, ui);
  }
   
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
   
  function sampleNumTrack(keys, t) {
    return sampleTrackValue(keys, t);
  }
   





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
   




  function addDotLayer(comp, dia, color, name, warnings) {
    var layer = null;
    try {
      layer = comp.layers.addSolid(color, name, dia, dia, 1);
    } catch (eSolid) {
      layer = null;
      if (warnings) warnings.push("Failed to create the interlude-dot solid layer (falling back to a text layer): " + eSolid.message);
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
        if (warnings) warnings.push("Failed to create the interlude-dot mask (falling back to a rectangle): " + eMask.message);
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
      warnings.push("Failed to create the interlude-dot layer: neither solid nor text layers are available");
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
    
    var dotDia = Math.max(2, Math.round(ui.fontSize * dotSizeEm));
    var gap = ui.fontSize * gapEm;
    var totalW = dotDia * 3 + gap * 2;
    
    var focusY = comp.height * (cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition) + (alignShiftY || 0) - ui.fontSize * 0.1;
    var color = cfg.interludeDotColor || ui.brightColor || [1, 1, 1];
    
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
      if (body < 910) continue;   
      var nextDuet = false;
      var ni = il.anchorLineIndex + 1;
      if (ni >= 0 && ni < song.lines.length) nextDuet = !!(song.lines[ni].isDuet && cfg.duetEnabled !== false);
      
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
          logTrace(ui, "Interlude dot diagnostics (group 1): anim in/out " + round1(anim.inPoint) + "/" + round1(anim.outPoint) +
            " pos" + fmtPair(ap) + " anchor" + fmtPair(aa) + " opacity keys " + aop.numKeys +
            " · scale@+2s " + round1(scNow) + "% (100% = original diameter " + dotDia + "px)" +
            "; dot1 pos" + fmtPair(dp) + " anchor" + fmtPair(da) + " opacity keys " + dop.numKeys +
            " text \"" + dtxt + "\" parent " + (d0.parent ? d0.parent.name : "?"));
        } catch (eDotsLog) { }
      }
      if (plan && plan.interludeLayers) plan.interludeLayers.push(anim);
      made += 1;
    }
    return made;
  }
   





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
    var skipVisuals = (applyMode === "transform");   
    var fps = comp.frameRate || 30;
    var heights = [];
    var i;
    for (i = 0; i < song.lines.length; i += 1) heights.push(lineHeightFor(song.lines[i], cfg, ui));
    
    var alignBase = resolveAlignBase(comp, cfg, ui, warnings);
    var alignShiftY = alignBase
      ? (alignBase.y - comp.height * (cfg.alignPosition === undefined ? 0.35 : cfg.alignPosition))
      : 0;
    var blockX = alignBorderX(comp, cfg, alignBase);
    var marginCfg0 = cfg.alignMarginPx;
    var autoMarginOn = (marginCfg0 === undefined || marginCfg0 === null || marginCfg0 <= 0);
    logTrace(ui, "Alignment margin: " + (autoMarginOn
      ? ("auto " + round1(autoAlignMargin(comp)) + "px (frame " + comp.width + "×" + comp.height + ": height × 15%, clamped to 5%–15% of width)")
      : ("manual " + round1(marginCfg0) + "px")) + " · alignment=" + (cfg.alignMode || "center"));
    
    var rowGeom = staticRowGeom(structure, measure, comp, cfg, ui, alignBase);
    
    var pathInfo = applyGlobalPath(comp, structure, song, cfg, ui);
    if (structure.rows.length === 0) {
      logTrace(ui, "No lines selected: skipping simulation and keyframes (only Master / Lyrics are kept)");
      if (reportStep) reportStep("No lines selected");
      return null;
    }
    
    var simDuration = Math.max(4, song.duration + 4);
    var simFrames = Math.ceil((simDuration + 4) * fps);
    tickPhase(ui, "Simulating motion: " + round1(simDuration) + "s / about " + simFrames + " frames @" + fps + "fps");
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
    logTrace(ui, "Simulation complete: elapsed " + (nowMs() - tSim) + "ms");
    plan.glowLayers = [];        
    plan.rubyLayers = [];
    plan.interludeLayers = [];
    
    var rowX = [];
    var rowW = [];
    var blockInfo = {};
     
    for (i = 0; i < structure.blocks.length; i += 1) {
      var blk = structure.blocks[i];
      var leadIdx = blk.leadIndex;
      var leadLine = song.lines[leadIdx];
      var bw = windowFor(song, cfg, leadIdx);
      var leadPlan = fitPlanWindow(windowPlan(plan.lines[leadIdx], bw.inT, bw.outT), bw.inT, bw.outT, cfg);
      
      
      var leadBoxTopRel = rubyHeightFor(leadLine, cfg, ui) + rowPadTop(leadLine, cfg, ui) + rowBoxHalf(leadLine, cfg, ui);
      
      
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
      
      try { prop(blk.anim, "ADBE Anchor Point").setValue([anchorInfo.ax, anchorInfo.ay]); } catch (eAnc) { }
      var nBlock = writeComposedPosition(prop(blk.anim, "ADBE Position"), bTimes, bSegs, function (t) {
        var adj = bAdj.at(t);
        return [
          blockX + anchorInfo.ax + bEnterExit.dx(t) + bPush.dx(t) + adj[0],
          sampleNumTrack(baseTrack, t) + anchorInfo.ay + bEnterExit.dy(t) + bPush.dy(t) + adj[1]
        ];
      }, cfg, ui.slimWrites === true);
      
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
      logTrace(ui, "Lead-line block " + blk.animName + ": window " + round1(bw.inT) + "s→" + round1(bw.outT) +
        "s · position keyframes " + nBlock + (nRot ? " · rotation " + nRot : "") +
        (bEnterExit.on ? " · " + bEnterExit.label : "") + (bPush.on ? " · per-line trajectory" : "") +
        (bAdj.on ? " · " + bAdj.label : "") +
        " · anchor (" + round1(anchorInfo.ax) + "," + round1(anchorInfo.ay) + ")");
    }
    var wipeFirstWrapLogged = false;
     
    
    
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
      
      if (onlyLines && !onlyLines[li]) {
        if (reportStep) reportStep("Skipping line " + (li + 1) + " (unaffected)");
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
      
      var tPos = 0;
      var tVis = 0;
      var tTrans = 0;
      var tWipe = 0;
      var tEmph = 0;
      var floatStat = null;
      tickPhase(ui, "Writing keyframes " + (i + 1) + "/" + structure.rows.length + " (line " + (li + 1) + ")");
      logTrace(ui, "  Line " + (li + 1) + ": window " + round1(winIn) + "s→" + round1(winOut) +
        "s · parent block " + row.animName + " · scale " + linePlan.keys.scale.length + " / opacity " + linePlan.keys.opacity.length +
        " · " + (animRow.on ? animRow.label : "no enter/exit"));
      
      
      if (!skipVisuals) {
        clearAnimators(dim);
        clearAnimators(bright);
      }
      
      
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
      
      var nPosRel = 0;
      var nHarmPos = 0;
      var relXForRow = drawX - rowBlockX;
      var harmRelYFn = null;       
      var harmTimesAll = null;
      var harmSegsR = null;
      if (!row.isHarmony && !row.isWrap) {
        var relX = edgeAlignedRelX(drawX, width, mainPctX, rowBlockX, anchorM[0]);
        relXForRow = relX - anchorM[0];   
        try { prop(dim, "ADBE Position").setValue([relX, anchorM[1]]); } catch (eP1) { }
        try { prop(bright, "ADBE Position").setValue([relX, anchorM[1]]); } catch (eP2) { }
        nPosRel = 1;
      } else {
        var harmTrack = [];
        var harmTimes = [];
        var hk = (linePlan.keys && linePlan.keys.pos) ? linePlan.keys.pos : [];
        var hi;
        for (hi = 0; hi < hk.length; hi += 1) {
          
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
        relXForRow = harmBaseX - anchorM[0];   
        nHarmPos = writeComposedPosition(prop(dim, "ADBE Position"), hTimesAll, hSegs, function (t) {
          return [harmBaseX + animRow.dx(t), harmRelY(t) + anchorM[1] + animRow.dy(t)];
        }, cfg, ui.slimWrites === true);
        writeComposedPosition(prop(bright, "ADBE Position"), hTimesAll, hSegs, function (t) {
          return [harmBaseX + animRow.dx(t), harmRelY(t) + anchorM[1] + animRow.dy(t)];
        }, cfg, ui.slimWrites === true);
        nPosRel = nHarmPos;
      }
      tPos = nowMs();
      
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
      
      var nTransPos = 0;
      if (trans) {
        var gapEm = (cfg.translationGapEm === undefined ? 0 : cfg.translationGapEm);
        
        var transOffset = rowBoxHalf(row.line, cfg, ui) + gapEm * ui.fontSize + transBoxHalf(cfg, ui);
        var transW = (measure.transWidths && measure.transWidths[li]) ? measure.transWidths[li] : width;
        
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
        warnings.push("Failed to write the wipe mask (" + eWipeApply.message + ")");
        logTrace(ui, "Wipe mask write failed: " + eWipeApply.message);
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
      
      
      if (cfg.floatEnabled !== false && ui.floatInAE !== false) {
        var charCount = (row.line.chars && row.line.chars.length) ? row.line.chars.length : 1;
        floatStat = applyFloatBoth(dim, bright, charCount, linePlan, cfg, ui, warnings, row.fontSize);
      }
      var tFloat = nowMs();
      try { bright.moveToBeginning(); } catch (eM) { }
      }   
      
      
      
      
      removeGlowLayersForRow(comp, row);
      
      var glowOnForRow = row.isHarmony
        ? (cfg.glowHarmonyEnabled !== false)
        : (cfg.glowEnabled !== false);
      if (glowOnForRow) {
        nGlow = applyGlowLayers(comp, row, linePlan, cfg, ui, measure, winIn, winOut, drawX - rowBlockX, warnings, plan);
      }
      
      var nRuby = 0;
      removeRubyLayersForRow(comp, row);
      if (cfg.rubyEnabled !== false && row.line.rubyWords && row.line.rubyWords.length > 0) {
        var rubyOpMerged = (typeof opMerged !== "undefined" && opMerged) ? opMerged : linePlan.keys.opacity;
        nRuby = applyRubyLayers(comp, row, linePlan, cfg, ui, measure, winIn, winOut, relXForRow,
          0, harmTimesAll, harmSegsR, harmRelYFn || function () { return 0; }, 0,
          rubyOpMerged, rowExtraTimes, animRow, warnings, plan,
          anchorM, scaleKeys, scaleFold);
      }
      
      if (floatStat && floatStat.animators > 0) {
        if (!plan.floatMerge) {
          plan.floatMerge = { animators: 0, selectors: 0, legacyAnimators: 0, rows: 0, exprRows: 0, exprChars: 0 };
        }
        plan.floatMerge.rows += 1;
        if (floatStat.expr) {
          plan.floatMerge.exprRows += 1;
          
          plan.floatMerge.exprChars += (floatStat.exprChars || 0) * 2;
        } else if (floatStat.merged) {
          plan.floatMerge.animators += floatStat.animators;
          plan.floatMerge.selectors += floatStat.selectors;
        } else {
          plan.floatMerge.legacyAnimators += floatStat.animators;
        }
      }
      var tEnd = nowMs();
      logTrace(ui, "Keyframes complete: line " + (li + 1) + " position (relative) " + nPosRel + " / translation " + nTransPos +
        (skipVisuals ? " · incremental: only position/anchor rewritten (visual keyframes unchanged)"
          : (" · scale " + nScale + "/" + nScaleB + " · opacity " + nOpacity + "/" + nOpacityB +
             " · wipe " + nWipe + " · emphasis animators " + nEmph + " · glow layers " + nGlow + " · ruby layers " + nRuby +
             (floatStat ? (" · float " + (floatStat.expr
               ? ("expression: 1 animator/layer (" + floatStat.exprChars + " characters)")
               : floatStat.merged
                 ? ("merged " + floatStat.animators + " animators / " + floatStat.selectors + " selectors")
                 : (floatStat.animators + " animators"))) : " · float off"))) +
        " · breakdown: position " + (tPos - tRow) + "/visual " + (tVis - tPos) + "/translation " + (tTrans - tVis) +
        "/wipe " + (tWipe - tTrans) + "/emphasis " + (tEmph - tWipe) + "/float " + (tFloat - tEmph) +
        "/glow " + (tEnd - tFloat) + "ms" +
        ", this line took " + (tEnd - tRow) + "ms");
      if (reportStep) {
        reportStep("Writing keyframes " + (i + 1) + "/" + structure.rows.length + " (line " + (li + 1) + ")");
      }
    }
    var tTrim = nowMs();
    var nDots = 0;
    try {
      nDots = applyInterludeDots(comp, structure, song, cfg, ui, alignBase, alignShiftY, warnings, plan);
      if (nDots > 0) {
        logTrace(ui, "Interlude dots: " + (plan.interludeLayers ? plan.interludeLayers.length : 0) + " layers (" +
          ((song.interludes && song.interludes.length) ? song.interludes.length : 0) + " interludes, threshold " +
          (cfg.interludeMinGapSec === undefined ? 7 : cfg.interludeMinGapSec) + "s)");
      } else if (cfg.interludeEnabled !== false && song.interludes && song.interludes.length > 0) {
        logTrace(ui, "Interlude dots: found " + song.interludes.length + " interlude(s), but they are too short to display (AMLL rule: at least ~2s for enter/exit)");
      }
    } catch (eDots) {
      warnings.push("Interlude dot creation failed: " + eDots.message);
      logTrace(ui, "Interlude dot creation failed: " + eDots.message);
    }
    if (cfg.trimLayerRange !== false) trimLayers(comp, structure, song, cfg);
    logTrace(ui, "Trimmed in/out points; elapsed " + (nowMs() - tTrim) + "ms");
    var nMark = 0;
    try {
      nMark = applyCompMarkers(comp, song, cfg, ui);
      if (nMark > 0) logTrace(ui, "Time markers: marked " + nMark + " lead-line start times on comp markers (for calibrating against the audio waveform)");
    } catch (eMark) {
      warnings.push("Failed to create time markers: " + eMark.message);
    }
    if (reportStep) reportStep("Trim in/out points");
    return plan;
  }
  function trimLayers(comp, structure, song, cfg) {
    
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
   
  var APPLY_CACHE_VERSION = 6;   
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
      
      "wrap:" + (cfg.autoWrapEnabled === false ? "0" : "1") + ":" + String(cfg.wrapMaxLines) +
        ":" + String(cfg.wrapLineGapEm) + ":" + String(cfg.wrapWidthPct),
      "comp:" + (comp && comp.width ? comp.width : 0) + "x" + (comp && comp.height ? comp.height : 0) +
        ":m" + String(cfg.alignMarginPx),
      templateSignature(comp),
      selectionSignature(selected)
    ].join("|"));
  }
   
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
   
  function prepare(comp, song, cfg, ui) {
    ui = ui || {};
    if (!comp) throw new Error("No target composition");
    if (!song || !song.lines || song.lines.length === 0) throw new Error("The lyrics are empty");
    ui.fontSize = ui.fontSize || 64;
    ui.brightColor = ui.brightColor || [1, 1, 1];
    ui.dimColor = ui.dimColor || [1, 1, 1];
    cfg = cfg || {};
    
    var sigBase = songContentSignature(song);
    if (ui.lineOffsets) song = AmllCore.applyLineOffsets(song, ui.lineOffsets);
    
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
    var songOrig = song;   
    var selected = normalizeSelection(song, ui);
    var selectedCount = 0;
    for (var sk in selected) if (selected.hasOwnProperty(sk)) selectedCount += 1;
     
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
      
      var preMaster = findLayer(comp, MASTER_NAME);
      if (preMaster) {
        var preSig = "";
        try { preSig = String(preMaster.comment || ""); } catch (ePreSig) { preSig = ""; }
        if (preSig && preSig.indexOf(SIGNATURE_KEY + "v" + STRUCT_VERSION + ":") !== 0) {
          throw new Error("Layers generated by an older version were detected (current structure version " + STRUCT_VERSION + "). Click Generate Lyrics to rebuild.");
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
    var phase = "Preparation";
    function reportStep(label) {
      currentStep += 1;
      var ms = nowMs() - phaseStart;
      phaseStart = nowMs();
      logTrace(ui, "✔ [" + currentStep + "/" + totalSteps + "] " + label + " (this step " + ms + "ms)");
      if (ui.onProgress) {
        try { ui.onProgress(currentStep, totalSteps, label); } catch (eStep) { }
      }
    }
    logTrace(ui, "===== " + (reuse ? "Apply Changes" : "Generate") + " started: selected " + selectedCount + "/" + song.lines.length + " lines, composition \"" + comp.name + "\" " +
      comp.width + "x" + comp.height + " @" + (comp.frameRate || 30) + "fps " + round1(comp.duration) + "s =====");
    var roundsInfo = roundsOf(cfg);
    var rgMain = animParams(cfg, "main");
    var rgTrans = animParams(cfg, "trans");
    var rgHarm = animParams(cfg, "harmony");
    logTrace(ui, "Settings: font size " + ui.fontSize + "px · rounds: above " + roundsInfo.before + "/below " + roundsInfo.after +
      " · extend edges " + (cfg.extendEdges !== false ? "on" : "off") +
      " · main enter " + (rgMain.enterOn ? "on (angle " + rgMain.enterAngle + "/" + round1(rgMain.enterDistEm) + "em/curve " + rgMain.enterCurve + ")" : "off") +
      " / exit " + (rgMain.exitOn ? "on" : "off") +
      " · translation enter " + (rgTrans.enterOn ? "on" : "off") + " / exit " + (rgTrans.exitOn ? "on" : "off") +
      " · harmony enter " + (rgHarm.enterOn ? "on" : "off") + " / exit " + (rgHarm.exitOn ? "on" : "off") +
      " · adjacent-line push " + ((cfg.pushDistanceEm === undefined ? 0 : cfg.pushDistanceEm) > 0 ? "on" : "off") +
      " · adjacent-line offset " + ((cfg.prevLineXEm || cfg.prevLineYEm || cfg.nextLineXEm || cfg.nextLineYEm)
        ? ("on, above (" + (cfg.prevLineXEm || 0) + "," + (cfg.prevLineYEm || 0) + ") below (" + (cfg.nextLineXEm || 0) + "," + (cfg.nextLineYEm || 0) + ")em / transition " +
          round1(cfg.adjacentRampSec === undefined ? 0.25 : cfg.adjacentRampSec) + "s") : "off") +
      " · global block path " + ((cfg.globalPathXEm || cfg.globalPathYEm) ? ((cfg.globalPathMode === "arc" ? "Arc" : "Straight") + "(" + (cfg.globalPathXEm || 0) + "," + (cfg.globalPathYEm || 0) + "em)") : "off") +
      " · wipe " + (cfg.karaokeEnabled !== false ? "on" : "off") +
      " (" + (cfg.wipeMode === "sweep" ? "Continuous wipe" : "Per-character block") + ")" +
      " · per-character float " + (cfg.floatEnabled !== false ? "on" : "off") +
      " · emphasis " + (cfg.emphasisEnabled !== false ? "on" : "off") + " · trim " + (cfg.trimLayerRange !== false ? "on" : "off"));
    
    var firstLead = null;
    for (var fli = 0; fli < song.lines.length; fli += 1) { if (song.lines[fli].role === "lead") { firstLead = song.lines[fli]; break; } }
    var firstCharStart = "";
    if (firstLead && firstLead.chars && firstLead.chars.length) firstCharStart = round1(firstLead.chars[0].start) + "s";
    logTrace(ui, "Time base: composition starts at 0s · duration " + round1(comp.duration) + "s · " + round1(comp.frameRate || 30) + "fps · global offset " +
      (cfg.timeOffsetSec === undefined ? 0 : cfg.timeOffsetSec) + "s · first line start " +
      (firstLead ? round1(firstLead.start) + "s" : "?") + " (first character " + firstCharStart + ") · first-line nudge " +
      ((ui.lineOffsets && ui.lineOffsets[0]) ? (ui.lineOffsets[0] + "s") : "0s") +
      "; if everything is early or late relative to the audio, calibrate with Lyrics → Timing Settings → Global offset (s) (manual offsets in preview tools are not written to TTML)");
    app.beginUndoGroup(reuse ? "AMLL Apply Changes" : "AMLL Generate Lyrics");
    try {
       
      phase = "Measure text";
      var measureOrig;
      if (cacheMeasureOk) {
        measureOrig = applyCache.measure;
        restoreCharWeights(song, applyCache.charWeights);
        restoreCharInk(song, applyCache.charInkR, applyCache.charInkW);
        tickPhase(ui, "▶ Measure text (using cache; skipping temporary measurement layer)");
        logTrace(ui, "Measure: using cache (skipping temporary measurement layer and per-character widths)");
      } else {
        tickPhase(ui, "▶ Measure text (" + song.lines.length + " line heights" +
          (wrapCfg.enabled ? " + full-line widths for all lines" : "") + " + per-character widths for selected lines)");
        measureOrig = measureRows(comp, song, cfg, ui, selected, warnings);
      }
       
      var wrapSetup = splitSongForWrap(comp, song, selected, measureOrig, cfg, ui, warnings);
      var wrapPlan = wrapSetup.wrap;
      var originMap = wrapSetup.originMap;
      var measure = wrapSetup.measure;
      if (wrapSetup.wrapped) {
        song = wrapSetup.song;
        selected = wrapSetup.selected;
        selectedCount = wrapSetup.selectedCount;
        totalSteps = 5 + selectedCount;
        
        if (AmllCore.detectInterludes) {
          song.interludes = AmllCore.detectInterludes(song, cfg.interludeMinGapSec === undefined ? 7 : cfg.interludeMinGapSec);
        }
      }
      logTrace(ui, "Auto-wrap: " + (wrapCfg.enabled ? "on" : "off") + " · max " +
        (wrapCfg.maxLines === 0 ? "unlimited" : (wrapCfg.maxLines + " lines")) + " · available width " + round1(wrapAvail) + "px" +
        " · wrapped " + wrapPlan.splitCount + " line(s)/+" + wrapPlan.extraLines + " lines" +
        (wrapSetup.wrapped ? " (after splitting: " + song.lines.length + " lines)" : ""));
      reportStep("Measure text");
       
      if (reuse && ui.incrementalApply !== false && ui.dataDir) {
        if (cacheContentOk) {
          var structSig = songSignature(song, selected);
          if (applyCache.structSig === structSig) {
            var changedCfgKeys = diffFlat(applyCache.cfgFlat || {}, cfgFlat(cfg));
            var changedUiKeys = diffFlat(applyCache.uiFlat || {}, applyUiFlat(ui));
            var changedKeys = changedCfgKeys.concat(changedUiKeys);
            var changedOffsets = changedLineOffsetIdx(applyCache.lineOffsets || {}, ui.lineOffsets || {});
            applyMode = classifyApplyChanges(changedKeys, changedOffsets);
            if (applyMode === "noop") { logTrace(ui, "Incremental recalculation: settings/selection unchanged → fast position recalculation (no visual rewrites)"); applyMode = "transform"; }
            if (applyMode === "lines") {
              var changedOrig = expandChangedLines(songOrig, cfg, changedOffsets);
              applyChangedLines = {};
              for (var cj = 0; cj < song.lines.length; cj += 1) {
                var oj = originMap ? originMap[cj] : cj;
                if (changedOrig[oj]) applyChangedLines[cj] = true;
              }
            }
            logTrace(ui, "Incremental recalculation: changed " + changedKeys.length + " item(s) → mode " + applyMode +
              (changedKeys.length ? " (" + changedKeys.slice(0, 6).join(", ") + (changedKeys.length > 6 ? " …" : "") + ")" : "") +
              " · measurement cache " + (cacheMeasureOk ? "available" : "invalid"));
          } else {
            structMismatch = true;
            logTrace(ui, "Incremental recalculation: wrap structure changed (wrap settings/frame size/selection) → regenerate required");
          }
        } else {
          logTrace(ui, "Incremental recalculation: no usable cache (first apply / lyrics or fonts changed) → full recalculation");
        }
      } else if (reuse) {
        logTrace(ui, "Incremental recalculation: disabled (or no data folder) → full recalculation");
      }
      if (structMismatch) {
        throw new Error("The auto-wrap structure changed (wrapped line count/width/selection). Click Generate Lyrics to rebuild.");
      }
       
      phase = "Prepare layers";
      tickPhase(ui, "▶ Prepare layers (clean old layers / Master / Lyrics / build selected lines)");
      var structure = ensureStructure(comp, song, cfg, ui, selected, reuse, warnings);
      reportStep("Prepare layers");
      phase = "Fonts & styles";
      tickPhase(ui, "▶ Apply fonts and styles (" + (structure.rows.length) + " lines)");
      applyStyle(structure, cfg, ui, warnings);
      reportStep("Fonts & styles");
      phase = "Simulate & write keyframes";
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
          logTrace(ui, "Long-note glow (word level): " + glowLayers.length + " layers (main lyrics " + glowLead + " / harmony " + glowHarm + ") · " +
            glowNames.join(" / ") + (glowLayers.length > 4 ? " …" : ""));
        } else {
          var glowMinMs = cfg.glowMinDurationMs === undefined ? 1200 : cfg.glowMinDurationMs;
          logTrace(ui, "Long-note glow (word level): no long-note words >= " + glowMinMs + "ms in this song → no glow layers will be created (lower the Long-note threshold)");
          warnings.push("Long-note glow: no long-note words reach the threshold, so this song gets no glow layers (lower the threshold under Motion → Long-Note Glow)");
        }
      } else {
        logTrace(ui, "Long-note glow: both the main lyric and harmony switches are off (Motion → Long-Note Glow) → no glow layers will be created");
      }
      if (plan && plan.floatMerge) {
        var fm = plan.floatMerge;
        if (fm.exprRows > 0) {
          logTrace(ui, "Expression per-character float (experimental): this run has " + fm.exprRows + " lines → 1 animator + 1 expression selector per layer (" +
            fm.exprChars + " characters); per-character mode would need " + fm.exprChars + " animators");
        }
        if (fm.animators > 0) {
          logTrace(ui, "Merged per-character float (experimental): this run has " + fm.rows + " lines using merge mode → animators " + fm.animators +
            " / selectors " + fm.selectors + " (per-character mode would need " + fm.selectors + " animators, saving " +
            (fm.selectors - fm.animators) + " animators)");
        }
        if (fm.legacyAnimators > 0) {
          logTrace(ui, "Per-character float: still " + fm.legacyAnimators + " per-character animators use non-merge mode (merge is unsupported here or that layer has no characters)");
        }
      }
      if (ui.slimWrites === true) {
        logTrace(ui, "Slim writes (experimental): on (one setDoc per layer style, no per-key interpolation setup on animator keys, deduplicated equal position keys)");
      }
      if (ui.fastCreate === true) {
        logTrace(ui, "Faster layer creation (experimental): on (new layers write styles in one setDoc; applyStyle skips duplicate writes)");
      }
      made.push(structure.master, structure.lyrics);
      while (currentStep < totalSteps) reportStep("Finishing up");
      
      if (ui.dataDir) {
        writeApplyCache(ui, comp, {
          songSig: sigSong,                                  
          structSig: songSignature(song, selected),          
          measureSig: sigMeasure,
          measure: measureOrig,                              
          charWeights: collectCharWeights(songOrig),
          charInkR: collectCharInk(songOrig, "inkR"),
          charInkW: collectCharInk(songOrig, "inkW"),
          cfgFlat: cfgFlat(cfg),
          uiFlat: applyUiFlat(ui),
          lineOffsets: ui.lineOffsets || {}
        });
      }
      if (reuse) {
        logTrace(ui, "Incremental recalculation: mode " + applyMode + (applyMode === "full" ? " (full)" : " (fast)"));
      }
      logTrace(ui, "===== " + (reuse ? "Apply Changes" : "Generate") + " complete: total elapsed " + (nowMs() - tStart) + "ms =====");
      if (ui.onProgress) {
        try { ui.onProgress(totalSteps, totalSteps, "Complete"); } catch (ePr) { }
      }
      return {
        layers: made, warnings: warnings, plan: plan,
        master: structure.master, lyrics: structure.lyrics,
        glow: glowLayers.length, ruby: rubyLayers.length, dots: dotLayers.length,
        rows: structure.rows.length,
        originMap: originMap || [],   
        wrap: {
          enabled: wrapPlan.enabled, maxLines: wrapPlan.maxLines, lineGapEm: wrapPlan.lineGapEm,
          widthPct: wrapPlan.widthPct, availWidth: wrapPlan.availWidth,
          splitLines: wrapPlan.splitCount, extraLines: wrapPlan.extraLines,
          totalVisualLines: song.lines.length
        }
      };
    } catch (eRun) {
      logTrace(ui, "✘ " + (reuse ? "Apply Changes" : "Generate") + " failed at stage \"" + phase + "\": " + eRun.message +
        (eRun.line ? " (script line " + eRun.line + ")" : "") + "; elapsed " + (nowMs() - tStart) + "ms");
      throw eRun;
    } finally {
      app.endUndoGroup();
    }
  }
  function build(comp, song, cfg, ui) {
    sanitizeConfigNumbers(cfg, ui);
    return run(prepare(comp, song, cfg, ui), false);
  }
   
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

   
  if (typeof AmllCore === "undefined" || typeof AmllBuild === "undefined") {
    alert("AMLL Lyrics panel failed to load: the runtime code is incomplete.\nPlease download the complete AMLLyricPanel.en.jsx.");
    return;
  }
  cleanupLegacyFontsIndex();
   
  var cfg = AmllCore.preset("appleMusic");
   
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
   
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function round2(v) { return Math.round(v * 100) / 100; }
   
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
   
  var win = new Window("palette", "AMLL Lyrics (EN)  v" + VERSION, undefined, { resizeable: true });
  win.orientation = "column";
  win.alignChildren = ["fill", "top"];
  win.spacing = 5;
  win.margins = 8;
  var header = win.add("group");
  header.alignment = ["fill", "top"];
  var statusText = header.add("statictext", undefined, "No lyrics loaded");
  statusText.alignment = ["left", "center"];
  statusText.characters = 30;
  var btnDiag = null;   
   
  var topbar = win.add("panel");
  topbar.orientation = "column";
  topbar.alignChildren = ["fill", "top"];
  topbar.margins = 8;
  topbar.spacing = 4;
  var rowA = topbar.add("group");
  rowA.alignment = ["fill", "top"];
  var btnImport = null;
  var btnGenerate = rowA.add("button", undefined, "Generate Lyrics");
  var btnUpdate = rowA.add("button", undefined, "Apply Changes");
  btnUpdate.helpTip = "Update the existing AMLL layers with the current settings without rebuilding them (keeps manually added effects and masks).";
  var rowB = topbar.add("group");
  rowB.alignment = ["fill", "top"];
  var btnSavePreset = rowB.add("button", undefined, "Save Preset");
  var btnLoadPreset = rowB.add("button", undefined, "Load Preset");
  var btnReset = rowB.add("button", undefined, "Restore Defaults");
  var btnExportLog = null;   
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
  var stepText = progressRow.add("statictext", undefined, "Ready");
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
   
  var logFolderReady = false;
  function ensureLogFolder() {
    if (logFolderReady) return;
    try {
      var folder = new Folder(logRootPath);
      if (!folder.exists) folder.create();
      logFolderReady = true;
    } catch (eLogFold) { }
  }
   
   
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
      fileLogLines.push("===== New session " + new Date().toString() + " =====");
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
   
  function log(msg) {
    if (!loggingOn()) {
      if (logBox) logBox.text = "(Logging is off: Performance → Logging)";
      return;
    }
    ensureLogLoaded();
    var line = "[" + stampNow() + "] " + msg;
    logLines.unshift(line);                  
    while (logLines.length > LOG_MAX) logLines.pop();
    if (logBox) logBox.text = logLines.join("\n");
    appendFileLog(line);
  }
   
  function trace(msg) {
    if (!loggingOn()) return;
    appendFileLog("[" + stampNow() + "] " + msg);
  }
   
  function safeHandler(label, fn) {
    return function () {
      try {
        fn.apply(null, arguments);
      } catch (eH) {
        trace(label + " error: " + eH.message);
        try { alert(label + " error:\n" + eH.message + "\n\nLog: " + logPathText()); } catch (eA) { }
      }
    };
  }
   
  var ctlRegistry = [];
  var numericInputSpecs = [];
  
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
      var negTip = "Enter " + round3(editMin) + " ~ " + round3(editMax) +
        (editMin < 0 ? " (negative values supported)" : "") + "; slider range: " +
        round3(spec.min) + " ~ " + round3(spec.max) + ". Out-of-range values are safely clamped before generation.";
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
      
      writeControls(value);
      setSpecValue(spec, value);
      applying = false;
    }
    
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
    
    numCtl.refresh();
    return row;
  }
   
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
   
  function openColorPicker(initialRgb, onPick) {
    try {
      var hsv = rgbToHsv(initialRgb || [1, 1, 1]);
      var dlg = new Window("dialog", "Choose Color");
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
      var hS = addRow("Hue", 0, 360, hsv.h * 360);
      var sS = addRow("Saturation", 0, 100, hsv.s * 100);
      var vS = addRow("Brightness", 0, 100, hsv.v * 100);
      var hexRow = dlg.add("group");
      hexRow.orientation = "row";
      hexRow.alignChildren = ["left", "center"];
      hexRow.add("statictext", undefined, "Hex");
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
      var okB = btns.add("button", undefined, "OK", { name: "ok" });
      var cancelB = btns.add("button", undefined, "Cancel", { name: "cancel" });
      okB.onClick = function () { try { onPick(curRgb()); } catch (eO) { } dlg.close(); };
      cancelB.onClick = function () { dlg.close(); };
      paint();
      dlg.show();
    } catch (eDlg) {
      log("Failed to open the color picker: " + eDlg.message);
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
     
    function curRgb() {
      var v = getSpecValue(spec);
      return (v && v.length === 3) ? v : [1, 1, 1];
    }
    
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
    
    var swatch = row.add("button", undefined, "Pick");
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
    swatch.onClick = safeHandler("Pick", function () {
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
        
        var list = collapseSections[sectionKey] || [];
        for (var m = 0; m < list.length; m += 1) {
          if (list[m] !== entry && list[m].isOpen) list[m].close();
        }
        expandBody();
        afterToggle();
      } catch (e) {
        log("Failed to toggle the section: " + e.message);
      }
    };
    return body;
  }
   



  function addAnchorControls(panel) {
    var hint = panel.add("statictext", undefined,
      "Anchor points set the center for scale and rotation without changing the layout position.\n" +
      "With \"Follow alignment\" enabled, each layer chooses its anchor from its alignment;\n" +
      "when disabled, the percentages below apply: -100% is the left/top edge, 0 is the center, and +100% is the right/bottom edge.");
    try { hint.preferredSize = [340, 54]; } catch (eAh0) { }
    addCheckboxTo(panel, "Follow alignment (ignores the percentages below)",
      function () { return cfg.anchorFollowAlign !== false; },
      function (v) {
        cfg.anchorFollowAlign = v;
        log("Anchor: follow alignment " + (v ? "on (uses each layer's alignment)" : "off (use the X/Y percentages below)"));
      });
    function anchorItem(key, label) {
      return {
        k: key, label: label, min: -100, max: 100, step: 1, labelChars: 21,
        enabledWhen: function () { return cfg.anchorFollowAlign === false; }
      };
    }
    addSectionTitle(panel, "Master null");
    addNumberRow(panel, anchorItem("anchorBlockXPct", "Anchor X (%)"));
    addNumberRow(panel, anchorItem("anchorBlockYPct", "Anchor Y (%)"));
    addSectionTitle(panel, "Main lyric layers");
    addNumberRow(panel, anchorItem("anchorMainXPct", "Anchor X (%)"));
    addNumberRow(panel, anchorItem("anchorMainYPct", "Anchor Y (%)"));
    addSectionTitle(panel, "Translation layers");
    addNumberRow(panel, anchorItem("anchorTransXPct", "Anchor X (%)"));
    addNumberRow(panel, anchorItem("anchorTransYPct", "Anchor Y (%)"));
    addSectionTitle(panel, "Harmony layers");
    addNumberRow(panel, anchorItem("anchorHarmonyXPct", "Anchor X (%)"));
    addNumberRow(panel, anchorItem("anchorHarmonyYPct", "Anchor Y (%)"));
  }
   
  function addAlignControls(parent) {
    var alignRow = parent.add("group");
    alignRow.orientation = "row";
    alignRow.alignChildren = ["left", "center"];
    var alLabel = alignRow.add("statictext", undefined, "Alignment");
    try { alLabel.preferredSize = [110, 22]; } catch (eAl) { }
    alignDrop = alignRow.add("dropdownlist", undefined, ["Center", "Left", "Right"]);
    try { alignDrop.preferredSize = [100, 22]; } catch (eAd) { }
    alignDrop.selection = alignDrop.items[cfg.alignMode === "left" ? 1 : (cfg.alignMode === "right" ? 2 : 0)];
    alignDrop.onChange = function () {
      cfg.alignMode = alignDrop.selection.index === 1 ? "left" : (alignDrop.selection.index === 2 ? "right" : "center");
      log("Alignment: " + alignDrop.selection.text + " (takes effect when you click Apply Changes or Generate Lyrics)");
    };
    ctlRegistry.push({
      refresh: function () {
        alignDrop.selection = alignDrop.items[cfg.alignMode === "left" ? 1 : (cfg.alignMode === "right" ? 2 : 0)];
      }
    });
    addNumberRow(parent, {
      k: "alignMarginPx", label: "Left/right margin (px)", min: 0, max: 800, step: 10
    });
    var cbAlignNull = parent.add("checkbox", undefined, "Align to selected null layer's anchor");
    cbAlignNull.value = cfg.alignToNullLayer === true;
    cbAlignNull.onClick = function () {
      cfg.alignToNullLayer = cbAlignNull.value;
      log("Align to selected null layer: " + (cbAlignNull.value ? "on (select a null layer before generating)" : "off"));
    };
    ctlRegistry.push({ refresh: function () { cbAlignNull.value = cfg.alignToNullLayer === true; } });
    var alignHint2 = parent.add("statictext", undefined,
      "Left-aligned by default. The combined main, translation, and harmony block is centered at 35% of the frame height;\n" +
      "Master controls the overall position, and Lyrics controls the lyric block position.");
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
   
  var tabs = win.add("tabbedpanel");
  tabs.alignment = ["fill", "top"];
  tabs.preferredSize.height = 300;
  
  try {
    tabs.onChange = safeHandler("Switch tab", function () {
      try { refreshAllControls(); } catch (e1) { }
      relayoutWindow();
    });
  } catch (eTabs) { }
  var tabLyrics = tabs.add("tab", undefined, "Lyrics");
  var tabStyle = tabs.add("tab", undefined, "Style");
  var tabDisplay = tabs.add("tab", undefined, "Display");
  var tabMotion = tabs.add("tab", undefined, "Motion");
  var tabPerf = tabs.add("tab", undefined, "Performance");
  var tabAbout = tabs.add("tab", undefined, "About");   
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
    selectionInfo.text = "Selected " + n + " / " + song.lines.length + " lines";
  }
  function offsetTag(i) {
    var off = ui.lineOffsets && ui.lineOffsets[i];
    if (!off) return "";
    return "  (" + (off > 0 ? "+" : "") + off + "s)";
  }
  function lineItemText(i) {
    var line = song.lines[i];
    var tag = line.role === "harmony" ? " [Harmony]" : "";
    if (line.translation) tag += " [Translation]";
    return fmtTime(line.start) + "  " + line.text + tag + offsetTag(i);
  }
  var suppressSelEvents = false;
  function setItemChecked(i, on) {
    if (!listbox || !listbox.items || i < 0 || i >= listbox.items.length) return;
    try { listbox.items[i].checked = !!on; } catch (eChk) { }
  }
   
  function syncChecksFromUI() {
    if (!listbox || !listbox.items) return;
    for (var i = 0; i < listbox.items.length; i += 1) setItemChecked(i, isLineSelected(i));
  }
   





  function syncHarmonyLeadsFor(changedIdx) {
    if (!song || !song.lines || !song.lines[changedIdx]) return;
    var line = song.lines[changedIdx];
    var lead = line.leadIndex;
    if (line.role === "harmony") {
      if (ui.selectedLines[changedIdx] && lead !== undefined && lead !== null && lead >= 0 &&
        lead !== changedIdx && !ui.selectedLines[lead]) {
        ui.selectedLines[lead] = true;
        setItemChecked(lead, true);
        log("Auto-selected lead line " + (lead + 1) + " for this harmony line (harmony lines require their lead line)");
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
      if (removed > 0) log("Also deselected " + removed + " harmony lines (lead line deselected)");
    }
  }
   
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
    if (added > 0) log("Auto-selected the lead lines for " + added + " harmony lines");
    return added;
  }
   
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
    log("Line " + (idx + 1) + " → " + (on ? "☑ Generate" : "☐ Skip"));
  }
  function selectAllLines() {
    if (!song) { log("Load lyrics first"); return; }
    ui.selectedLines = {};
    var n = Math.min(song.lines.length, 300);
    for (var i = 0; i < n; i += 1) ui.selectedLines[i] = true;
    syncChecksFromUI();
    updateSelectionInfo();
    log("Select all: " + selectedLineCount() + " lines");
  }
  function clearLineSelection() {
    ui.selectedLines = {};
    syncChecksFromUI();
    updateSelectionInfo();
    log("Select None");
  }
  function invertLineSelection() {
    if (!song) { log("Load lyrics first"); return; }
    var n = Math.min(song.lines.length, 300);
    var next = {};
    for (var i = 0; i < n; i += 1) if (!isLineSelected(i)) next[i] = true;
    ui.selectedLines = next;
    enforceHarmonyLeads();
    syncChecksFromUI();
    updateSelectionInfo();
    log("Invert selection: " + selectedLineCount() + " lines");
  }
  function refreshList() {
    if (!listbox) return;
    try {
      var curIdx = selectedLineIndex();   
      listbox.removeAll();
      var count = 0;
      if (ui.lineOffsets) for (var key in ui.lineOffsets) if (ui.lineOffsets.hasOwnProperty(key)) count += 1;
      if (nudgeInfo) nudgeInfo.text = count ? ("Current: " + count + " line(s) nudged") : "Current: no timing nudges";
      if (!song) {
        if (infoText) infoText.text = "No lyrics imported yet";
        if (selectionInfo) selectionInfo.text = "Click a line to toggle generation";
        return;
      }
      if (infoText) {
        infoText.text = "Format " + (song.sourceFormat || "Lyrics") + "   Lines: " + song.lines.length + "   Duration: " + fmtTime(song.duration);
      }
      updateSelectionInfo();
      var listed = Math.min(song.lines.length, 300);
      for (var i = 0; i < listed; i += 1) {
        var item = listbox.add("item", lineItemText(i));
        item.lineIndex = i;
        try { item.checked = isLineSelected(i); } catch (eChk) { }
      }
      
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
      trace("Line list refreshed: " + listed + " lines, selected " + selectedLineCount());
    } catch (eRef) {
      trace("Failed to refresh the line list: " + eRef.message);
      try { alert("Failed to refresh the lyric line list:\n" + eRef.message); } catch (eAlt) { }
    }
  }
  function nudgeLine(delta) {
    if (!song) { log("No lyrics loaded yet"); return; }
    var idx = selectedLineIndex();
    if (idx < 0) { log("Select a line in the list first"); return; }
    if (!ui.lineOffsets) ui.lineOffsets = {};
    if (delta === null) {
      delete ui.lineOffsets[idx];
      log("Line " + (idx + 1) + " timing nudge reset");
    } else {
      var v = round2((ui.lineOffsets[idx] || 0) + delta);
      if (Math.abs(v) < 0.001) delete ui.lineOffsets[idx];
      else ui.lineOffsets[idx] = v;
      log("Line " + (idx + 1) + " timing " + (v >= 0 ? "+" : "") + v + "s");
    }
    refreshList();
  }
   
  function buildLyricsTab(tab) {
    currentUiSection = "lyrics";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var importRow = tab.add("group");
    importRow.alignment = ["fill", "top"];
    btnImport = importRow.add("button", undefined, "Import Lyrics…");
    btnImport.helpTip = "Import TTML / LRC / Enhanced LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE lyrics; line-level formats disable per-character effects automatically.";
    var info = tab.add("panel", undefined, "Lyrics Info");
    info.orientation = "column";
    info.alignChildren = ["fill", "top"];
    info.margins = 8;
    infoText = info.add("statictext", undefined, "No lyrics imported yet");
    infoText.characters = 40;
    selectionInfo = info.add("statictext", undefined, "Click a line to toggle generation");
    selectionInfo.characters = 40;
    var listPanel = tab.add("panel", undefined, "Line List (double-click to jump to time)");
    listPanel.orientation = "column";
    listPanel.alignChildren = ["fill", "top"];
    listPanel.margins = 8;
    listbox = listPanel.add("listbox", undefined, []);
    listbox.preferredSize.height = 130;
    listbox.alignment = ["fill", "fill"];
    
    try { listbox.onChange = safeHandler("Click lyric line", onListSelectionChanged); } catch (eChange) { log("Failed to bind the line click handler: " + eChange.message); }
    var pickRow = tab.add("group");
    pickRow.alignment = ["fill", "top"];
    var bAll = pickRow.add("button", undefined, "Select All");
    var bNone = pickRow.add("button", undefined, "Select None");
    var bInvert = pickRow.add("button", undefined, "Invert");
    bAll.onClick = safeHandler("Select All", selectAllLines);
    bNone.onClick = safeHandler("Select None", clearLineSelection);
    bInvert.onClick = safeHandler("Invert", invertLineSelection);
    var nudge = tab.add("panel", undefined, "Per-Line Timing Nudge");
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
    var bResetLine = row2.add("button", undefined, "Reset Line");
    var bResetAll = row2.add("button", undefined, "Clear All");
    nudgeInfo = nudge.add("statictext", undefined, "Current: no timing nudges");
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
      log("Jump to " + fmtTime(comp.time) + ": " + song.lines[sel].text);
    };
    
    var timePanel = addCollapsible(tab, "Timing Settings", true);
    var timeHint = timePanel.add("statictext", undefined,
      "The global offset applies to every line; per-line nudges only change the displayed and generated time of selected lines.");
    try { timeHint.preferredSize = [330, 20]; } catch (eTimeHint) { }
    addNumberRow(timePanel, {
      k: "timeOffsetSec", label: "Global offset (s)", min: -3, max: 3, step: 0.01, labelChars: 21
    });
    addCheckboxTo(timePanel, "Add a comp marker at each line start",
      function () { return cfg.markersEnabled === true; },
      function (v) { cfg.markersEnabled = v; });
    var markHint = timePanel.add("statictext", undefined,
      "When enabled, comp markers show each line's first-character start time,\nso you can check the overall wipe / float timing against the audio waveform.");
    try { markHint.preferredSize = [330, 36]; } catch (eMarkHint) { }
  }
   
   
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
   
   
  function shortName(s) {
    s = "" + (s || "");
    return s.length > 20 ? (s.substring(0, 18) + "…") : s;
  }
  function refreshFontTemplateInfo() {
    if (!fontTemplateInfo) return;
    var comp = activeComp();
    if (!comp) { fontTemplateInfo.text = "Template fonts: no composition open"; return; }
    var roles = [["main", "Main lyrics"], ["trans", "Translation"], ["harmony", "Harmony"], ["ruby", "Ruby"]];
    var lines = [];
    for (var i = 0; i < roles.length; i += 1) {
      var layer = findTemplateLayer(comp, roles[i][0]);
      lines.push(roles[i][1] + ": " + (layer ? shortName(templateFontOf(layer) || "Default font") : "No template"));
    }
    fontTemplateInfo.text = lines.join("\n");
  }
   
  function makeFontTemplates() {
    var comp = activeComp();
    if (!comp) { alert("Open or select a composition first"); return; }
    var specs = [
      { role: "main", name: "AMLL Font Template · Main", text: "Main sample 123", size: ui.fontSize, color: ui.dimColor || [1, 1, 1] },
      { role: "trans", name: "AMLL Font Template · Translation", text: "Translation sample 123", size: Math.max(12, ui.fontSize * 0.42), color: cfg.translationColor || [1, 1, 1] },
      { role: "harmony", name: "AMLL Font Template · Harmony", text: "Harmony sample 123", size: Math.max(12, ui.fontSize * (cfg.harmonyScale || 1)), color: cfg.harmonyColor || [1, 1, 1] },
      { role: "ruby", name: "AMLL Font Template · Ruby", text: "Ruby sample 123", size: Math.max(12, ui.fontSize * (cfg.rubyScale || 0.5)), color: cfg.rubyColor || [1, 1, 1] }
    ];
    try { app.beginUndoGroup("AMLL Font Templates"); } catch (eUg) { }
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
      log("Font template layers created/shown: Main / Translation / Harmony / Ruby (set the fonts in the AE Character panel, then generate)");
    } catch (eMk) {
      log("Failed to create font template layers: " + eMk.message);
      alert("Failed to create font template layers:\n" + eMk.message);
    }
    try { app.endUndoGroup(); } catch (eEnd) { }
    refreshFontTemplateInfo();
  }
   
  function showFontTemplates() {
    var comp = activeComp();
    if (!comp) { alert("Open or select a composition first"); return; }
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
    if (layers.length === 0) { alert("No font template layers yet. Click \"① Create / Refresh Font Template Layers\" first."); return; }
    for (var j = 0; j < layers.length; j += 1) {
      try { layers[j].enabled = !anyOn; layers[j].shy = anyOn; } catch (eSh) { }
    }
    log((anyOn ? "Hidden" : "Shown") + " font template layers (" + layers.length + ")");
    refreshFontTemplateInfo();
  }
  function buildStyleTab(tab) {
    currentUiSection = "style";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var fontPanel = addCollapsible(tab, "Fonts (template layers)", true);
    var fontHint = fontPanel.add("statictext", undefined,
      "Fonts come from the template layers: create the templates, set the fonts in AE,\nthen generate the lyrics.");
    try { fontHint.preferredSize = [330, 36]; } catch (eFh) { }
    btnMakeFontTemplates = fontPanel.add("button", undefined, "① Create / Refresh Font Template Layers");
    try { btnMakeFontTemplates.preferredSize = [330, 22]; } catch (eBm) { }
    btnMakeFontTemplates.helpTip = "Creates four text layers in the composition (Main, Translation, Harmony, Ruby). Set their fonts in the AE Character panel, then generate the lyrics.";
    btnMakeFontTemplates.onClick = safeHandler("Create Font Template Layers", makeFontTemplates);
    btnShowFontTemplates = fontPanel.add("button", undefined, "② Show Font Template Layers (Edit Fonts)");
    try { btnShowFontTemplates.preferredSize = [330, 22]; } catch (eBs) { }
    btnShowFontTemplates.helpTip = "Show or hide the font template layers. After changing fonts, regenerate the lyrics; the template layers hide automatically.";
    btnShowFontTemplates.onClick = safeHandler("Show Font Template Layers", showFontTemplates);
    fontTemplateInfo = fontPanel.add("statictext", undefined, "Template fonts: not detected");
    try { fontTemplateInfo.preferredSize = [330, 72]; } catch (eFti) { }
    var fsRow = fontPanel.add("group");
    try { fsRow.preferredSize.width = 300; } catch (eW) { }
    fsRow.orientation = "row";
    fsRow.alignChildren = ["left", "center"];
    var fsLabel = fsRow.add("statictext", undefined, "Font size");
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
    var layoutPanel = addGroup(tab, "Typography / Alignment", [
      { kind: "title", text: "Typography" },
      { k: "lineGapEm", label: "Line spacing (em)", min: 0, max: 1.2, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999 },
      { k: "fontLineHeight", label: "Line height multiplier", min: 1, max: 2, step: 0.01, labelChars: 21 },
      
      { k: "trackingMainEm", label: "Main tracking (em)", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { k: "trackingTransEm", label: "Translation tracking (em)", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { k: "trackingHarmonyEm", label: "Harmony tracking (em)", min: -0.3, max: 0.6, step: 0.01, labelChars: 21 },
      { kind: "title", text: "Position & Alignment" }
    ]);
    addAlignControls(layoutPanel);
    
    var anchorPanel = addGroup(tab, "Anchor Point", []);
    addAnchorControls(anchorPanel);
    
    var wrapPanel = addCollapsible(tab, "Auto-Wrap", true);
    var autoWrapOn = function () { return cfg.autoWrapEnabled !== false; };
    addCheckboxTo(wrapPanel, "Enable auto-wrap",
      autoWrapOn,
      function (v) { cfg.autoWrapEnabled = v; });
    addNumberRow(wrapPanel, {
      k: "wrapWidthPct", label: "Available width (%)", min: 50, max: 100, step: 1, labelChars: 21,
      enabledWhen: autoWrapOn
    });
    addNumberRow(wrapPanel, {
      k: "wrapMaxLines", label: "Maximum lines", min: 1, max: 8, step: 1, labelChars: 21,
      enabledWhen: autoWrapOn
    });
    addNumberRow(wrapPanel, {
      k: "wrapLineGapEm", label: "Wrap spacing (em)", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: autoWrapOn
    });
    var wrapHint = wrapPanel.add("statictext", undefined,
      "Available width = comp width × percentage − side margins;\n" +
      "when text overflows, wrapping prefers spaces in the lyrics and tries to keep lines balanced (main lyrics only; harmony and translation do not wrap yet).");
    try { wrapHint.preferredSize = [330, 54]; } catch (eWh) { }
    addGroup(tab, "Color", [
      { kind: "title", text: "Lyric color" },
      { k: "ui.brightColor", label: "Bright text color", kind: "color", ui: true },
      { k: "ui.dimColor", label: "Dim text color", kind: "color", ui: true },
      { k: "translationColor", label: "Translation color", kind: "color" },
      { k: "harmonyColor", label: "Harmony color", kind: "color" },
      { kind: "title", text: "Brightness" },
      { k: "karaokeDimAlpha", label: "Unsung text brightness", min: 0.05, max: 0.8, step: 0.01 },
      { k: "karaokeBrightAlpha", label: "Sung text brightness", min: 0.2, max: 1, step: 0.01 }
    ]);
    buildExtraTab(tab);
  }
   
  function buildMotionTab(tab, displayTab) {
    currentUiSection = "motion";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    addGroup(tab, "Line-Level Springs", [
      { k: "posSpring.damping", label: "Position damping", min: 2, max: 40, step: 0.5, labelChars: 21 },
      { k: "posSpring.stiffness", label: "Position stiffness", min: 20, max: 300, step: 5, labelChars: 21 },
      { k: "posSpring.mass", label: "Position mass", min: 0.2, max: 4, step: 0.1, labelChars: 21 },
      { k: "scaleSpring.damping", label: "Scale damping", min: 4, max: 60, step: 1, labelChars: 21 },
      { k: "scaleSpring.stiffness", label: "Scale stiffness", min: 20, max: 300, step: 5, labelChars: 21 }
    ]);
    
    
    
    currentUiSection = "motion";
    var adjPanel = addGroup(tab, "Adjacent Lines (During Playback)", [
      { kind: "title", text: "Position & Rotation" },
      { k: "prevLineXEm", label: "X per line above (em)", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "prevLineYEm", label: "Y per line above (em)", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "prevLineRotDeg", label: "Rotation per line above (°)", min: -15, max: 15, step: 0.1, labelChars: 21 },
      { k: "nextLineXEm", label: "X per line below (em)", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "nextLineYEm", label: "Y per line below (em)", min: -4, max: 4, step: 0.1, labelChars: 21 },
      { k: "nextLineRotDeg", label: "Rotation per line below (°)", min: -15, max: 15, step: 0.1, labelChars: 21 },
      { kind: "title", text: "Influence Range" },
      { k: "adjacentMaxStepsUp", label: "Max lines above", min: 1, max: 8, step: 1, labelChars: 21 },
      { k: "adjacentMaxStepsDown", label: "Max lines below", min: 1, max: 8, step: 1, labelChars: 21 },
      { k: "adjacentRampSec", label: "Transition time (s)", min: 0, max: 2, step: 0.05, labelChars: 21 }
    ]);
    var adjHint = adjPanel.add("statictext", undefined,
      "Starting from the current sung line, each line further away adds one step of offset and rotation;\n" +
      "lines beyond the max above/below limits stop stepping; set the rotation center on the Style tab under Typography / Alignment.");
    try { adjHint.preferredSize = [330, 36]; } catch (eAdj) { }
    addGroup(tab, "Cascade Delay", [
      { k: "cascadeBaseDelay", label: "Base delay (s)", min: 0, max: 0.3, step: 0.005, labelChars: 21 },
      { k: "cascadeDecay", label: "Decay factor", min: 1, max: 2, step: 0.01, labelChars: 21 },
      { k: "cascadeMaxDelay", label: "Max delay (s)", min: 0, max: 1, step: 0.01, labelChars: 21 }
    ]);
    var mainAnimPanel = addCollapsible(tab, "Main Lyrics Enter / Exit", true);
    var mainAnimHint = mainAnimPanel.add("statictext", undefined,
      "Applies to the main lyric block. Off when distance is 0 and opacity is 1; changing a value enables it.");
    try { mainAnimHint.preferredSize = [330, 20]; } catch (eMh) { }
    addSectionTitle(mainAnimPanel, "Enter");
    addNumberRow(mainAnimPanel, { k: "enterAngle", label: "Angle (°)", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterDistanceEm", label: "Offset (em)", min: 0, max: 6, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterDurationSec", label: "Duration (s)", min: 0.05, max: 2, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterOpacity", label: "Opacity", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "enterCurve", label: "Curvature", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addSectionTitle(mainAnimPanel, "Exit");
    addNumberRow(mainAnimPanel, { k: "exitAngle", label: "Angle (°)", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitDistanceEm", label: "Offset (em)", min: 0, max: 6, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitDurationSec", label: "Duration (s)", min: 0.05, max: 2, step: 0.05, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitOpacity", label: "Opacity", min: 0, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(mainAnimPanel, { k: "exitCurve", label: "Curvature", min: 0, max: 1, step: 0.01, labelChars: 21 });
    var transAnimPanel = addCollapsible(tab, "Translation Enter / Exit", true);
    var transHint = transAnimPanel.add("statictext", undefined,
      "Offset relative to the parent block. Delay is the time after the main lyrics.");
    try { transHint.preferredSize = [330, 20]; } catch (eTh) { }
    addEnterExitRows(transAnimPanel, "trans");
    var harmAnimPanel = addCollapsible(tab, "Harmony Enter / Exit", true);
    var harmHint = harmAnimPanel.add("statictext", undefined,
      "Offset relative to the parent block; follows the line's lead block.");
    try { harmHint.preferredSize = [330, 20]; } catch (eHh) { }
    addEnterExitRows(harmAnimPanel, "harmony");
    var pushPanel = addCollapsible(tab, "Adjacent-Line Push", true);
    var pushHint = pushPanel.add("statictext", undefined,
      "Per-line trajectory: enter offset → rest position → exit offset, with optional curvature.\nOff when distance is 0.");
    try { pushHint.preferredSize = [330, 36]; } catch (ePh) { }
    addNumberRow(pushPanel, { k: "pushEnterAngle", label: "Enter direction (°)", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushExitAngle", label: "Exit direction (°)", min: 0, max: 360, step: 15, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushDistanceEm", label: "Offset (em)", min: 0, max: 8, step: 0.1, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushDurationSec", label: "Segment duration (s)", min: 0.05, max: 3, step: 0.05, labelChars: 21 });
    addNumberRow(pushPanel, { k: "pushCurve", label: "Curvature", min: 0, max: 1, step: 0.01, labelChars: 21 });
    var pathPanel = addCollapsible(tab, "Global Block Path", true);
    var pathHint = pathPanel.add("statictext", undefined,
      "Drifts the whole lyric block; adds to each line's trajectory.\nOff when both X and Y are 0.");
    try { pathHint.preferredSize = [330, 36]; } catch (ePah) { }
    addChoiceRow(pathPanel, "globalPathMode", "Path", ["line", "arc"], ["Straight", "Arc"]);
    addNumberRow(pathPanel, { k: "globalPathXEm", label: "Total X offset (em)", min: -12, max: 12, step: 0.1, labelChars: 21 });
    addNumberRow(pathPanel, { k: "globalPathYEm", label: "Total Y offset (em)", min: -12, max: 12, step: 0.1, labelChars: 21 });
    addNumberRow(pathPanel, { k: "globalPathDurationSec", label: "Completion time (s)", min: 0, max: 300, step: 0.5, labelChars: 21 });
    var easePanel = addCollapsible(tab, "Global Lyric Easing", true);
    addCheckboxTo(easePanel, "Enable easing keyframes", function () { return cfg.easeLineKeys !== false; },
      function (v) { cfg.easeLineKeys = v; log("Easing keyframes: " + (v ? "on" : "off")); });
    addNumberRow(easePanel, { k: "easeIn", label: "Ease in", min: 0, max: 100, step: 1, labelChars: 21 });
    addNumberRow(easePanel, { k: "easeOut", label: "Ease out", min: 0, max: 100, step: 1, labelChars: 21 });
    addNumberRow(easePanel, { k: "easeAmount", label: "Ease amount", min: 0, max: 100, step: 1, labelChars: 21 });
    var emphPanel = addCollapsible(tab, "Per-Character Emphasis & Float", true);
    addSectionTitle(emphPanel, "Per-Character Emphasis");
    var emphasisOn = function () { return cfg.emphasisEnabled !== false; };
    addCheckboxTo(emphPanel, "Enable per-character emphasis", emphasisOn,
      function (v) { cfg.emphasisEnabled = v; });
    addNumberRow(emphPanel, {
      k: "emphasisMinDurationMs", label: "Trigger duration (ms)", min: 600, max: 2500, step: 50, labelChars: 21,
      enabledWhen: emphasisOn
    });
    addNumberRow(emphPanel, {
      k: "emphasisScaleGain", label: "Scale gain", min: 0, max: 0.08, step: 0.001, labelChars: 21,
      enabledWhen: emphasisOn
    });
    addCheckboxTo(emphPanel, "Bake sustained-note emphasis", emphasisOn,
      function () { return ui.emphasisInAE !== false; }, function (v) { ui.emphasisInAE = v; });
    addSectionTitle(emphPanel, "Per-Character Float");
    var floatOn = function () { return cfg.floatEnabled !== false; };
    addCheckboxTo(emphPanel, "Enable per-character float", floatOn,
      function (v) { cfg.floatEnabled = v; });
    addNumberRow(emphPanel, {
      k: "floatRiseEm", label: "Rise (em)", min: 0, max: 0.3, step: 0.005, labelChars: 21,
      enabledWhen: floatOn
    });
    addNumberRow(emphPanel, {
      k: "floatLeadMs", label: "Lead time (ms)", min: 0, max: 400, step: 10, labelChars: 21,
      enabledWhen: floatOn
    });
    addNumberRow(emphPanel, {
      k: "ui.maxFloatAnimators", ui: true, label: "Max characters per line", min: 0, max: 80, step: 4, labelChars: 21,
      enabledWhen: floatOn
    });
    
    var glowPanel = addCollapsible(tab, "Long-Note Glow", true);
    var glowAnyOn = function () { return cfg.glowEnabled !== false || cfg.glowHarmonyEnabled !== false; };
    addCheckboxTo(glowPanel, "Main lyric glow",
      function () { return cfg.glowEnabled !== false; },
      function (v) { cfg.glowEnabled = v; }, glowAnyOn);
    addCheckboxTo(glowPanel, "Harmony glow",
      function () { return cfg.glowHarmonyEnabled !== false; },
      function (v) { cfg.glowHarmonyEnabled = v; }, glowAnyOn);
    addNumberRow(glowPanel, {
      k: "glowMinDurationMs", label: "Long-note threshold (ms)", min: 400, max: 4000, step: 50, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowRadiusPx", label: "Glow radius (px)", min: 0, max: 60, step: 1, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowIntensity", label: "Glow intensity", min: 0, max: 4, step: 0.05, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowThreshold", label: "Glow threshold", min: 0, max: 1, step: 0.02, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowOpacity", label: "Peak opacity", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowFadeSec", label: "Fade time (s)", min: 0.02, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    addNumberRow(glowPanel, {
      k: "glowMaxPerLine", label: "Max characters per line", min: 1, max: 24, step: 1, labelChars: 21,
      enabledWhen: glowAnyOn
    });
    var glowHint = glowPanel.add("statictext", undefined,
      "Each glow layer is copied from the line's bright text layer and gets a mask plus a Glow effect;\nit moves with the whole line block. When both glow switches are off, these settings are dimmed.");
    try { glowHint.preferredSize = [330, 36]; } catch (eGlow) { }
    
    var wipePanel = addCollapsible(tab, "Wipe / Karaoke", true);
    var wipeOn = function () { return cfg.karaokeEnabled !== false; };
    addCheckboxTo(wipePanel, "Enable karaoke wipe", wipeOn,
      function (v) { cfg.karaokeEnabled = v; });
    addChoiceRow(wipePanel, "wipeMode", "Wipe mode", ["sweep", "step"], ["Continuous wipe", "Per-character block"], wipeOn);
    addNumberRow(wipePanel, {
      k: "karaokeFeatherEm", label: "Feather (em)", min: 0, max: 1.5, step: 0.05, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "karaokeLeadSec", label: "Lead time (s)", min: -0.5, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseIn", label: "Ease in", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseOut", label: "Ease out", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addNumberRow(wipePanel, {
      k: "wipeEaseAmount", label: "Ease amount", min: 0, max: 100, step: 1, labelChars: 21,
      enabledWhen: wipeOn
    });
    addCheckboxTo(wipePanel, "Extend edge lines to the full span", function () { return cfg.extendEdges !== false; },
      function (v) { cfg.extendEdges = v; });
    var wipeModeHint = wipePanel.add("statictext", undefined,
      "Continuous wipe advances along each lyric span's in/out times;\n" +
      "Per-character block fills each character as a block about 20 ms after it starts;\n" +
      "an ease-in / ease-out / ease amount of 0 means linear. Settings are dimmed when karaoke wipe is off.");
    try { wipeModeHint.preferredSize = [330, 54]; } catch (eWmHint) { }
     
    currentUiSection = "display";
    var scalePanel = addCollapsible(displayTab, "Scale / Opacity", true);
    var scaleOn = function () { return cfg.enableScale !== false; };
    addCheckboxTo(scalePanel, "Enable line-level scaling", scaleOn,
      function (v) { cfg.enableScale = v; });
    addSectionTitle(scalePanel, "Scale");
    addNumberRow(scalePanel, {
      k: "scaleSinging", label: "Singing (%)", min: 100, max: 115, step: 0.5, labelChars: 21,
      enabledWhen: scaleOn
    });
    addNumberRow(scalePanel, {
      k: "scalePresented", label: "Presented (%)", min: 100, max: 110, step: 0.5, labelChars: 21,
      enabledWhen: scaleOn
    });
    addNumberRow(scalePanel, {
      k: "scaleBackground", label: "Background harmony (%)", min: 40, max: 100, step: 1, labelChars: 21,
      enabledWhen: scaleOn
    });
    addSectionTitle(scalePanel, "Opacity");
    addNumberRow(scalePanel, { k: "opacityPresented", label: "Presented", min: 0.2, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(scalePanel, { k: "opacityPast", label: "Sung", min: 0.1, max: 1, step: 0.01, labelChars: 21 });
    addNumberRow(scalePanel, { k: "opacityFuture", label: "Not yet sung", min: 0.05, max: 1, step: 0.01, labelChars: 21 });
    var blurPanel = addCollapsible(displayTab, "Depth Blur", true);
    var blurOn = function () { return cfg.enableBlur !== false; };
    addCheckboxTo(blurPanel, "Enable depth blur", blurOn,
      function (v) { cfg.enableBlur = v; });
    addNumberRow(blurPanel, {
      k: "blurPerIndex", label: "Blur step per line (px)", min: 0, max: 1.2, step: 0.01, labelChars: 21,
      enabledWhen: blurOn
    });
    addNumberRow(blurPanel, {
      k: "blurMax", label: "Max blur (px)", min: 0, max: 12, step: 0.1, labelChars: 21,
      enabledWhen: blurOn
    });
    var viewPanel = addCollapsible(displayTab, "Visibility Range", true);
    addNumberRow(viewPanel, { k: "visibleBefore", label: "Lines kept above", min: 0, max: 10, step: 1, labelChars: 21 });
    addNumberRow(viewPanel, { k: "visibleAfter", label: "Lines kept below", min: 0, max: 10, step: 1, labelChars: 21 });
    addNumberRow(viewPanel, { k: "farOpacity", label: "Opacity outside range", min: 0, max: 1, step: 0.01 });
  }
   
   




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
    return addOptionRow(parent, labelText, ["Center", "Left", "Right"],
      function () { return cfg[cfgKey] === "left" ? 1 : (cfg[cfgKey] === "right" ? 2 : 0); },
      function (idx) { cfg[cfgKey] = ["center", "left", "right"][idx] || "center"; },
      enabledWhen);
  }
   
  function addChoiceRow(parent, cfgKey, labelText, values, labels, enabledWhen) {
    return addOptionRow(parent, labelText, labels,
      function () {
        for (var i = 0; i < values.length; i += 1) if (cfg[cfgKey] === values[i]) return i;
        return 0;
      },
      function (idx) { cfg[cfgKey] = values[idx] || values[0]; },
      enabledWhen);
  }
   




  function addEnterExitRows(parent, keyPrefix) {
    addSectionTitle(parent, "Enter");
    addNumberRow(parent, {
      k: keyPrefix + "EnterAngle", label: "Angle (°)",
      min: 0, max: 360, step: 15, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDistanceEm", label: "Offset (em)", min: 0, max: 6, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDurationSec", label: "Duration (s)", min: 0.05, max: 2, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterOpacity", label: "Opacity", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterDelaySec", label: "Delay (s)", min: 0, max: 3, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "EnterCurve", label: "Curvature", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addSectionTitle(parent, "Exit");
    addNumberRow(parent, {
      k: keyPrefix + "ExitAngle", label: "Angle (°)",
      min: 0, max: 360, step: 15, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDistanceEm", label: "Offset (em)", min: 0, max: 6, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDurationSec", label: "Duration (s)", min: 0.05, max: 2, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitOpacity", label: "Opacity", min: 0, max: 1, step: 0.01, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitDelaySec", label: "Delay (s)", min: 0, max: 3, step: 0.05, labelChars: 21
    });
    addNumberRow(parent, {
      k: keyPrefix + "ExitCurve", label: "Curvature", min: 0, max: 1, step: 0.01, labelChars: 21
    });
  }
  function buildExtraTab(tab) {
    currentUiSection = "style";
    
    var duetGroup = addCollapsible(tab, "Duet Lyrics", true);
    var duetOn = function () { return cfg.duetEnabled !== false; };
    addCheckboxTo(duetGroup, "Enable duet detection", duetOn,
      function (v) { cfg.duetEnabled = v; });
    addChoiceRow(duetGroup, "duetAlignMode", "Duet alignment", ["right", "left", "center"], ["Right", "Left", "Center"], duetOn);
    addNumberRow(duetGroup, {
      k: "duetIndentEm", label: "Extra indent (em)", min: -4, max: 4, step: 0.1, labelChars: 21,
      enabledWhen: duetOn
    });
    addCheckboxTo(duetGroup, "Follow duet alignment for translation and harmony",
      function () { return cfg.duetFollowSubLines !== false; },
      function (v) { cfg.duetFollowSubLines = v; }, duetOn);
    var duetHint = duetGroup.add("statictext", undefined,
      "Duet lines are detected from TTML ttm:agent (v1/v2, person/group/other).\nWhen detection is off, the other settings in this group are dimmed.");
    try { duetHint.preferredSize = [330, 36]; } catch (eDuh) { }
    
    var rubyGroup = addCollapsible(tab, "Ruby / Phonetic Guides", true);
    var rubyOn = function () { return cfg.rubyEnabled !== false; };
    addCheckboxTo(rubyGroup, "Enable ruby", rubyOn,
      function (v) { cfg.rubyEnabled = v; });
    addNumberRow(rubyGroup, {
      k: "rubyScale", label: "Font size scale", min: 0.2, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: rubyOn
    });
    addNumberRow(rubyGroup, {
      k: "rubyGapEm", label: "Gap above (em)", min: 0, max: 0.4, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: rubyOn
    });
    addNumberRow(rubyGroup, {
      k: "rubyOpacity", label: "Opacity", min: 0.2, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: rubyOn
    });
    addColorRow(rubyGroup, { k: "rubyColor", label: "Color", enabledWhen: rubyOn });
    
    var transGroup = addCollapsible(tab, "Translation Lyrics", true);
    var transOn = function () { return cfg.translationEnabled !== false; };
    addCheckboxTo(transGroup, "Enable translation lyrics", transOn,
      function (v) { cfg.translationEnabled = v; });
    addSectionTitle(transGroup, "Appearance");
    addNumberRow(transGroup, {
      k: "translationScale", label: "Font size scale", min: 0.25, max: 0.8, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationLineHeight", label: "Line height multiplier", min: 1, max: 2, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationOpacity", label: "Opacity", min: 0.2, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    addNumberRow(transGroup, {
      k: "translationGapEm", label: "Gap to main line (em)", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: transOn
    });
    addSectionTitle(transGroup, "Alignment");
    addAlignOptionRow(transGroup, "transAlignMode", "Relative to main lyrics", transOn);
    addNumberRow(transGroup, {
      k: "transAlignOffsetEm", label: "Horizontal offset (em)", min: -5, max: 5, step: 0.01, labelChars: 21,
      enabledWhen: transOn
    });
    
    var harmGroup = addCollapsible(tab, "Harmony / Backing Vocals", true);
    var harmOn = function () { return cfg.harmonyEnabled !== false; };
    addCheckboxTo(harmGroup, "Enable harmony lyrics", harmOn,
      function (v) { cfg.harmonyEnabled = v; });
    addSectionTitle(harmGroup, "Appearance");
    addNumberRow(harmGroup, {
      k: "harmonyScale", label: "Font size scale", min: 0.3, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyOpacity", label: "Opacity", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyIndentEm", label: "Indent (em)", min: 0, max: 2, step: 0.05, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: harmOn
    });
    addNumberRow(harmGroup, {
      k: "harmonyGroupGapEm", label: "Group spacing (em)", min: 0, max: 1, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: harmOn
    });
    addSectionTitle(harmGroup, "Alignment");
    addAlignOptionRow(harmGroup, "harmonyAlignMode", "Relative to main lyrics", harmOn);
    addNumberRow(harmGroup, {
      k: "harmonyAlignOffsetEm", label: "Horizontal offset (em)", min: -5, max: 5, step: 0.01, labelChars: 21,
      enabledWhen: harmOn
    });
    addSectionTitle(harmGroup, "Position");
    addOptionRow(harmGroup, "When harmony starts first", ["Show above", "Always below"],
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
    addCheckboxTo(harmGroup, "Collapse unfocused harmony during playback",
      function () { return cfg.harmonyCollapseWhenPlaying !== false; },
      function (v) { cfg.harmonyCollapseWhenPlaying = v; }, harmOn);
    var harmPosHint = harmGroup.add("statictext", undefined,
      "Placement: when harmony starts before its lead line, choose whether to show it above or always below.\n" +
      "Collapse: during playback, unfocused harmony lines fold into their lead line and fade out (AMLL behavior).\nWhen harmony is disabled, this group's settings are dimmed.");
    try { harmPosHint.preferredSize = [330, 54]; } catch (eHph) { }
    var interludeGroup = addCollapsible(tab, "Interlude Dots", true);
    var ilOn = function () { return cfg.interludeEnabled !== false; };
    addCheckboxTo(interludeGroup, "Enable interlude dots", ilOn,
      function (v) { cfg.interludeEnabled = v; });
    addSectionTitle(interludeGroup, "Display Conditions");
    addNumberRow(interludeGroup, {
      k: "interludeMinGapSec", label: "Minimum interlude (s)", min: 1, max: 30, step: 0.5, labelChars: 21,
      enabledWhen: ilOn
    });
    addSectionTitle(interludeGroup, "Style");
    addNumberRow(interludeGroup, {
      k: "interludeDotSizeEm", label: "Dot diameter (em)", min: 0.1, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: ilOn
    });
    addNumberRow(interludeGroup, {
      k: "interludeDotGapEm", label: "Dot spacing (em)", min: 0, max: 0.6, step: 0.01, labelChars: 21, inputMin: -9999, inputMax: 9999,
      enabledWhen: ilOn
    });
    addColorRow(interludeGroup, { k: "interludeDotColor", label: "Dot color", enabledWhen: ilOn });
    addNumberRow(interludeGroup, {
      k: "interludeDotOpacity", label: "Opacity", min: 0, max: 1, step: 0.01, labelChars: 21,
      enabledWhen: ilOn
    });
    addSectionTitle(interludeGroup, "Position");
    var interludeFollowOn = function () { return ilOn() && cfg.duetEnabled !== false; };
    addCheckboxTo(interludeGroup, "Right-align when the next line is a duet",
      function () { return cfg.interludeFollowDuet !== false; },
      function (v) { cfg.interludeFollowDuet = v; }, interludeFollowOn);
    var interludeHint = interludeGroup.add("statictext", undefined,
      "Dots appear when an interlude reaches the minimum interlude duration;\nwhen the next line is a duet (and duet detection is on), this aligns the dots to the right.");
    try { interludeHint.preferredSize = [330, 36]; } catch (eIlh) { }
  }
   
  function buildPerformanceTab(tab) {
    currentUiSection = "perf";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var bakePanel = addGroup(tab, "Baking & Caching", [
      { k: "bakeSampleHz", label: "Sample rate (Hz)", min: 6, max: 30, step: 1, labelChars: 21 }
    ]);
    addCheckboxTo(bakePanel, "Trim layer in/out points",
      function () { return cfg.trimLayerRange !== false; }, function (v) { cfg.trimLayerRange = v; });
    addCheckboxTo(bakePanel, "Measure per-character widths",
      function () { return ui.measureCharWidths !== false; }, function (v) { ui.measureCharWidths = v; });
    addCheckboxTo(bakePanel, "Incremental update for Apply Changes",
      function () { return ui.incrementalApply !== false; }, function (v) { ui.incrementalApply = v; });
    var incHint = bakePanel.add("statictext", undefined,
      "Incremental recalculation: when only position, rotation, or rotation center changed, only position is rewritten;\n" +
      "when only one line's timing changed, only that line and its neighbors are recalculated; other changes trigger a full recalculation.");
    try { incHint.preferredSize = [340, 36]; } catch (eInc) { }
    
    var expPanel = addGroup(tab, "Experimental Features", []);
    addSectionTitle(expPanel, "Per-Character Animation");
    addOptionRow(expPanel, "Per-character animation mode", ["Standard", "Merged animators", "Expression float"],
      function () {
        if (ui.exprFloat === true) return 2;
        if (ui.animatorMerge === true) return 1;
        return 0;
      },
      function (idx) {
        
        ui.animatorMerge = idx === 1;
        ui.exprFloat = idx === 2;
      });
    var animModeHint = expPanel.add("statictext", undefined,
      "Standard: creates a separate animator per character (default).\n" +
      "Merged animators: each animator covers multiple characters, reducing the animator count; emphasis sampling is reduced too (wipe keyframes are unaffected).\n" +
      "Expression float: replaces per-character keyframes with an expression selector.");
    try { animModeHint.preferredSize = [340, 54]; } catch (eAnimMode) { }
    addSectionTitle(expPanel, "Writes & Layer Creation");
    addCheckboxTo(expPanel, "Slim writes",
      function () { return ui.slimWrites === true; }, function (v) { ui.slimWrites = v; });
    var slimHint = expPanel.add("statictext", undefined,
      "Writes fewer AE properties without changing the visual result.");
    try { slimHint.preferredSize = [340, 20]; } catch (eSlim) { }
    addCheckboxTo(expPanel, "Character width cache",
      function () { return ui.charWidthCache === true; }, function (v) { ui.charWidthCache = v; });
    var cacheHint = expPanel.add("statictext", undefined,
      "Caches per-character widths by font, size, tracking, and text;\nskips measurement when regenerating the same content.");
    try { cacheHint.preferredSize = [340, 36]; } catch (eCacheHint) { }
    addCheckboxTo(expPanel, "Faster layer creation",
      function () { return ui.fastCreate === true; }, function (v) { ui.fastCreate = v; });
    var createHint = expPanel.add("statictext", undefined,
      "Writes styles in one pass while creating layers and skips duplicate writes;\nthe generated result matches the regular mode.");
    try { createHint.preferredSize = [340, 36]; } catch (eCreateHint) { }
    var logPanel = addGroup(tab, "Logging", []);
    addCheckboxTo(logPanel, "Enable logging",
      function () { return ui.logEnabled === true; },
      function (v) {
        ui.logEnabled = v;
        if (!v) {
          if (logBox) logBox.text = "(Logging is off)";
        } else {
          log("Logging enabled");
        }
      });
    var logPathLabel = logPanel.add("statictext", undefined, "Log file");
    try { logPathLabel.preferredSize = [340, 20]; } catch (eLpl) { }
    var logPathText2 = logPanel.add("edittext", undefined, logPathText());
    try { logPathText2.preferredSize = [340, 22]; } catch (eLph) { }
    logPathText2.editable = false;
    logBox = logPanel.add("edittext", undefined, "", { multiline: true });
    try { logBox.preferredSize = [340, 120]; } catch (eLb) { }
    logBox.alignment = ["fill", "top"];
    logBox.editable = false;
    btnExportLog = logPanel.add("button", undefined, "Export Log…");
    try { btnExportLog.preferredSize = [130, 22]; } catch (eEl) { }
    btnExportLog.onClick = safeHandler("Export Log", exportLog);
    btnExportLog.helpTip = "Save the current log as a text file.";
    var envPanel = addGroup(tab, "Environment & Cleanup", []);
    btnDiag = envPanel.add("button", undefined, "Run Diagnostics");
    try { btnDiag.preferredSize = [150, 22]; } catch (eDg) { }
    btnDiag.onClick = safeHandler("Run Diagnostics", runDiagnostics);
    btnDiag.helpTip = "Checks AE capabilities including text layers, text animators, blur, wipe masks, and fonts, and lists the data folders.";
    var btnClean = envPanel.add("button", undefined, "Clear Cache & Logs");
    try { btnClean.preferredSize = [180, 22]; } catch (eCl) { }
    btnClean.onClick = safeHandler("Clear Cache & Logs", cleanCacheAndLogs);
    btnClean.helpTip = "Deletes amll-cache/ and amll-logs/ while keeping presets and plugin files; both are recreated automatically when needed.";
    var cleanHint = envPanel.add("statictext", undefined,
      "Cleared: amll-cache/, amll-logs/, and legacy fonts.json.\nPresets and plugin files are kept.");
    try { cleanHint.preferredSize = [340, 36]; } catch (eCh) { }
    if (!loggingOn() && logBox) logBox.text = "(Logging is off: Performance → Logging)";
  }
   
  function buildAboutTab(tab) {
    currentUiSection = "about";
    tab.orientation = "column";
    tab.alignChildren = ["fill", "top"];
    tab.spacing = 4;
    tab.margins = 8;
    var title = tab.add("statictext", undefined, "AMLL Lyrics · After Effects Panel");
    try { title.preferredSize = [380, 24]; } catch (eTt) { }
    var ver = tab.add("statictext", undefined,
      "Panel v" + VERSION + "    core " + AmllCore.version);
    try { ver.preferredSize = [380, 22]; } catch (eVr) { }
    var intro = tab.add("statictext", undefined,
      "Generate editable AE lyric layers and keyframes from TTML / LRC / SRT / YRC / QRC / LYS, and other lyric formats.\n" +
      "Default presets and some motion effects are based on AMLL; every setting can be adjusted.");
    try { intro.preferredSize = [380, 40]; } catch (eIn) { }
    var creditTitle = tab.add("statictext", undefined, "References & Credits");
    try { creditTitle.preferredSize = [380, 22]; } catch (eCt0) { }
    var creditText = tab.add("statictext", undefined,
      "· AMLL (Apple Music-like Lyrics): source for some core motion effects, layout, and the Spring wrapper\n" +
      "· pushkine: analytic spring solver (MIT)\n" +
      "· Twilight_Echo: ES3 motion port and tuning reference");
    try { creditText.preferredSize = [360, 82]; } catch (eCt) { }
    var legalTitle = tab.add("statictext", undefined, "License & Notices");
    try { legalTitle.preferredSize = [380, 22]; } catch (eLt) { }
    var legalText = tab.add("statictext", undefined,
      "This plugin is an independent project and is not affiliated with, endorsed by, or partnered with the AMLL project or its maintainers.\n" +
      "The plugin code is released under AGPL-3.0-only; see the accompanying LICENSE and THIRD_PARTY_NOTICES.");
    try { legalText.preferredSize = [360, 64]; } catch (eLg) { }
    var editionText = tab.add("statictext", undefined,
      "The English edition (panel and documentation) is an AI translation of the Chinese edition.\nThe Chinese edition is the source text; if the translation is ambiguous, the Chinese edition prevails.");
    try { editionText.preferredSize = [360, 36]; } catch (eEdLg) { }
    var row = tab.add("group");
    row.orientation = "row";
    row.alignChildren = ["left", "center"];
    var btnAboutReset = row.add("button", undefined, "Restore All Defaults");
    try { btnAboutReset.preferredSize = [140, 22]; } catch (eBr) { }
    btnAboutReset.onClick = safeHandler("Restore All Defaults", resetPreset);
    var aboutHint = tab.add("statictext", undefined,
      "Settings are saved automatically to panel-preset.json when the panel closes.");
    try { aboutHint.preferredSize = [340, 24]; } catch (eAh) { }
  }
   
  function refreshAllControls() {
    for (var i = 0; i < ctlRegistry.length; i += 1) ctlRegistry[i].refresh();
  }
   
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
   
  function estimateTextPx(txt, size) {
    var w = 0;
    for (var i = 0; i < txt.length; i += 1) {
      var code = txt.charCodeAt(i);
      if (code > 0x2E80) w += size;
      else w += size * 0.56;
    }
    return w;
  }
   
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
        
        if (hardLines < 2 && txt.length < 16) continue;
        var w = HINT_MIN_WIDTH;
        try {
          var ps = el.preferredSize;
          if (ps) {
            if (ps[0] !== undefined && ps[0] > 200) w = ps[0];
            else if (ps.width !== undefined && ps.width > 200) w = ps.width;
          }
        } catch (ePS) { }
        applyHintFont(el);   
        el.preferredSize = [w, hintDisplayLines(el, txt, w) * HINT_LINE_HEIGHT + HINT_EXTRA_HEIGHT];
      } catch (eEl) { }
    }
  }
   
  function relayoutWindow() {
    try { polishHintTexts(win); } catch (ePolish) { }
    try {
      if (win.layout) {
        if (win.layout.resize) win.layout.resize();
        if (win.layout.layout) win.layout.layout(true);
      }
      
      if (win.update) win.update();
    } catch (eRl) { }
  }
   
  function importSong() {
    var file = File.openDialog("Choose a lyric file (TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE)",
      "*.ttml;*.xml;*.lrc;*.alrc;*.spl;*.srt;*.vtt;*.ass;*.ssa;*.yrc;*.qrc;*.lys;*.lyl;*.lqe");
    if (!file) return;
    var t0 = new Date().getTime();
    log("Loading: " + file.fsName);
    try {
      song = AmllBuild.loadSongFromFile(file.fsName);
      var parseMs = new Date().getTime() - t0;
      songPath = file.fsName;
      ui.selectedLines = {};          
      trace("Parsing complete: " + song.lines.length + " lines, duration " + round2(song.duration) + "s, elapsed " + parseMs + "ms");
      trace("Format: " + (song.sourceFormat || "?") + " · Per-character timing: " + (song.hasCharTiming === false ? "none (line-level lyrics)" : "yes") + " · First line: " + (song.lines[0].text || ""));
      refreshList();
      var shownName = String(file.name || "");
      if (shownName.length > 24) shownName = shownName.substring(0, 22) + "…";
      statusText.text = "Loaded " + song.lines.length + " lines · " + shownName;
      var fmt = song.sourceFormat || "Lyrics";
      if (song.hasCharTiming === false) {
        cfg.karaokeEnabled = false;
        cfg.floatEnabled = false;
        cfg.emphasisEnabled = false;
        log("Line-level lyrics detected (" + fmt + ", no per-character timing): karaoke wipe, per-character float, and sustained-note emphasis were turned off automatically (you can re-enable them in the panel)");
      } else {
        cfg.karaokeEnabled = true;
        cfg.floatEnabled = true;
        cfg.emphasisEnabled = true;
      }
      refreshAllControls();
      log("Loaded lyrics: " + file.name + " (" + fmt + ", " + song.lines.length + " lines, elapsed " + ((new Date().getTime() - t0) / 1000).toFixed(1) + "s)");
    } catch (e) {
      log("Load failed: " + e.message + (e && e.line ? " (script line " + e.line + ")" : ""));
      alert("Load failed:\n" + e.message + "\n\nLog: " + logPathText());
    }
  }
   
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
    stepText.text = (label || "Working") + "   " + step + " / " + total;
    statusText.text = "Working " + step + "/" + total;
    try { if (win.update) win.update(); } catch (e) { }
  }
   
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
    stepText.text = "Ready   0 / 0";
  }
   
  function sanitizeNumbersBeforeBuild() {
    var fixes = [];
    try {
      if (typeof AmllBuild.sanitizeConfigNumbers === "function") {
        fixes = fixes.concat(AmllBuild.sanitizeConfigNumbers(cfg, ui) || []);
      }
    } catch (eSan) {
      log("Numeric check failed: " + eSan.message);
    }
    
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
          reason: nonFinite ? "non-finite value reset" : (wasOut ? "outside safe range" : "rounded to 0.001 precision")
        });
      }
    }
    if (fixes.length > 0) {
      var noteLines = [];
      for (var si = 0; si < fixes.length; si += 1) {
        var fx = fixes[si];
        log("Numeric check: " + fx.label + " (" + fx.key + ")" + fx.from + " → " + fx.to +
          " (safe range " + fx.lo + "~" + fx.hi + ", " + fx.reason + ")");
        if (noteLines.length < 12) {
          noteLines.push("• " + fx.label + ": " + fx.from + " → " + fx.to +
            " (safe " + fx.lo + "~" + fx.hi + ", " + fx.reason + ")");
        }
      }
      try { refreshAllControls(); } catch (eRef) { }
      try { statusText.text = "Numeric check: clamped " + fixes.length + " item(s) automatically"; } catch (eSt2) { }
      if (fixes.length > noteLines.length) noteLines.push("… " + (fixes.length - noteLines.length) + " more item(s) clamped");
      try {
        alert("Numeric check: extreme or out-of-range values were detected and safely clamped before generation.\n\n" +
          noteLines.join("\n") + "\n\nThe slider ranges are unchanged; to adjust values further, edit the number fields on the right.");
      } catch (eNote) { }
    }
    return fixes;
  }
  function generate() {
    if (!song || !song.lines || song.lines.length === 0) { alert("Import a lyric file first (TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE)"); return; }
    var comp = activeComp();
    if (!comp) { alert("Open a composition first"); return; }
    if (!ui.selectedLines) ui.selectedLines = {};
    if (enforceHarmonyLeads() > 0) syncChecksFromUI();
    resetProgress();
    ui.onProgress = progressHandler;
    ui.onProgressDetail = progressDetail;
    ui.onTrace = trace;
    var t0 = new Date().getTime();
    log("Generation started: composition \"" + comp.name + "\" " + comp.width + "×" + comp.height + " @" + comp.frameRate + "fps, duration " + round2(comp.duration) + "s");
    sanitizeNumbersBeforeBuild();
    if (selectedLineCount() === 0) {
      log("No lines selected: only the two AMLL Master / AMLL Lyrics controller nulls will be created");
    } else {
      log("Lyrics: " + song.lines.length + " lines, selected " + selectedLineCount() + " lines (only the lead-line blocks and text layers belonging to selected lines are built; AMLL default style: no per-line enter/exit; lines not yet sung remain visible)");
    }
    try {
      ui.dataDir = dataRoot;   
      var res;
      try { res = AmllBuild.build(comp, song, cfg, ui); } finally { ui.dataDir = null; }
      var elapsed = (new Date().getTime() - t0) / 1000;
      log("Generation complete: " + res.layers.length + " layers (" + selectedLineCount() + " lines, including controllers and lead-line blocks; long-note glow: " + (res.glow || 0) + " layers), elapsed " + elapsed.toFixed(1) + "s");
      refreshFontTemplateInfo();
      for (var i = 0; i < res.warnings.length && i < 6; i += 1) log("  ⚠ " + res.warnings[i]);
      statusText.text = "Generated · " + comp.name;
    } catch (e) {
      var where = e && e.line ? " (script line " + e.line + ")" : "";
      log("Generation failed: " + e.message + where);
      alert("Generation failed:\n" + e.message + where + "\n\nLog written to:\n" + logPathText());
    } finally {
      ui.onProgress = null;
      ui.onProgressDetail = null;
      ui.onTrace = null;
    }
  }
  function applyUpdate() {
    if (!song || !song.lines || song.lines.length === 0) { alert("Import a lyric file first (TTML / LRC / SPL / SRT / WebVTT / ASS / YRC / QRC / LYS / LYL / LQE)"); return; }
    if (!ui.selectedLines) ui.selectedLines = {};
    if (enforceHarmonyLeads() > 0) syncChecksFromUI();
    var comp = activeComp();
    if (!comp) { alert("Open a composition first"); return; }
    resetProgress();
    ui.onProgress = progressHandler;
    ui.onProgressDetail = progressDetail;
    ui.onTrace = trace;
    var t0 = new Date().getTime();
    log("Apply Changes started: composition \"" + comp.name + "\", selected " + selectedLineCount() + " lines");
    sanitizeNumbersBeforeBuild();
    try {
      ui.dataDir = dataRoot;   
      var res;
      try { res = AmllBuild.applyExisting(comp, song, cfg, ui); } finally { ui.dataDir = null; }
      var elapsed = (new Date().getTime() - t0) / 1000;
      log("Changes applied: " + res.layers.length + " layers (not rebuilt; long-note glow: " + (res.glow || 0) + " layers), elapsed " + elapsed.toFixed(1) + "s");
      refreshFontTemplateInfo();
      for (var i = 0; i < res.warnings.length && i < 6; i += 1) log("  ⚠ " + res.warnings[i]);
      statusText.text = "Changes applied · " + comp.name;
    } catch (e) {
      var where = e && e.line ? " (script line " + e.line + ")" : "";
      log("Apply Changes failed: " + e.message + where);
      alert("Apply Changes failed:\n" + e.message + where + "\n\nIf the lyrics or selection changed, click Generate Lyrics to rebuild.\nLog: " + logPathText());
    } finally {
      ui.onProgress = null;
      ui.onProgressDetail = null;
      ui.onTrace = null;
    }
  }
  function runDiagnostics() {
    var comp = activeComp();
    log("=== Diagnostics ===");
    log("Data folders (everything is written only beside the plugin): " + dataRoot + (dataWritable ? " (writable)" : " (not writable!)"));
    log("  Preset: " + dataPath("panel-preset.json"));
    log("  Log: " + logPathText());
    log("  Incremental cache: " + cacheRootPath);
    if (!comp) { log("No active composition"); return; }
    log("Composition: " + comp.name + " " + comp.width + "×" + comp.height + " @" + comp.frameRate + "fps");
    var layer = null;
    try {
      layer = comp.layers.addText("AMLL Diagnostics ABC");
      var tdProp = layer.property("ADBE Text Properties").property("ADBE Text Document");
      var td = tdProp.value;
      td.fontSize = 40;
      tdProp.setValue(td);
      var r = layer.sourceRectAtTime(0, false);
      log("✔ Text layer: OK (" + Math.round(r.width) + "×" + Math.round(r.height) + " px)");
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
        log((names.length ? "✔" : "✘") + " Text animators: " + (names.length ? "OK" : "FAILED") +
          " (" + names.join(" / ") + ", percent selector=" + (selOk ? "OK" : "failed") + ")");
      } catch (animErr) {
        log("✘ Text animators: " + animErr.message);
      }
      var blurUsed = null;
      var blurNames = ["ADBE Box Blur2", "ADBE Gaussian Blur 2", "ADBE Fast Blur"];
      for (var bi = 0; bi < blurNames.length && !blurUsed; bi += 1) {
        try { blurUsed = layer.property("ADBE Effect Parade").addProperty(blurNames[bi]); } catch (eB) { blurUsed = null; }
      }
      log((blurUsed ? "✔" : "✘") + " Blur: " + (blurUsed ? blurNames[bi - 1] + " OK" : "FAILED"));
      try {
        var wipeMask = layer.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        var wipeShape = wipeMask.property("ADBE Mask Shape");
        var wipeFeather = wipeMask.property("ADBE Mask Feather");
        log("✔ Wipe mask: " + (wipeMask && wipeShape && wipeFeather ? "OK (Mask Atom + Shape + Feather)" : "FAILED"));
      } catch (eW) {
        log("✘ Wipe mask: " + eW.message);
      }
    } catch (e) {
      log("✘ Diagnostics interrupted: " + e.message);
    } finally {
      if (layer) { try { layer.remove(); } catch (eR) { } }
    }
    log("=== Diagnostics complete ===");
  }
   
  function presetPayload() {
    var payload = { version: VERSION, cfg: cfg, ui: {} };
    for (var k in ui) {
      if (!ui.hasOwnProperty(k)) continue;
      if (k.indexOf("on") === 0) continue;   
      payload.ui[k] = ui[k];
    }
    return payload;
  }
   
   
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
   
  function resetLegacyLogDefault(presetVersion) {
    return compareVersion(presetVersion, "0.6.17") < 0;
  }
   




  function migratePresetAnims(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.35") >= 0) return false;
    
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
   



  function migratePresetLayout(presetVersion) {
    if (!presetVersion || compareVersion(presetVersion, "0.5.36") >= 0) return false;
    cfg.alignMode = "left";
    cfg.transAlignMode = "left";
    cfg.harmonyAlignMode = "left";
    cfg.translationGapEm = 0;
    cfg.harmonyIndentEm = 0;
    return true;
  }
   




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
    var target = File.saveDialog("Save Preset", "amll-preset.json");
    if (!target) return;
    AmllBuild.writeTextFile(target.fsName, AmllBuild.jsonStringify(presetPayload()));
    log("Preset saved: " + target.fsName);
  }
  function loadPreset() {
    var file = File.openDialog("Load Preset (.json)");
    if (!file) return;
    try {
      var data = AmllBuild.readJson(file.fsName);
      if (data.cfg) cfg = AmllCore.merge(AmllCore.preset("appleMusic"), data.cfg);
      if (migratePresetAnims(data.version)) {
        log("Old preset migration: per-line enter/exit animations were reset to AMLL defaults (no slide-in or fade-in)");
      }
      if (migratePresetLayout(data.version)) {
        log("Old preset migration: alignment changed to AMLL left alignment (translation and harmony are also left-aligned; extra translation gap reset to 0)");
      }
      if (migratePresetMetric(data.version)) {
        log("Old preset migration: font sizes/line spacing set to AMLL 1:1 (translation 0.5em/line height 1.5, harmony 0.7em/0.4, line height 1.2, group gap 0.8em); adjacent-line offset semantics changed to steps and were reset");
      }
      if (migratePresetAdjacentAnchor(data.version)) {
        log("Old preset migration: adjacent-line step counts are now independent settings (initialized from the previous round counts), rotation steps reset to 0, and anchors follow alignment");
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
      log("Preset loaded: " + file.name);
    } catch (e) {
      log("Failed to load the preset: " + e.message);
    }
  }
   
  function resetPreset() {
    cfg = AmllCore.preset("appleMusic");
    ui = defaultUi();
    refreshAllControls();
    relayoutWindow();
    refreshList();
    log("All default settings restored (parameters, colors, font size, experimental switches, selection, and per-line nudges)");
  }
   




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
    
    logLines = [];
    fileLogLines = [];
    prevLogLoaded = true;
    logFolderReady = false;
    if (logBox) logBox.text = ui.logEnabled === false ? "(Logging is off: Performance → Logging)" : "";
    log("Cache and logs cleared: deleted " + removed + " files (amll-cache/, amll-logs/)");
    try {
      alert("Cache and logs cleared: deleted " + removed + " files.\n\nRemoved: amll-cache/, amll-logs/, and legacy fonts.json\nKept: panel-preset.json (preset) and the plugin file\n\nThey are recreated automatically on the next generation." +
        (ui.logEnabled === false ? "\n\nNote: logging is currently off." : ""));
    } catch (eAl) { }
  }
  function exportLog() {
    var target = File.saveDialog("Save AMLL Log", "amll-panel.log");
    if (!target) return;
    try {
      AmllBuild.writeTextFile(target.fsName, fileLogLines.join("\n") + "\n");
      log("Log exported: " + target.fsName);
    } catch (e) {
      alert("Failed to export the log: " + e.message);
    }
  }
   
  buildLyricsTab(tabLyrics);
  buildStyleTab(tabStyle);
  buildMotionTab(tabMotion, tabDisplay);
  buildPerformanceTab(tabPerf);
  buildAboutTab(tabAbout);
  btnImport.onClick = safeHandler("Import Lyrics", importSong);
  btnGenerate.onClick = safeHandler("Generate Lyrics", generate);
  btnUpdate.onClick = safeHandler("Apply Changes", applyUpdate);
  btnSavePreset.onClick = safeHandler("Save Preset", savePreset);
  btnLoadPreset.onClick = safeHandler("Load Preset", loadPreset);
  btnReset.onClick = safeHandler("Restore Defaults", resetPreset);
  try { win.preferredSize = [430, 760]; } catch (prefErr) { }
  try { win.minimumSize = [360, 500]; } catch (minErr) { }
  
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
        log("Old preset migration: per-line enter/exit animations were reset to AMLL defaults (no slide-in or fade-in; adjust the values on the Motion tab if needed)");
      }
      if (migratedLayout) {
        log("Old preset migration: alignment changed to AMLL left alignment (translation and harmony are also left-aligned; extra translation gap reset to 0)");
      }
      if (migratedMetric) {
        log("Old preset migration: font sizes/line spacing set to AMLL 1:1 (translation 0.5em/line height 1.5, harmony 0.7em/0.4, line height 1.2, group gap 0.8em); adjacent-line offset semantics changed to steps and were reset");
      }
      if (migratedAdj) {
        log("Old preset migration: adjacent-line step counts are now independent settings (initialized from the previous round counts), rotation steps reset to 0, and anchors follow alignment");
      }
      if (saved.ui) for (var k2 in saved.ui) {
        if (!saved.ui.hasOwnProperty(k2) || k2.indexOf("on") === 0) continue;
        ui[k2] = saved.ui[k2];
      }
      if (resetLegacyLog) ui.logEnabled = false;
      if (!ui.lineOffsets) ui.lineOffsets = {};
      if (!ui.selectedLines) ui.selectedLines = {};
      trace("Restored the last preset: " + configPath);
      refreshAllControls();
      relayoutWindow();
      
      if (migrated) {
        try { AmllBuild.writeTextFile(configPath, AmllBuild.jsonStringify(presetPayload())); } catch (eMigSave) { }
      }
    }
  } catch (autoErr) {
    log("Failed to restore the preset automatically: " + autoErr.message);
  }
  win.onClose = function () {
    try {
      AmllBuild.writeTextFile(configPath, AmllBuild.jsonStringify(presetPayload()));
    } catch (e) { }
  };
  refreshList();
  relayoutWindow();
  log("AMLL Panel v" + VERSION + " ready (core " + AmllCore.version + ")");
  log("AE " + (app.version === undefined ? "?" : app.version) + " · Plugin folder: " + (scriptFolder() ? scriptFolder().fsName : "?"));
  log("Log file: " + logPathText());
  log("Data folders (all here; nothing is written elsewhere): preset panel-preset.json · logs amll-logs/ · incremental cache amll-cache/");
  if (!dataWritable) log("⚠ Plugin folder is not writable: presets, logs, and cache will not be saved to disk (and will not be written elsewhere). Move the plugin to a writable folder.");
  
  try {
    var legacyDir = new Folder(Folder.userData.fsName + "/AMLLyricPanel");
    if (legacyDir.exists) log("Note: the legacy data folder " + legacyDir.fsName + " is no longer used (this version does not read or write it) and can be deleted manually.");
  } catch (eLegacy) { }
  try {
    log("Panel v" + VERSION + " · AE " + app.version + " · Data folder: " + dataRoot);
  } catch (eStart) { }
  trace("Started: OS " + ($.os || "?") + "; composition=" + (function () {
    var c = activeComp();
    return c ? (c.name + " " + c.width + "x" + c.height + " @" + c.frameRate + "fps " + round2(c.duration) + "s") : "none";
  })());
  tabs.selection = tabLyrics;
  try { win.layout.layout(true); } catch (layoutErr) { }
  win.show();
  try {
    win.bounds = [win.bounds[0], win.bounds[1], win.bounds[0] + 680, win.bounds[1] + 760];
    win.layout.layout(true);
  } catch (resizeErr) { }
})();
