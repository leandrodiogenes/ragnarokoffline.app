const UIManager = { components: {}, addComponent(c) { c.manager = this; this.components[c.name] = c; return c; }, getComponent(n) { return this.components[n]; }, removeComponent(c) { if (this.components[c.name] !== c) return false; delete this.components[c.name]; c.remove(); return true; } };
export default UIManager;
