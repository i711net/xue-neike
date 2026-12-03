/* ============================================================
   学内科 · 智能助手（本地检索 + 打分，无需联网、无需大模型）
   ① 症状 / 体征 / 检查结果 → 可能的疾病（列出依据、鉴别诊断、常用药物）
   ② 疾病查询：临床表现、诊断、鉴别诊断、治疗用药一页看完
   ③ 药物查询：哪些章节用到这个药、怎么用
   数据直接读取 IM.systems（data/*.js），内容更新后自动生效。
   用法：在 index.html 里 assets/app.js 之后加一行 <script src="assets/ai-neike.js"></script>
   ============================================================ */
(function () {
'use strict';
var IM = window.IM; if (!IM) return;

/* ---------------- 工具 ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
function half(s) { return String(s || '').replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); }).replace(/　/g, ' '); }
function plain(s) { return String(s || '').replace(/\*\*/g, '').replace(/^[->]\s*/gm, ''); }
function bigrams(s) { var b = new Set(); for (var i = 0; i < s.length - 1; i++) b.add(s.substr(i, 2)); if (s.length === 1) b.add(s); return b; }
function dice(A, B) { if (!A.size || !B.size) return 0; var n = 0; A.forEach(function (x) { if (B.has(x)) n++; }); return 2 * n / (A.size + B.size); }
function md(text) {               // 与 app.js 相同的讲义标记渲染
  var lines = String(text || '').split('\n'), out = [], list = null, table = null;
  function flush() {
    if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
    if (table) { out.push('<div class="tbl-wrap"><table><thead><tr>' + table[0].map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      table.slice(1).map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'); table = null; }
  }
  lines.forEach(function (raw) {
    var l = raw.trim(); if (!l) { flush(); return; }
    if (l.indexOf('- ') === 0) { if (table) flush(); (list = list || []).push('<li>' + inline(l.slice(2)) + '</li>'); return; }
    if (l.charAt(0) === '|') { if (list) flush(); (table = table || []).push(l.replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); })); return; }
    flush();
    if (l.indexOf('## ') === 0) out.push('<h3>' + inline(l.slice(3)) + '</h3>');
    else if (l.indexOf('> ') === 0) out.push('<div class="note"><span>指南与进展</span>' + inline(l.slice(2)) + '</div>');
    else out.push('<p>' + inline(l) + '</p>');
  });
  flush(); return out.join('');
}

/* ---------------- 口语 ↔ 医学术语 ---------------- */
var GROUPS = [
 ['发热','发烧','体温升高','体温高'],['高热','高烧'],['低热','低烧'],['畏寒','怕冷','寒战','发冷'],
 ['咳嗽','咳'],['咳痰','有痰','吐痰'],['脓痰','黄痰','脓性痰'],['咯血','咳血','痰中带血','吐血丝'],['粉红色泡沫痰','粉红泡沫痰'],
 ['呼吸困难','喘不上气','气短','气促','气急','憋气','喘憋','气喘','呼吸急促'],['夜间阵发性呼吸困难','夜里憋醒','夜间憋醒'],['端坐呼吸','不能平卧','躺不下'],
 ['胸痛','胸口痛','心口痛','胸前区疼痛','胸骨后疼痛','胸闷痛'],['胸闷','胸口闷'],['心悸','心慌','心跳快','心跳不齐'],
 ['晕厥','晕倒','昏倒','一过性意识丧失'],['头晕','眩晕','头昏'],['头痛','头疼'],['意识障碍','意识不清','昏迷','神志不清'],['抽搐','抽筋','惊厥'],
 ['水肿','浮肿','肿'],['下肢水肿','腿肿','脚肿','双下肢水肿','踝部水肿'],['颜面水肿','眼睑水肿','脸肿','眼皮肿'],
 ['腹痛','肚子痛','肚子疼'],['上腹痛','胃痛','胃疼','上腹部疼痛','心窝痛'],['腹胀','肚子胀'],['腹泻','拉肚子','拉稀','大便次数增多'],['便秘','大便干','排便困难'],
 ['黑便','柏油样便','大便发黑','拉黑便'],['便血','大便出血','大便带血','血便','黏液脓血便','脓血便'],['呕血','吐血'],['恶心','想吐'],['呕吐','吐'],
 ['反酸','泛酸','吐酸水'],['烧心','胃灼热','烧灼感'],['吞咽困难','咽不下','吃东西噎'],['食欲减退','食欲不振','没胃口','纳差','厌食'],
 ['黄疸','皮肤黄','眼睛黄','巩膜黄染','皮肤巩膜黄染','尿黄'],['腹水','腹部膨隆','移动性浊音'],['肝大','肝肿大'],['脾大','脾肿大'],
 ['蛋白尿','泡沫尿','尿蛋白','尿里泡沫多'],['血尿','尿血','小便带血','洗肉水样尿'],['少尿','尿少','尿量减少'],['多尿','尿多','夜尿增多','夜尿多'],
 ['尿频','小便频'],['尿急','小便急'],['尿痛','小便痛','排尿痛'],['腰痛','腰疼','肾区叩痛'],
 ['多饮','口渴','喝水多'],['多食','吃得多','易饥'],['体重减轻','消瘦','体重下降','变瘦'],['肥胖','体重增加','发胖'],
 ['乏力','没力气','疲乏','疲劳','虚弱'],['怕热','畏热'],['多汗','出汗多','爱出汗'],['盗汗','夜间出汗','晚上出汗'],['手抖','震颤','手颤'],['突眼','眼球突出','眼突'],
 ['甲状腺肿大','脖子粗','颈部肿大'],['满月脸','脸变圆'],['向心性肥胖','腹部肥胖'],['皮肤紫纹','紫纹'],['色素沉着','皮肤变黑'],
 ['面色苍白','脸色白','苍白','贫血貌'],['贫血','血红蛋白降低','血色素低'],['出血','流血'],['皮肤瘀点','出血点','瘀斑','紫癜','皮下出血'],['牙龈出血','刷牙出血'],['鼻出血','流鼻血','鼻衄'],
 ['淋巴结肿大','淋巴结大','脖子上有包'],['骨痛','骨头痛'],['关节痛','关节疼','关节肿痛','关节炎'],['晨僵','早上关节僵'],['皮疹','红疹','起疹子','皮肤红斑'],['蝶形红斑','面部红斑'],
 ['光过敏','怕晒'],['口腔溃疡','口疮'],['口干','嘴干'],['眼干','眼睛干'],['雷诺现象','手指发白发紫','遇冷手指变白'],['肌无力','肌肉无力'],['肌痛','肌肉痛'],
 ['高血压','血压高','血压升高'],['低血压','血压低','血压下降'],['高血糖','血糖高','血糖升高'],['低血糖','血糖低'],['发绀','嘴唇发紫','口唇发绀','紫绀'],
 ['杵状指','鼓槌指'],['湿啰音','湿罗音','水泡音'],['哮鸣音','喘鸣','哮鸣'],['心脏杂音','杂音'],['颈静脉怒张','脖子血管鼓'],
 ['白细胞升高','白细胞高','白细胞增多'],['白细胞减少','白细胞低'],['血小板减少','血小板低'],['血小板增多','血小板高'],
 ['肌酐升高','肌酐高'],['转氨酶升高','转氨酶高','ALT升高','肝功能异常'],['血钾升高','高钾','高血钾'],['血钾降低','低钾','低血钾'],
 ['肌钙蛋白升高','肌钙蛋白高','肌钙蛋白阳性'],['ST段抬高','ST抬高'],['ST段压低','ST压低'],['血沉增快','血沉快','血沉升高'],['C反应蛋白升高','CRP升高'],
 ['瞳孔缩小','针尖样瞳孔'],['空腹痛','饥饿痛','饥饿时','空腹时','餐前痛','饥饿时痛'],['进食缓解','进食后缓解','进食后减轻','吃东西缓解'],['餐后痛','进食后疼痛','饭后痛'],['夜间痛','夜里痛','半夜痛'],['小关节','腕关节','掌指关节','近端指间关节','手指关节','指间关节'],['对称性','双侧对称','两侧对称'],['肿痛','肿胀','压痛'],['压榨性','压迫感','紧缩感','压榨样','压迫'],['流涎','流口水'],['大汗','大汗淋漓'],['樱桃红','皮肤樱桃红'],['醉酒','饮酒','喝酒'],
 ['蒜臭味','大蒜味'],['肌颤','肌束颤动','肌肉跳'],['高温','中暑','天热'],['口苦','嘴苦'],
];
var GIDX = []; GROUPS.forEach(function (g) { g.forEach(function (w) { GIDX.push([w, g]); }); });
GIDX.sort(function (a, b) { return b[0].length - a[0].length; });
function variants(u) {
  var out = [u];
  GIDX.forEach(function (p) {
    var w = p[0]; if (out.length > 16) return;
    if (w.length === 1 ? u !== w : u.indexOf(w) < 0) return;
    p[1].forEach(function (o) { if (o !== w && o.length > 1) { var v = u.split(w).join(o); if (out.indexOf(v) < 0) out.push(v); } });
  });
  return out.filter(function (v) { return v.length > 1; });
}

/* ---------------- 知识库 ---------------- */
var KB = { units: [], sig: '', vocab: new Set() };
var NUMH = /^[一二三四五六七八九十]+、\s*|^\d+[.、]\s*/;
function kindOf(t) {
  if (/鉴别/.test(t)) return 'ddx';
  if (/治疗|用药|药物|处理|防治|急救|抢救|复苏|生命支持|方案|降压目标|管理|预防|康复|透析|替代治疗|输血/.test(t)) return 'rx';
  if (/临床表现|表现|症状|体征|诊断|检查|并发症|类型|分型|分级|分期|标准|特点|评估|分层|抗体|指标|标志/.test(t)) return 'clin';
  return 'gen';
}
var W = { clin: 1, key: 0.95, gen: 0.7, quiz: 0.75, title: 1 };
function phrases(text) {
  return plain(text).replace(/\|/g, '，').split(/[，,、；;。：:（）()！？!?\n“”"]+|(?:及|或|和|伴|与)(?=[一-龥]{2})/)
    .map(function (x) { return x.replace(/\s+/g, ''); }).filter(function (x) { return x.length >= 2 && x.length <= 40; });
}
function sigNow() { return IM.systems.map(function (s) { return s.chapters.filter(function (c) { return c.ready; }).length; }).join(','); }
function build() {
  var sig = sigNow(); if (sig === KB.sig) return KB;
  KB.units = []; KB.sig = sig;
  IM.systems.forEach(function (s) {
    s.chapters.forEach(function (c, ci) {
      if (!c.ready || !c.lecture || c.title === '总论') return;
      var u = { title: c.title, sys: s, ci: ci, href: '#/learn/' + s.id + '/' + ci, secs: [], phr: [], subs: [] };
      var parts = ('\n' + c.lecture).split(/\n## /);
      var intro = parts.shift();
      if (intro.trim()) u.secs.push({ t: '概述', kind: 'gen', md: intro.trim() });
      parts.forEach(function (p) {
        var i = p.indexOf('\n'), t = (i < 0 ? p : p.slice(0, i)).trim(), body = i < 0 ? '' : p.slice(i + 1);
        var tt = t.replace(NUMH, '').trim();
        var k = kindOf(tt);
        if (k === 'gen' && tt.length <= 16 && !/病因|机制|病理|发病|流行|概述|定义|生理|解剖|分类|原因|其他|相关|危险因素|诱因/.test(tt)) u.subs.push(tt);
        u.secs.push({ t: tt, kind: k, md: body.trim() });
      });
      u.secs.forEach(function (sec) {
        if (sec.kind === 'ddx' || sec.kind === 'rx') return;
        phrases(sec.md).forEach(function (t) { u.phr.push({ t: t, w: W[sec.kind] || 0.7, sec: sec.t, bg: bigrams(t) }); });
      });
      (c.keys || []).forEach(function (k) { phrases(k).forEach(function (t) { u.phr.push({ t: t, w: W.key, sec: '重点提示', bg: bigrams(t) }); }); });
      (c.quiz || []).forEach(function (q) {            // 病例题的题干也是很好的“症状 → 疾病”素材
        if ((q[0] === 'A2' || q[0] === 'A3') && typeof q[1] === 'string') phrases(q[1]).forEach(function (t) { if (!/最|应|下列|首选|可能|诊断|治疗|错误|正确|是$/.test(t)) u.phr.push({ t: t, w: W.quiz, sec: '病例题', bg: bigrams(t) }); });
      });
      u.names = [c.title].concat(u.subs);
      KB.units.push(u);
    });
  });
  var V = new Set(); GROUPS.forEach(function (g) { g.forEach(function (w) { if (w.length > 1) V.add(w); }); }); KB.vocab = V;
  return KB;
}
function ready() { var a = 0, b = 0; IM.systems.forEach(function (s) { b++; if (s.chapters.some(function (c) { return c.ready; })) a++; }); return { a: a, b: b, all: !!IM.loadedAll }; }

/* ---------------- 匹配 ---------------- */
function sim0(a, b, bgA, bgB) {
  if (a === b) return 1;
  var k = b.indexOf(a);
  if (a.length >= 2 && k >= 0) {
    var pre = b.slice(Math.max(0, k - 2), k);
    if (/[无不未非否]$|没有$|排除$/.test(pre)) return 0.15;        // “无发热”“不伴咯血”
    return 0.84 + 0.16 * a.length / b.length;
  }
  if (b.length >= 3 && b.length / a.length >= 0.45 && a.indexOf(b) >= 0) return 0.6 + 0.25 * b.length / a.length;
  var d = dice(bgA || bigrams(a), bgB || bigrams(b));
  if (d >= 0.55) return d * 0.85;
  if (a.length >= 4 && b.length >= 4 && b.length <= a.length * 2.5) {      // 字序不同：胸骨后压榨性疼痛 ≈ 胸骨后疼痛呈压榨性
    var A = new Set(a), B = new Set(b), n = 0; A.forEach(function (c) { if (B.has(c)) n++; });
    var cd = n / A.size; if (cd >= 0.75) return cd * 0.72;
  }
  return 0;
}
var STOP = /^(男|女|男性|女性|患者|病人|\d+\s*岁.*|\d+\s*(天|日|周|月|年|小时|h)|入院|就诊|来诊|查体|体检|既往|病史|有|无)$/;
function parseQuery(q) {
  var t = half(q).replace(/(\d+)\s*岁/g, ' ').replace(/(中年|青年|老年|年轻|中老年)?(男性|女性|男子|女子)|(^|[，,\s])[男女](?=[，,\s]|$)/g, ' ').replace(/(我|患者|病人|有点|有些|比较|经常|总是|老是|一直|最近|感觉|觉得|有时|偶尔|特别|很|非常|明显|还有|并且|而且|伴有?|出现|自觉|反复|突发|突然|进行性|渐进性|持续性?)/g, ' ');
  var segs = t.split(/[，,、；;。．！!？?\s\/]+|和|及|与/).map(function (s) { return s.trim(); }).filter(function (s) { return s && !STOP.test(s); });
  var segs2 = [];
  segs.forEach(function (s) {           // 连写的症状按词表拆开：“对称性小关节肿痛”→ 对称性 / 小关节 / 关节肿痛
    if (s.length < 4 || s.length > 14 || KB.vocab.has(s)) { segs2.push(s); return; }
    var parts = [], rest = [], i = 0, cov = 0;
    while (i < s.length) {
      var hit = '';
      for (var L = Math.min(8, s.length - i); L >= 2; L--) { var w = s.substr(i, L); if (KB.vocab.has(w)) { hit = w; break; } }
      if (hit) { if (rest.length) { parts.push(rest.join('')); rest = []; } parts.push(hit); cov += hit.length; i += hit.length; }
      else { rest.push(s[i]); i++; }
    }
    if (rest.length) parts.push(rest.join(''));
    if (cov / s.length >= 0.6 && parts.length > 1) parts.forEach(function (x) { if (x.length >= 2 && !/^(时|后|前|性|样|的|呈)+$/.test(x)) segs2.push(x); });
    else segs2.push(s);
  });
  return segs2.map(function (s) { return s.replace(/\s+/g, ''); }).map(function (s) { return { t: s, vs: variants(s).map(function (x) { return { x: x, bg: bigrams(x) }; }) }; }).filter(function (s) { return s.vs.length; });
}
function diagnose(q, limit) {
  build(); limit = limit || 8;
  var segs = parseQuery(q), N = KB.units.length;
  if (!segs.length) return { segs: segs, list: [] };
  var best = segs.map(function (u) {
    return KB.units.map(function (un) {
      var s = 0, p = null;
      for (var i = 0; i < un.phr.length; i++) { var ph = un.phr[i];
        for (var j = 0; j < u.vs.length; j++) { var x = sim0(u.vs[j].x, ph.t, u.vs[j].bg, ph.bg) * ph.w; if (x > s) { s = x; p = ph; } } }
      un.names.forEach(function (nm) { u.vs.forEach(function (v) { if (v.x.length >= 2 && (nm === v.x || nm.indexOf(v.x) >= 0 && v.x.length >= nm.length - 2)) { if (0.95 > s) { s = 0.95; p = { t: nm, sec: '病名' }; } } }); });
      return s >= 0.45 ? { s: s, p: p } : null;
    });
  });
  var w = best.map(function (col) { var df = col.filter(function (x) { return x && x.s >= 0.6; }).length; return 1 + Math.log((N + 1) / (df + 1)); });
  var totalW = w.reduce(function (a, b) { return a + b; }, 0);
  var res = KB.units.map(function (un, ri) {
    var mw = 0, hit = [], miss = [], n = 0;
    best.forEach(function (col, ui) { var b = col[ri]; if (b) { mw += w[ui] * b.s; n++; hit.push({ u: segs[ui].t, p: b.p.t, sec: b.p.sec }); } else miss.push(segs[ui].t); });
    if (!mw) return null;
    var cov = mw / totalW, cnt = n / segs.length;
    return { u: un, score: cov * 0.75 + cnt * 0.25, hit: hit, miss: miss };
  }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
  return { segs: segs, list: res.slice(0, limit) };
}

/* ---------------- 名称 / 药物检索 ---------------- */
function norm(s) { return half(s).replace(/[\s·・\-—（）()]/g, ''); }
function findDisease(q) {
  build(); var k = norm(q), out = [];
  KB.units.forEach(function (u) {
    var s = 0, via = '';
    u.names.forEach(function (nm, i) { var n = norm(nm); var x = n === k ? 1 : n.indexOf(k) >= 0 ? 0.85 : (k.indexOf(n) >= 0 && n.length >= 2 ? 0.75 : (dice(bigrams(k), bigrams(n)) >= 0.5 ? 0.6 : 0)); if (i) x *= 0.95; if (x > s) { s = x; via = i ? nm : ''; } });
    if (s) out.push({ u: u, s: s, via: via });
  });
  return out.sort(function (a, b) { return b.s - a.s; });
}
function findDrug(q) {
  build(); var k = half(q).trim(), out = [];
  if (k.length < 2) return out;
  KB.units.forEach(function (u) {
    var lines = [];
    u.secs.forEach(function (sec) {
      sec.md.split('\n').forEach(function (l) { if (l.indexOf(k) >= 0) lines.push({ sec: sec.t, kind: sec.kind, l: l.trim() }); });
    });
    if (lines.length) { var rx = lines.filter(function (x) { return x.kind === 'rx'; }).length; out.push({ u: u, lines: lines, rx: rx }); }
  });
  return out.sort(function (a, b) { return b.rx - a.rx || b.lines.length - a.lines.length; });
}
var FILLER = /(请问|请|帮我|帮忙|查一下|查查|查询|查找|查|搜索|看看|一下|告诉我|介绍一下|介绍|是什么|是啥|有哪些|有什么|怎么样|怎么治疗?|怎样治疗?|如何治疗?|怎么办|怎么用|如何用|用法用量|的?用法|的?用量|的?剂量|的?作用|的?适应证|的?不良反应|的?禁忌|的?诊断标准|的?诊断|的?治疗|的?鉴别诊断|的?鉴别|的?临床表现|的?症状|吗|呢|啊|吧|？|\?|。|！|!)/g;

/* ---------------- 界面 ---------------- */
var CSS = '\
.ai-wrap{max-width:980px;margin:0 auto}\
.ai-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 10px}\
.ai-tab{padding:6px 14px;border-radius:20px;border:1px solid var(--line);background:#fff;cursor:pointer;font-size:14px;color:var(--ink2)}\
.ai-tab.on{background:var(--teal);border-color:var(--teal);color:#fff}\
.ai-ask{display:flex;gap:8px}\
.ai-ask textarea{flex:1;min-height:56px;max-height:220px;resize:vertical;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:15px/1.6 var(--sans);color:var(--ink);background:#fff}\
.ai-ask textarea:focus{outline:2px solid var(--amber);border-color:var(--amber)}\
.ai-go{padding:0 24px;border:0;border-radius:10px;background:var(--teal);color:#fff;font-size:15px;letter-spacing:2px}\
.ai-go:hover{background:var(--teal-d)}\
.ai-ex{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 4px}\
.ai-ex span{font-size:13px;padding:4px 10px;border-radius:14px;background:var(--teal-l);color:var(--teal-d);cursor:pointer}\
.ai-ex span:hover{background:#cfe7e3}\
.ai-note{font-size:13px;color:var(--mute);margin:8px 0 0}\
.ai-load{font-size:13px;color:var(--amber);margin-top:6px}\
#ai-out{margin-top:18px;scroll-margin-top:72px}\
.ai-sec{font:700 18px var(--serif);color:var(--teal-d);margin:22px 0 10px;padding-left:10px;border-left:4px solid var(--teal)}\
.ai-parse{font-size:14px;color:var(--ink2);margin:6px 0;line-height:2}\
.ai-chip{display:inline-block;font-size:13px;padding:1px 8px;border-radius:6px;margin:2px 4px 2px 0;background:var(--teal-l);color:var(--teal-d);line-height:1.7}\
.ai-chip small{color:var(--mute);margin-left:4px}\
.ai-chip.miss{background:#f1f3f2;color:var(--mute)}\
.ai-card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 18px;margin-bottom:12px}\
.ai-card.ai-first{border:2px solid var(--teal)}\
.ai-ch{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline}\
.ai-ch h3{font-size:19px} .ai-ch h3 small{font:400 13px var(--sans);color:var(--mute);margin-left:8px}\
.ai-pct{font-size:13px;color:var(--ink2);white-space:nowrap}\
.ai-bar{display:inline-block;vertical-align:middle;margin-left:6px;width:130px;height:8px;border-radius:6px;background:#e7eeed;overflow:hidden;position:relative}\
.ai-bar i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#7cc3bb,var(--teal))}\
.ai-row{display:grid;grid-template-columns:5em minmax(0,1fr);gap:4px 10px;font-size:14.5px;margin-top:8px}\
.ai-row dt{color:var(--mute)} .ai-row dd{margin:0}\
.ai-card details{margin-top:8px;border-top:1px dashed var(--line);padding-top:6px}\
.ai-card summary{cursor:pointer;color:var(--teal);font-size:14.5px;padding:3px 0}\
.ai-card .lecture{border:0;padding:0 2px;font-size:15px}\
.ai-card .lecture h3{font-size:16px;margin:14px 0 6px}\
.ai-link{color:var(--teal);cursor:pointer;border-bottom:1px dotted var(--teal)}\
.ai-link:hover{color:var(--amber);border-color:var(--amber);text-decoration:none}\
.ai-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}\
.ai-item{display:block;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 12px;font-size:14.5px;color:var(--ink);cursor:pointer}\
.ai-item:hover{border-color:var(--teal);text-decoration:none}\
.ai-item small{display:block;color:var(--mute);font-size:12.5px}\
.ai-hit{font-size:14.5px;padding:6px 0;border-bottom:1px dashed var(--line)} .ai-hit:last-child{border:0}\
.ai-hit mark{background:#fdeec9;padding:0 2px;border-radius:3px}\
.ai-hit small{color:var(--mute);margin-right:6px}\
.ai-empty{padding:16px;color:var(--ink2);background:#fff;border:1px dashed var(--line);border-radius:10px}\
.ai-door{display:block;margin:18px 0 0;padding:14px 18px;border-radius:12px;background:var(--teal-l);border:1px solid #b9dcd7;color:var(--ink)}\
.ai-door:hover{text-decoration:none;border-color:var(--teal)} .ai-door b{color:var(--teal-d)}\
@media(max-width:700px){.ai-ask{flex-direction:column}.ai-go{padding:12px}.ai-bar{width:80px}.ai-row{grid-template-columns:4.2em minmax(0,1fr)}}';

var MODES = [
  ['auto', '智能问答', '直接输入：症状、体征、检查结果、病名或药名都可以，例如「发热，咳嗽，咳铁锈色痰，胸痛」或「奥司他韦怎么用」'],
  ['diag', '症状→诊断', '输入症状、体征、检查结果，用逗号隔开，例如：多饮多尿，体重下降，血糖升高'],
  ['dis', '疾病查询', '输入病名，例如：慢阻肺 / 急性心肌梗死 / 肝硬化 / 甲亢'],
  ['drug', '药物查询', '输入药名，例如：奥司他韦 / 阿托品 / 二甲双胍 / 胺碘酮']
];
var EX = {
  auto: ['发热，寒战，咳嗽，咳铁锈色痰，胸痛', '奥司他韦怎么用', '肝硬化', '胸骨后压榨性疼痛，大汗，ST段抬高', '怕热多汗，心慌，手抖，消瘦，突眼'],
  diag: ['多饮多尿，体重下降，血糖升高', '上腹痛，反酸，黑便', '晨僵，对称性小关节肿痛', '针尖样瞳孔，大汗，流涎，肌颤', '颜面水肿，泡沫尿，血压升高'],
  dis: ['慢性阻塞性肺疾病', '急性冠脉综合征', '肝硬化', '缺铁性贫血'],
  drug: ['奥司他韦', '阿托品', '二甲双胍', '胺碘酮', '泼尼松']
};
var st = { mode: 'auto', q: '', out: '', hist: [] };
function $(s) { return document.querySelector(s); }
function main() { return document.getElementById('main'); }
function isAI() { return /^#\/ai(\/|$)/.test(location.hash); }
function pct(s) { return Math.round(Math.min(1, s) * 100); }

function page() {
  var m = MODES.filter(function (x) { return x[0] === st.mode; })[0], r = ready();
  main().innerHTML = '<div class="ai-wrap" id="ai-root"><h1 class="page-h">🤖 智能助手</h1>' +
    '<p class="lead">根据本站讲义内容即时检索、打分：输入症状看可能的诊断，或直接查疾病、查药物。所有结果都来自本站讲义原文，点「去看讲义」回到原章节。</p>' +
    '<div class="ai-tabs">' + MODES.map(function (x) { return '<span class="ai-tab ' + (x[0] === st.mode ? 'on' : '') + '" data-ai="mode" data-k="' + x[0] + '">' + x[1] + '</span>'; }).join('') + '</div>' +
    '<div class="ai-ask"><textarea id="ai-q" rows="2" placeholder="' + esc(m[2]) + '">' + esc(st.q) + '</textarea><button class="ai-go" data-ai="go">查询</button></div>' +
    '<div class="ai-ex">' + (EX[st.mode] || []).map(function (x) { return '<span data-ai="ex">' + esc(x) + '</span>'; }).join('') + '</div>' +
    (r.all ? '' : '<p class="ai-load" id="ai-load">内容还在后台加载（' + r.a + ' / ' + r.b + ' 个系统），结果可能不全，稍等几秒再查更准确。</p>') +
    '<p class="ai-note">提示：症状之间用逗号或空格隔开，口语也能识别（如“拉肚子”“喘不上气”“血糖高”）。结果按与讲义条文的符合程度排序，用于学习和备考，不能代替临床诊断。</p>' +
    '<div id="ai-out">' + (st.hist.length ? '<a class="ai-link" data-ai="back" style="display:inline-block;margin-bottom:10px">← 返回上一步</a>' : '') + st.out + '</div></div>';
  var t = $('#ai-q'); if (t && !st.q) setTimeout(function () { t.focus(); }, 30);
}

function diagHtml(q) {
  var R = diagnose(q, 8);
  var h = '<div class="ai-sec">可能的诊断</div><div class="ai-parse">识别到：' + (R.segs.map(function (s) { return '<span class="ai-chip">' + esc(s.t) + '</span>'; }).join('') || '—') + '</div>';
  if (!R.list.length) return h + '<div class="ai-empty">没有找到符合的疾病。换个说法，或多写几个症状、体征、检查结果再试。</div>';
  R.list.forEach(function (x, i) {
    var u = x.u, ddx = u.secs.filter(function (s) { return s.kind === 'ddx'; }), rx = u.secs.filter(function (s) { return s.kind === 'rx'; }),
      clin = u.secs.filter(function (s) { return /临床表现|表现|症状|体征/.test(s.t); }), dx = u.secs.filter(function (s) { return /诊断/.test(s.t) && s.kind !== 'ddx'; });
    h += '<div class="ai-card ' + (i === 0 ? 'ai-first' : '') + '"><div class="ai-ch"><h3>' + (i + 1) + '. ' + esc(u.title) + '<small>' + u.sys.icon + ' ' + esc(u.sys.name) + '</small></h3>' +
      '<span class="ai-pct">符合度 ' + pct(x.score) + '%<span class="ai-bar"><i style="width:' + pct(x.score) + '%"></i></span></span></div>' +
      '<dl class="ai-row"><dt>依据</dt><dd>' + x.hit.map(function (m) { return '<span class="ai-chip" title="' + esc(m.u) + '">' + esc(m.p) + '<small>' + esc(m.sec) + '</small></span>'; }).join('') + '</dd>' +
      (x.miss.length ? '<dt>未涉及</dt><dd>' + x.miss.map(function (m) { return '<span class="ai-chip miss">' + esc(m) + '</span>'; }).join('') + '</dd>' : '') + '</dl>' +
      (clin.length ? '<details' + (i === 0 ? ' open' : '') + '><summary>临床表现</summary><div class="lecture">' + clin.map(function (s) { return md(s.md); }).join('') + '</div></details>' : '') +
      (dx.length ? '<details><summary>诊断要点</summary><div class="lecture">' + dx.map(function (s) { return (dx.length > 1 ? '<h3>' + esc(s.t) + '</h3>' : '') + md(s.md); }).join('') + '</div></details>' : '') +
      (ddx.length ? '<details><summary>鉴别诊断</summary><div class="lecture">' + ddx.map(function (s) { return md(s.md); }).join('') + '</div></details>' : '') +
      (rx.length ? '<details><summary>治疗与用药</summary><div class="lecture">' + rx.map(function (s) { return '<h3>' + esc(s.t) + '</h3>' + md(s.md); }).join('') + '</div></details>' : '') +
      '<p style="margin:10px 0 0;font-size:14px"><a href="' + u.href + '">去看讲义 →</a>　<a href="' + u.href + '/quiz">做本章自测 →</a></p></div>';
  });
  return h;
}

function disHtml(u) {
  var order = ['clin', 'gen', 'ddx', 'rx'];
  return '<div class="ai-card ai-first"><div class="ai-ch"><h3>' + esc(u.title) + '<small>' + u.sys.icon + ' ' + esc(u.sys.name) + '</small></h3><a href="' + u.href + '" style="font-size:14px">去看完整讲义 →</a></div>' +
    u.secs.map(function (s) {
      var open = /临床表现|诊断$|鉴别诊断/.test(s.t) || s.t === '概述';
      return '<details' + (open ? ' open' : '') + '><summary>' + esc(s.t) + '</summary><div class="lecture">' + md(s.md) + '</div></details>';
    }).join('') +
    '<p style="margin:12px 0 0;font-size:14px"><a href="' + u.href + '/keys">重点提示 →</a>　<a href="' + u.href + '/quiz">章节自测 →</a></p></div>';
}

function drugHtml(q) {
  var k = half(q).replace(FILLER, '').trim(), R = findDrug(k);
  if (!R.length) return '<div class="ai-sec">药物查询</div><div class="ai-empty">讲义里没有找到「' + esc(k) + '」。可以试试通用名（如“阿司匹林”而不是商品名）。</div>';
  var re = new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  return '<div class="ai-sec">药物查询：' + esc(k) + '</div><p class="ai-parse">在 ' + R.length + ' 个章节中出现，治疗用药部分优先显示。</p>' +
    R.slice(0, 20).map(function (x, i) {
      var ls = x.lines.slice().sort(function (a, b) { return (b.kind === 'rx') - (a.kind === 'rx'); });
      return '<div class="ai-card' + (i === 0 ? ' ai-first' : '') + '"><div class="ai-ch"><h3>' + esc(x.u.title) + '<small>' + x.u.sys.icon + ' ' + esc(x.u.sys.name) + '</small></h3><a href="' + x.u.href + '" style="font-size:14px">去看讲义 →</a></div>' +
        ls.slice(0, 6).map(function (l) {
          var txt = l.l.replace(/^[-|>]\s*/, '').replace(/\|/g, '　'); if (txt.length > 260) { var p = txt.indexOf(k); txt = (p > 100 ? '…' : '') + txt.slice(Math.max(0, p - 100), p + 160) + '…'; }
          return '<div class="ai-hit"><small>' + esc(l.sec) + '</small>' + inline(txt).replace(re, '<mark>' + esc(k) + '</mark>') + '</div>';
        }).join('') + (ls.length > 6 ? '<div class="ai-hit"><small>还有 ' + (ls.length - 6) + ' 处，见讲义原文</small></div>' : '') + '</div>';
    }).join('');
}

function namesHtml(q) {
  var k = half(q).replace(FILLER, '').trim(), R = findDisease(k);
  if (!R.length) return '';
  if (R[0].s >= 0.99 && (!R[1] || R[1].s < 0.99)) return disHtml(R[0].u);
  return '<div class="ai-sec">相关疾病</div><div class="ai-list">' + R.slice(0, 12).map(function (x) {
    return '<a class="ai-item" data-ai="dis" data-k="' + KB.units.indexOf(x.u) + '">' + esc(x.u.title) + '<small>' + esc(x.u.sys.name) + (x.via ? ' · ' + esc(x.via) : '') + '</small></a>'; }).join('') + '</div>';
}

function run() {
  var t = $('#ai-q'); st.q = (t ? t.value : st.q).trim();
  if (!st.q) { if (t) t.focus(); return; }
  build(); st.hist = [];
  var q = st.q, h = '';
  if (st.mode === 'diag') h = diagHtml(q);
  else if (st.mode === 'dis') h = namesHtml(q) || '<div class="ai-empty">没有找到这个病名，换个叫法试试（如“慢阻肺”→“慢性阻塞性肺疾病”）。</div>';
  else if (st.mode === 'drug') h = drugHtml(q);
  else {
    var core = half(q).replace(FILLER, '').trim(), segN = half(q).split(/[，,、；;。\s]+/).filter(Boolean).length;
    var wantDrug = /用法|用量|剂量|怎么用|如何用|不良反应|禁忌|适应证|药/.test(q);
    var dis = findDisease(core), exact = dis.length && dis[0].s >= 0.99;
    if (segN >= 2 && !exact) h = diagHtml(q);
    else if (exact && !wantDrug) h = disHtml(dis[0].u);
    else {
      var drugs = findDrug(core), rxHits = drugs.filter(function (x) { return x.rx; }).length;
      if (core.length >= 2 && (wantDrug || rxHits >= 2) && drugs.length) h = drugHtml(core);
      else {
        h = namesHtml(core);
        var d = diagnose(q, 5); if (d.list.length) h += diagHtml(q).replace('可能的诊断', '按症状检索');
        if (!h && drugs.length) h = drugHtml(core);
      }
    }
    if (!h) h = '<div class="ai-empty">没有找到相关内容。可以输入病名、药名，或者用逗号隔开的一组症状。</div>';
  }
  st.out = h; page();
  var o = $('#ai-out'); if (o) o.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function onClick(e) {
  if (!isAI()) return;
  var b = e.target.closest('[data-ai]'); if (!b) return;
  var a = b.getAttribute('data-ai'), k = b.getAttribute('data-k');
  var t = $('#ai-q'); if (t) st.q = t.value;
  if (a === 'mode') { st.mode = k; page(); }
  else if (a === 'go') run();
  else if (a === 'ex') { st.q = b.textContent; if (t) t.value = st.q; run(); }
  else if (a === 'dis') { st.hist.push(st.out); st.out = disHtml(KB.units[+k]); page(); }
  else if (a === 'back') { st.out = st.hist.pop() || ''; page(); }
}

function sync() {
  var m = main(); if (!m) return;
  if (isAI()) {
    if (!document.getElementById('ai-root')) {
      var tail = decodeURIComponent(location.hash.replace(/^#\/ai\/?/, ''));
      document.body.className = 'r-ai';
      [].forEach.call(document.querySelectorAll('[data-nav]'), function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === 'ai'); });
      if (tail && tail !== st.q) { st.q = tail; page(); run(); } else page();
    } else { var l = document.getElementById('ai-load'), r = ready(); if (l && r.all) l.remove(); else if (l) l.textContent = '内容还在后台加载（' + r.a + ' / ' + r.b + ' 个系统），结果可能不全，稍等几秒再查更准确。'; }
  } else if (!/^#\/./.test(location.hash) && m.querySelector('.doors') && !m.querySelector('.ai-door')) {
    var d = document.createElement('a'); d.className = 'ai-door'; d.href = '#/ai';
    d.innerHTML = '🤖 <b>智能助手</b>　输入症状、体征或检查结果，按讲义列出可能的诊断、鉴别诊断和常用药物；也能直接查疾病、查药物。<span class="ai-link">去试试 →</span>';
    var doors = m.querySelector('.doors'); doors.parentNode.insertBefore(d, doors.nextSibling);
  }
}

function init() {
  var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  var nav = document.querySelector('.top-nav');
  if (nav && !nav.querySelector('[data-nav=ai]')) { var a = document.createElement('a'); a.href = '#/ai'; a.setAttribute('data-nav', 'ai'); a.textContent = '智能助手'; nav.appendChild(a); }
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', function (e) { if (e.target && e.target.id === 'ai-q' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } });
  window.addEventListener('hashchange', function () { setTimeout(sync, 0); });
  // app.js 在后台加载完一个系统后会重画页面；用户正在看助手时，把助手页面放回来
  new MutationObserver(function () { sync(); }).observe(main(), { childList: true });
  sync();
}
window.IM_AI = { build: build, diagnose: diagnose, findDisease: findDisease, findDrug: findDrug, KB: KB };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
