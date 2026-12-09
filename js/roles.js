/* Prompt Forge — роли и навыки: каталог 75 ролей, автоопределение, память, свои роли. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PFRoles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KEYS = { catalog: 'pf:catalog:v1', custom: 'pf:custom-roles:v1', memory: 'pf:role-memory:v1' };

  let base = null;
  let active = null;
  let custom = [];
  let memory = { tasks: 0, roles: {} };

  function storeGet(key, fallback) {
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function storeSet(key, value) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* приватный режим */
    }
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').split('.').map(Number);
    const pb = String(b || '0').split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  function normalize(catalog) {
    if (!catalog || !Array.isArray(catalog.roles)) return null;
    return {
      version: catalog.version || '0',
      updated: catalog.updated || '',
      hash: catalog.hash || '',
      changelog: Array.isArray(catalog.changelog) ? catalog.changelog : [],
      source: catalog.source || '',
      skills: Array.isArray(catalog.skills) ? catalog.skills : [],
      roles: catalog.roles.map((r) => ({
        code: r.code,
        title: r.title,
        cluster: r.cluster || '',
        clusterName: r.clusterName || '',
        skills: r.skills || [],
        keywords: (r.keywords || []).map((k) => String(k).toLowerCase()),
        auto: (r.auto || []).map((k) => String(k).toLowerCase()),
        risk: r.risk || '',
        stop: r.stop || '',
        custom: !!r.custom,
      })),
    };
  }

  function init(embedded) {
    base = normalize(embedded);
    const stored = normalize(storeGet(KEYS.catalog, null));
    active = stored && base && compareVersions(stored.version, base.version) > 0 ? stored : base;
    if (!active) active = stored || base;
    custom = (storeGet(KEYS.custom, []) || []).map((r, i) => ({
      code: r.code || 'C' + (i + 1),
      title: r.title,
      cluster: '90',
      clusterName: 'Мои роли',
      skills: r.skills || [],
      keywords: (r.keywords || []).map((k) => String(k).toLowerCase()),
      auto: [],
      risk: '',
      stop: '',
      custom: true,
    }));
    memory = storeGet(KEYS.memory, { tasks: 0, roles: {} }) || { tasks: 0, roles: {} };
    if (!memory.roles) memory.roles = {};
    return active;
  }

  function catalog() {
    return active;
  }

  function allRoles() {
    const list = active ? active.roles.slice() : [];
    return list.concat(custom);
  }

  function byCode(code) {
    return allRoles().find((r) => r.code === code) || null;
  }

  function skillById(id) {
    return (active ? active.skills : []).find((s) => s.id === id) || null;
  }

  function skillsOf(role) {
    if (!role) return [];
    return role.skills.map((id) => skillById(id)).filter(Boolean);
  }

  function skillTitles(role) {
    return skillsOf(role).map((s) => s.title);
  }

  // Короткие ключи («кп», «ов») ищем как отдельные слова: подстрочный поиск ловит «готов» и «офисов».
  // Русские окончания: сверяем основы слов, а не целые словоформы.
  // «маржа» находит «маржу», «увольнение» — «увольнение», а «ГОСТ» не путается с «гостиницей».
  function wordStem(word) {
    if (word.length <= 4) return word;
    if (word.length === 5) return word.slice(0, 4);
    return word.slice(0, 5);
  }

  function boundaryMatch(text, word) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return new RegExp('(^|[^а-яёa-z0-9])' + escaped + '(?=[^а-яёa-z0-9]|$)', 'i').test(text);
    } catch (e) {
      return text.includes(word);
    }
  }

  function hasKeyword(text, kw) {
    const k = String(kw || '').toLowerCase().trim();
    if (!k) return false;
    const words = k.split(/[^а-яёa-z0-9]+/).filter(Boolean);
    if (!words.length) return false;
    return words.every((w) => (w.length <= 3 ? boundaryMatch(text, w) : text.includes(wordStem(w))));
  }

  function score(text, focus) {
    const s = ' ' + String(text || '').toLowerCase() + ' ';
    const f = ' ' + String(focus || '').toLowerCase() + ' ';
    const skills = active ? active.skills : [];
    const skillHits = {};
    skills.forEach((sk) => {
      let n = 0;
      sk.keywords.forEach((k) => {
        if (hasKeyword(s, k)) n++;
      });
      skillHits[sk.id] = n;
    });

    let best = null;
    let bestSkill = null;
    let bestSkillScore = 0;

    allRoles().forEach((role) => {
      let strong = 0;
      let auto = 0;
      const matched = [];
      role.keywords.forEach((k) => {
        // Совпадение в цели задачи весит больше, чем в фактах: «смета превышена» не делает отчёт сметной задачей.
        if (hasKeyword(f, k)) {
          strong += 3;
          matched.push(k);
        } else if (hasKeyword(s, k)) {
          strong += 1;
          matched.push(k);
        }
      });
      (role.auto || []).forEach((k) => {
        if (k && s.includes(k)) auto++;
      });
      let sk = 0;
      role.skills.forEach((id) => {
        sk += Math.min(skillHits[id] || 0, 2);
      });
      const total = strong + auto + Math.min(sk, 4);
      if (!best || total > best.total) best = { role, total, hits: strong + auto, skillScore: sk, matched };
    });

    skills.forEach((sk) => {
      const n = skillHits[sk.id] || 0;
      if (n > bestSkillScore) {
        bestSkillScore = n;
        bestSkill = sk;
      }
    });

    return { best, bestSkill, bestSkillScore, skillHits };
  }

  function detect(text, focus) {
    const { best, bestSkill, bestSkillScore, skillHits } = score(text, focus);
    if (!best || best.total < 3) {
      return bestSkill ? { role: null, skill: bestSkill, score: bestSkillScore, matched: [] } : null;
    }
    const ranked = best.role.skills.slice().sort((a, b) => (skillHits[b] || 0) - (skillHits[a] || 0));
    const roleSkill = ranked.length && (skillHits[ranked[0]] || 0) > 0 ? skillById(ranked[0]) : bestSkill;
    return { role: best.role, skill: roleSkill || bestSkill, score: best.total, matched: best.matched, skillHits: skillHits };
  }

  function search(query) {
    const q = String(query || '').toLowerCase().trim();
    if (!q) return allRoles();
    return allRoles().filter((r) => r.title.toLowerCase().includes(q) || r.code.toLowerCase() === q);
  }

  function addCustom(entry) {
    const title = String(entry.title || '').trim();
    if (!title) return null;
    const keywords = String(entry.keywords || '')
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const role = {
      code: 'C' + (custom.length + 1) + '-' + Date.now().toString(36).slice(-3),
      title,
      cluster: '90',
      clusterName: 'Мои роли',
      skills: entry.skills || [],
      keywords,
      risk: '',
      stop: '',
      custom: true,
    };
    custom.push(role);
    storeSet(
      KEYS.custom,
      custom.map((r) => ({ code: r.code, title: r.title, keywords: r.keywords, skills: r.skills }))
    );
    return role;
  }

  function removeCustom(code) {
    custom = custom.filter((r) => r.code !== code);
    storeSet(
      KEYS.custom,
      custom.map((r) => ({ code: r.code, title: r.title, keywords: r.keywords, skills: r.skills }))
    );
  }

  function remember(role) {
    memory.tasks = (memory.tasks || 0) + 1;
    if (role && role.code) {
      const cur = memory.roles[role.code] || { count: 0, title: role.title, last: '' };
      cur.count += 1;
      cur.title = role.title;
      cur.last = new Date().toISOString();
      memory.roles[role.code] = cur;
    }
    storeSet(KEYS.memory, memory);
  }

  function memoryStats() {
    const codes = Object.keys(memory.roles || {});
    return {
      tasks: memory.tasks || 0,
      rolesUsed: codes.length,
      top: codes
        .map((c) => ({ code: c, ...memory.roles[c] }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3),
    };
  }

  function resetMemory() {
    memory = { tasks: 0, roles: {} };
    storeSet(KEYS.memory, memory);
  }

  async function checkUpdate(url) {
    const href = url || 'data/roles.json';
    const res = await fetch(href + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const fresh = normalize(await res.json());
    if (!fresh) throw new Error('Некорректный каталог');
    const current = active ? active.version : '0';
    if (compareVersions(fresh.version, current) <= 0) {
      return { updated: false, version: current };
    }
    storeSet(KEYS.catalog, fresh);
    active = fresh;
    return { updated: true, version: fresh.version };
  }

  function resetCatalog() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.catalog);
    } catch (e) {
      /* ignore */
    }
    active = base;
  }

  return {
    __hasKeyword: hasKeyword,
    init,
    catalog,
    allRoles,
    byCode,
    skillById,
    skillsOf,
    skillTitles,
    detect,
    search,
    addCustom,
    removeCustom,
    remember,
    memoryStats,
    resetMemory,
    checkUpdate,
    resetCatalog,
    compareVersions,
  };
});
