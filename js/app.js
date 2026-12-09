/* Prompt Forge — интерфейс. */
(function () {
  'use strict';

  const M = window.PFModels;
  const G = window.PFGen;
  const $ = (id) => document.getElementById(id);

  const KEYS = [
    { key: 'goal', label: 'Цель', hint: 'что нужно получить, одной фразой', rows: 2 },
    { key: 'given', label: 'Дано', hint: 'файлы, факты, данные, текущее состояние', rows: 4 },
    { key: 'deliverable', label: 'Формат результата', hint: 'таблица, текст, файл, объём', rows: 2 },
    { key: 'constraints', label: 'Ограничения', hint: 'что нельзя, что не трогать, лимиты', rows: 3 },
    { key: 'doneWhen', label: 'Критерий готовности', hint: 'по чему поймёте, что результат годный', rows: 2 },
    { key: 'role', label: 'Роль (необязательно)', hint: 'кем должна быть модель', rows: 1 },
  ];

  const STORE = { draft: 'pf:draft:v1', history: 'pf:history:v1', opts: 'pf:opts:v1', api: 'pf:api:v1', keys: 'pf:keys:v1', roles: 'pf:roles:v1' };

  const state = {
    raw: '',
    fields: emptyFields(),
    touched: {},
    labeled: false,
    opts: { language: 'auto', detail: 'standard' },
    enabled: M.MODELS.map((m) => m.id),
    active: 'claude',
    results: [],
    api: { provider: 'openai', model: '', base: '', temperature: 0.3, remember: false },
    roleId: 'auto',
    sending: false,
  };

  function emptyFields() {
    return { goal: '', given: '', deliverable: '', constraints: '', doneWhen: '', role: '' };
  }

  /* ---------------- хранилище ---------------- */

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* file:// или приватный режим — просто не сохраняем */
    }
  }

  /* ---------------- утилиты ---------------- */

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), attrs[k]);
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach((c) => c && node.appendChild(c));
    return node;
  }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  let toastTimer = null;
  function toast(msg) {
    const node = $('toast');
    node.textContent = msg;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 1800);
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = el('textarea', { class: 'copy-helper' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  function download(name, text) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---------------- поля и аудит ---------------- */

  function renderFields() {
    const host = $('fields');
    host.innerHTML = '';
    KEYS.forEach((k) => {
      const ta = el('textarea', {
        class: 'field-input',
        rows: String(k.rows || 2),
        spellcheck: 'false',
        placeholder: k.hint,
        'data-key': k.key,
      });
      ta.value = state.fields[k.key] || '';
      ta.addEventListener('input', () => {
        state.fields[k.key] = ta.value;
        state.touched[k.key] = true;
        autosize(ta);
        refreshAudit();
        persistSoon();
      });
      autosize(ta);

      const badge = el('span', {
        class: 'field-badge' + (state.touched[k.key] ? ' manual' : ''),
        text: state.touched[k.key] ? 'вручную' : 'из текста',
      });

      host.appendChild(
        el('label', { class: 'field' }, [
          el('span', { class: 'field-head' }, [el('span', { class: 'field-name', text: k.label }), badge]),
          ta,
        ])
      );
    });
  }

  function autosize(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.max(38, ta.scrollHeight + 2) + 'px';
  }

  function refreshAudit() {
    const host = $('audit');
    host.innerHTML = '';
    const items = G.audit(state.fields, state.raw);
    items.forEach((it) => {
      host.appendChild(
        el('li', { class: 'audit-item ' + it.level }, [
          el('span', { class: 'dot' }),
          el('span', { text: it.text }),
        ])
      );
    });
    const bad = items.filter((i) => i.level === 'bad' || i.level === 'warn').length;
    $('audit-summary').textContent = bad ? `${bad} замеч.` : 'ок';
    $('audit-summary').className = 'summary ' + (bad ? 'warn' : 'ok');
  }

  /* ---------------- разбор исходного текста ---------------- */

  function analyze() {
    const res = G.extractFields(state.raw);
    state.labeled = res.labeled;
    Object.keys(res.fields).forEach((k) => {
      if (!state.touched[k]) state.fields[k] = res.fields[k];
    });
    renderFields();
    refreshAudit();
    updateCounters();
    renderRoleBlock();
  }

  function updateCounters() {
    const n = state.raw.length;
    $('raw-count').textContent = n ? `${n} симв.` : '';
  }

  /* ---------------- модели ---------------- */

  function renderModels() {
    const host = $('models');
    host.innerHTML = '';
    M.MODELS.forEach((m) => {
      const on = state.enabled.includes(m.id);
      host.appendChild(
        el('button', {
          class: 'model-row' + (on ? ' on' : ''),
          type: 'button',
          title: m.tip,
          'data-model': m.id,
          onclick: () => toggleModel(m.id),
        }, [
          el('span', { class: 'check', text: on ? '✓' : '' }),
          el('span', { class: 'mark', text: m.mark, style: `--c:${m.accent}` }),
          el('span', { text: m.name }),
          el('span', { class: 'vendor', text: m.vendor }),
        ])
      );
    });
    $('models-count').textContent = String(state.enabled.length);
  }

  function toggleModel(id) {
    if (state.enabled.includes(id)) {
      if (state.enabled.length === 1) {
        toast('Должна остаться хотя бы одна модель');
        return;
      }
      state.enabled = state.enabled.filter((x) => x !== id);
      if (state.active === id) state.active = state.enabled[0];
    } else {
      state.enabled = M.MODELS.map((m) => m.id).filter((x) => state.enabled.includes(x) || x === id);
      state.active = id;
    }
    updateModelRow(id);
    renderTabs();
    generate();
    persistOpts();
  }

  function updateModelRow(id) {
    const row = $('models').querySelector('.model-row[data-model="' + id + '"]');
    if (row) {
      const on = state.enabled.includes(id);
      row.classList.toggle('on', on);
      row.querySelector('.check').textContent = on ? '✓' : '';
    }
    $('models-count').textContent = String(state.enabled.length);
  }

  function renderTabs() {
    const host = $('tabs');
    host.innerHTML = '';
    state.enabled.forEach((id) => {
      const m = M.getModel(id);
      if (!m) return;
      const tab = el('button', {
        class: 'tab' + (state.active === id ? ' active' : ''),
        type: 'button',
        role: 'tab',
        title: m.bestFor,
        'aria-selected': state.active === id ? 'true' : 'false',
        onclick: () => {
          state.active = id;
          persistOpts();
          renderTabs();
          renderOutput();
        },
      }, [el('span', { class: 'tab-dot', style: `background:${m.accent}` }), el('span', { text: m.name })]);
      host.appendChild(tab);
    });
  }

  /* ---------------- результат ---------------- */

  function generate(record) {
    if (!state.raw.trim() && !state.fields.goal.trim()) {
      state.results = [];
      renderTabs();
      renderOutput();
      $('prompt-meta').textContent = '';
      return;
    }
    state.results = G.buildAll(
      state.raw,
      state.fields,
      { language: state.opts.language, detail: state.opts.detail, roleInfo: roleInfoForBuild() },
      state.enabled
    );
    if (!state.enabled.includes(state.active)) state.active = state.enabled[0];
    renderTabs();
    renderOutput();
    if (record) {
      pushHistory();
      const usedRole = currentRole();
      if (usedRole && window.PFRoles) window.PFRoles.remember(usedRole);
      renderCatalogMeta();
    }
    persistDraft();
  }

  function currentResult() {
    return state.results.find((r) => r.modelId === state.active) || state.results[0] || null;
  }

  function renderOutput() {
    const pre = $('output');
    const r = currentResult();
    if (!r) {
      pre.textContent = 'Здесь появятся готовые промты.\n\nОпишите задачу слева — приложение разложит её на блоки и соберёт вариант под каждую модель.';
      pre.classList.add('placeholder');
      $('prompt-meta').textContent = '';
      $('btn-copy').disabled = true;
      return;
    }
    pre.classList.remove('placeholder');
    pre.textContent = r.text;
    const m = M.getModel(r.modelId);
    $('prompt-meta').textContent = `${m ? m.name : ''} · ${r.chars.toLocaleString('ru-RU')} симв. · ~${r.tokens.toLocaleString('ru-RU')} токенов`;
    $('btn-copy').disabled = false;
  }

  /* ---------------- история ---------------- */

  function pushHistory() {
    const goal = state.fields.goal.trim();
    if (!goal) return;
    const list = load(STORE.history, []);
    const head = list[0];
    if (head && head.goal === goal && head.raw === state.raw) return;
    list.unshift({
      t: Date.now(),
      goal,
      raw: state.raw,
      fields: Object.assign({}, state.fields),
      opts: Object.assign({}, state.opts),
    });
    save(STORE.history, list.slice(0, 25));
    renderHistory();
  }

  function renderHistory() {
    const host = $('history');
    host.innerHTML = '';
    const list = load(STORE.history, []).slice(0, 8);
    if (!list.length) {
      host.appendChild(el('li', { class: 'history-empty', text: 'Пока пусто — собранные промты сохранятся здесь.' }));
      return;
    }
    list.forEach((h) => {
      const d = new Date(h.t);
      const stamp = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      host.appendChild(
        el('li', {
          class: 'history-item',
          title: h.goal,
          onclick: () => {
            state.raw = h.raw || '';
            state.fields = Object.assign(emptyFields(), h.fields || {});
            state.touched = {};
            Object.keys(state.fields).forEach((k) => {
              if (state.fields[k]) state.touched[k] = true;
            });
            $('raw').value = state.raw;
            renderFields();
            refreshAudit();
            updateCounters();
            generate();
            toast('Восстановлено из истории');
          },
        }, [
          el('span', { class: 'history-time', text: stamp }),
          el('span', { class: 'history-goal', text: h.goal }),
        ])
      );
    });
  }

  /* ---------------- сохранение ---------------- */

  function persistDraft() {
    save(STORE.draft, {
      raw: state.raw,
      fields: state.fields,
      touched: state.touched,
    });
  }

  function persistOpts() {
    save(STORE.opts, {
      language: state.opts.language,
      detail: state.opts.detail,
      enabled: state.enabled,
      active: state.active,
    });
  }

  const persistSoon = debounce(persistDraft, 400);

  /* ---------------- модальные окна ---------------- */

  function openModal(id) {
    $(id).classList.remove('hidden');
    document.body.classList.add('modal-open');
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
    if (!document.querySelector('.modal:not(.hidden)')) document.body.classList.remove('modal-open');
  }

  /* ---------------- библиотека постановок ---------------- */

  function renderTplLibrary() {
    const host = $('tpl-groups');
    host.innerHTML = '';
    window.PFTemplates.GROUPS.forEach((group) => {
      const section = el('div', { class: 'tpl-group' });
      section.appendChild(
        el('div', { class: 'tpl-group-head' }, [
          el('h4', { text: group.title }),
          el('span', { class: 'hint', text: group.note }),
        ])
      );
      const grid = el('div', { class: 'tpl-grid' });
      group.items.forEach((tpl) => {
        grid.appendChild(
          el('button', {
            class: 'tpl-card',
            type: 'button',
            onclick: () => {
              insertTemplate(tpl);
              closeModal('modal-tpl');
            },
          }, [
            el('span', { class: 'tpl-title', text: tpl.title }),
            el('span', { class: 'tpl-hint', text: tpl.hint }),
          ])
        );
      });
      section.appendChild(grid);
      host.appendChild(section);
    });
  }

  function insertTemplate(tpl) {
    const ta = $('raw');
    const prefix = ta.value.trim() ? ta.value.replace(/\s*$/, '') + '\n\n' : '';
    ta.value = prefix + tpl.text;
    state.raw = ta.value;
    state.fields = emptyFields();
    state.touched = {};
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    updateCounters();
    analyze();
    generate();
    toast('Шаблон вставлен: ' + tpl.title);
  }

  /* ---------------- отправка в API ---------------- */

  function loadKeys() {
    return load(STORE.keys, {}) || {};
  }

  function saveKeys(keys) {
    save(STORE.keys, keys);
  }

  function renderApiProviders() {
    const sel = $('api-provider');
    sel.innerHTML = '';
    window.PFAPI.PROVIDERS.forEach((p) => {
      sel.appendChild(el('option', { value: p.id, text: p.name }));
    });
    sel.value = state.api.provider;
    syncApiFields();
  }

  function syncApiFields() {
    const p = window.PFAPI.providerById(state.api.provider);
    const saved = loadKeys()[p.id] || '';
    $('api-model').value = state.api.model || p.model;
    $('api-key').value = saved;
    $('api-base').value = state.api.base || p.base;
    $('api-base-row').classList.toggle('hidden', !p.editableBase);
    $('api-key').placeholder = p.keyHint;
    $('api-status').textContent = p.note;
    $('api-remember').checked = !!state.api.remember;
  }

  function saveApiSettings() {
    save(STORE.api, {
      provider: state.api.provider,
      model: $('api-model').value.trim(),
      base: $('api-base').value.trim(),
      temperature: state.api.temperature,
      remember: $('api-remember').checked,
    });
  }

  async function sendToApi() {
    if (state.sending) return;
    const r = currentResult();
    if (!r) {
      toast('Сначала соберите промт');
      return;
    }
    const p = window.PFAPI.providerById(state.api.provider);
    const key = $('api-key').value.trim();
    const model = $('api-model').value.trim() || p.model;
    const base = $('api-base').value.trim() || p.base;
    const temperature = Math.max(0, Math.min(2, Number($('api-temp').value) || 0.3));

    state.api = Object.assign({}, state.api, { model, base, temperature, remember: $('api-remember').checked });
    saveApiSettings();
    if ($('api-remember').checked && key) {
      const keys = loadKeys();
      keys[p.id] = key;
      saveKeys(keys);
    }

    state.sending = true;
    const btn = $('api-send');
    btn.disabled = true;
    btn.textContent = 'Отправляем…';
    $('api-status').textContent = 'Запрос в ' + p.name + ' (' + model + ')…';
    const pre = $('api-response');
    pre.classList.add('placeholder');
    pre.textContent = 'Ждём ответ модели…';

    try {
      const res = await window.PFAPI.send(p.id, {
        key,
        model,
        baseUrl: base,
        prompt: r.text,
        temperature,
        timeout: 120000,
      });
      pre.classList.remove('placeholder');
      pre.textContent = res.text;
      const used = res.usage && (res.usage.total_tokens || res.usage.totalTokenCount);
      $('api-status').textContent = 'Готово: ' + model + (used ? ' · токенов: ' + used : '');
      toast('Ответ получен: ' + model);
    } catch (e) {
      pre.classList.remove('placeholder');
      pre.textContent = 'Не удалось получить ответ.\n\n' + (e && e.message ? e.message : String(e));
      $('api-status').textContent = 'Ошибка запроса';
    } finally {
      state.sending = false;
      btn.disabled = false;
      btn.textContent = 'Отправить';
    }
  }

  function initIosHint() {
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone =
      window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!isIOS || standalone) return;
    try {
      if (localStorage.getItem('pf:ios-hint') === 'off') return;
    } catch (e) {
      /* приватный режим */
    }
    $('ios-hint').classList.remove('hidden');
    $('ios-hint-close').addEventListener('click', () => {
      $('ios-hint').classList.add('hidden');
      try {
        localStorage.setItem('pf:ios-hint', 'off');
      } catch (e) {
        /* ignore */
      }
    });
  }

  /* ---------------- роли и навыки ---------------- */

  function initRoles() {
    if (!window.PFRoles || !window.PFCatalog) return;
    window.PFRoles.init(window.PFCatalog);
    const prefs = load(STORE.roles, null);
    if (prefs && typeof prefs.selected === 'string') state.roleId = prefs.selected;
  }

  function renderRoleSelect() {
    const sel = $('role-select');
    if (!sel || !window.PFRoles) return;
    sel.innerHTML = '';
    sel.appendChild(el('option', { value: 'auto', text: 'Авто — определять по тексту задачи' }));

    const groups = new Map();
    window.PFRoles.allRoles().forEach((r) => {
      const key = r.clusterName || 'Прочее';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    Array.from(groups.keys())
      .sort((a, b) => String(groups.get(a)[0].cluster).localeCompare(String(groups.get(b)[0].cluster)))
      .forEach((name) => {
        const og = document.createElement('optgroup');
        og.label = name;
        groups.get(name).forEach((r) => {
          og.appendChild(el('option', { value: r.code, text: r.code + ' · ' + r.title }));
        });
        sel.appendChild(og);
      });

    sel.value = state.roleId;
    if (sel.value !== state.roleId) {
      state.roleId = 'auto';
      sel.value = 'auto';
    }
  }

  const DOMAIN_ROLE = {
    estimate: 'R17',
    contract: 'R28',
    id: 'R13',
    grad: 'R45',
    procurement: 'R23',
    claim: 'R31',
    report: 'R02',
    market: 'R73',
    hotel: 'R69',
  };

  function currentDetection() {
    if (!window.PFRoles) return { role: null, skill: null };
    if (state.roleId && state.roleId !== 'auto') {
      const role = window.PFRoles.byCode(state.roleId);
      return { role: role, skill: role ? window.PFRoles.skillsOf(role)[0] || null : null };
    }
    const text = [state.fields.goal, state.fields.given, state.fields.deliverable].join(' ');
    if (!text.trim()) return { role: null, skill: null };
    const d = window.PFRoles.detect(text, state.fields.goal);
    if (d && d.role) return { role: d.role, skill: d.skill };
    // уверенного совпадения нет — берём роль по домену задачи
    const dom = G.detectDomain([state.fields.goal, state.fields.deliverable].join(' '));
    const code = dom && DOMAIN_ROLE[dom];
    const role = code ? window.PFRoles.byCode(code) : null;
    return { role: role, skill: role ? window.PFRoles.skillsOf(role)[0] || null : null };
  }

  function currentRole() {
    return currentDetection().role;
  }

  function roleInfoForBuild() {
    const det = currentDetection();
    const role = det.role;
    if (!role) return null;
    // при автоопределении показываем только навык, который реально сработал,
    // при ручном выборе — все навыки роли
    const titles =
      state.roleId === 'auto'
        ? det.skill && det.skill.title
          ? [det.skill.title]
          : []
        : window.PFRoles.skillTitles(role);
    return { code: role.code, title: role.title, skillsTitles: titles, stop: role.stop, risk: role.risk };
  }

  function renderRoleBlock() {
    const box = $('role-detected');
    const chips = $('role-skills');
    if (!box || !chips) return;
    const role = currentRole();
    box.innerHTML = '';
    chips.innerHTML = '';

    if (role) {
      box.classList.remove('empty');
      box.appendChild(el('span', { class: 'role-code', text: role.code }));
      box.appendChild(el('b', { text: role.title }));
      if (state.roleId === 'auto') box.appendChild(el('span', { class: 'role-auto', text: ' · определено по тексту' }));
      window.PFRoles.skillsOf(role).forEach((sk) => {
        chips.appendChild(el('span', { class: 'chip-skill', title: sk.summary || '', text: sk.title }));
      });
    } else {
      box.classList.add('empty');
      box.textContent = 'Роль не распознана — будет общий профиль. Выберите роль в списке.';
    }
    renderCatalogMeta();
  }

  function renderCatalogMeta() {
    const meta = $('catalog-meta');
    if (!meta || !window.PFRoles) return;
    const cat = window.PFRoles.catalog();
    if (!cat) {
      meta.textContent = 'Каталог ролей не загружен';
      return;
    }
    const mem = window.PFRoles.memoryStats();
    meta.textContent =
      cat.roles.length +
      ' ролей · ' +
      cat.skills.length +
      ' навыков · v' +
      cat.version +
      (cat.updated ? ' от ' + cat.updated : '') +
      (mem.tasks ? ' · в памяти задач: ' + mem.tasks : '');
  }

  function renderNews() {
    const host = $('news-list');
    if (!host || !window.PFRoles) return;
    const cat = window.PFRoles.catalog();
    host.innerHTML = '';
    const log = (cat && cat.changelog) || [];
    if (!log.length) {
      host.appendChild(el('p', { class: 'hint', text: 'Журнал появится после первого обновления каталога.' }));
      return;
    }
    log.forEach((entry) => {
      const block = el('div', { class: 'news-item' });
      block.appendChild(el('div', { class: 'news-head' }, [
        el('b', { text: 'v' + entry.version }),
        el('span', { class: 'hint', text: entry.date || '' }),
      ]));
      (entry.changes || []).forEach((c) => block.appendChild(el('div', { class: 'news-line', text: '— ' + c })));
      host.appendChild(block);
    });
  }

  // Тихо проверяем обновление каталога при запуске: роли и навыки улучшаются ежедневно,
  // приложение подхватывает свежую версию без переустановки.
  async function autoCheckCatalog() {
    if (!window.PFRoles || location.protocol === 'file:') return;
    try {
      const res = await window.PFRoles.checkUpdate('data/roles.json');
      if (res.updated) {
        renderRoleSelect();
        renderRoleBlock();
        toast('Каталог ролей обновлён: v' + res.version);
      }
    } catch (e) {
      /* офлайн или статичная копия — работаем с встроенным каталогом */
    }
  }

  async function updateCatalog() {
    const btn = $('btn-catalog-update');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'Проверяем…';
    try {
      const res = await window.PFRoles.checkUpdate('data/roles.json');
      renderRoleSelect();
      renderRoleBlock();
      toast(res.updated ? 'Каталог обновлён: v' + res.version : 'Каталог актуален: v' + res.version);
    } catch (e) {
      toast('Не удалось обновить: ' + (e && e.message ? e.message : 'нет доступа к файлу'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Обновить';
    }
  }

  function saveCustomRole() {
    const title = $('role-add-title').value.trim();
    if (!title) {
      toast('Укажите название роли');
      return;
    }
    const role = window.PFRoles.addCustom({ title, keywords: $('role-add-keywords').value });
    if (!role) return;
    $('role-add-title').value = '';
    $('role-add-keywords').value = '';
    $('role-add').classList.add('hidden');
    state.roleId = role.code;
    save(STORE.roles, { selected: state.roleId });
    renderRoleSelect();
    renderRoleBlock();
    generate();
    toast('Роль добавлена: ' + title);
  }

  /* ---------------- обработчики ---------------- */


  function init() {
    const analyzeSoon = debounce(() => {
      analyze();
      generate();
    }, 320);

    const opts = load(STORE.opts, null);
    if (opts) {
      state.opts.language = opts.language || 'auto';
      state.opts.detail = opts.detail || 'standard';
      if (Array.isArray(opts.enabled) && opts.enabled.length) state.enabled = opts.enabled.filter((id) => M.getModel(id));
      if (opts.active) state.active = opts.active;
    }
    if (!state.enabled.includes(state.active)) state.active = state.enabled[0];

    $('opt-language').value = state.opts.language;
    $('opt-detail').value = state.opts.detail;

    const draft = load(STORE.draft, null);
    if (draft) {
      state.raw = draft.raw || '';
      state.fields = Object.assign(emptyFields(), draft.fields || {});
      state.touched = draft.touched || {};
      $('raw').value = state.raw;
    }

    const apiPrefs = load(STORE.api, null);
    if (apiPrefs) {
      state.api.provider = apiPrefs.provider || 'openai';
      state.api.model = apiPrefs.model || '';
      state.api.base = apiPrefs.base || '';
      state.api.temperature = typeof apiPrefs.temperature === 'number' ? apiPrefs.temperature : 0.3;
      state.api.remember = !!apiPrefs.remember;
    }

    initRoles();
    renderTemplates();
    renderModels();
    renderFields();
    refreshAudit();
    updateCounters();
    renderHistory();
    renderRoleSelect();
    renderRoleBlock();
    renderTplLibrary();
    setTimeout(autoCheckCatalog, 1500);
    renderApiProviders();

    $('btn-models').addEventListener('click', (e) => {
      e.stopPropagation();
      $('models').classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      const pop = $('models');
      const inside = e.composedPath ? e.composedPath().includes(pop) : pop.contains(e.target);
      if (!pop.classList.contains('hidden') && !inside && !$('btn-models').contains(e.target)) {
        pop.classList.add('hidden');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $('models').classList.add('hidden');
        document.querySelectorAll('.modal:not(.hidden)').forEach((m) => closeModal(m.id));
      }
    });

    $('role-select').addEventListener('change', () => {
      state.roleId = $('role-select').value;
      save(STORE.roles, { selected: state.roleId });
      renderRoleBlock();
      generate();
    });

    $('btn-catalog-update').addEventListener('click', updateCatalog);
    $('btn-catalog-news').addEventListener('click', () => {
      renderNews();
      openModal('modal-news');
    });
    $('btn-role-add').addEventListener('click', () => {
      $('role-add').classList.toggle('hidden');
    });
    $('role-add-save').addEventListener('click', saveCustomRole);

    $('btn-templates').addEventListener('click', () => {
      renderTplLibrary();
      openModal('modal-tpl');
    });

    $('btn-api').addEventListener('click', () => {
      if (!currentResult()) {
        toast('Сначала соберите промт');
        return;
      }
      syncApiFields();
      openModal('modal-api');
    });

    $('api-provider').addEventListener('change', () => {
      state.api.provider = $('api-provider').value;
      state.api.model = '';
      state.api.base = '';
      syncApiFields();
      saveApiSettings();
    });

    $('api-remember').addEventListener('change', () => {
      if (!$('api-remember').checked) {
        const keys = loadKeys();
        delete keys[state.api.provider];
        saveKeys(keys);
        $('api-key').value = '';
      }
    });

    $('api-send').addEventListener('click', sendToApi);

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close')));
    });
    document.querySelectorAll('.modal').forEach((m) => {
      m.addEventListener('mousedown', (e) => {
        if (e.target === m && !state.sending) closeModal(m.id);
      });
    });

    if (state.raw.trim()) {
      generate();
    } else {
      renderTabs();
      renderOutput();
    }

    $('raw').addEventListener('input', () => {
      state.raw = $('raw').value;
      updateCounters();
      analyzeSoon();
    });

    $('raw').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        analyze();
        generate();
      }
    });

    $('btn-generate').addEventListener('click', () => {
      if (!state.raw.trim() && !state.fields.goal.trim()) {
        toast('Сначала опишите задачу');
        $('raw').focus();
        return;
      }
      if (state.raw.trim()) analyze();
      generate(true);
      toast('Промты собраны');
    });

    $('btn-sample').addEventListener('click', () => {
      state.raw = M.SAMPLE;
      state.fields = emptyFields();
      state.touched = {};
      $('raw').value = state.raw;
      analyze();
      generate(true);
      toast('Пример загружен');
    });

    $('btn-clear').addEventListener('click', () => {
      state.raw = '';
      state.fields = emptyFields();
      state.touched = {};
      $('raw').value = '';
      renderFields();
      refreshAudit();
      updateCounters();
      generate();
      $('raw').focus();
    });

    $('btn-copy').addEventListener('click', async () => {
      const r = currentResult();
      if (!r) return;
      const ok = await copyText(r.text);
      if (ok) pushHistory();
      toast(ok ? `Скопировано: ${r.modelName}` : 'Не удалось скопировать');
    });

    $('btn-all').addEventListener('click', async () => {
      if (!state.results.length) {
        toast('Сначала соберите промты');
        return;
      }
      const ok = await copyText(G.toMarkdown(state.results, state.fields));
      if (ok) pushHistory();
      toast(ok ? `Скопировано промтов: ${state.results.length}` : 'Не удалось скопировать');
    });

    $('btn-md').addEventListener('click', () => {
      if (!state.results.length) {
        toast('Сначала соберите промты');
        return;
      }
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      pushHistory();
      download(`prompts-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.md`, G.toMarkdown(state.results, state.fields));
      toast('Файл сохранён');
    });

    $('opt-language').addEventListener('change', () => {
      state.opts.language = $('opt-language').value;
      generate();
      persistOpts();
    });
    $('opt-detail').addEventListener('change', () => {
      state.opts.detail = $('opt-detail').value;
      generate();
      persistOpts();
    });

    window.addEventListener('beforeunload', persistDraft);
    initIosHint();
  }

  function renderTemplates() {
    const host = $('templates');
    host.innerHTML = '';
    const quick = window.PFTemplates.GROUPS[0].items.slice(0, 6);
    quick.forEach((tpl) => {
      host.appendChild(
        el('button', {
          class: 'chip',
          type: 'button',
          title: 'Вставить заготовку в текст задачи',
          onclick: () => insertTemplate(tpl),
        }, [el('span', { text: tpl.title })])
      );
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
