export function solve({
  qty,
  vol,
  d1,
  d2,
  defaultLen,
  volTable,
  fixed,
  strictFixed,
  defaultSort,
  interpolate,
}) {
  if (!qty || qty <= 0) return { error: "Укажите количество штук больше 0" };
  if (!defaultLen || defaultLen <= 0)
    return { error: "Укажите корректную длину по умолчанию" };

  function getTable(len) {
    if (volTable[len]) return volTable[len];
    const interp = interpolate(volTable, len);
    if (interp && Object.keys(interp).length) {
      volTable[len] = interp;
      return interp;
    }
    return null;
  }

  const baseTable = getTable(defaultLen);
  if (!baseTable) return { error: `Для длины ${defaultLen} м нет объёмов` };

  const diams = [];
  for (let d = d1; d <= d2; d += 2) {
    if (d % 2 === 0 && baseTable[d] !== undefined) diams.push(d);
  }
  if (!diams.length)
    return { error: "Нет подходящих чётных диаметров в диапазоне" };

  const fixedMap = {};
  let fixedQty = 0,
    fixedVol = 0;

  fixed.forEach((f) => {
    if (f.d % 2 !== 0) return;
    if (!diams.includes(f.d)) return;
    const len = f.len || defaultLen;
    const table = getTable(len);
    if (!table || table[f.d] === undefined) return;
    const sort = f.sort || defaultSort || "";
    const key = `${len}|${f.d}|${sort}`;
    fixedMap[key] = (fixedMap[key] || 0) + f.n;
    fixedQty += f.n;
    fixedVol += f.n * table[f.d];
  });

  if (fixedQty > qty) {
    return {
      error: `Фиксированных штук (${fixedQty}) больше, чем всего (${qty})`,
    };
  }

  const remQty = qty - fixedQty;
  const remVol = vol - fixedVol;

  const fixedDiams = new Set(fixed.map((f) => f.d));
  const free = strictFixed
    ? diams.filter((d) => !fixedDiams.has(d))
    : diams.slice();

  if (remQty === 0) {
    const rows = Object.keys(fixedMap)
      .map((key) => {
        const [lenStr, dStr, sort] = key.split("|");
        const len = +lenStr,
          d = +dStr;
        const table = getTable(len);
        return { d, len, n: fixedMap[key], v: fixedMap[key] * table[d], sort };
      })
      .sort(
        (a, b) => a.len - b.len || a.d - b.d || a.sort.localeCompare(b.sort),
      );
    return { rows };
  }

  if (!free.length) {
    return {
      error: `Все диаметры зафиксированы, а штуки остались (${remQty} шт)`,
    };
  }

  const freeQty = {};
  free.forEach((d) => (freeQty[d] = 0));
  const fv = free.map((d) => baseTable[d]);
  const minRem = remQty * Math.min(...fv);
  const maxRem = remQty * Math.max(...fv);

  if (remVol >= minRem - 1e-6 && remVol <= maxRem + 1e-6) {
    const avgV = remVol / remQty;
    let nFree = new Array(free.length).fill(0);
    let lo = 0,
      hi = free.length - 1;
    for (let i = 0; i < free.length - 1; i++) {
      if (fv[i] <= avgV && fv[i + 1] >= avgV) {
        lo = i;
        hi = i + 1;
        break;
      }
    }
    if (avgV <= fv[0]) {
      lo = 0;
      hi = 0;
    }
    if (avgV >= fv[fv.length - 1]) {
      lo = fv.length - 1;
      hi = fv.length - 1;
    }
    if (lo === hi) {
      nFree[lo] = remQty;
    } else {
      const t = (avgV - fv[lo]) / (fv[hi] - fv[lo]);
      let nHi = Math.round(remQty * t);
      nHi = Math.max(0, Math.min(remQty, nHi));
      nFree[hi] = nHi;
      nFree[lo] = remQty - nHi;
    }

    let curVol = nFree.reduce((s, ni, i) => s + ni * fv[i], 0);
    let improved = true,
      guard = 0;
    while (improved && guard++ < 50000) {
      improved = false;
      let bestDiff = Math.abs(curVol - remVol);
      let bestI = -1,
        bestJ = -1;
      for (let i = 0; i < fv.length; i++) {
        if (nFree[i] === 0) continue;
        for (let j = 0; j < fv.length; j++) {
          if (i === j) continue;
          const newVol = curVol - fv[i] + fv[j];
          const diff = Math.abs(newVol - remVol);
          if (diff + 1e-9 < bestDiff) {
            bestDiff = diff;
            bestI = i;
            bestJ = j;
          }
        }
      }
      if (bestI >= 0) {
        nFree[bestI]--;
        nFree[bestJ]++;
        curVol = curVol - fv[bestI] + fv[bestJ];
        improved = true;
      }
    }
    free.forEach((d, i) => (freeQty[d] = nFree[i]));
  } else {
    const totalWeight = free.reduce((s, d) => s + baseTable[d], 0);
    const raw = free.map((d) => ({
      d,
      val: remQty * (baseTable[d] / totalWeight),
    }));
    let assigned = 0;
    raw.forEach((r) => {
      const n = Math.floor(r.val);
      freeQty[r.d] = n;
      assigned += n;
    });
    let left = remQty - assigned;
    raw.sort((a, b) => b.val - Math.floor(b.val) - (a.val - Math.floor(a.val)));
    for (let i = 0; i < left; i++) {
      freeQty[raw[i % raw.length].d]++;
    }
  }

  const rowMap = {};
  Object.keys(fixedMap).forEach((key) => {
    rowMap[key] = fixedMap[key];
  });
  free.forEach((d) => {
    if (freeQty[d] > 0) {
      const sort = defaultSort || "";
      const key = `${defaultLen}|${d}|${sort}`;
      rowMap[key] = (rowMap[key] || 0) + freeQty[d];
    }
  });

  const rows = Object.keys(rowMap)
    .map((key) => {
      const [lenStr, dStr, sort] = key.split("|");
      const len = +lenStr,
        d = +dStr;
      const table = getTable(len);
      return { d, len, n: rowMap[key], v: rowMap[key] * table[d], sort };
    })
    .sort((a, b) => a.len - b.len || a.d - b.d || a.sort.localeCompare(b.sort));

  return { rows };
}
