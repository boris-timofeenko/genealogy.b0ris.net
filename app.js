/* Просмотрщик рода: схема Graphviz (tree-full.svg / tree-confirmed.svg) + карточки из data.json.
   Адрес страницы — что открыто: #P0025, #F0007, #D23, #H12, #K01, #e=F0007-P0026 (ребро), #list=people. */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);
const store = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }};

let D = null;                     // data.json
let mode = store.get("tree-mode") === "full" ? "full" : "confirmed";   // по умолчанию — подтверждённое; выбор посетителя запоминается
const svgs = {};                  // mode -> текст SVG
let svg = null, vb = null, base = null;
let current = null;               // что открыто в панели
let mobile = matchMedia("(max-width: 760px)").matches;
matchMedia("(max-width: 760px)").addEventListener("change", e => { mobile = e.matches; });

/* ================================================================ данные */
function A(id) { return (D.alias && D.alias[id]) || id; }
function P(id) { return D.persons[A(id)]; }
function nameOf(p, short) {
  if (!p) return "?";
  const n = (p.names || [])[0] || {};
  const s = [n.f, n.i, n.o].filter(Boolean).join(" ");
  if (!s) return p.stub ? "имя неизвестно" : "без имени";
  return short ? [n.i, n.o].filter(Boolean).join(" ") || s : s;
}
const KIND_RU = {"при рождении": "при рождении", "по мужу": "по мужу", "вариант": "вариант", "прозвище": "прозвище"};
function norm(s) {
  return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[іїи]/g, "и").replace(/є/g, "е").replace(/ґ/g, "г")
    .replace(/[ʼ'’`]/g, "").replace(/й/g, "и");
}
function personIndex() {
  return Object.values(D.persons).map(p => ({id: p.id, p,
    key: norm([p.id, ...(p.names || []).map(n => [n.f, n.i, n.o].join(" "))].join(" "))}));
}
let PIDX = null;

// где человек ребёнок и где родитель
let childOf = {}, parentIn = {};
function indexFamilies() {
  childOf = {}; parentIn = {};
  for (const f of Object.values(D.families)) {
    for (const r of ["husband", "wife"]) if (f[r]) (parentIn[f[r]] = parentIn[f[r]] || []).push(f.id);
    for (const c of f.children || []) (childOf[c.who] = childOf[c.who] || []).push({fam: f.id, c});
  }
  // семьи человека — по номеру брака, остальные после
  for (const [pid, fams] of Object.entries(parentIn)) {
    const n = fid => { const f = D.families[fid], o = f.order || {}; return (f.husband === pid ? o.husband : o.wife) || 99; };
    fams.sort((a, b) => n(a) - n(b) || a.localeCompare(b));
  }
}
const REL = {от_жены: "ребёнок жены от другого брака", от_мужа: "ребёнок мужа от другого брака", приёмный: "приёмный", воспитанник: "воспитанник"};
function relTag(c) { return c.rel ? ` <span class="what">(${esc(REL[c.rel] || c.rel)})</span>` : ""; }
function marriageNo(f, pid) {
  const o = f.order; if (!o) return "";
  const n = f.husband === pid ? o.husband : f.wife === pid ? o.wife : null;
  return n ? ` <span class="what">брак ${n}-й</span> ${st(o)}` : "";
}

/* ================================================================ мелкие куски разметки */
function st(c) {
  if (!c || !c.status) return "";
  const p = c.status === "ГИП" ? (typeof c.p === "number" ? ` ${c.p}%` : " ?") : (typeof c.p === "number" && c.p < 100 ? ` ${c.p}%` : "");
  const title = {ДОК: "прямо сказано в документе", СВИД: "со слов человека", ВЫВОД: "следует из нескольких источников",
                 ГИП: "гипотеза", ОТВЕРГНУТО: "проверено и опровергнуто"}[c.status] || "";
  return `<span class="st st-${esc(c.status)}" title="${title}">${esc(c.status)}${p}</span>`;
}
function pLink(id, short) {
  const p = P(id);
  if (!p) return `<span>${esc(id)}</span>`;
  return `<a href="#${p.id}" class="plink">${esc(nameOf(p, short))}</a>${p.life ? ` <span class="id">${esc(p.life)}</span>` : ""}`;
}
function srcTitle(id) { const s = D.sources[id]; return s ? s.title || id : id; }
function refLink(id) {
  if (D.sources[id]) return `<a href="#${esc(id)}" class="ref" title="${esc(srcTitle(id))}">${esc(id)}</a>`;
  return esc(id);
}
function hypLinks(h) {
  return String(h).replace(/H\d{2,3}/g, x => D.hypotheses[x] ? `<a href="#${x}" class="ref">${x}</a>` : x);
}
function claimBlock(c, opts = {}) {
  if (!c) return "";
  let h = "";
  if (c.why) h += `<div class="why">${esc(c.why)}</div>`;
  if (c.hyp) h += `<div class="why">Гипотеза: ${hypLinks(c.hyp)}</div>`;
  const refs = c.refs || [];
  const detailed = refs.filter(r => r.where || r.gives || r.quote);
  const plain = refs.filter(r => !(r.where || r.gives || r.quote));
  if (plain.length) h += `<div class="why">Источники: ${plain.map(r => refLink(r.src)).join(", ")}</div>`;
  for (const r of detailed) {
    h += `<div class="cite">${refLink(r.src)}${r.where ? `, ${esc(r.where)}` : ""}${r.gives ? ` — ${esc(r.gives)}` : ""}` +
         `${r.quote ? `<br><q>${esc(r.quote)}</q>` : ""}</div>`;
  }
  if (opts.thumbs) h += srcThumbs(refs.map(r => r.src));
  return h;
}
function placeName(k) { const p = D.places[k]; return p ? p.name + (p.now ? ` (${p.now})` : "") : k; }
function eventRow(e, subject) {
  const what = esc(e.type || "событие");
  const parts = [e.date && `<span class="when">${esc(e.date)}${e.julian ? " (ст. ст.)" : ""}</span>`,
                 e.place && esc(placeName(e.place))].filter(Boolean).join(", ");
  return `<div class="ev ${e.status === "ОТВЕРГНУТО" ? "rejected" : ""}">
    <div><span class="what">${what}</span>${parts ? " · " + parts : ""} ${st(e)}</div>
    ${e.desc ? `<div>${esc(e.desc)}</div>` : ""}${claimBlock(e)}</div>`;
}
function thumbOf(sid) { const s = D.sources[sid]; return s && s.images && s.images[0]; }
function srcList(ids) {
  ids = [...new Set(ids)].filter(id => D.sources[id]).sort(byId);
  if (!ids.length) return "";
  return `<ul class="srcs">${ids.map(id => {
    const s = D.sources[id], t = thumbOf(id);
    return `<li>${t ? `<img src="${esc(t.thumb)}" alt="" loading="lazy">` : `<span class="ph">${esc(id)}</span>`}
      <a href="#${esc(id)}"><div class="t"><b>${esc(id)}</b> ${esc(s.title || "")}</div>
      <div class="id">${esc([s.kind, s.date, s.origin].filter(Boolean).join(" · "))}${s.images ? ` · ${s.images.length} фото` : ""}</div></a></li>`;
  }).join("")}</ul>`;
}
function srcThumbs(ids) {
  const imgs = [];
  for (const id of [...new Set(ids)]) for (const im of (D.sources[id] || {}).images || []) imgs.push({...im, sid: id});
  if (!imgs.length) return "";
  const key = gallery(imgs);
  return `<div class="thumbs">${imgs.map((im, i) => `<figure data-g="${key}" data-i="${i}"><img src="${esc(im.thumb)}" alt="" loading="lazy">
    <figcaption>${esc(im.sid)} · ${esc(im.name)}</figcaption></figure>`).join("")}</div>`;
}
function byId(a, b) { return a.localeCompare(b, "ru", {numeric: true}); }
const galleries = {};
let gN = 0;
function gallery(list) { const k = "g" + (++gN); galleries[k] = list; return k; }

/* ================================================================ карточки */
function personCard(id) {
  const p = P(id);
  if (!p) return notFound(id);
  const main = (p.names || [])[0] || {};
  const other = (p.names || []).slice(1);
  let h = `<div class="pers">${p.portrait ? `<img class="portrait" src="${esc(p.portrait.thumb)}" alt="" data-full="${esc(p.portrait.full)}" data-src="${esc(p.portrait.src || "")}">` : ""}
    <div><h1>${esc(nameOf(p))} <span class="id">${p.id}</span></h1>
    <div class="sub">${esc(p.life || "")}${p.living ? (p.life ? " · " : "") + (p.sex === "ж" ? "жива" : "жив") : ""}</div>
    <div class="chips">${(p.clusters || []).map(k => `<a class="chip" href="#${k}" title="${esc((D.clusters[k] || {}).name)}">${k} ${esc(((D.clusters[k] || {}).name || "").split(" (")[0])}</a>`).join("")}</div></div></div>`;
  if (main.kind || other.length) {
    h += `<div>${(p.names || []).map(n => `<div class="who">${esc([n.f, n.i, n.o].filter(Boolean).join(" "))}` +
      `${n.kind ? ` <span class="id">${esc(KIND_RU[n.kind] || n.kind)}</span>` : ""}${(n.refs || []).map(r => " " + refLink(r.src)).join("")}</div>`).join("")}</div>`;
  }
  if (!inTree(p.id)) h += `<div class="note">В подтверждённом дереве этого человека нет: родство держится на гипотезе или не связано с Борисом Ивановичем.</div>`;

  // родители
  const par = childOf[p.id] || [];
  if (par.length) {
    h += `<h2>Родители</h2>`;
    for (const {fam, c} of par) {
      const f = D.families[fam];
      h += `<div class="fam ${c.status === "ОТВЕРГНУТО" ? "rejected" : ""}"><div class="who"><a href="#e=${fam}-${p.id}" class="ref">связь</a> ${st(c)} · <a href="#${fam}" class="ref">${fam}</a></div>
        ${f.husband ? `<div class="who">${{от_жены: "отчим", приёмный: "приёмный отец", воспитанник: "воспитатель"}[c.rel] || "отец"}: ${pLink(f.husband)}</div>` : ""}${f.wife ? `<div class="who">${{от_мужа: "мачеха", приёмный: "приёмная мать", воспитанник: "воспитательница"}[c.rel] || "мать"}: ${pLink(f.wife)}</div>` : ""}
        ${claimBlock(c)}</div>`;
    }
  }
  // супруги и дети
  const fams = parentIn[p.id] || [];
  if (fams.length) {
    h += `<h2>Семьи</h2>`;
    for (const fid of fams) {
      const f = D.families[fid];
      const sp = f.husband === p.id ? f.wife : f.husband;
      h += `<div class="fam"><div class="who">${sp ? (f.husband === p.id ? "жена: " : "муж: ") + pLink(sp) : "супруг(а) неизвестен(на)"}
          ${st(f.union)}${marriageNo(f, p.id)} <a href="#${fid}" class="ref">${fid}</a></div>`;
      const kids = f.children || [];
      if (kids.length) h += `<div class="kids">${kids.map(c => `<div class="who ${c.status === "ОТВЕРГНУТО" ? "rejected" : ""}">${pLink(c.who)}${relTag(c)} <a href="#e=${fid}-${c.who}" title="на чём держится">${st(c)}</a></div>`).join("")}</div>`;
      h += `</div>`;
    }
  }
  // вероятно, тот же человек под другим номером: его детей и родителей показываем и здесь
  const sameAs = (p.links || []).map(l => ({...l, other: l.to})).concat(Object.values(D.persons).flatMap(q =>
    (q.links || []).filter(l => l.to === p.id && q.id !== p.id).map(l => ({...l, other: q.id}))))
    .filter(l => l.how === "то же лицо" && l.status !== "ОТВЕРГНУТО" && typeof l.p === "number" && l.p >= 50 && D.persons[l.other]);
  for (const l of sameAs) {
    const kids = Object.values(D.families).filter(f => f.husband === l.other || f.wife === l.other)
      .flatMap(f => (f.children || []).filter(c => c.status !== "ОТВЕРГНУТО").map(c => c.who));
    const par = Object.values(D.families).filter(f => (f.children || []).some(c => c.who === l.other && c.status !== "ОТВЕРГНУТО"))
      .flatMap(f => [f.husband, f.wife].filter(Boolean));
    if (!kids.length && !par.length) continue;
    h += `<h2>${l.p >= 90 ? "Вероятно" : "Возможно"}, это один человек с ${pLink(l.other)} ${st(l)}</h2><div class="fam">`;
    if (par.length) h += `<div class="who">тогда родители: ${par.map(pLink).join(", ")}</div>`;
    if (kids.length) h += `<div class="who">тогда дети: ${kids.map(pLink).join(", ")}</div>`;
    h += `</div>`;
  }
  // связи вне семей
  const links = (p.links || []).concat(Object.values(D.persons).flatMap(q => (q.links || []).filter(l => l.to === p.id && q.id !== p.id)
    .map(l => ({...l, to: q.id, back: true}))));
  if (links.length) {
    h += `<h2>Другие связи</h2>`;
    for (const l of links) {
      const what = l.back ? `${pLink(l.to)} — <span class="what">«${esc(l.how)}»</span> по отношению к этому человеку`
                          : `<span class="what">«${esc(l.how)}»</span> по отношению к ${pLink(l.to)}`;
      h += `<div class="ev ${l.status === "ОТВЕРГНУТО" ? "rejected" : ""}"><div>${what} ${st(l)} <a href="#e=${p.id}-${l.to}" class="ref">подробнее</a></div>${claimBlock(l)}</div>`;
    }
  }
  if ((p.events || []).length) {
    h += `<h2>События</h2>` + [...p.events].sort((a, b) => (a.sort || "9999").localeCompare(b.sort || "9999")).map(e => eventRow(e)).join("");
  }
  if (p.notes) h += `<h2>Заметки</h2>${p.notes}`;
  if (p.see) h += `<div class="why">См. также в материалах: ${esc(p.see)}</div>`;
  // документы
  const ids = new Set(p.refs || []);
  for (const e of p.events || []) for (const r of e.refs || []) ids.add(r.src);
  for (const n of p.names || []) for (const r of n.refs || []) ids.add(r.src);
  for (const [sid, s] of Object.entries(D.sources)) if ((s.mentions || []).includes(p.id)) ids.add(sid);
  if (ids.size) h += `<h2>Документы и свидетельства (${[...ids].filter(i => D.sources[i]).length})</h2>${srcThumbs([...ids])}${srcList([...ids])}`;
  return {html: h, select: [p.id]};
}

function familyCard(fid) {
  const f = D.families[fid];
  if (!f) return notFound(fid);
  let h = `<h1>Семья <span class="id">${fid}</span></h1>
    <div class="who">муж: ${f.husband ? pLink(f.husband) + marriageNo(f, f.husband) : "неизвестен"}</div>
    <div class="who">жена: ${f.wife ? pLink(f.wife) + marriageNo(f, f.wife) : "неизвестна"}</div>`;
  if (f.union) h += `<h2>Союз ${st(f.union)}</h2>${claimBlock(f.union, {thumbs: true})}`;
  if ((f.events || []).length) h += `<h2>События</h2>` + f.events.map(e => eventRow(e)).join("");
  if ((f.children || []).length) {
    h += `<h2>Дети</h2>` + f.children.map(c => `<div class="ev ${c.status === "ОТВЕРГНУТО" ? "rejected" : ""}"><div>${pLink(c.who)}${relTag(c)} ${st(c)} <a href="#e=${fid}-${c.who}" class="ref">подробнее</a></div>${claimBlock(c)}</div>`).join("");
  }
  if (f.notes) h += `<h2>Заметки</h2>${f.notes}`;
  return {html: h, select: [fid], hl: [f.husband, f.wife, ...(f.children || []).map(c => c.who)].filter(Boolean)};
}

function edgeCard(a, b) {
  a = A(a); b = A(b);
  // семья -> ребёнок
  if (D.families[a]) {
    const f = D.families[a];
    const c = (f.children || []).find(x => x.who === b);
    if (c) {
      const p = P(b);
      const rel = p && p.sex === "ж" ? "дочь" : p && p.sex === "м" ? "сын" : "ребёнок";
      const h = `<h1>${rel[0].toUpperCase() + rel.slice(1)}: ${esc(nameOf(p))}</h1>
        <div class="sub">${rel} в семье <a href="#${a}" class="ref">${a}</a> ${st(c)}</div>
        <div class="who">${f.husband ? "отец: " + pLink(f.husband) : ""}</div><div class="who">${f.wife ? "мать: " + pLink(f.wife) : ""}</div>
        <div class="who">${rel}: ${pLink(b)}</div>
        <h2>На чём держится</h2>${claimBlock(c, {thumbs: true}) || `<div class="why">Обоснование не записано.</div>`}
        ${srcList((c.refs || []).map(r => r.src))}`;
      return {html: h, select: [`${a}->${b}`, b], hl: [f.husband, f.wife].filter(Boolean)};
    }
  }
  // супруг -> семья
  if (D.families[b] && (D.families[b].husband === a || D.families[b].wife === a)) {
    const f = D.families[b];
    const u = f.union || {};
    const marr = (f.events || []).filter(e => e.type === "брак");
    const h = `<h1>Брак: ${esc(nameOf(P(f.husband)))} и ${esc(nameOf(P(f.wife)))}</h1>
      <div class="sub">Союз в семье <a href="#${b}" class="ref">${b}</a> ${st(u)}</div>
      <div class="who">муж: ${f.husband ? pLink(f.husband) : "неизвестен"}</div><div class="who">жена: ${f.wife ? pLink(f.wife) : "неизвестна"}</div>
      <h2>На чём держится</h2>${claimBlock(u, {thumbs: true}) || ""}${marr.map(e => eventRow(e)).join("")}
      ${srcList([...(u.refs || []), ...marr.flatMap(e => e.refs || [])].map(r => r.src))}`;
    return {html: h, select: [`${a}->${b}`, b], hl: [f.husband, f.wife].filter(Boolean)};
  }
  // связь человек — человек
  const pa = P(a), pb = P(b);
  if (pa && pb) {
    const ls = (pa.links || []).filter(l => l.to === b).concat((pb.links || []).filter(l => l.to === a));
    let h = `<h1>${esc(nameOf(pa))} и ${esc(nameOf(pb))}</h1><div class="who">${pLink(a)}</div><div class="who">${pLink(b)}</div>`;
    for (const l of ls) h += `<h2>${esc(l.how)} ${st(l)}</h2>${claimBlock(l, {thumbs: true})}`;
    if (!ls.length) h += `<div class="why">Прямой записи о связи нет.</div>`;
    return {html: h, select: [`${a}->${b}`, `${b}->${a}`, a, b]};
  }
  return notFound(`${a}–${b}`);
}

function sourceCard(sid) {
  const s = D.sources[sid];
  if (!s) return notFound(sid);
  let h = `<h1>${esc(s.title || sid)} <span class="id">${sid}</span></h1>
    ${s.origin ? `<div class="origin"><b>Откуда:</b> ${esc(s.origin)}${s.archive_site ? ` · <a href="${esc(s.archive_site)}" target="_blank" rel="noopener">сайт архива</a>` : ""}</div>` : `<div class="origin">Откуда — не записано в карточке источника.</div>`}`;
  const meta = [["Вид", s.kind], ["Дата", s.date]].filter(x => x[1]);
  h += `<dl class="meta">${meta.map(([k, v, raw]) => `<dt>${k}</dt><dd>${raw ? v : esc(v)}</dd>`).join("")}</dl>`;
  if ((s.online || []).length) {
    h += `<h2>Онлайн</h2>` + s.online.map(o => `<div class="who">${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.res || "ссылка")}</a>` : esc(o.res || "")}
      ${o.file ? `<span class="id">${esc(o.file)}</span>` : ""}${o.where ? ` — ${esc(o.where)}` : ""}</div>`).join("");
  }
  if ((s.images || []).length) {
    const key = gallery(s.images.map(im => ({...im, sid})));
    h += `<h2>Копии (${s.images.length})</h2><div class="thumbs">${s.images.map((im, i) => `<figure data-g="${key}" data-i="${i}"><img src="${esc(im.thumb)}" alt="" loading="lazy"><figcaption>${esc(im.name)}</figcaption></figure>`).join("")}</div>`;
  }
  for (const f of s.files || []) {
    if (/\.(m4a|mp3|ogg|wav)$/i.test(f.url)) h += `<h2>Запись</h2><audio controls preload="none" src="${esc(f.url)}"></audio>`;
    else h += `<div class="who"><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a> <span class="id">${(f.size / 1e6).toFixed(1)} МБ</span></div>`;
  }
  if (s.section) h += `<h2>Из реестра документов</h2>${s.head ? `<p><b>${esc(s.head)}</b></p>` : ""}${s.section}`;
  if (s.text) h += `<h2>Текст${s.text_link ? ` <span class="id">${s.text_link}</span>` : ""}</h2>${s.text}`;
  for (const t of s.transcripts || []) h += `<details><summary>Транскрипт: ${esc(t.name)}</summary><pre>${esc(t.text)}</pre></details>`;
  if (s.notes) h += `<h2>Заметки</h2>${s.notes}`;
  const ppl = (s.mentions || []).filter(x => D.persons[x]);
  if (ppl.length) h += `<h2>Люди (${ppl.length})</h2>` + ppl.map(x => `<div class="who">${pLink(x)} <span class="id">${x}</span></div>`).join("");
  const fams = (s.mentions || []).filter(x => D.families[x]);
  if (fams.length) h += `<div class="why">Семьи: ${fams.map(x => `<a href="#${x}" class="ref">${x}</a>`).join(", ")}</div>`;
  return {html: h, hl: ppl};
}

function hypCard(hid) {
  const t = D.hypotheses[hid];
  let h = `<h1>Гипотеза ${hid}</h1>`;
  const who = [];
  for (const p of Object.values(D.persons)) {
    for (const e of p.events || []) if (String(e.hyp || "").includes(hid)) who.push([p.id, `${e.type} ${e.date || ""}`, e]);
    for (const l of p.links || []) if (String(l.hyp || "").includes(hid)) who.push([p.id, `${l.how}: ${nameOf(P(l.to))}`, l]);
  }
  for (const f of Object.values(D.families)) {
    if (String((f.union || {}).hyp || "").includes(hid)) who.push([f.husband || f.wife, `брак (${f.id})`, f.union]);
    for (const c of f.children || []) if (String(c.hyp || "").includes(hid)) who.push([c.who, `ребёнок в ${f.id}`, c]);
  }
  if (who.length) h += `<h2>Утверждения в базе</h2>` + who.map(([id, what, c]) => `<div class="who">${pLink(id)} — ${esc(what)} ${st(c)}</div>`).join("");
  h += t ? `<h2>Из файла гипотез</h2>${t}` : `<div class="why">В 04-hypotheses.md не найдено.</div>`;
  return {html: h, hl: who.map(w => w[0]).filter(Boolean)};
}

function clusterCard(k) {
  const c = D.clusters[k];
  if (!c) return notFound(k);
  const ppl = Object.values(D.persons).filter(p => (p.clusters || []).includes(k));
  return {html: `<h1>${k} · ${esc(c.name)}</h1><p>${esc(c.desc || "")}</p><h2>Люди (${ppl.length})</h2>${peopleList(ppl)}`, hl: ppl.map(p => p.id)};
}

function peopleList(ppl) {
  return `<ul class="plist">${ppl.sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ru")).map(p =>
    `<li><a href="#${p.id}">${esc(nameOf(p))}</a><span class="id">${esc(p.life || "")}</span><span class="id">${p.id}</span></li>`).join("")}</ul>`;
}

function listCard(which) {
  const tabs = `<div class="tabs">${[["people", "Люди"], ["docs", "Документы"], ["hyp", "Гипотезы"], ["files", "Файлы"]].map(([k, t]) =>
    `<a href="#list=${k}" class="${k === which ? "on" : ""}">${t}</a>`).join("")}</div>`;
  if (which === "docs") {
    const ids = Object.keys(D.sources).sort(byId);
    const docs = ids.filter(i => i.startsWith("D")), mem = ids.filter(i => !i.startsWith("D"));
    return {html: `${tabs}<h1>Документы (${docs.length})</h1>${srcList(docs)}<h2>Воспоминания и рассказы (${mem.length})</h2>${srcList(mem)}`};
  }
  if (which === "files") {
    const all = Object.keys(D.texts || {});
    const root = all.filter(r => !r.includes("/") || r.startsWith("data/")), rep_ = all.filter(r => r.includes("/reports/")),
          rest = all.filter(r => !root.includes(r) && !rep_.includes(r));
    const li = list => `<ul class="plist">${list.map(r => `<li><a href="#doc=${esc(r)}">${esc(fileTitle(r))}</a><span class="id">${esc(r.split("/").pop())}</span></li>`).join("")}</ul>`;
    return {html: `${tabs}<h1>Файлы базы</h1><p class="why">Рассуждения, журналы поиска и тексты, на которые ссылаются карточки.</p>
      <h2>Основные</h2>${li(root)}<h2>Журналы поиска (${rep_.length})</h2>${li(rep_.reverse())}${rest.length ? `<h2>Прочее</h2>${li(rest)}` : ""}`};
  }
  if (which === "hyp") {
    const ids = Object.keys(D.hypotheses).sort(byId);
    return {html: `${tabs}<h1>Гипотезы (${ids.length})</h1><ul class="plist">${ids.map(h => {
      const tmp = document.createElement("div"); tmp.innerHTML = D.hypotheses[h];
      const txt = tmp.textContent.replace(/\s+/g, " ").trim();
      const i = txt.indexOf(h);
      return `<li><a href="#${h}"><b>${h}</b> ${esc(txt.slice(i >= 0 ? i + h.length : 0).replace(/^[.\s|]+/, "").slice(0, 140))}…</a></li>`;
    }).join("")}</ul>`};
  }
  const groups = {};
  for (const p of Object.values(D.persons)) (groups[(p.clusters || ["—"])[0]] = groups[(p.clusters || ["—"])[0]] || []).push(p);
  let h = `${tabs}<h1>Люди (${Object.keys(D.persons).length})</h1>`;
  for (const k of Object.keys(groups).sort()) h += `<h2><a href="#${k}">${k}</a> · ${esc((D.clusters[k] || {}).name || "")} (${groups[k].length})</h2>${peopleList(groups[k])}`;
  return {html: h};
}

function aboutCard() {
  const n = Object.keys(D.persons).length, nf = Object.keys(D.families).length, ns = Object.keys(D.sources).length;
  return {html: `<h1>${esc(D.title)}</h1>
  <p>${n} человек, ${nf} семей, ${ns} документов и свидетельств. Собрано ${esc(D.built)} из базы (${esc(D.rev)}).</p>
  <h2>Как читать</h2>
  <p><b>Всё дерево</b> — все люди базы, по группам родни K01–K07, вместе с гипотезами. <b>Подтверждённое</b> — родство Бориса Ивановича (P0026), которое держится на документах, рассказах и выводах, плюс гипотезы от 90%: они нарисованы оранжевыми точками и подписаны процентом, чтобы видно было, на чём линия держится слабее всего.</p>
  <p>Нажмите на человека — откроется карточка с событиями и документами. Нажмите на линию — увидите, на чём держится эта связь. Точка между супругами — семья.</p>
  <p>${st({status: "ДОК"})} прямо сказано в документе · ${st({status: "СВИД"})} со слов человека · ${st({status: "ВЫВОД"})} следует из нескольких источников · ${st({status: "ГИП", p: 60})} гипотеза с оценкой · ${st({status: "ОТВЕРГНУТО"})} проверено и опровергнуто.</p>
  <p>Линии: сплошная — документ, рассказ или вывод; пунктир — гипотеза от 50%; точки — гипотеза ниже 50%; оранжевые точки — «возможно, то же лицо» и родство без семьи. Жирные оранжевые точки между двумя карточками друг под другом — вероятно, это один человек, и линия рода идёт через него дальше.</p>
  <p>Мышью: тянуть — двигать, колесо — масштаб. На телефоне — двумя пальцами.</p>`};
}

const FILE_TITLES = {"01-baseline.md": "Исходные сведения о семье", "02-family-tree.md": "Дерево: рассуждения по людям",
  "03-documents.md": "Реестр документов", "04-hypotheses.md": "Гипотезы и оценки", "05-request-plan.md": "План запросов",
  "06-request-letters.md": "Черновики писем в архивы", "07-negative-results.md": "Где искали и не нашли",
  "08-methods.md": "Методы поиска", "data/inbox.md": "Нестыковки и вопросы"};
function fileTitle(rel) {
  if (FILE_TITLES[rel]) return FILE_TITLES[rel];
  if (D.texts && D.texts[rel]) return D.texts[rel].replace(/[*`]/g, "");
  const m = rel.match(/reports\/(\d{4})-(\d\d)-(\d\d)-(.*)\.md$/);
  if (m) return `Журнал поиска от ${m[3]}.${m[2]}.${m[1]}: ${m[4].replace(/-/g, " ")}`;
  const src = Object.values(D.sources).find(s => s.text_file === rel || (s.transcripts || []).some(t => rel.endsWith(t.name)));
  return src ? `${src.id}: ${src.title}` : rel.split("/").pop();
}
async function textCard(rel, anchor) {
  const id = "doc=" + rel;
  current = id;
  openPanel(`<h1>${esc(fileTitle(rel))}</h1><div class="sub">Файл базы: <code>${esc(rel)}</code></div><p class="why">Загрузка…</p>`);
  select([]);
  let body;
  try { body = await fetch("texts/" + rel.replace(/\//g, "__") + ".html").then(r => { if (!r.ok) throw 0; return r.text(); }); }
  catch (e) { body = `<p>Файл не выложен.</p>`; }
  if (current !== id) return;
  const src = Object.values(D.sources).filter(s => s.text_file === rel);
  openPanel(`<h1>${esc(fileTitle(rel))}</h1><div class="sub">Файл базы: <code>${esc(rel)}</code>
    ${src.map(s => ` · источник <a href="#${s.id}" class="ref">${s.id}</a>`).join("")}</div><div class="file">${body}</div>`);
}

function notFound(id) { return {html: `<h1>${esc(id)}</h1><p>Не найдено.</p>`}; }

/* ================================================================ панель и адрес */
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  let card = null;
  if (!h) { closePanel(); select([]); return; }
  if (h.startsWith("list=")) card = listCard(h.slice(5));
  else if (h === "about") card = aboutCard();
  else if (h.startsWith("doc=")) { textCard(h.slice(4)); return; }
  else if (h.startsWith("e=")) { const [a, b] = h.slice(2).split("-"); card = edgeCard(a, b); }
  else if (/^P\d{4}$/.test(h)) {
    if (mode === "confirmed" && !inTree(A(h))) { currentSelection = {sel: [A(h)], hl: []}; showTree("full").then(route); return; }
    card = personCard(h);
  }
  else if (/^F\d{4}$/.test(h)) card = familyCard(h);
  else if (/^H\d+$/.test(h)) card = hypCard(h);
  else if (/^K\d+$/.test(h)) card = clusterCard(h);
  else if (D.sources[h]) card = sourceCard(h);
  else card = notFound(h);
  current = h;
  openPanel(card.html);
  select(card.select || [], card.hl || []);
  if (card.select && card.select.length) reveal(card.select, fromGraph);
  else if (card.hl && card.hl.length && !fromGraph) revealGroup(card.hl);
  fromGraph = false;
}
let fromGraph = false;
function go(hash, viaGraph) {
  fromGraph = !!viaGraph;
  if (location.hash === "#" + hash) route(); else location.hash = hash;
}
function openPanel(html) {
  const body = $("#panel-body");
  body.innerHTML = html;
  body.scrollTop = 0;
  $("#panel").hidden = false;
  document.body.classList.add("panel-open");
}
function closePanel() {
  $("#panel").hidden = true;
  $("#panel").classList.remove("big");
  document.body.classList.remove("panel-open");
  current = null;
}

/* ================================================================ схема */
let inTreeSet = {};
function inTree(id) { return !inTreeSet.confirmed || inTreeSet.confirmed.has(id); }

async function loadSvg(m) {
  if (!svgs[m]) svgs[m] = await fetch(FILES[m]).then(r => r.text());
  return svgs[m];
}
function idsOf(text) { return new Set([...text.matchAll(/<title>(P\d{4})<\/title>/g)].map(x => x[1])); }

async function showTree(m) {
  mode = m;
  document.body.classList.toggle("m-full", m === "full");
  document.body.classList.toggle("m-confirmed", m === "confirmed");
  $$("#mode button").forEach(b => b.setAttribute("aria-selected", b.dataset.mode === m));
  const keep = svg ? center() : null;
  const text = await loadSvg(m);
  const view = $("#view");
  if (svg) svg.remove();
  view.insertAdjacentHTML("afterbegin", text);
  svg = view.querySelector("svg");
  svg.removeAttribute("width"); svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMinYMin meet");
  base = svg.viewBox.baseVal; base = {x: base.x, y: base.y, w: base.width, h: base.height};
  // подписи элементов: <title>P0025</title>, <title>F0007&#45;&gt;P0026</title>
  for (const g of svg.querySelectorAll("g.node, g.edge")) {
    const t = g.querySelector("title");
    if (!t) continue;
    g.dataset.id = t.textContent.trim();
    t.remove();
    if (g.classList.contains("edge")) {
      const p = g.querySelector("path");
      if (p) { const hit = p.cloneNode(); hit.setAttribute("class", "hit"); hit.removeAttribute("stroke-dasharray"); g.prepend(hit); }
    } else if (/^F\d{4}$/.test(g.dataset.id)) {
      const e = g.querySelector("ellipse");
      if (e) {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("cx", e.getAttribute("cx")); c.setAttribute("cy", e.getAttribute("cy"));
        c.setAttribute("r", 9); c.setAttribute("fill", "transparent");
        g.append(c);
      }
    }
  }
  for (const t of svg.querySelectorAll("g.cluster > title, g.graph > title")) t.remove();
  if (keep && nodeEl(keep.id)) focusOn([keep.id], keep.scale);
  else home();
  select(currentSelection.sel, currentSelection.hl);
}
function nodeEl(id) { return svg && svg.querySelector(`g.node[data-id="${CSS.escape(id)}"]`); }
function edgeEl(id) { return svg && svg.querySelector(`g.edge[data-id="${CSS.escape(id)}"]`); }

let currentSelection = {sel: [], hl: []};
function select(sel, hl = []) {
  currentSelection = {sel, hl};
  if (!svg) return;
  svg.querySelectorAll(".sel, .hl").forEach(e => e.classList.remove("sel", "hl"));
  for (const id of sel) { const el = id.includes("->") ? edgeEl(id) : nodeEl(id); if (el) el.classList.add("sel"); }
  for (const id of hl) { const el = nodeEl(id); if (el && !el.classList.contains("sel")) el.classList.add("hl"); }
}

/* --- координаты */
function viewSize() { const r = $("#view").getBoundingClientRect(); return {w: r.width, h: r.height}; }
function scale() { return viewSize().w / vb.w; }
function apply() { svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); }
function setScale(s, cx, cy) {     // cx, cy — точка экрана, которая стоит на месте
  const {w, h} = viewSize();
  s = Math.max(0.05, Math.min(6, s));
  const old = scale();
  const wx = vb.x + cx / old, wy = vb.y + cy / old;
  vb = {x: wx - cx / s, y: wy - cy / s, w: w / s, h: h / s};
  apply();
}
function visibleArea() {      // часть экрана, не закрытая панелью
  const {w, h} = viewSize();
  if ($("#panel").hidden) return {x: 0, y: 0, w, h};
  const pr = $("#panel").getBoundingClientRect(), vr = $("#view").getBoundingClientRect();
  if (mobile) return {x: 0, y: 0, w, h: Math.max(120, pr.top - vr.top)};
  return {x: 0, y: 0, w: Math.max(200, pr.left - vr.left), h};
}
function bboxOf(ids) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) {
    const el = id.includes("->") ? edgeEl(id) : nodeEl(id);
    if (!el) continue;
    const b = el.getBBox();
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
  }
  if (x0 === Infinity) return null;
  // getBBox — в координатах группы graph0; у Graphviz она сдвинута transform'ом
  const g = svg.querySelector("g.graph");
  const m = g.transform.baseVal.consolidate();
  const dx = m ? m.matrix.e : 0, dy = m ? m.matrix.f : 0;
  return {x: x0 + dx, y: y0 + dy, w: x1 - x0, h: y1 - y0};
}
function focusOn(ids, s) {
  const b = bboxOf(ids);
  if (!b) return false;
  const {w, h} = viewSize(), va = visibleArea();
  s = s || Math.min(mobile ? 0.9 : 1.1, Math.max(scale(), 0.25), va.w * 0.8 / b.w, va.h * 0.8 / b.h);
  s = Math.max(s, 0.08);
  vb = {w: w / s, h: h / s, x: b.x + b.w / 2 - (va.x + va.w / 2) / s, y: b.y + b.h / 2 - (va.y + va.h / 2) / s};
  apply();
  return true;
}
function reveal(ids, keepScale) {   // показать выбранное, если оно вне видимой части или слишком мелкое
  const b = bboxOf(ids);
  if (!b || !vb) return;
  const s = scale(), va = visibleArea();
  const sx = (b.x - vb.x) * s, sy = (b.y - vb.y) * s;
  const tooSmall = !keepScale && s < 0.35 && ids.length <= 3;
  if (tooSmall || sx < va.x || sy < va.y || sx + b.w * s > va.x + va.w || sy + b.h * s > va.y + va.h)
    focusOn(ids, keepScale ? s : undefined);
}
function revealGroup(ids) {      // группу показываем, только если она помещается в читаемом масштабе
  const b = bboxOf(ids), va = visibleArea();
  if (b && Math.min(va.w * 0.9 / b.w, va.h * 0.9 / b.h) >= 0.3) reveal(ids);
}
function fit() {
  const {w, h} = viewSize();
  const s = Math.min(w / base.w, h / base.h) * 0.98;
  vb = {w: w / s, h: h / s, x: base.x - (w / s - base.w) / 2, y: base.y - (h / s - base.h) / 2};
  apply();
}
function home() { if (!focusOn([D.home], mobile ? 0.8 : 1)) fit(); }
function center() {
  if (!vb) return null;
  const {w, h} = viewSize(), s = scale();
  // ближайший к центру экрана человек
  const cx = vb.x + w / 2 / s, cy = vb.y + h / 2 / s;
  let best = null, bd = Infinity;
  const g = svg.querySelector("g.graph"), m = g.transform.baseVal.consolidate();
  const dx = m ? m.matrix.e : 0, dy = m ? m.matrix.f : 0;
  for (const n of svg.querySelectorAll("g.node")) {
    if (!/^P/.test(n.dataset.id)) continue;
    const b = n.getBBox(), d = Math.hypot(b.x + dx + b.width / 2 - cx, b.y + dy + b.height / 2 - cy);
    if (d < bd) { bd = d; best = n.dataset.id; }
  }
  const selP = (currentSelection.sel || []).find(x => /^P\d{4}$/.test(x));
  return {id: selP || best, scale: s};
}

/* --- мышь и пальцы */
function initPanZoom() {
  const view = $("#view");
  const pts = new Map();
  let start = null, moved = false, downTarget = null;
  view.addEventListener("pointerdown", e => {
    if (e.target.closest("#zoom")) return;
    view.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (pts.size === 1) { moved = false; downTarget = e.target; }
    start = snapshot();
  });
  function snapshot() {
    const arr = [...pts.values()];
    const c = arr.reduce((a, p) => ({x: a.x + p.x / arr.length, y: a.y + p.y / arr.length}), {x: 0, y: 0});
    const d = arr.length > 1 ? Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y) : 0;
    return {c, d, vb: {...vb}, s: vb ? scale() : 1};
  }
  view.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId) || !vb) return;
    pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
    const now = snapshot();
    if (Math.hypot(now.c.x - start.c.x, now.c.y - start.c.y) > 6 || pts.size > 1) { moved = true; view.classList.add("drag"); }
    if (!moved) return;
    const r = view.getBoundingClientRect();
    let s = start.s;
    if (pts.size > 1 && start.d) s = start.s * now.d / start.d;
    s = Math.max(0.05, Math.min(6, s));
    const {w, h} = viewSize();
    // точка мира под стартовым центром оказывается под текущим центром
    const wx = start.vb.x + (start.c.x - r.left) / start.s, wy = start.vb.y + (start.c.y - r.top) / start.s;
    vb = {x: wx - (now.c.x - r.left) / s, y: wy - (now.c.y - r.top) / s, w: w / s, h: h / s};
    apply();
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    view.classList.remove("drag");
    if (pts.size) { start = snapshot(); return; }
    if (!moved && downTarget) click(downTarget);
    downTarget = null;
  };
  view.addEventListener("pointerup", up);
  view.addEventListener("pointercancel", e => { pts.delete(e.pointerId); moved = true; view.classList.remove("drag"); });
  view.addEventListener("wheel", e => {
    if (!vb) return;
    e.preventDefault();
    const r = view.getBoundingClientRect();
    const k = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0025));
    setScale(scale() * k, e.clientX - r.left, e.clientY - r.top);
  }, {passive: false});
  $("#zoom").addEventListener("click", e => {
    const z = e.target.dataset.z, {w, h} = viewSize();
    if (z === "in") setScale(scale() * 1.4, w / 2, h / 2);
    if (z === "out") setScale(scale() / 1.4, w / 2, h / 2);
    if (z === "fit") fit();
  });
  addEventListener("resize", () => { if (vb) { const s = scale(); const {w, h} = viewSize(); vb.w = w / s; vb.h = h / s; apply(); } });
}
function click(target) {
  const g = target.closest && target.closest("g.node, g.edge");
  if (!g) return;
  const id = g.dataset.id;
  if (g.classList.contains("edge")) {
    const [a, b] = id.split("->");
    go(`e=${a}-${b}`, true);
  } else go(id, true);
}

/* ================================================================ поиск */
function initSearch() {
  const q = $("#q"), box = $("#results");
  let items = [], on = -1;
  const render = () => {
    box.innerHTML = items.map((it, i) => `<a href="#${it.id}" class="${i === on ? "on" : ""}">${it.html}</a>`).join("");
    box.hidden = !items.length;
  };
  q.addEventListener("input", () => {
    const t = norm(q.value.trim());
    on = -1;
    if (t.length < 2) { items = []; render(); return; }
    const words = t.split(/\s+/);
    PIDX = PIDX || personIndex();
    items = PIDX.filter(x => words.every(w => x.key.includes(w))).slice(0, 40)
      .map(x => ({id: x.id, html: `${esc(nameOf(x.p))} <small>${esc(x.p.life || "")} · ${x.id}${inTree(x.id) ? "" : " · нет в подтверждённом"}</small>`}));
    const src = Object.values(D.sources).filter(s => words.every(w => norm(s.id + " " + s.title + " " + (s.code || "")).includes(w))).slice(0, 15)
      .map(s => ({id: s.id, html: `<b>${esc(s.id)}</b> ${esc(s.title || "")}`}));
    items = items.concat(src);
    render();
  });
  q.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { on = Math.min(items.length - 1, on + 1); render(); e.preventDefault(); }
    if (e.key === "ArrowUp") { on = Math.max(0, on - 1); render(); e.preventDefault(); }
    if (e.key === "Enter" && items.length) { go(items[Math.max(0, on)].id); done(); }
    if (e.key === "Escape") done();
  });
  box.addEventListener("click", e => { if (e.target.closest("a")) done(); });
  const done = () => { items = []; render(); q.blur(); };
  document.addEventListener("pointerdown", e => { if (!e.target.closest("#search")) { items = []; render(); } });
}

/* ================================================================ картинки */
const LB = {list: [], i: 0, s: 1, x: 0, y: 0};
function openLb(list, i) {
  LB.list = list; LB.i = i;
  $("#lb").hidden = false;
  showLb();
  history.pushState({lb: 1}, "", location.hash || "#");
}
function showLb() {
  const im = LB.list[LB.i], img = $("#lb-img");
  img.onload = () => lbFit();
  img.src = im.full;
  if (img.complete) lbFit();
  $("#lb-cap").textContent = `${im.sid ? im.sid + " · " : ""}${im.name}  (${LB.i + 1}/${LB.list.length})`;
  $("#lb-open").href = im.full;
  $("#lb-prev").disabled = LB.i === 0; $("#lb-next").disabled = LB.i === LB.list.length - 1;
}
function lbFit() {
  const st = $("#lb-stage").getBoundingClientRect(), img = $("#lb-img");
  const w = img.naturalWidth || 1, h = img.naturalHeight || 1;
  LB.s = Math.min(st.width / w, st.height / h);
  LB.x = (st.width - w * LB.s) / 2; LB.y = (st.height - h * LB.s) / 2;
  lbApply();
}
function lbApply() { $("#lb-img").style.transform = `translate(${LB.x}px,${LB.y}px) scale(${LB.s})`; }
function closeLb() { if (!$("#lb").hidden) { $("#lb").hidden = true; $("#lb-img").src = ""; } }
function initLb() {
  const stage = $("#lb-stage"), pts = new Map();
  let st0 = null;
  const snap = () => {
    const a = [...pts.values()];
    const c = a.reduce((m, p) => ({x: m.x + p.x / a.length, y: m.y + p.y / a.length}), {x: 0, y: 0});
    return {c, d: a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0, s: LB.s, x: LB.x, y: LB.y, n: a.length};
  };
  let tapAt = 0;
  stage.addEventListener("pointerdown", e => {
    stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); st0 = snap();
    if (pts.size === 1) {               // двойное касание — приблизить или вернуть
      const now = Date.now();
      if (now - tapAt < 300) { const r = stage.getBoundingClientRect(); zoomLb(LB.s * 2.5 > 4 ? null : 2.5, e.clientX - r.left, e.clientY - r.top); }
      tapAt = now;
    }
  });
  stage.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
    const n = snap();
    if (n.n !== st0.n) { st0 = n; return; }
    const r = stage.getBoundingClientRect();
    const s = n.n > 1 && st0.d ? Math.max(0.05, Math.min(8, st0.s * n.d / st0.d)) : st0.s;
    const ix = (st0.c.x - r.left - st0.x) / st0.s, iy = (st0.c.y - r.top - st0.y) / st0.s;
    LB.s = s; LB.x = n.c.x - r.left - ix * s; LB.y = n.c.y - r.top - iy * s;
    lbApply();
  });
  const up = e => { pts.delete(e.pointerId); st0 = snap(); };
  stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
  stage.addEventListener("wheel", e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomLb(LB.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)) / LB.s, e.clientX - r.left, e.clientY - r.top);
  }, {passive: false});
  function zoomLb(k, cx, cy) {
    if (k === null) { lbFit(); return; }
    const s = Math.max(0.05, Math.min(8, LB.s * k));
    LB.x = cx - (cx - LB.x) * s / LB.s; LB.y = cy - (cy - LB.y) * s / LB.s; LB.s = s; lbApply();
  }
  $("#lb-prev").onclick = () => { if (LB.i > 0) { LB.i--; showLb(); } };
  $("#lb-next").onclick = () => { if (LB.i < LB.list.length - 1) { LB.i++; showLb(); } };
  $("#lb-close").onclick = () => history.back();
  addEventListener("keydown", e => {
    if ($("#lb").hidden) { if (e.key === "Escape" && !$("#panel").hidden && document.activeElement !== $("#q")) go(""); return; }
    if (e.key === "Escape") history.back();
    if (e.key === "ArrowLeft") $("#lb-prev").click();
    if (e.key === "ArrowRight") $("#lb-next").click();
  });
  addEventListener("popstate", () => closeLb());
}

/* ================================================================ запуск */
async function main() {
  D = await fetch(FILES.data).then(r => r.json());
  document.title = D.title;
  $("#home").textContent = mobile ? D.short : D.title;
  indexFamilies();
  inTreeSet.confirmed = idsOf(await loadSvg("confirmed"));
  initPanZoom(); initSearch(); initLb();
  $("#mode").addEventListener("click", e => { const m = e.target.dataset.mode; if (m && m !== mode) { store.set("tree-mode", m); showTree(m); } });
  $("#close").onclick = () => go("");
  $("#back").onclick = () => history.back();
  $("#grow").onclick = () => $("#panel").classList.toggle("big");
  $("#home").onclick = e => { e.preventDefault(); go(""); home(); };
  $("#panel-body").addEventListener("click", e => {
    const fig = e.target.closest("figure[data-g]");
    if (fig) { openLb(galleries[fig.dataset.g], +fig.dataset.i); return; }
    const pt = e.target.closest("img.portrait");
    if (pt) { openLb([{full: pt.dataset.full, name: "портрет", sid: pt.dataset.src}], 0); return; }
    const il = e.target.closest("a.imglink");
    if (il) { e.preventDefault(); openLb([{full: il.dataset.full, name: il.dataset.name}], 0); return; }
    const sw = e.target.closest("[data-mode-switch]");
    if (sw) { showTree(sw.dataset.modeSwitch); return; }
    if (e.target.closest("a[href^='#']")) fromGraph = false;
  });
  addEventListener("hashchange", () => { closeLb(); route(); });
  // человек, которого нет в подтверждённом дереве, открывается во всём
  const h = location.hash.slice(1);
  if (mode === "confirmed" && /^P\d{4}$/.test(h) && !inTree(A(h))) mode = "full";
  await showTree(mode);
  $("#loading").remove();
  if (location.hash.length > 1) route();
}
main().catch(e => { $("#loading").textContent = "Не загрузилось: " + e.message; console.error(e); });
