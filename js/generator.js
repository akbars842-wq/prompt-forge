/* Prompt Forge — ядро: разбор текста задачи и сборка промтов под конкретные модели.
   Работает и в браузере (window.PFGen), и в Node (module.exports). */
(function (root, factory) {
  const models = typeof module === 'object' && module.exports ? require('./models.js') : root.PFModels;
  const api = factory(models);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PFGen = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M) {
  'use strict';

  const VERSION = '1.0.0';
  const DETAILS = { brief: 1, standard: 2, deep: 3 };

  /* ------------------------------------------------------------------ */
  /* Словари                                                            */
  /* ------------------------------------------------------------------ */

  const TXT = {
    ru: {
      section: {
        role: 'Роль',
        task: 'Задача',
        context: 'Контекст и данные',
        deliverable: 'Формат ответа',
        constraints: 'Ограничения и границы',
        done: 'Критерии готовности',
        process: 'Порядок работы',
      },
      plain: {
        role: 'РОЛЬ',
        task: 'ЦЕЛЬ',
        context: 'ДАНО',
        deliverable: 'ФОРМАТ',
        constraints: 'ГРАНИЦЫ',
        done: 'КРИТЕРИЙ ГОТОВНОСТИ',
        process: 'СДЕЛАТЬ',
      },
      roleWrap: (r) => `Ты — ${r}.`,
      antiGeneric: 'Работай как специалист по этой задаче: опирайся на данные из контекста, а не на общие представления о теме.',
      formatSuffix: 'Только результат в этом формате — без вступлений и итоговых резюме.',
      doneDefault: 'Ответ закрывает задачу целиком, все числа и факты подтверждены контекстом, формат совпадает с заказанным.',
      rules: {
        noInvention: 'Не выдумывай факты, цифры, даты и ссылки: бери их только из контекста. Чего нет — пиши «нет данных».',
        askInstead: 'Если для ответа не хватает данных — назови, каких именно, и остановись. Не строй догадок на пустом месте.',
        noExtras: 'Не добавляй разделов, советов и выводов, о которых не просили.',
        noStubs: 'Без заглушек «…», «TODO», «вставьте здесь» — только готовый результат.',
        language: 'Пиши по-русски.',
        markAssumptions: 'Отмечай, где вывод основан на допущении, а где на факте.',
      },
      process: {
        understand: 'Проверь, хватает ли данных для ответа. Если критичного не хватает — назови, чего именно, и остановись.',
        plan: 'Составь план из 3–6 шагов и только потом выполняй.',
        execute: 'Выполни работу целиком, без остановок на «продолжить?».',
        verify: 'Перед ответом сверь результат с критериями готовности.',
        ambiguities: 'Если задачу можно понять по-разному — перечисли трактовки и выбери ту, что подтверждается контекстом.',
        direct: 'Сразу к делу: без плана вслух и без вступлений — только результат.',
      },
      formatDefault: {
        code: 'Патч и файлы целиком + краткое описание изменений. Код рабочий, без псевдокода.',
        analysis: 'Сначала короткий вывод (3–5 пунктов), затем таблица «пункт / факт / источник». Допущения — отдельным блоком.',
        text: 'Готовый текст целиком, без вступлений и пояснений от себя.',
        research: 'Список фактов «факт → источник → дата», затем отдельно «что проверить не удалось».',
        plan: 'Список шагов «действие / результат / срок / кто отвечает».',
        data: 'Таблица с результатом + формулы или скрипт, которым она собрана.',
        design: 'Структура по блокам/экранам, для каждого — назначение и содержимое.',
        decision: 'Таблица вариантов по критериям, затем рекомендация и её обоснование.',
        generic: 'Структурированный ответ по пунктам задачи: только результат, без вступлений и итоговых резюме.',
      },
      roles: {
        code: 'senior-инженер, который пишет рабочий код и проверяет его тестами',
        analysis: 'аналитик, который отделяет проверенные факты от допущений',
        text: 'редактор, который пишет плотно, по делу и без штампов',
        research: 'исследователь, который проверяет каждый факт по источнику',
        plan: 'руководитель проекта, который режет работу на проверяемые шаги',
        data: 'аналитик данных, который считает и перепроверяет суммы',
        design: 'проектировщик интерфейсов и структур',
        decision: 'эксперт по решениям, который сравнивает варианты по критериям',
        generic: 'специалист по этой задаче',
      },
    },
    en: {
      section: {
        role: 'Role',
        task: 'Task',
        context: 'Context and data',
        deliverable: 'Output format',
        constraints: 'Constraints and boundaries',
        done: 'Done when',
        process: 'Working process',
      },
      plain: {
        role: 'ROLE',
        task: 'GOAL',
        context: 'CONTEXT',
        deliverable: 'FORMAT',
        constraints: 'CONSTRAINTS',
        done: 'DONE WHEN',
        process: 'DO',
      },
      roleWrap: (r) => `You are ${r}.`,
      antiGeneric: 'Work as a specialist on this task: rely on the data in the context, not on general knowledge about the topic.',
      formatSuffix: 'Return only the result in this format — no preamble and no closing summary.',
      doneDefault: 'The answer fully solves the task, every number and fact is backed by the context, and the format matches the request.',
      rules: {
        noInvention: 'Do not invent facts, numbers, dates or links: take them from the context only. If something is missing, write "no data".',
        askInstead: 'If the data is insufficient, name what is missing and stop. Do not guess.',
        noExtras: 'Do not add sections, advice or conclusions that were not requested.',
        noStubs: 'No placeholders ("...", "TODO", "insert here") — a finished result only.',
        language: 'Write in English.',
        markAssumptions: 'Mark clearly which conclusions are assumptions and which are facts.',
      },
      process: {
        understand: 'Check whether the data is sufficient. If something critical is missing, name it and stop.',
        plan: 'Outline a 3–6 step plan, then execute it.',
        execute: 'Do the whole job in one pass, without asking "shall I continue?".',
        verify: 'Before answering, check the result against the done-when criteria.',
        ambiguities: 'If the task can be read in several ways, list the readings and pick the one the context supports.',
        direct: 'Straight to the point: no plan out loud, no preamble — the result only.',
      },
      formatDefault: {
        code: 'Patch and full files plus a short change log. Working code, no pseudocode.',
        analysis: 'A short verdict (3–5 points), then a table "item / fact / source". Assumptions in a separate block.',
        text: 'The finished text in full, without preamble or self-commentary.',
        research: 'A list of facts "fact → source → date", then a separate "could not verify" block.',
        plan: 'Steps as "action / result / deadline / owner".',
        data: 'The result table plus the formulas or script that produced it.',
        design: 'Structure by blocks/screens with purpose and content of each.',
        decision: 'A comparison table, then a recommendation and its rationale.',
        generic: 'A structured answer following the task points: the result only, no preamble or closing summary.',
      },
      roles: {
        code: 'a senior engineer who writes working code and proves it with tests',
        analysis: 'an analyst who separates verified facts from assumptions',
        text: 'an editor who writes dense, factual prose without filler',
        research: 'a researcher who verifies every fact against a source',
        plan: 'a project lead who cuts work into verifiable steps',
        data: 'a data analyst who computes and re-checks the totals',
        design: 'an interface and structure designer',
        decision: 'a decision expert who compares options against criteria',
        generic: 'a specialist in this task',
      },
    },
  };

  const RULES_BY_MODEL = {
    claude: {
      ru: [
        'Если результат — документ, отдай его целиком готовым текстом (или файлом), без «...» и без предложения «могу также…».',
        'Не пересказывай задачу перед ответом — сразу результат.',
      ],
      en: [
        'If the result is a document, deliver the complete text (or file), without "..." and without offering to do more.',
        'Do not restate the task — go straight to the result.',
      ],
    },
    chatgpt: {
      ru: ['Разумные допущения называй явно, а не спрашивай разрешения по мелочам.'],
      en: ['State reasonable assumptions explicitly instead of asking for permission on details.'],
    },
    codex: {
      ru: [
        'Работай как инженер в репозитории: сначала прочитай нужные файлы и составь план правок, затем минимальные изменения.',
        'После правок запусти тесты или линтер и покажи их вывод. Не трогай файлы вне задачи.',
        'Коммиты, пуш и смену конфигов делай только по отдельной просьбе.',
      ],
      en: [
        'Work as an engineer in the repo: read the relevant files, plan the edits, then make minimal changes.',
        'After the edits run the tests or linter and show the output. Do not touch files outside the task.',
        'Commit, push and config changes only on explicit request.',
      ],
    },
    deepseek: {
      ru: [
        'Без вступлений, повторов вопроса и итоговых резюме: сразу по делу.',
        'Держи ответ компактным: списки вместо абзацев, без воды.',
      ],
      en: [
        'No preamble, no restating the question, no closing summary: straight to the point.',
        'Keep it compact: lists over paragraphs, no filler.',
      ],
    },
    gemini: {
      ru: [
        'Разделяй в ответе факты, допущения и рекомендации — явными подзаголовками.',
        'Длинный контекст используй целиком: не теряй детали из середины.',
      ],
      en: [
        'Separate facts, assumptions and recommendations with explicit subheadings.',
        'Use the whole context: do not lose details from the middle.',
      ],
    },
    grok: {
      ru: [
        'Максимально коротко и прямо, без корпоративного тона.',
        'Если факт спорный или мог устареть — скажи об этом, а не выдавай за истину.',
      ],
      en: [
        'As short and direct as possible, no corporate tone.',
        'If a fact is contested or may be stale, say so instead of presenting it as truth.',
      ],
    },
    perplexity: {
      ru: [
        'Каждый факт — со ссылкой на источник и датой публикации. Приоритет: первоисточники, официальные документы, нормативные акты.',
        'Если данные не найдены или источники противоречат друг другу — напиши это прямо, не заменяй догадкой.',
      ],
      en: [
        'Every fact needs a source link and a publication date. Prefer primary sources, official documents, regulations.',
        'If data is missing or sources conflict, say so explicitly instead of guessing.',
      ],
    },
    alice: {
      ru: ['Пиши простыми короткими абзацами, без сложной разметки и вложенных списков.'],
      en: ['Write in short simple paragraphs, without complex markup or nested lists.'],
    },
    gigachat: {
      ru: ['Простыми короткими абзацами, без сложной разметки. Если ответ длиннее экрана — дай краткую версию и предложи детали.'],
      en: ['Short simple paragraphs, no complex markup. If the answer is long, give a brief version first.'],
    },
    mistral: {
      ru: ['Коротко: тезис — обоснование — вывод. Без вступлений и вежливых оборотов.'],
      en: ['Concise: claim — reasoning — conclusion. No preamble or pleasantries.'],
    },
    local: {
      ru: ['Формулировки максимально явные, шаги пронумерованы. Не опирайся на внешние знания о моих файлах.'],
      en: ['Make every step explicit and numbered. Do not assume knowledge about my files.'],
    },
    universal: {
      ru: ['Формат обмена: цель / дано / сделать / формат / границы. Передавай выводы, а не ход работы.'],
      en: ['Exchange format: goal / context / do / format / constraints. Pass conclusions, not the working process.'],
    },
  };

  const PROCESS_BY_MODEL = {
    chatgpt: {
      ru: [
        'Начни с блока «Что понял» (3–5 строк): задача, данные, что неясно.',
        'Составь план из 3–6 шагов и только потом выполняй.',
        'Выполни работу целиком, без остановок на «продолжить?».',
        'Перед ответом сверь результат с критериями готовности.',
      ],
      en: [
        'Start with a "What I understood" block (3–5 lines): task, data, open questions.',
        'Outline a 3–6 step plan, then execute it.',
        'Do the whole job in one pass, without asking "shall I continue?".',
        'Before answering, check the result against the done-when criteria.',
      ],
    },
    codex: {
      ru: [
        'Прочитай нужные файлы и определи минимальный объём правок.',
        'Внеси изменения по плану, не расширяя задачу.',
        'Запусти тесты или линтер и покажи вывод.',
        'Опиши, что изменено, что проверено и что осталось.',
      ],
      en: [
        'Read the relevant files and scope the minimal change.',
        'Make the edits according to the plan, without widening the task.',
        'Run the tests or linter and show the output.',
        'List what changed, what was verified, and what remains.',
      ],
    },
    perplexity: {
      ru: [
        'Найди источники по теме: сначала первоисточники и официальные документы, потом обзоры.',
        'Сверь ключевые цифры минимум по двум независимым источникам.',
        'Собери ответ по схеме «факт → источник → дата».',
        'Отдельно перечисли, что проверить не удалось.',
      ],
      en: [
        'Find sources: primary sources and official documents first, reviews second.',
        'Cross-check key numbers against at least two independent sources.',
        'Build the answer as "fact → source → date".',
        'List separately what could not be verified.',
      ],
    },
    grok: {
      ru: ['Ответь сразу, без плана и вступлений.', 'Если факт спорный — отметь это, а не выдавай за истину.'],
      en: ['Answer immediately, no plan and no preamble.', 'Flag contested facts instead of presenting them as truth.'],
    },
    deepseek: {
      ru: [
        'Определи, каких данных не хватает, и задай вопрос, только если без ответа нельзя.',
        'Выполни работу целиком, без остановок на «продолжить?».',
        'Сверь результат с критериями готовности.',
      ],
      en: [
        'Spot what data is missing and ask only if the answer is impossible without it.',
        'Do the whole job in one pass, without asking "shall I continue?".',
        'Check the result against the done-when criteria.',
      ],
    },
    local: {
      ru: [
        'Разбери задачу на шаги и выполни их по порядку.',
        'Если не хватает данных — задай один точный вопрос и остановись.',
        'Проверь результат по критериям готовности.',
      ],
      en: [
        'Break the task into steps and execute them in order.',
        'If data is missing, ask one precise question and stop.',
        'Check the result against the done-when criteria.',
      ],
    },
  };

  /* ------------------------------------------------------------------ */
  /* Определение языка и типа задачи                                    */
  /* ------------------------------------------------------------------ */

  function detectLang(text) {
    const s = String(text || '');
    const cyr = (s.match(/[а-яё]/gi) || []).length;
    const lat = (s.match(/[a-z]/gi) || []).length;
    if (!cyr && !lat) return 'ru';
    return cyr >= lat * 0.35 ? 'ru' : 'en';
  }

  const TYPE_HINTS = {
    code: ['код', 'скрипт', 'функци', 'программ', 'приложени', 'сайт', 'верстк', 'баг', 'ошибк', 'api', 'парсер', 'python', 'javascript', 'html', 'css', 'репозитор', 'тест', 'сборк', 'деплой', 'коммит', 'библиотек', 'модул', 'code', 'bug', 'script'],
    analysis: ['провер', 'справк', 'градостроительн', 'гпзу', 'пзз', 'ирд', 'кгноп', 'проанализ', 'анализ', 'сверь', 'сверк', 'аудит', 'ревизи', 'риск', 'противореч', 'оцени', 'оценк', 'сравн', 'выяв', 'завышен', 'смет', 'договор', 'претензи', 'неустойк', 'приёмк', 'приемк', 'замечани', 'отчёт', 'отчет', 'review', 'check', 'analyze', 'audit', 'compare', 'estimate', 'overpric', 'стоимост'],
    text: ['напиши', 'написать', 'текст', 'статью', 'статья', 'письмо', 'пост', 'редактур', 'сократи', 'перепиши', 'тон', 'заголовк', 'описани', 'поздрав', 'пресс-релиз', 'write', 'text', 'article', 'email', 'rewrite'],
    research: ['найди', 'найти', 'исследован', 'источник', 'актуальн', 'что известно', 'новости', 'рынок', 'прайс', 'статистик', 'поиск', 'ставки', 'find', 'research', 'sources'],
    plan: ['план', 'декомпоз', 'этап', 'дорожн', 'организац', 'распредели', 'график', 'сроки', 'roadmap', 'plan', 'schedule', 'milestone'],
    data: ['таблиц', 'excel', 'xlsx', 'данные', 'выгрузк', 'метрик', 'сводк', 'посчитай', 'формул', 'бюджет', 'table', 'dataset', 'spreadsheet'],
    design: ['дизайн', 'интерфейс', ' ui', ' ux', 'макет', 'структура сайта', 'архитектур', 'прототип', 'design', 'layout', 'ui'],
    decision: ['выбрать', 'выбор', 'решение', 'стоит ли', 'вариант', 'за и против', 'плюсы и минусы', 'choose', 'decide', 'options'],
  };

  /* Отраслевые домены: роль, формат и критерий по умолчанию.
     Ищем по цели и формату, поэтому «смета превышена» в фактах не делает отчёт сметной задачей. */
  const DOMAIN_HINTS = [
    ['claim', ['претензи', 'неустойк', 'ответ на претензи']],
    ['id', ['исполнительн', 'аоср', 'освидетельств', 'общий журнал']],
    ['grad', ['градостроительн', 'гпзу', 'пзз', 'кгноп', 'зоуит', 'градсправк']],
    ['contract', ['договор', 'контракт', 'дополнительн соглашени']],
    ['estimate', ['смет', 'кп ', 'коммерческ', 'прайс', 'расцен', 'завышен']],
    ['hotel', ['гостиниц', 'отел', 'апарт', 'гостиничн']],
    ['procurement', ['закупк', 'запрос цен', 'техническ задани', ' тендер', 'торги', 'котировк', ' тз ']],
    ['report', ['отчёт', 'отчет для', 'доклад', 'отчитат']],
    ['market', ['аренд', 'ставки', 'рынок', 'спрос']],
  ];

  const DOMAINS = {
    estimate: {
      ru: {
        role: 'сметчик-аналитик, который проверяет КП и сметы по расценкам и рынку',
        format: 'Таблица «позиция / цена в смете / рынок / отклонение» + итоговая сумма переплаты.',
        done: 'Каждое отклонение больше 10% подтверждено ссылкой на прайс.',
      },
      en: {
        role: 'a quantity-surveying analyst who checks estimates against market prices',
        format: 'A table "item / estimate price / market / deviation" plus the total overpayment.',
        done: 'Every deviation over 10% is backed by a price-list link.',
      },
    },
    contract: {
      ru: {
        role: 'юрист по договорам подряда, который ищет риски и формулирует правки',
        format: 'Таблица «пункт / риск / норма / правка» + 3 главных риска.',
        done: 'По каждому риску есть ссылка на пункт договора и норму права.',
      },
      en: {
        role: 'a construction-contract lawyer who finds risks and drafts edits',
        format: 'A table "clause / risk / rule / edit" plus the top 3 risks.',
        done: 'Every risk cites the contract clause and the legal rule.',
      },
    },
    id: {
      ru: {
        role: 'инженер ПТО, который проверяет исполнительную документацию перед приёмкой',
        format: 'Таблица «документ / замечание / что исправить» + вывод о готовности к приёмке.',
        done: 'Каждое замечание с указанием документа, листа и пункта.',
      },
      en: {
        role: 'a site QA engineer who checks as-built documentation before acceptance',
        format: 'A table "document / finding / fix" plus an acceptance readiness verdict.',
        done: 'Every finding names the document, sheet and item.',
      },
    },
    grad: {
      ru: {
        role: 'градостроительный аналитик, который работает с ПЗЗ, ГПЗУ и ограничениями',
        format: 'Справка по разделам «участок / зонирование / ограничения / вывод» + таблица параметров.',
        done: 'Каждая цифра со ссылкой на документ и пункт.',
      },
      en: {
        role: 'an urban-planning analyst working with zoning, permits and overlays',
        format: 'A note split into site / zoning / constraints / conclusion plus a parameter table.',
        done: 'Every number cites the document and clause.',
      },
    },
    procurement: {
      ru: {
        role: 'специалист по закупкам, который готовит ТЗ и собирает коммерческие предложения',
        format: 'ТЗ по разделам + таблица для КП «позиция / ед. / объём / цена».',
        done: 'По ТЗ подрядчик может дать цену без уточнений.',
      },
      en: {
        role: 'a procurement specialist who writes scopes of work and collects quotes',
        format: 'A scope of work by sections plus a quote table "item / unit / qty / price".',
        done: 'A contractor can price the scope without further questions.',
      },
    },
    claim: {
      ru: {
        role: 'юрист, который готовит претензионные документы со ссылками на договор',
        format: 'Документ целиком, готовый к отправке.',
        done: 'Каждое требование со ссылкой на пункт договора и норму права.',
      },
      en: {
        role: 'a lawyer who drafts claim documents grounded in the contract',
        format: 'The complete document, ready to send.',
        done: 'Every demand cites the contract clause and the legal rule.',
      },
    },
    report: {
      ru: {
        role: 'руководитель проекта, который пишет короткие отчёты для принятия решений',
        format: '5–7 пунктов: статус / факты и цифры / риски / какие решения нужны / срок.',
        done: 'Читается за минуту, решения сформулированы.',
      },
      en: {
        role: 'a project lead who writes short decision-ready reports',
        format: '5–7 points: status / facts and numbers / risks / decisions needed / deadline.',
        done: 'Readable in a minute, decisions are explicit.',
      },
    },
    market: {
      ru: {
        role: 'аналитик рынка, который проверяет цифры по источникам',
        format: '5–7 фактов «факт → источник → дата» + отдельно «что проверить не удалось».',
        done: 'У каждого факта есть источник и дата публикации.',
      },
      en: {
        role: 'a market analyst who verifies every number against a source',
        format: '5–7 facts as "fact → source → date" plus a separate "could not verify" block.',
        done: 'Every fact has a source and a publication date.',
      },
    },
    hotel: {
      ru: {
        role: 'инвестиционный аналитик по гостиничным проектам',
        format: 'Таблица вариантов по критериям + рекомендация с расчётом маржи и рисков.',
        done: 'Решение обосновано расчётом маржи и перечнем рисков.',
      },
      en: {
        role: 'a hotel investment analyst',
        format: 'A comparison table plus a recommendation with margin and risk calculations.',
        done: 'The decision is backed by margin maths and a risk list.',
      },
    },
  };

  function detectDomain(text) {
    const s = ' ' + String(text || '').toLowerCase() + ' ';
    for (let i = 0; i < DOMAIN_HINTS.length; i++) {
      const hints = DOMAIN_HINTS[i][1];
      for (let j = 0; j < hints.length; j++) {
        if (s.includes(hints[j])) return DOMAIN_HINTS[i][0];
      }
    }
    return null;
  }

  function detectTaskType(text) {
    const s = ' ' + String(text || '').toLowerCase() + ' ';
    let best = 'generic';
    let bestScore = 0;
    Object.keys(TYPE_HINTS).forEach((type) => {
      let score = 0;
      TYPE_HINTS[type].forEach((hint) => {
        if (s.includes(hint)) score += hint.length > 5 ? 2 : 1;
      });
      if (score > bestScore) {
        bestScore = score;
        best = type;
      }
    });
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* Разбор свободного текста на блоки                                  */
  /* ------------------------------------------------------------------ */

  const LABELS = [
    ['goal', ['цель', 'задача', 'задание', 'что нужно', 'goal', 'task', 'objective']],
    ['given', ['дано', 'контекст', 'вводные', 'исходные данные', 'что известно', 'материалы', 'context', 'input', 'background', 'data']],
    ['process', ['сделать', 'что сделать', 'действия', 'шаги', 'steps', 'actions', 'to do']],
    ['deliverable', ['формат', 'результат', 'формат ответа', 'что вернуть', 'format', 'output', 'deliverable']],
    ['constraints', ['ограничения', 'границы', 'условия', 'нельзя', 'constraints', 'limits', 'rules']],
    ['doneWhen', ['критерий', 'критерии', 'готово', 'проверка', 'как проверим', 'done when', 'acceptance', 'criteria']],
    ['role', ['роль', 'role']],
  ];

  function labelOf(line) {
    const m = line.match(/^\s*([A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё\s-]{1,22}?)\s*[:\-—–]\s*(.*)$/);
    if (!m) return null;
    const key = m[1].trim().toLowerCase();
    for (const [field, names] of LABELS) {
      if (names.includes(key)) return { field, rest: m[2] };
    }
    return null;
  }

  // «ул.», «г.», «млн.» и т.п. не должны резать предложение.
  const ABBR_RE = /(^|[^а-яёa-z])(ул|г|д|гг|им|кв|руб|млн|млрд|стр|рис|табл|см|шт|просп|наб|пер|обл|респ|тыс|п|пп|т)\.(\s|$)/gi;

  function splitSentences(text) {
    const guarded = String(text || '').replace(ABBR_RE, (m, pre, abbr) => pre + abbr + '\u0000 ');
    return guarded
      .split(/(?<=[.!?…])\s+/)
      .map((s) => s.replace(/\u0000/g, '.').trim())
      .filter(Boolean);
  }

  function splitItems(text) {
    if (!text) return [];
    const lines = String(text)
      .split(/\n+/)
      .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
      .filter(Boolean);
    const out = [];
    lines.forEach((line) => {
      if (line.length > 90 && line.includes('; ')) {
        line.split(/;\s+/).forEach((p) => p.trim() && out.push(cap(p.trim())));
      } else {
        out.push(cap(line));
      }
    });
    return out;
  }

  // Вежливые обороты только занимают токены и не влияют на результат.
  function stripFiller(text) {
    return String(text || '')
      .replace(/(^|[^а-яёa-z])(пожалуйста|заранее спасибо|если не сложно|если можно|буду благодарен|спасибо)(?=[^а-яёa-z]|$)[,.!]?\s*/gi, '$1')
      .replace(/^[\s,;:—–-]+/, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function finish(s) {
    const t = String(s || '').trim();
    if (!t) return '';
    if (/[.!?…:;]$/.test(t)) return t;
    return t + '.';
  }

  function cap(s) {
    const t = String(s || '').trim();
    if (!t) return t;
    return t[0].toUpperCase() + t.slice(1);
  }

  function extractFields(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n').trim();
    const fields = { goal: '', given: '', deliverable: '', constraints: '', doneWhen: '', role: '', process: '' };
    if (!text) return { fields, labeled: false };

    const lines = text.split('\n');
    let labeled = false;
    let current = null;
    const buckets = {};

    lines.forEach((line) => {
      const hit = labelOf(line);
      if (hit) {
        labeled = true;
        current = hit.field;
        buckets[current] = (buckets[current] || '') + (buckets[current] ? '\n' : '') + hit.rest;
      } else if (current) {
        buckets[current] = (buckets[current] || '') + (buckets[current] ? '\n' : '') + line;
      }
    });

    if (labeled) {
      Object.keys(buckets).forEach((k) => {
        if (k in fields) fields[k] = stripFiller(buckets[k].trim());
      });
      if (!fields.goal) {
        const first = Object.values(buckets).find(Boolean);
        if (first) fields.goal = first.split('\n')[0];
      }
      return { fields, labeled: true };
    }

    // Без меток: делим на предложения и раскладываем по смыслу.
    const sentences = splitSentences(text);

    // Инфинитивы («проверить», «подготовить») — основная форма постановки в русском,
    // поэтому ищем основы, а «не надо» целью не считаем.
    const GOAL_RE = /(нужен|нужна|нужно|нужны|надо|требует|необходим|сдела|напиш|провер|оформ|получ|организ|собр|проанализ|анализ|найд|созда|разработа|подготов|состав|оцен|сравн|исправ|поправ|перепиш|сократ|выбер|спланир|собер|разбер|объясн|перевед|сгенер|рассчита|посчита|make|write|fix|analyze|find|create|build|check|review|plan|compare|summarize|rewrite|design)/i;
    const goalIdx = sentences.findIndex((s) => !/(^|\s)не\s+(надо|нужно)/i.test(s) && GOAL_RE.test(s));
    const gi = goalIdx >= 0 ? goalIdx : 0;

    const ctx = [];
    const cons = [];
    const deliv = [];
    const done = [];
    const steps = [];
    const IMPERATIVE_RE = /^(сделай|подготовь|составь|напиши|проверь|найди|дай|сформируй|собери|разбери|оцени|сравни|выбери|исправь|перепиши|сократи|посчитай|рассчитай|создай|разработай|make|write|fix|find|create|build|check|review|plan|compare|summarize|rewrite|design)(?=[\s,.:;!?]|$)/i;

    sentences.forEach((s, i) => {
      if (i === gi) return;
      const strongFormat = /^(итог|итого|результат|формат|верни|выдай|на выходе|output|deliverable)/i.test(s);
      if (strongFormat && deliv.length < 3) {
        deliv.push(s);
      } else if (IMPERATIVE_RE.test(s) && steps.length < 4) {
        steps.push(s);
      } else if (/критери|готово|проверка|проверь, что|проверить, что|проверено|тест|должн|подтверд|убед|acceptance|criteria/i.test(s) && done.length < 3) {
        done.push(s);
      } else if (/(^|\s)(не|без|нельзя|запрещ|только|исключ|не более|не менее|максимум|минимум)\s/i.test(' ' + s) && cons.length < 6) {
        cons.push(s);
      } else if (/формат|в виде|таблиц|список|docx|pdf|xlsx|презентац|слов|страниц|абзац|документ целиком|готовый к|по разделам|format|table|list|word|pages/i.test(s) && deliv.length < 3) {
        deliv.push(s);
      } else {
        ctx.push(s);
      }
    });

    const goalSentences = [];
    if (sentences[gi]) goalSentences.push(sentences[gi]);
    const nextSentence = sentences[gi + 1];
    // продолжение цели допускаем только со строчной буквы: «…и подготовить таблицу»
    if (goalSentences[0] && goalSentences[0].length < 90 && nextSentence && ctx[0] === nextSentence && /^[а-яёa-z(«"]/.test(nextSentence)) {
      goalSentences.push(ctx.shift());
    }

    fields.goal = stripFiller(goalSentences.join(' '));
    fields.given = stripFiller(ctx.join(' '));
    fields.constraints = stripFiller(cons.join('\n'));
    fields.deliverable = stripFiller(deliv.join(' '));
    fields.doneWhen = stripFiller(done.join(' '));
    fields.process = stripFiller(steps.join('\n'));
    return { fields, labeled: false };
  }

  /* ------------------------------------------------------------------ */
  /* Аудит постановки задачи                                            */
  /* ------------------------------------------------------------------ */

  function audit(fields, raw) {
    const f = fields || {};
    const text = String(raw || '');
    const out = [];
    const goal = String(f.goal || '').trim();

    if (!goal) {
      out.push({ level: 'bad', text: 'Нет цели: модели не из чего понять, что вы хотите получить.' });
    } else if (goal.length < 18) {
      out.push({ level: 'warn', text: 'Цель очень короткая — добавьте, что именно и для кого нужно.' });
    }

    const vague = ['качественно', 'нормально', 'хорошо', 'красиво', 'грамотно', 'по-человечески', 'как надо', 'по возможности', 'постарайся', 'норм'];
    const found = vague.filter((w) => new RegExp('(^|[^а-яё])' + w + '($|[^а-яё])', 'i').test(goal + ' ' + text));
    if (found.length) {
      out.push({ level: 'warn', text: 'Размытые слова: ' + found.join(', ') + '. Замените на проверяемый результат («таблица с отклонениями», «3 варианта с ценой»).' });
    }

    if (!String(f.deliverable || '').trim()) {
      out.push({ level: 'warn', text: 'Не задан формат: каждая модель придумает свой.' });
    }
    if (!String(f.doneWhen || '').trim()) {
      out.push({ level: 'warn', text: 'Нет критерия готовности — результат нечем проверить.' });
    }
    if (!String(f.constraints || '').trim()) {
      out.push({ level: 'warn', text: 'Нет границ: модель может сделать лишнее или не то.' });
    }

    const polite = ['пожалуйста', 'заранее спасибо', 'если не сложно', 'буду благодарен', 'спасибо'];
    const pfound = polite.filter((w) => text.toLowerCase().includes(w));
    if (pfound.length) {
      out.push({ level: 'info', text: 'Вежливые обороты (' + pfound.join(', ') + ') на результат не влияют — их можно убрать.' });
    }

    if (/(и ещё|а также|заодно|попутно|плюс к этому|и заодно)/i.test(text)) {
      out.push({ level: 'info', text: 'Похоже на несколько задач сразу. Лучше разделить: у каждой свой промт и свой критерий.' });
    }

    if (text.length > 5000) {
      out.push({ level: 'warn', text: 'Текст длиннее 5000 символов: детали в середине теряются. Данные лучше отдать файлом или отдельным блоком «ДАНО».' });
    }
    if (!text.trim()) {
      out.push({ level: 'info', text: 'Текст пуст — начните с одной фразы: что нужно получить и зачем.' });
    }

    if (!out.length) {
      out.push({ level: 'ok', text: 'Постановка полная: цель, формат, границы и критерий готовности на месте.' });
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Сборка промтов                                                     */
  /* ------------------------------------------------------------------ */

  function sec(key, body, style) {
    return { key, body, style: style || 'text' };
  }

  function modelRules(model, lang) {
    const r = RULES_BY_MODEL[model.id];
    return r ? r[lang] || r.ru : [];
  }

  function processSteps(model, lang, detail, taskType, hasContext) {
    const t = TXT[lang];
    const custom = PROCESS_BY_MODEL[model.id] && PROCESS_BY_MODEL[model.id][lang];
    if (custom) return detail === 'brief' ? custom.slice(0, 2) : custom;
    if (detail === 'brief') return [t.process.direct];
    const steps = [];
    if (model.id !== 'deepseek' && model.id !== 'grok') steps.push(t.process.understand);
    steps.push(t.process.plan);
    steps.push(t.process.execute);
    steps.push(t.process.verify);
    if (detail === 'deep') steps.push(t.process.ambiguities);
    return steps;
  }

  function toSections(model, lang, fields, opts) {
    const t = TXT[lang];
    const detail = DETAILS[opts.detail] ? opts.detail : 'standard';
    const taskType = opts.taskType || detectTaskType([fields.goal, fields.given, fields.deliverable].join(' '));
    const domain = opts.domain || detectDomain([fields.goal, fields.deliverable].join(' '));
    const dom = (domain && DOMAINS[domain] && (DOMAINS[domain][lang] || DOMAINS[domain].ru)) || null;
    const ri = opts.roleInfo || null;
    const profile =
      ri && ri.skillsTitles && ri.skillsTitles.length
        ? (lang === 'en' ? ', profile: ' : ', профиль: ') + ri.skillsTitles.join(', ')
        : '';
    const role =
      (ri && ri.title && ri.title + profile) ||
      String(fields.role || '').trim() ||
      (dom && dom.role) ||
      t.roles[taskType] ||
      t.roles.generic;
    const sections = [];

    const roleBody = detail === 'brief' ? t.roleWrap(role) : t.roleWrap(role) + ' ' + t.antiGeneric;
    sections.push(sec('role', roleBody));

    if (fields.goal) sections.push(sec('task', finish(fields.goal)));
    if (fields.given) sections.push(sec('context', String(fields.given).trim()));

    const deliverable =
      String(fields.deliverable || '').trim() || (dom && dom.format) || t.formatDefault[taskType] || t.formatDefault.generic;
    sections.push(sec('deliverable', finish(deliverable) + (detail === 'brief' ? '' : '\n' + t.formatSuffix)));

    const cons = splitItems(fields.constraints);
    if (ri && ri.stop) {
      cons.push(
        lang === 'en'
          ? 'Stop and say so if: ' + ri.stop
          : 'Останови работу и прямо скажи об этом, если: ' + ri.stop
      );
    }
    if (ri && ri.risk && detail === 'deep') {
      cons.push(lang === 'en' ? 'Avoid the typical failures of this role: ' + ri.risk : 'Не допускай типичных ошибок роли: ' + ri.risk);
    }
    cons.push(t.rules.noInvention);
    cons.push(t.rules.askInstead);
    cons.push(t.rules.noExtras);
    cons.push(t.rules.noStubs);
    cons.push(t.rules.language);
    if (detail === 'deep') cons.push(t.rules.markAssumptions);
    modelRules(model, lang).forEach((r) => cons.push(r));

    const maxCons = detail === 'brief' ? 5 : detail === 'deep' ? 14 : 9;
    sections.push(sec('constraints', cons.slice(0, maxCons), 'list'));

    const done = splitItems(fields.doneWhen);
    if (!done.length) done.push((dom && dom.done) || t.doneDefault);
    if (detail === 'deep') done.push(lang === 'ru' ? 'Покажи, чем проверен каждый пункт.' : 'Show how each item was verified.');
    sections.push(sec('done', done, 'list'));

    const userSteps = splitItems(fields.process);
    const steps = userSteps.length && detail !== 'brief' ? userSteps.concat([t.process.verify]) : processSteps(model, lang, detail, taskType, !!fields.given);
    sections.push(sec('process', steps, 'numbered'));
    return sections;
  }

  function reorder(sections, dialect) {
    const plainOrder = ['role', 'task', 'context', 'process', 'deliverable', 'constraints', 'done'];
    const richOrder = ['role', 'task', 'context', 'deliverable', 'constraints', 'done', 'process'];
    const order = dialect === 'plain' || dialect === 'research' ? plainOrder : richOrder;
    return sections.slice().sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }

  function renderList(items, style, format) {
    if (style === 'numbered') {
      return items.map((it, i) => `${i + 1}. ${it}`).join('\n');
    }
    return items.map((it) => (format === 'plain' ? '— ' + it : '- ' + it)).join('\n');
  }

  function render(sections, model) {
    const dialect = model.dialect;
    const out = [];
    sections.forEach((s) => {
      const body = Array.isArray(s.body) ? renderList(s.body, s.style, dialect) : String(s.body).trim();
      if (!body) return;
      if (dialect === 'xml') {
        const tag = { task: 'task', context: 'context', deliverable: 'deliverable', constraints: 'constraints', done: 'done_when', process: 'process', role: 'role' }[s.key];
        out.push(`<${tag}>\n${body}\n</${tag}>`);
      } else if (dialect === 'plain') {
        out.push(`${TXT[optsLang].plain[s.key]}:\n${body}`);
      } else {
        out.push(`## ${TXT[optsLang].section[s.key]}\n\n${body}`);
      }
    });
    return out.join('\n\n');
  }

  let optsLang = 'ru';

  function estimateTokens(text) {
    const s = String(text || '');
    const cyr = (s.match(/[а-яё]/gi) || []).length;
    const ratio = cyr / Math.max(1, s.length);
    const perChar = ratio > 0.3 ? 0.36 : 0.25;
    return Math.max(1, Math.round(s.length * perChar));
  }

  function build(modelId, raw, fields, opts) {
    const model = M.getModel(modelId) || M.MODELS[0];
    const o = Object.assign({ language: 'auto', detail: 'standard' }, opts || {});
    const lang = o.language === 'ru' || o.language === 'en' ? o.language : detectLang((fields && fields.goal) || raw);
    optsLang = lang;

    const f = Object.assign({ goal: '', given: '', deliverable: '', constraints: '', doneWhen: '', role: '' }, fields || {});
    if (!f.goal && !raw) {
      return { modelId: model.id, modelName: model.name, text: '', empty: true, lang };
    }
    if (!f.goal && raw) {
      const ex = extractFields(raw);
      Object.keys(ex.fields).forEach((k) => {
        if (!f[k] && ex.fields[k]) f[k] = ex.fields[k];
      });
    }

    const taskType = detectTaskType([f.goal, f.given, f.deliverable].join(' '));
    const sections = toSections(model, lang, f, { detail: o.detail, taskType, roleInfo: o.roleInfo });
    const text = render(reorder(sections, model.dialect), model).trim();
    return {
      modelId: model.id,
      modelName: model.name,
      text,
      lang,
      detail: o.detail,
      chars: text.length,
      tokens: estimateTokens(text),
      empty: !text,
    };
  }

  function buildAll(raw, fields, opts, modelIds) {
    const ids = modelIds && modelIds.length ? modelIds : M.MODELS.map((m) => m.id);
    return ids.map((id) => build(id, raw, fields, opts)).filter((r) => r && !r.empty);
  }

  function toMarkdown(results, fields) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const head =
      `# Промты: ${fields && fields.goal ? String(fields.goal).slice(0, 90) : 'задача'}\n\n` +
      `_Собрано Prompt Forge ${stamp} · вариантов: ${results.length}_\n`;
    const body = results
      .map((r) => `\n---\n\n## ${r.modelName}\n\n\`\`\`text\n${r.text}\n\`\`\``)
      .join('\n');
    return head + body + '\n';
  }

  function title(fields, raw) {
    const src = String((fields && fields.goal) || raw || '').trim().replace(/\s+/g, ' ');
    if (!src) return 'Без названия';
    return src.length > 64 ? src.slice(0, 61) + '…' : src;
  }

  return {
    VERSION,
    build,
    buildAll,
    toMarkdown,
    extractFields,
    detectLang,
    detectTaskType,
    detectDomain,
    audit,
    estimateTokens,
    title,
    splitItems,
    TXT,
  };
});
