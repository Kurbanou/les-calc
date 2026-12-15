const STORAGE_KEY = "td_les_vol_table_v3";

export function loadVol(defaultVol) {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const result = JSON.parse(JSON.stringify(defaultVol));
      Object.keys(parsed).forEach((l) => {
        if (!result[l]) result[l] = {};
        Object.keys(parsed[l]).forEach((d) => {
          const v = parsed[l][d];
          if (typeof v === "number" && v > 0) result[l][d] = v;
        });
      });
      return result;
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(defaultVol));
}

export function saveVol(vol) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(vol));
  } catch (e) {}
}
