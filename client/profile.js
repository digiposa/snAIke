// Profil du joueur (méta-progression) côté navigateur : code joueur mémorisé, appels à l'API.
// Le serveur fait foi (pièces, achats, gains) ; ici on ne fait qu'afficher et demander.

const KEY = 'snakecoop.profileCode';

export const profile = {
  data: null, // dernière version reçue du serveur
  listeners: new Set(),

  get code() {
    try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
  },
  set code(c) {
    try { localStorage.setItem(KEY, c); } catch { /* stockage indisponible */ }
  },

  onChange(fn) { this.listeners.add(fn); },
  set(data) {
    if (!data || !data.code) return;
    this.data = data;
    this.code = data.code;
    for (const fn of this.listeners) fn(data);
  },

  async request(path, body) {
    const res = await fetch(path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : undefined);
    const data = await res.json().catch(() => ({ error: 'Réponse invalide' }));
    return { ok: res.ok, data };
  },

  // Charge le profil mémorisé, ou en crée un nouveau au premier lancement
  async load() {
    if (this.code) {
      const r = await this.request(`/api/profile?code=${encodeURIComponent(this.code)}`);
      if (r.ok) { this.set(r.data); return r.data; }
      if (r.data && r.data.error !== 'Code joueur inconnu') throw new Error(r.data.error);
    }
    const r = await this.request('/api/profile/new', {});
    if (!r.ok) throw new Error(r.data.error || 'Profil indisponible');
    this.set(r.data);
    return r.data;
  },

  // Reprendre une progression depuis un autre appareil
  async useCode(code) {
    const c = String(code || '').trim().toUpperCase();
    const r = await this.request(`/api/profile?code=${encodeURIComponent(c)}`);
    if (!r.ok) return r.data.error || 'Code introuvable';
    this.set(r.data);
    return '';
  },

  // Oublie le profil sur cet appareil (il reste sauvegardé sur le serveur, relié au compte Google)
  forget() {
    try { localStorage.removeItem(KEY); } catch { /* stockage indisponible */ }
    this.data = null;
  },

  async action(op, args) {
    const r = await this.request('/api/profile/action', { code: this.code, op, ...args });
    if (r.data && r.data.profile) this.set(r.data.profile);
    return r.ok ? '' : (r.data.error || 'Action impossible');
  },
};
