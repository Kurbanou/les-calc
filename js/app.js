import { DEFAULT_VOL, interpolateLen } from "./volumes.js";
import { loadVol, saveVol } from "./storage.js";
import { solve } from "./solver.js";

let VOL = {};
const $ = (id) => document.getElementById(id);
const VOL_UI_KEY = "td_les_vol_visible";

function addFixed(d = 36, len = 6, n = 1, sort = "B") {
  const tb = document.querySelector("#fixedTable tbody");
  const tr = document.createElement("tr");
  const opts = ["", "A", "B", "C", "D"]
    .map(
      (v) =>
        `<option value="${v}"${v === sort ? " selected" : ""}>${v || "—"}</option>`,
    )
    .join("");
  tr.innerHTML = `
    <td><input type="number" value="${d}"></td>
    <td><input type="number" step="0.1" value="${len}"></td>
    <td><input type="number" value="${n}"></td>
    <td><select>${opts}</select></td>
    <td><button class="icon-btn" title="Удалить">×</button></td>`;
  tr.querySelector(".icon-btn").addEventListener("click", () => tr.remove());
  tb.appendChild(tr);
}

function getInputs() {
  const qty = +$("qty").value;
  let defaultLen = parseFloat(String($("len").value).replace(",", "."));
  const vol = +$("vol").value;
  const d1 = +$("d1").value;
  const d2 = +$("d2").value;
  const strictFixed = $("strictFixed").checked;
  const defaultSort = $("sortDefault").value;

  const fixed = [];
  document.querySelectorAll("#fixedTable tbody tr").forEach((tr) => {
    const ins = tr.querySelectorAll("input, select");
    const d = +ins[0].value;
    const len = parseFloat(String(ins[1].value).replace(",", "."));
    const n = +ins[2].value;
    const sort = ins[3].value || defaultSort;
    if (d && n > 0) fixed.push({ d, len: len > 0 ? len : null, n, sort });
  });

  // Если длина по умолчанию не задана — берём из первого фикса или 6
  if (!defaultLen || defaultLen <= 0) {
    const firstLen = fixed.find((f) => f.len)?.len;
    defaultLen = firstLen || 6;
    $("len").value = defaultLen;
  }

  fixed.forEach((f) => {
    if (!f.len) f.len = defaultLen;
  });

  return { qty, defaultLen, vol, d1, d2, strictFixed, defaultSort, fixed };
}

function renderLenList() {
  const dl = $("lenList");
  dl.innerHTML = Object.keys(VOL)
    .map(Number)
    .sort((a, b) => a - b)
    .map((l) => `<option value="${l}"></option>`)
    .join("");
}

function renderVolTable() {
  const cont = $("volEditor");
  const lens = Object.keys(VOL)
    .map(Number)
    .sort((a, b) => a - b);
  const diams = new Set();
  lens.forEach((l) => Object.keys(VOL[l]).forEach((d) => diams.add(+d)));
  const dList = [...diams].sort((a, b) => a - b);

  let html = '<div class="vol-wrap"><table><tr><th>Диаметр</th>';
  lens.forEach((l) => (html += `<th>${l} м</th>`));
  html += "</tr>";
  dList.forEach((d) => {
    html += `<tr><td>${d}</td>`;
    lens.forEach((l) => {
      const v = VOL[l][d] !== undefined ? VOL[l][d] : "";
      html += `<td><input type="number" step="0.001" value="${v}" data-len="${l}" data-d="${d}"></td>`;
    });
    html += "</tr>";
  });
  html += "</table></div>";
  cont.innerHTML = html;

  cont.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", () => {
      const l = inp.dataset.len,
        d = inp.dataset.d;
      if (!VOL[l]) VOL[l] = {};
      const v = parseFloat(inp.value);
      if (!isNaN(v) && v > 0) {
        VOL[l][d] = v;
        saveVol(VOL);
      }
    });
  });
}

function printResult(rows, inp) {
  const out = $("out");
  const totalN = rows.reduce((s, r) => s + r.n, 0);
  const totalV = rows.reduce((s, r) => s + r.v, 0);
  const diffV = inp.vol - totalV;

  const bySort = {};
  rows.forEach((r) => {
    const s = r.sort || "—";
    if (!bySort[s]) bySort[s] = { n: 0, v: 0 };
    bySort[s].n += r.n;
    bySort[s].v += r.v;
  });

  let html = `<div class="card">
    <div class="result-header">
      <h4>Результат</h4>
      <span class="meta">${inp.qty} шт · ${inp.vol} м³ · Ø ${inp.d1}–${inp.d2} см</span>
    </div>
    <div class="table-scroll">
      <table class="result-table" id="resTable">
        <thead><tr><th>Диаметр</th><th>Сорт</th><th>Длина</th><th>Штук</th><th>Объём</th></tr></thead>
        <tbody>`;

  rows.forEach((r) => {
    html += `<tr><td>${r.d}</td><td>${r.sort || "—"}</td><td>${r.len}</td><td>${r.n}</td><td>${r.v.toFixed(3)}</td></tr>`;
  });

  html += `</tbody>
        <tfoot>
          <tr class="total-row"><th>Итого</th><th></th><th></th><th>${totalN}</th><th>${totalV.toFixed(3)}</th></tr>
        </tfoot>
      </table>
    </div>
    <div class="table-scroll">
      <table class="sum-table">
        <thead><tr><th>Сорт</th><th>Штук</th><th>Объём, м³</th></tr></thead>
        <tbody>`;
  Object.keys(bySort)
    .sort()
    .forEach((s) => {
      html += `<tr><td>${s}</td><td>${bySort[s].n}</td><td>${bySort[s].v.toFixed(3)}</td></tr>`;
    });
  html += `<tr class="total"><td>Всего</td><td>${totalN}</td><td>${totalV.toFixed(3)}</td></tr>
        </tbody>
      </table>
    </div>`;

  if (Math.abs(diffV) > 0.001) {
    if (diffV > 0) {
      html += `<div><span class="badge warn">Не распределено по объёму: ${diffV.toFixed(3)} м³</span></div>`;
      html += `<div class="hint">Задано ${inp.vol} м³, по таблице на ${totalN} шт получилось ${totalV.toFixed(3)} м³.</div>`;
    } else {
      html += `<div><span class="badge warn">Излишек по объёму: ${(-diffV).toFixed(3)} м³</span></div>`;
      html += `<div class="hint">Задано ${inp.vol} м³, по таблице получилось ${totalV.toFixed(3)} м³.</div>`;
    }
  } else {
    html += `<div><span class="badge ok">Сходится точно: ${totalN} шт, ${totalV.toFixed(3)} м³</span></div>`;
  }

  html += `</div>`;
  out.innerHTML = html;
}

function calc() {
  document.querySelectorAll("#volEditor input").forEach((inp) => {
    const l = inp.dataset.len,
      d = inp.dataset.d;
    const v = parseFloat(inp.value);
    if (!isNaN(v) && v > 0) {
      if (!VOL[l]) VOL[l] = {};
      VOL[l][d] = v;
    }
  });

  const inp = getInputs();
  const out = $("out");

  const res = solve({
    qty: inp.qty,
    vol: inp.vol,
    d1: inp.d1,
    d2: inp.d2,
    defaultLen: inp.defaultLen,
    volTable: VOL,
    fixed: inp.fixed,
    strictFixed: inp.strictFixed,
    defaultSort: inp.defaultSort,
    interpolate: interpolateLen,
  });

  if (res.error) {
    out.innerHTML = `<div class="card"><span class="badge err">${res.error}</span></div>`;
    return;
  }
  saveVol(VOL);
  renderVolTable();
  renderLenList();
  printResult(res.rows, inp);
}

function addLenColumn() {
  const val = prompt("Введите длину в метрах (например, 4.1, 5.5):");
  if (!val) return;
  const len = parseFloat(val.replace(",", "."));
  if (isNaN(len) || len <= 0) {
    alert("Некорректная длина");
    return;
  }
  if (VOL[len]) {
    alert(`Длина ${len} м уже есть в таблице.`);
    return;
  }

  const interp = interpolateLen(VOL, len);
  if (!Object.keys(interp).length) {
    alert("Не удалось интерполировать — сначала задайте хотя бы одну длину.");
    return;
  }
  VOL[len] = interp;
  saveVol(VOL);
  renderVolTable();
  renderLenList();
  $("len").value = len;
  calc();
}

function resetVolTable() {
  if (!confirm("Сбросить таблицу объёмов к исходным значениям?")) return;
  VOL = JSON.parse(JSON.stringify(DEFAULT_VOL));
  saveVol(VOL);
  renderVolTable();
  renderLenList();
  calc();
}

function copyResult() {
  const tbl = $("resTable");
  if (!tbl) {
    alert("Сначала нажмите «Расписать»");
    return;
  }
  let text = "";
  tbl.querySelectorAll("tr").forEach((tr) => {
    const cells = [...tr.querySelectorAll("th,td")].map((c) =>
      c.textContent.trim(),
    );
    text += cells.join("\t") + "\n";
  });
  navigator.clipboard
    .writeText(text)
    .then(() => alert("Таблица скопирована"))
    .catch(() => alert("Не удалось скопировать"));
}

function exportCSV() {
  const inp = getInputs();
  const t = $("resTable");
  if (!t) {
    calc();
    return;
  }
  let csv = "Диаметр;Сорт;Длина;Штук;Объём\n";
  t.querySelectorAll("tr").forEach((tr, i) => {
    if (i === 0) return;
    const cells = [...tr.querySelectorAll("th,td")].map((c) =>
      c.textContent.trim(),
    );
    csv += cells.join(";") + "\n";
  });
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `raskladka_${inp.defaultLen}m_${inp.qty}шт.csv`;
  a.click();
}

function toggleVolTable(show) {
  const card = $("volCard");
  const btn = $("btnToggleVol");
  const visible = show !== undefined ? show : card.hidden;
  card.hidden = !visible;
  btn.textContent = visible
    ? "📋 Скрыть таблицу объёмов"
    : "📋 Показать таблицу объёмов";
  try {
    localStorage.setItem(VOL_UI_KEY, visible ? "1" : "0");
  } catch (e) {}
}

function init() {
  VOL = loadVol(DEFAULT_VOL);
  renderLenList();
  renderVolTable();
  addFixed(36, 6, 1, "B");

  let showVol = false;
  try {
    showVol = localStorage.getItem(VOL_UI_KEY) === "1";
  } catch (e) {}
  toggleVolTable(showVol);

  $("btnToggleVol").addEventListener("click", () => toggleVolTable());
  $("btnAddFixed").addEventListener("click", () =>
    addFixed(36, parseFloat($("len").value) || 6, 1, $("sortDefault").value),
  );
  $("btnCalc").addEventListener("click", calc);
  $("btnCopy").addEventListener("click", copyResult);
  $("btnCSV").addEventListener("click", exportCSV);
  $("btnAddLen").addEventListener("click", addLenColumn);
  $("btnResetVol").addEventListener("click", resetVolTable);

  calc();
}

init();
