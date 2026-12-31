"use strict";
const $ = (id) => document.getElementById(id);
let data = { reports: {}, selected: "", order: [], excluded: [] };
let canEdit = false;
let palmsPreview;
let viewingPreview = false;
const previewOption = "palms-preview";

const labels = [
  "출석",
  "리퍼럴",
  "감사장",
  "비지터",
  "1-2-1",
  "교육 CEU",
  "스폰서",
];
const max = [10, 25, 5, 25, 20, 10, 5];
const fields = [
  "Attendance Score",
  "Referrals Given Score",
  "TYFCB Score",
  "Visitor Score",
  "121 Score",
  "CEU Score",
  "Sponsor Score",
];
const eng = [
  "Attendance",
  "Referrals",
  "TYFCB",
  "Visitors",
  "1-2-1",
  "CEU",
  "Sponsors",
];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const month = (s, d = 0) => {
  let [y, m] = s.split("-").map(Number);
  let t = new Date(Date.UTC(y, m - 1 + d, 1));
  return t.toISOString().slice(0, 7);
};
const fmt = (s) => s.replace("-", "년 ") + "월";
const cls = (n) =>
  n >= 70 ? "green" : n >= 50 ? "yellow" : n >= 30 ? "red" : "black";
const signed = (n) => (n > 0 ? "+" + n : String(n));
const mean = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
const status = (s, b = false) => {
  $("status").textContent = s;
  $("status").className = "status" + (b ? " error" : "");
};
const searchableName = (name) => name.normalize("NFC").replace(/\s+/g, "").toLowerCase();
function visibleReports() {
  return viewingPreview ? {...data.reports,[palmsPreview.key]:palmsPreview.report} : data.reports;
}
function renderScoreSearch() {
  const keyword = searchableName($("scoreName").value);
  $("calculator").classList.toggle("traffic-searching", Boolean(keyword));
  $("scoreResults").hidden = !keyword;
  if (!keyword) {
    $("scoreMatches").replaceChildren();
    $("scoreResultsCount").textContent = "";
    return;
  }
  const scope = $("scoreMonth").value;
  const reports = visibleReports();
  const months = scope ? [scope] : Object.keys(reports).sort().reverse();
  const matches = months.flatMap((key) =>
    (reports[key]?.rows || []).filter((row) => searchableName(row.name).includes(keyword))
      .map((row) => ({ key, row })),
  );
  $("scoreResultsCount").textContent = matches.length ? matches.length + "건" : "일치하는 기록이 없습니다.";
  $("scoreMatches").innerHTML = matches.map(({ key, row }) => `<article class="score-search-result">
    <div class="score-search-title"><b>${esc(row.name)} · ${fmt(key)}</b>
      <strong class="${cls(row.total)}">총 ${row.total}점</strong></div>
    <dl class="score-breakdown">${labels.map((label, index) =>
      `<div><dt>${label}</dt><dd>${row.scores[index] ?? 0}점</dd></div>`).join("")}</dl>
  </article>`).join("");
}
function render() {
  const report = document.querySelector(".report");
  const key = viewingPreview ? palmsPreview.key : data.selected;
  const r = visibleReports()[key];
  report.hidden = !r;
  $("calculator").classList.toggle("traffic-preview",viewingPreview);
  document.dispatchEvent(new Event("traffic-preview-change"));
  for (const id of ["history", "sort", "print", "scoreName", "scoreMonth"])
    $(id).disabled = !r;
  $("save").disabled = !r || viewingPreview;
  const months = Object.keys(visibleReports()).sort().reverse();
  const scope = $("scoreMonth").value;
  $("scoreMonth").innerHTML = '<option value="">전체 월</option>' +
    months.map(key => `<option value="${key}">${fmt(key)}</option>`).join("");
  $("scoreMonth").value = months.includes(scope) ? scope : "";
  const savedMonths = Object.keys(data.reports).sort().reverse();
  $("history").innerHTML = (palmsPreview
    ? `<option value="${previewOption}">${fmt(palmsPreview.key)} 배포 미리보기</option>` : "") +
    savedMonths.map(monthKey => `<option value="${monthKey}">${fmt(monthKey)} 배포</option>`).join("");
  $("history").value = viewingPreview ? previewOption : data.selected;
  renderScoreSearch();
  if (!r) return;
  const prev = data.reports[month(key, -1)];
  const old = new Map((prev?.rows || []).map(row => [searchableName(row.name),row]));
  let showReasons = !r.hideReasons;
  $("cols").innerHTML = showReasons
    ? '<col style="width:4%"><col style="width:7%"><col span="7" style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:6%"><col style="width:20%">'
    : '<col style="width:5%"><col style="width:12%"><col span="7" style="width:8%"><col span="3" style="width:9%">';
  let rows = [...r.rows],
    order = new Map(data.order.map((n, i) => [n, i]));
  let mode = $("sort").value;
  if (mode === "order")
    rows.sort(
      (a, b) =>
        (order.get(a.name) ?? 9999) - (order.get(b.name) ?? 9999) ||
        a.rank - b.rank,
    );
  if (mode === "score") rows.sort((a, b) => b.total - a.total || a.rank - b.rank);
  if (mode === "rank") rows.sort((a, b) => a.rank - b.rank);
  if (mode === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  $("title").textContent = `${fmt(key)} 트래픽라이트 변동표`;
  $("rankSort").textContent = r.palms ? "챕터 순위" : "본사 순위";
  $("meta").innerHTML =
    `자료 월: ${fmt(r.sourceMonth)}<br>${r.palms?"PALMS 환산 · 100점":"본사 7개 항목 · 100점"}`;
  let counts = { green: 0, yellow: 0, red: 0, black: 0 };
  rows.forEach((x) => counts[cls(x.total)]++);
  $("metrics").innerHTML = [
    ["전체 멤버", rows.length + "명", ""],
    ["챕터 평균", mean(rows.map((x) => x.total)) + "점", ""],
    ["그린", counts.green + "명", "green"],
    ["엠버", counts.yellow + "명", "yellow"],
    ["레드", counts.red + "명", "red"],
    ["그레이", counts.black + "명", "black"],
  ]
    .map(
      ([a, b, c]) =>
        `<div class="metric ${c}"><span>${a}</span><b>${b}</b></div>`,
    )
    .join("");
  $("thead").innerHTML =
    "<tr><th>연번</th><th>성명</th>" +
    labels
      .map((x, i) => `<th>${x}<small>${eng[i]} · ${max[i]}점</small></th>`)
      .join("") +
    "<th>당월<small>100점</small></th><th>전월<small>동일 기준</small></th><th>변동폭</th>" +
    (showReasons ? "<th>변동 사유</th>" : "") +
    "</tr>";
  $("tbody").innerHTML = rows
    .map((x, i) => {
      let o = old.get(searchableName(x.name)),
        diff = o ? x.total - o.total : null,
        reason = o
          ? labels
              .map((k, j) =>
                x.scores[j] !== null && x.scores[j] !== o.scores[j]
                  ? k + " " + signed(x.scores[j] - o.scores[j])
                  : "",
              )
              .filter(Boolean)
              .join(", ") || "변동 없음"
          : prev
            ? "전월 자료 없음"
            : "비교 자료 없음";
      return `<tr><td>${i + 1}</td><td class="name">${esc(x.name)}</td>${x.scores.map((n, j) => n===null ? "<td>0</td>" : `<td style="background:rgba(34,153,72,${((n / max[j]) * 0.32).toFixed(3)})">${n}</td>`).join("")}<td class="total ${cls(x.total)}">${x.total}</td><td ${o ? 'class="' + cls(o.total) + '"' : ""}>${o ? o.total : ""}</td><td class="${diff > 0 ? "up" : diff < 0 ? "down" : ""}">${diff === null ? "" : signed(diff)}</td>${showReasons ? `<td class="reason">${esc(reason)}</td>` : ""}</tr>`;
    })
    .join("");
  let paired = rows.filter((x) => old.has(searchableName(x.name)));
  $("tfoot").innerHTML =
    `<tr><td colspan="2">챕터 평균</td>${max.map((_, i) => `<td>${mean(rows.map(x => x.scores[i] ?? 0))}</td>`).join("")}<td>${mean(rows.map((x) => x.total))}</td><td>${prev ? mean(prev.rows.map((x) => x.total)) : "—"}</td><td>${prev ? signed(Number((Number(mean(rows.map((x) => x.total))) - Number(mean(prev.rows.map((x) => x.total)))).toFixed(1))) : ""}</td>${showReasons ? `<td class="reason">${prev ? "전월 전체 평균 별도 표시" : "동일 기준 전월 자료 필요"}</td>` : ""}</tr>`;
  let added = prev
      ? rows.filter((x) => !old.has(searchableName(x.name))).map((x) => x.name)
      : [],
    removed = prev
      ? prev.rows
          .filter((x) => !rows.some((y) => y.name === x.name))
          .map((x) => x.name)
      : [];
  $("foot").innerHTML =
    `<p>자료 출처: ${esc(r.source)} · ${r.palms?"PALMS 실적 기준으로 자동 계산":"총점 및 항목별 점수 원본 반영 (합계 검증 완료)"}</p>${r.hideReasons ? "" : "<p>개선 포인트: 낮은 항목의 점수를 확인하고, 동일 기준 전월 자료와 비교하여 개선합니다.</p>"}${prev ? "<p>전월 점수 출처: " + esc(prev.source) + " · 변동폭 = 당월 − 전월</p>" : ""}${prev ? `<p>전월 비교 가능 ${paired.length}명${added.length ? " · 당월에만 있음: " + esc(added.join(", ")) : ""}${removed.length ? " · 전월에만 있음: " + esc(removed.join(", ")) : ""}</p>` : "<p>전월 자료가 등록되면 자동 비교합니다.</p>"}`;
}
// Minimal self-contained OOXML ZIP reader. No external scripts or uploads.
async function unzip(buf) {
  let u = new Uint8Array(buf),
    v = new DataView(buf),
    end = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error("유효한 XLSX ZIP 파일이 아닙니다.");
  let n = v.getUint16(end + 10, true),
    p = v.getUint32(end + 16, true),
    out = new Map(),
    dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw Error("엑셀 ZIP 구조 오류");
    let method = v.getUint16(p + 10, true),
      size = v.getUint32(p + 20, true),
      nl = v.getUint16(p + 28, true),
      el = v.getUint16(p + 30, true),
      cl = v.getUint16(p + 32, true),
      off = v.getUint32(p + 42, true),
      name = dec.decode(u.slice(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
    let start =
        off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true),
      b = u.slice(start, start + size);
    if (method === 8) {
      if (typeof DecompressionStream === "undefined")
        throw Error("최신 Edge 또는 Chrome으로 열어주세요.");
      b = new Uint8Array(
        await new Response(
          new Blob([b])
            .stream()
            .pipeThrough(new DecompressionStream("deflate-raw")),
        ).arrayBuffer(),
      );
    } else if (method !== 0) throw Error("지원하지 않는 압축 방식입니다.");
    out.set(name, dec.decode(b));
  }
  return out;
}
function xml(s) {
  if (!s) throw Error("엑셀 내부 자료를 찾을 수 없습니다.");
  let d = new DOMParser().parseFromString(s, "application/xml");
  if (d.getElementsByTagName("parsererror").length)
    throw Error("엑셀 XML 읽기 오류");
  return d;
}
const tags = (d, n) => Array.from(d.getElementsByTagNameNS("*", n));
function path(t) {
  let s = t.startsWith("/") ? t.slice(1) : "xl/" + t,
    a = [];
  s.split("/").forEach((k) => {
    if (k === "..") a.pop();
    else if (k !== ".") a.push(k);
  });
  return a.join("/");
}
function palmsSheet(matrix, uses1904Dates = false) {
  const titles = ["이름 (한글)", "이름 (영문)", "출석", "결석", "지각조퇴", "병가", "대리인", "준 T1", "준 T2", "비지터", "1-2-1", "감사장", "CEU"];
  const header = matrix.findIndex(row => titles.every(title => row.includes(title)));
  if (header < 0 || !matrix.slice(0,header).some(row => row.includes("챕터 - 요약 PALMS 리포트"))) return null;
  const chapter = matrix.slice(0,header).find(row => row.some(cell => cell === "챕터:"))?.filter(Boolean).at(-1);
  if (!/^midas(?:\s|$)/i.test(chapter || "") && !chapter?.includes("미다스")) throw Error("미다스 챕터의 요약 PALMS 리포트를 선택하세요.");
  const nameColumn = matrix[header].indexOf(titles[0]);
  const columns = new Map(Array.from(matrix[header],(title,index) => [title,index]));
  const sponsorColumn = ["스폰서","스폰서 수","Sponsor"].find(title => columns.has(title));
  const end = matrix.slice(0,header).find(row => row.includes("종료:"))?.filter(Boolean).at(-1) || "";
  const isoMonth = /^(\d{4}-\d{2})-\d{2}(?:T| |$)/.exec(end)?.[1];
  const serial = /^\d{4,6}(?:\.\d+)?$/.test(end) ? Math.floor(Number(end)) : null;
  const dateBase = uses1904Dates ? Date.UTC(1904,0,1) : Date.UTC(1899,11,30);
  const sourceMonth = isoMonth || (serial ? new Date(dateBase + serial*86400000).toISOString().slice(0,7) : "");
  const seen = new Set();
  const members = matrix.slice(header + 1).flatMap(row => {
    const name = row[nameColumn]?.normalize("NFC").trim();
    if (!name || ["합","합계","비지터","BNI"].includes(name)) return [];
    const number = (title, {missing=false, decimal=false} = {}) => {
      const raw = row[columns.get(title)]?.trim();
      if (!raw) {
        if (missing) return null;
        throw Error(name + "의 " + title + " 수치를 확인하세요.");
      }
      const cleaned = raw.replace(/,/g,"");
      const value = Number(cleaned);
      if (!/^\d+(?:\.\d+)?$/.test(cleaned) || value > Number.MAX_SAFE_INTEGER || (!decimal && !Number.isInteger(value))) {
        throw Error(name + "의 " + title + " 수치를 확인하세요.");
      }
      return value;
    };
    const absences = number("결석");
    const meetings = absences + ["출석","지각조퇴","병가","대리인"].reduce((sum,title) => sum + number(title),0);
    const referrals = number("준 T1") + number("준 T2");
    const visitors = number("비지터");
    const oneToOnes = number("1-2-1");
    const ceu = number("CEU");
    const thanks = number("감사장",{decimal:true});
    const sponsor = sponsorColumn ? number(sponsorColumn,{missing:true}) : null;
    const key = searchableName(name);
    if (seen.has(key)) throw Error("중복 이름: " + name);
    seen.add(key);
    return [{name,meetings,absences,referrals,visitors,oneToOnes,ceu,thanks,sponsor}];
  });
  return {members,sourceMonth};
}
async function parseExcel(file) {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 4 || new DataView(bytes).getUint32(0,true) !== 0x04034b50) {
    const content = new TextDecoder().decode(bytes);
    if (!/^\s*(?:<\?xml\s|<Workbook\b)/.test(content)) throw Error("본사 점수표 XLSX 또는 챕터 요약 PALMS 엑셀을 선택하세요.");
    const doc = xml(content);
    const ns = "urn:schemas-microsoft-com:office:spreadsheet";
    if (doc.documentElement.namespaceURI !== ns || doc.documentElement.localName !== "Workbook") throw Error("지원되는 PALMS 엑셀 형식을 확인해 주세요.");
    for (const table of tags(doc,"Table")) {
      const matrix = tags(table,"Row").map(row => {
        const values = [];
        let column = 0;
        for (const cell of tags(row,"Cell")) {
          const index = Number(cell.getAttributeNS(ns,"Index"));
          const merge = Number(cell.getAttributeNS(ns,"MergeAcross"));
          if (index) column = index - 1;
          if (!Number.isInteger(column) || column < 0 || column >= 16384) throw Error("PALMS 열 위치를 확인해 주세요.");
          values[column] = tags(cell,"Data")[0]?.textContent.trim() ?? "";
          column += 1 + merge;
        }
        return values;
      });
      const palms = palmsSheet(matrix);
      if (palms) return {palms};
    }
    throw Error("챕터 요약 PALMS 리포트를 찾지 못했습니다.");
  }
  let z = await unzip(bytes),
    wb = xml(z.get("xl/workbook.xml")),
    rel = xml(z.get("xl/_rels/workbook.xml.rels")),
    links = new Map(
      tags(rel, "Relationship").map((x) => [
        x.getAttribute("Id"),
        x.getAttribute("Target"),
      ]),
    ),
    shared = z.has("xl/sharedStrings.xml")
      ? tags(xml(z.get("xl/sharedStrings.xml")), "si").map((x) =>
          tags(x, "t")
            .map((y) => y.textContent)
            .join(""),
        )
      : [];
  let required = ["Rank", "Chapter", "Name", "Total Score", ...fields];
  const uses1904Dates = ["1","true"].includes(tags(wb,"workbookPr")[0]?.getAttribute("date1904"));
  for (let sh of tags(wb, "sheet")) {
    let id =
        sh.getAttributeNS(
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "id",
        ) || sh.getAttribute("r:id"),
      target = links.get(id);
    if (!target) continue;
    let doc = xml(z.get(path(target))),
      matrix = tags(doc, "row").map((r) => {
        let a = {};
        for (let c of tags(r, "c")) {
          let col = c.getAttribute("r").replace(/\d/g, ""),
            type = c.getAttribute("t"),
            val = tags(c, "v")[0]?.textContent ?? "";
          if (type === "s") val = shared[Number(val)] ?? "";
          if (type === "inlineStr")
            val = tags(c, "t")
              .map((t) => t.textContent)
              .join("");
          a[col] = val.trim();
        }
        return a;
      });
    let hi = matrix.findIndex((a) =>
      required.every((k) => Object.values(a).includes(k)),
    );
    if (hi < 0) {
      const columns = [...new Set(matrix.flatMap(row => Object.keys(row)))];
      const palms = palmsSheet(matrix.map(row => columns.map(column => row[column] || "")),uses1904Dates);
      if (palms) return {palms};
      continue;
    }
    let hdr = Object.fromEntries(
      Object.entries(matrix[hi]).map(([k, v]) => [v, k]),
    );
    let rows = [],
      seen = new Set();
    for (let a of matrix.slice(hi + 1)) {
      let get = (k) => a[hdr[k]] ?? "";
      if (!get("Name")) continue;
      if (
        !/^midas(?:\s|$)/i.test(get("Chapter")) &&
        !get("Chapter").includes("미다스")
      )
        continue;
      let full = get("Name").normalize("NFC"),
        name = (full.match(/^[가-힣]+(?:\s+[가-힣]+)*/)?.[0] || full)
          .replace(/\s+/g, "")
          .trim();
      let num = (k) => {
        let s = get(k);
        if (s === "" || !Number.isFinite(Number(s)))
          throw Error(name + " : " + k + " 값이 비어 있거나 숫자가 아닙니다.");
        return Number(s);
      };
      let rank = num("Rank"),
        total = num("Total Score"),
        scores = fields.map(num);
      if (seen.has(name)) throw Error("중복 이름: " + name);
      seen.add(name);
      if (
        !Number.isInteger(rank) ||
        rank < 1 ||
        !Number.isInteger(total) ||
        scores.some((n, i) => !Number.isInteger(n) || n < 0 || n > max[i]) ||
        scores.reduce((a, b) => a + b, 0) !== total
      )
        throw Error(name + " : 배점 또는 총점이 일치하지 않습니다.");
      rows.push({ name, rank, total, scores });
    }
    if (!rows.length) throw Error("미다스 챕터 멤버를 찾을 수 없습니다.");
    return {rows};
  }
  throw Error(
    "본사 트래픽라이트 점수표 또는 챕터 요약 PALMS 리포트를 찾지 못했습니다.",
  );
}

const monthFormat = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
function textField(value, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw Error("보고서의 글자 정보를 확인해 주세요.");
  return value.trim();
}
function checkedSnapshot(snapshot) {
  if (
    !snapshot?.reports ||
    typeof snapshot.reports !== "object" ||
    Array.isArray(snapshot.reports)
  ) {
    throw Error("트래픽라이트 보고서 형식을 확인해 주세요.");
  }
  const entries = Object.entries(snapshot.reports);
  if (!entries.length) throw Error("불러올 월별 보고서가 없습니다.");
  const reports = Object.fromEntries(
    entries.map(([key, report]) => {
      if (
        !monthFormat.test(key) ||
        typeof report?.sourceMonth !== "string" ||
        !monthFormat.test(report.sourceMonth) ||
        !Array.isArray(report.rows) ||
        !report.rows.length ||
        report.rows.length > 200
      ) {
        throw Error("보고서의 월과 멤버 목록을 확인해 주세요.");
      }
      const seen = new Set();
      const rows = report.rows.map((row) => {
        const name = textField(row?.name, 120);
        if (
          seen.has(name) ||
          !Number.isInteger(row.rank) ||
          row.rank < 1 ||
          !Array.isArray(row.scores) ||
          row.scores.length !== max.length ||
          row.scores.some(
            (score, index) =>
              !Number.isInteger(score) || score < 0 || score > max[index],
          ) ||
          row.scores.reduce((sum, score) => sum + score, 0) !== row.total
        ) {
          throw Error("중복 멤버 이름 또는 배점·총점을 확인해 주세요.");
        }
        seen.add(name);
        return { name, rank: row.rank, total: row.total, scores: row.scores };
      });
      return [
        key,
        {
          sourceMonth: report.sourceMonth,
          source: textField(report.source, 255),
          rows,
          hideReasons: report.hideReasons === true,
          ...(report.palms === true ? {palms:true} : {}),
        },
      ];
    }),
  );
  const names = (value) => {
    if (!Array.isArray(value) || value.length > 500)
      throw Error("멤버 정렬 정보를 확인해 주세요.");
    return [...new Set(value.map((name) => textField(name, 120)))];
  };
  return {
    reports,
    selected: Object.hasOwn(reports, snapshot.selected)
      ? snapshot.selected
      : Object.keys(reports).sort().at(-1),
    order: names(snapshot.order || []),
    excluded: names(snapshot.excluded || []),
  };
}
function setSnapshot(snapshot) {
  data = checkedSnapshot(snapshot);
  $("sourceMonth").value = month(data.reports[data.selected].sourceMonth, 1);
  render();
}
function notifyChanged(message) {
  status(message);
  document.dispatchEvent(new Event("traffic-report-change"));
}
function replaceReport(sourceMonth, source, rows, palms = false, confirmation = "") {
  const key = month(sourceMonth, 1);
  const replace = data.reports[key] ? fmt(key) + " 보고서를 새 자료로 교체합니다." : "";
  const message = [replace,confirmation].filter(Boolean).join("\n");
  if (message && !confirm(message + "\n계속할까요?")) return false;
  closePalms();
  setSnapshot({
    reports: {
      ...data.reports,
      [key]: {sourceMonth, source, rows, hideReasons:palms || key <= "2026-12", ...(palms ? {palms:true} : {})},
    },
    selected: key,
    order: [...new Set([...data.order, ...rows.map(row => row.name)])],
    excluded: data.excluded,
  });
  notifyChanged(fmt(key) + " 보고서 완성 · " + rows.length + "명 총점 검증 완료.");
  return true;
}
function confirmPalmsPreview() {
  if (!viewingPreview) return true;
  const {sourceMonth,source,rows} = palmsPreview.report;
  const missing = rows.filter(row => row.scores[6] === null).length;
  const confirmed = rows.map(row => ({...row,scores:row.scores.map(score => score ?? 0)}));
  return replaceReport(sourceMonth,source,confirmed,true,
    "스폰서 실적이 비어 있는 " + missing + "명의 점수를 0점으로 저장합니다.");
}
function closePalms() {
  palmsPreview = undefined;
  viewingPreview = false;
}
function showReport() {
  $("scoreName").value = "";
  render();
  document.querySelector(".report").scrollIntoView({block:"start"});
}
function palmsScores(member, sourceMonth, sponsorScore) {
  const {meetings,absences,referrals,visitors,oneToOnes,ceu,thanks} = member;
  const pointsAt = (value, thresholds, step = 5) =>
    thresholds.filter(threshold => value >= threshold).length * step;
  const annualFee = sourceMonth >= "2026-10" ? 1300000 : 1100000;
  return [
    meetings ? pointsAt((meetings-absences)/meetings,[0.88,0.95]) : 0,
    meetings ? pointsAt(referrals/meetings,[0.25,0.5,0.75,1,1.25]) : 0,
    thanks > 0 ? 1 + pointsAt(thanks/annualFee,[2,5,15,30],1) : 0,
    Math.min(visitors,5)*5,
    meetings ? pointsAt(oneToOnes/meetings,[0.25,0.5,0.75,1]) : 0,
    ceu > 0 ? 5 + (meetings && ceu/meetings >= 0.5 ? 5 : 0) : 0,
    sponsorScore,
  ];
}
function applyPalms(sourceMonth, source, members) {
  if (members.length > 200) throw Error("PALMS 멤버 목록을 확인해 주세요.");
  const key = month(sourceMonth,1);
  const existing = data.reports[key];
  const sponsorScores = new Map(existing?.sourceMonth === sourceMonth
    ? existing.rows.map(row => [searchableName(row.name),row.scores[6]]) : []);
  const rows = members.map(member => {
    const sponsorScore = member.sponsor === null
      ? sponsorScores.get(searchableName(member.name)) ?? null
      : member.sponsor > 0 ? 5 : 0;
    const scores = palmsScores(member,sourceMonth,sponsorScore);
    return {name:member.name,visitors:member.visitors,scores,total:scores.reduce((sum,score) => sum + (score ?? 0),0)};
  }).sort((a,b) => b.total - a.total);
  let rank = 1;
  rows.forEach((row,index) => {
    if (index && row.total !== rows[index-1].total) rank = index + 1;
    row.rank = rank;
  });
  if (rows.some(row => row.scores[6] === null)) {
    palmsPreview = {key,report:{sourceMonth,source,rows,hideReasons:true,palms:true}};
    viewingPreview = true;
    showReport();
    status(fmt(key) + " 트래픽라이트 변동표를 계산했습니다.");
  } else if (replaceReport(sourceMonth,source,rows,true)) showReport();
}
async function importSnapshotFile() {
  const file = $("snapshotFile").files[0];
  if (!file || file.size > 3_000_000)
    throw Error("3MB 이하의 트래픽라이트 HTML 파일을 선택하세요.");
  const html = await file.text();
  const payload =
    /<script\b(?=[^>]*\bid=(["'])initial\1)[^>]*>([\s\S]*?)<\/script\s*>/i.exec(
      html,
    );
  if (!payload) throw Error("트래픽라이트 보고서 HTML을 선택하세요.");
  const incoming = checkedSnapshot(JSON.parse(payload[2]));
  const conflicts = Object.keys(incoming.reports).filter(
    (key) =>
      data.reports[key] &&
      JSON.stringify(data.reports[key]) !==
        JSON.stringify(incoming.reports[key]),
  );
  if (
    conflicts.length &&
    !confirm(
      conflicts.map(fmt).join(", ") + " 보고서를 불러온 내용으로 교체할까요?",
    )
  )
    return;
  closePalms();
  setSnapshot({
    reports: { ...data.reports, ...incoming.reports },
    selected: incoming.selected,
    order: [...new Set([...data.order, ...incoming.order])],
    excluded: [...new Set([...data.excluded, ...incoming.excluded])],
  });
  notifyChanged(
    Object.keys(incoming.reports).length + "개월 보고서를 불러왔습니다.",
  );
}
$("importSnapshot").onclick = async () => {
  if (!canEdit) return;
  try {
    await importSnapshotFile();
  } catch (error) {
    status(error.message, true);
  } finally {
    $("snapshotFile").value = "";
  }
};
async function importExcel() {
  if (!canEdit || $("import").disabled) return;
  const file = $("xlsx").files[0];
  if (!file) {
    status("엑셀 파일을 선택하세요.", true);
    return;
  }
  if (file.size > 10_000_000) {
    status("10MB 이하의 엑셀 파일을 선택하세요.", true);
    return;
  }
  $("xlsx").disabled = $("import").disabled = true;
  try {
    const workbook = await parseExcel(file);
    const sourceMonth = workbook.palms?.sourceMonth || $("sourceMonth").value;
    if (!monthFormat.test(sourceMonth)) throw Error("본사 자료 월을 선택하세요.");
    const excluded = new Set(data.excluded.map(searchableName));
    const rows = (workbook.palms?.members ?? workbook.rows).filter(row => !excluded.has(searchableName(row.name)));
    if (!rows.length) throw Error("활동 멤버가 없습니다.");
    closePalms();
    if (workbook.palms) {
      $("sourceMonth").value = sourceMonth;
      applyPalms(sourceMonth,file.name,rows);
    }
    else replaceReport(sourceMonth,file.name,rows);
    render();
  } catch (error) {
    status(error.message, true);
  } finally {
    $("xlsx").disabled = $("import").disabled = false;
  }
}
$("import").onclick = importExcel;
$("xlsx").onchange = importExcel;
$("history").onchange = () => {
  viewingPreview = $("history").value === previewOption;
  if (!viewingPreview) data.selected = $("history").value;
  $("scoreName").value = "";
  render();
};
$("sort").onchange = render;
$("scoreName").oninput = renderScoreSearch;
$("scoreMonth").onchange = renderScoreSearch;
// Measure with the same A4 styles used by the browser's print layout.
window.addEventListener("beforeprint", () => {
  const report = document.querySelector(".report");
  if (report.hidden) return;
  const styles = $("reportPrintStyles");
  report.style.removeProperty("--report-print-scale");
  styles.media = "all";
  try {
    const {width,height} = report.getBoundingClientRect();
    if (height > 0) {
      // Match the 283 mm content width and leave clearance inside the 197 mm page height.
      const scale = Math.min(1, (width * 194) / (height * 283));
      report.style.setProperty("--report-print-scale",scale);
    }
  } finally {
    styles.media = "print";
  }
});
window.addEventListener("afterprint", () => {
  document.querySelector(".report").style.removeProperty("--report-print-scale");
});
$("print").onclick = () => window.print();
$("save").onclick = async () => {
  try {
    const clone = document.documentElement.cloneNode(true);
    const engine = clone.querySelector("[data-traffic-engine]");
    if (engine.hasAttribute("src")) {
      const response = await fetch(engine.src);
      if (!response.ok)
        throw Error("HTML을 만들 수 없습니다. 다시 시도해 주세요.");
      engine.textContent = await response.text();
      engine.removeAttribute("src");
      engine.removeAttribute("defer");
    }
    clone.querySelector("[data-traffic-access]")?.remove();
    clone.querySelector("#board-link")?.remove();
    clone.querySelector("#traffic-access")?.remove();
    clone.querySelector("#saveShared")?.remove();
    clone.querySelector("#initial").textContent = JSON.stringify(
      checkedSnapshot(data),
    ).replace(/</g, "\\u003c");
    clone.querySelector("#status").textContent = "";
    clone.querySelector("#scoreName").removeAttribute("value");
    clone.querySelector("#scoreMatches").replaceChildren();
    clone.dataset.standalone = "true";
    clone.classList.remove("traffic-embedded");
    const url = URL.createObjectURL(
      new Blob(["<!doctype html>", clone.outerHTML], {
        type: "text/html;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "MIDAS_트래픽라이트_" + data.selected + ".html";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status("보고서와 이력을 HTML로 저장했습니다.");
  } catch (error) {
    status(error.message, true);
  }
};
window.midasTraffic = {
  open(snapshot, editable = false) {
    canEdit = editable;
    document.querySelectorAll("[data-traffic-editor]").forEach((control) => { control.hidden = !editable; });
    if (snapshot) setSnapshot(snapshot);
    else {
      const now = new Date();
      $("sourceMonth").value =
        now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
      render();
    }
    $("calculator").hidden = false;
  },
  snapshot: () => checkedSnapshot(data),
  isPreview: () => viewingPreview,
  confirmPalmsPreview,
  status,
};
if (document.documentElement.dataset.standalone === "true")
  window.midasTraffic.open(JSON.parse($("initial").textContent), true);
