export default { get(key, def) { const raw = localStorage.getItem(key); if (raw) Object.assign(def, JSON.parse(raw));
  def.save = function () { const { save, ...rest } = this; localStorage.setItem(key, JSON.stringify(rest)); }; return def; } };
