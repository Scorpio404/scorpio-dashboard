// app.js: dashboard logic. buildView turns status.json into render data (unit-testable in node).
// render draws it. No arithmetic here: every number comes from status.json as-is.

const DICT = { en: {}, ar: {} };
export const setDicts = (dicts) => { Object.assign(DICT.en, dicts.en || {}); Object.assign(DICT.ar, dicts.ar || {}); };
export const t = (lang, key) => DICT[lang]?.[key] ?? DICT.en?.[key] ?? key;

const GROUPS = ['content', 'publish', 'growth', 'sales', 'money', 'delivery', 'insight', 'ops'];
const TONE = { pending: 'warn', blocked: 'warn', failed: 'bad', draft: 'ok', idle: 'muted' };

const fmt = (iso, lang) => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
};

export function buildView(status, lang = 'en') {
  const s = status || {};
  const agents = Array.isArray(s.agents) ? s.agents : [];
  const approvals = Array.isArray(s.approvals) ? s.approvals : [];
  const sys = s.system || {};
  const sales = s.sales || {};
  const notif = s.notifications || {};

  const header = [
    { label: t(lang, 'label.updated'), value: fmt(s.generated_at, lang), tone: 'muted' },
    { label: t(lang, 'label.pending'), value: String(approvals.length), tone: approvals.length ? 'warn' : 'ok' },
    { label: t(lang, 'label.failures'), value: String(sys.open_incidents ?? 0), tone: (sys.open_incidents ?? 0) ? 'bad' : 'ok' },
    { label: t(lang, 'label.ci'), value: sys.ci_status || 'unknown', tone: sys.ci_status === 'green' ? 'ok' : 'muted' },
    { label: t(lang, 'label.degraded'), value: String((sys.degraded_tools || []).length), tone: (sys.degraded_tools || []).length ? 'warn' : 'ok' },
  ];

  const groups = GROUPS.map((g) => ({
    group: g,
    label: t(lang, `group.${g}`),
    items: agents.filter((a) => a.group === g).map((a) => {
      const state = a.last_run?.status || 'idle';
      return {
        name: a.name,
        title: a.title_ar || a.name,
        tone: TONE[state] || 'muted',
        statusLabel: t(lang, `status.${state}`),
        lastRun: fmt(a.last_run?.at, lang),
        summary: a.last_run?.summary_ar || '',
        nextRun: a.next_run?.at ? fmt(a.next_run.at, lang) : (a.next_run?.cron_utc || '-'),
        output: a.last_output?.path || '',
        todos: a.todos_for_human || 0,
        approval: a.approval,
        enabled: a.enabled !== false,
      };
    }),
  })).filter((g) => g.items.length);

  const inboxData = s.inbox || {};
  const kindLabel = (k) => t(lang, { deal_ready: 'inbox.dealReady', price_question: 'inbox.priceQuestion', inquiry: 'inbox.inquiry', spam: 'inbox.spam' }[k] || 'inbox.inquiry');

  return {
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    inbox: {
      total: inboxData.total_new || 0,
      email: {
        source: (s.email && s.email.source) || '',
        lastRun: s.email && s.email.last_run ? fmt(s.email.last_run, lang) : '',
        drafted: (s.email && s.email.drafted) || 0,
      },
      messages: (inboxData.messages || []).map((m) => ({
        id: m.id,
        channel: m.channel,
        from: m.from,
        when: fmt(m.at, lang),
        kind: m.kind,
        kindLabel: kindLabel(m.kind),
        high: m.priority === 'high',
        preview: m.preview || '',
        reply: m.deal?.reply_body || '',
        stage: m.deal?.stage_to || '',
        autoSend: Boolean(m.deal?.auto_send_allowed),
        approveUrl: m.deal?.approve_url || '',
      })),
    },
    header,
    approvals: approvals.map((a) => ({
      id: a.id,
      title: a.title_ar || a.agent,
      agent: a.agent,
      when: fmt(a.created_at, lang),
      artifact: a.artifact_path || '',
      note: a.note || '',
      approveUrl: a.approve_url || '',
      rejectUrl: a.reject_url || '',
    })),
    publish: (s.publish_queue || []).map((p) => ({ agent: p.agent, channel: p.channel, state: p.state, when: fmt(p.scheduled_for, lang) })),
    groups,
    sales: {
      sequences: (sales.sequences || []).map((q) => ({ name: q.name, state: q.state, sent: q.sent, remaining: q.remaining })),
      pending: (sales.pending_approval || []).map((p) => ({ agent: p.agent, kind: p.kind })),
      replies: sales.new_replies?.count ?? 0,
      replyRate: sales.reply_rate?.value == null ? t(lang, 'empty.noData') : String(sales.reply_rate.value),
      capUsed: sales.daily_cap?.used ?? 0,
      cap: sales.daily_cap?.cap ?? '-',
      auth: sales.domain_auth || {},
    },
    notifications: {
      channel: notif.channel || 'push',
      quiet: notif.quiet_hours ? `${notif.quiet_hours.from} - ${notif.quiet_hours.to}` : '-',
      types: notif.types || {},
      devices: notif.subscribed_devices ?? 0,
    },
    meta: { repo: s.repo || '', demo: Boolean(s.demo), agentsTotal: agents.length },
  };
}

const el = (doc, tag, attrs = {}, children = []) => {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) node.appendChild(c);
  return node;
};

const card = (doc, title, body, extra = {}) => el(doc, 'article', { class: `card ${extra.class || ''}` }, [
  el(doc, 'div', { class: 'card-head' }, [
    el(doc, 'strong', { text: title }),
    extra.badge ? el(doc, 'span', { class: `badge ${extra.badgeTone || ''}`, text: extra.badge }) : null,
  ]),
  ...body.filter(Boolean),
]);

export function render(view, doc) {
  doc.documentElement.lang = view.lang;
  doc.documentElement.dir = view.dir;
  doc.getElementById('title').textContent = t(view.lang, 'app.title');
  doc.getElementById('subtitle').textContent = t(view.lang, 'app.subtitle');
  doc.getElementById('tab-ops').textContent = t(view.lang, 'tab.ops');
  doc.getElementById('tab-inbox').textContent = t(view.lang, 'tab.inbox');
  doc.getElementById('tab-sales').textContent = t(view.lang, 'tab.sales');
  doc.getElementById('tab-settings').textContent = t(view.lang, 'tab.settings');

  doc.getElementById('header-strip').replaceChildren(...view.header.map((h) => el(doc, 'div', { class: `pill ${h.tone}` }, [
    el(doc, 'span', { class: 'pill-label', text: h.label }),
    el(doc, 'span', { class: 'pill-value', text: h.value }),
  ])));

  doc.getElementById('approvals').replaceChildren(
    el(doc, 'h2', { text: t(view.lang, 'label.pending') }),
    ...(view.approvals.length
      ? view.approvals.map((a) => card(doc, a.title, [
        el(doc, 'p', { class: 'muted', text: `${a.agent} | ${a.when}` }),
        el(doc, 'p', { class: 'mono', text: a.artifact }),
        a.note ? el(doc, 'p', { class: 'muted', text: a.note }) : null,
        el(doc, 'div', { class: 'row' }, [
          a.approveUrl ? el(doc, 'a', { class: 'btn ok', href: a.approveUrl, target: '_blank', rel: 'noopener', text: t(view.lang, 'approve') }) : null,
          a.rejectUrl ? el(doc, 'a', { class: 'btn ghost', href: a.rejectUrl, target: '_blank', rel: 'noopener', text: t(view.lang, 'reject') }) : null,
        ]),
      ], { badge: a.id, badgeTone: 'warn' }))
      : [el(doc, 'p', { class: 'muted', text: t(view.lang, 'empty.noData') })]),
  );

  doc.getElementById('inbox').replaceChildren(
    el(doc, 'h2', { text: `${t(view.lang, 'inbox.new')} (${view.inbox.total})` }),
    el(doc, 'p', { class: 'muted', text: view.inbox.email.source
      ? `${t(view.lang, 'inbox.email')}: ${view.inbox.email.source} | ${t(view.lang, 'inbox.lastFetch')}: ${view.inbox.email.lastRun || '-'}`
      : `${t(view.lang, 'inbox.email')}: ${t(view.lang, 'inbox.emailNone')}` }),
    ...(view.inbox.messages.length
      ? view.inbox.messages.map((m) => card(doc, `${m.from || m.channel}`, [
        el(doc, 'p', { class: 'muted', text: `${m.channel} | ${m.when}` }),
        el(doc, 'p', { text: m.preview, dir: 'auto' }),
        el(doc, 'p', { class: 'muted', text: `${t(view.lang, 'inbox.stage')}: ${m.stage || '-'}${m.autoSend ? ` | ${t(view.lang, 'inbox.autoSend')}` : ''}` }),
        el(doc, 'p', { class: 'note-inline', text: t(view.lang, 'inbox.reply') }),
        m.reply ? el(doc, 'p', { class: 'reply', text: m.reply, dir: 'auto' }) : el(doc, 'p', { class: 'muted', text: t(view.lang, 'inbox.noReply') }),
        el(doc, 'div', { class: 'row' }, [
          m.approveUrl ? el(doc, 'a', { class: 'btn ok', href: m.approveUrl, target: '_blank', rel: 'noopener', text: t(view.lang, 'inbox.send') }) : null,
        ]),
      ], { badge: m.kindLabel, badgeTone: m.high ? 'warn' : 'muted' }))
      : [el(doc, 'p', { class: 'muted', text: t(view.lang, 'empty.noData') })]),
    el(doc, 'p', { class: 'note', text: t(view.lang, 'inbox.notWired') }),
  );

  doc.getElementById('publish').replaceChildren(
    el(doc, 'h2', { text: t(view.lang, 'sales.pending') }),
    ...(view.publish.length
      ? view.publish.map((p) => el(doc, 'p', { class: 'line', text: `${p.agent} | ${p.channel} | ${p.state} | ${p.when}` }))
      : [el(doc, 'p', { class: 'muted', text: t(view.lang, 'empty.noData') })]),
  );

  doc.getElementById('agents').replaceChildren(
    ...view.groups.map((g) => el(doc, 'section', { class: 'group' }, [
      el(doc, 'h2', { text: g.label }),
      ...g.items.map((a) => card(doc, a.title, [
        el(doc, 'p', { class: 'muted', text: `${a.name} | ${t(view.lang, 'label.lastRun')}: ${a.lastRun}` }),
        a.summary ? el(doc, 'p', { text: a.summary }) : null,
        el(doc, 'p', { class: 'muted', text: `${t(view.lang, 'label.nextRun')}: ${a.nextRun}` }),
        a.output ? el(doc, 'p', { class: 'mono', text: a.output }) : null,
      ], { badge: a.statusLabel, badgeTone: a.tone, class: a.enabled ? '' : 'disabled' })),
    ])),
  );

  doc.getElementById('sales').replaceChildren(
    el(doc, 'h2', { text: t(view.lang, 'sales.sequences') }),
    ...(view.sales.sequences.length
      ? view.sales.sequences.map((q) => el(doc, 'p', { class: 'line', text: `${q.name} | ${q.state} | ${t(view.lang, 'sales.sent')}: ${q.sent} | ${t(view.lang, 'sales.remaining')}: ${q.remaining}` }))
      : [el(doc, 'p', { class: 'muted', text: t(view.lang, 'empty.noData') })]),
    el(doc, 'h2', { text: t(view.lang, 'sales.pending') }),
    ...(view.sales.pending.length
      ? view.sales.pending.map((p) => el(doc, 'p', { class: 'line', text: `${p.agent} | ${p.kind}` }))
      : [el(doc, 'p', { class: 'muted', text: t(view.lang, 'empty.noData') })]),
    el(doc, 'div', { class: 'grid2' }, [
      card(doc, t(view.lang, 'sales.replies'), [el(doc, 'p', { class: 'big', text: String(view.sales.replies) })]),
      card(doc, t(view.lang, 'sales.replyRate'), [el(doc, 'p', { class: 'big', text: view.sales.replyRate })]),
      card(doc, t(view.lang, 'sales.cap'), [el(doc, 'p', { class: 'big', dir: 'ltr', text: `${view.sales.capUsed} / ${view.sales.cap}` })]),
      card(doc, t(view.lang, 'sales.auth'), [
        el(doc, 'p', { class: 'mono', dir: 'ltr', text: `SPF ${view.sales.auth.spf} | DKIM ${view.sales.auth.dkim} | DMARC ${view.sales.auth.dmarc}` }),
      ]),
    ]),
  );

  doc.getElementById('settings').replaceChildren(
    el(doc, 'h2', { text: t(view.lang, 'settings.language') }),
    el(doc, 'div', { class: 'row' }, [
      el(doc, 'button', { class: 'btn ghost', type: 'button', 'data-lang': 'en', text: 'English' }),
      el(doc, 'button', { class: 'btn ghost', type: 'button', 'data-lang': 'ar', text: 'AR' }),
    ]),
    el(doc, 'h2', { text: t(view.lang, 'settings.notifications') }),
    el(doc, 'p', { class: 'line' }, [
      el(doc, 'span', { text: `${t(view.lang, 'settings.quiet')}: ` }),
      el(doc, 'span', { class: 'mono', dir: 'ltr', text: `${view.notifications.quiet} | ${view.notifications.channel} | ${view.notifications.devices}` }),
    ]),
    ...Object.entries(view.notifications.types).map(([k, v]) => el(doc, 'p', { class: 'line' }, [
      el(doc, 'span', { class: 'mono', dir: 'ltr', text: `${k}: ${v ? 'on' : 'off'}` }),
    ])),
    el(doc, 'p', { class: 'note', text: t(view.lang, 'settings.notWired') }),
    view.meta.demo ? el(doc, 'p', { class: 'note', text: t(view.lang, 'settings.demo') }) : null,
  );
}

async function boot(doc, win) {
  const key = 'scorpio-status';
  const langKey = 'scorpio-lang';
  const params = new URLSearchParams(win.location?.search || '');
  let lang = params.get('lang') || win.localStorage.getItem(langKey) || 'en';
  const startTab = params.get('tab') || 'ops';

  const loadDicts = async () => {
    const [en, ar] = await Promise.all([
      fetch('./locales/en.json').then((r) => r.json()),
      fetch('./locales/ar.json').then((r) => r.json()),
    ]);
    setDicts({ en, ar });
  };

  const draw = (status) => render(buildView(status, lang), doc);

  const refresh = async () => {
    try {
      const res = await fetch(`./status.json?t=${Date.now()}`, { cache: 'no-store' });
      const status = await res.json();
      win.localStorage.setItem(key, JSON.stringify(status));
      draw(status);
      doc.getElementById('banner').classList.add('hidden');
    } catch {
      const cached = win.localStorage.getItem(key);
      const banner = doc.getElementById('banner');
      banner.textContent = t(lang, 'label.stale');
      banner.classList.remove('hidden');
      if (cached) draw(JSON.parse(cached));
    }
  };

  await loadDicts();
  draw(JSON.parse(win.localStorage.getItem(key) || '{"agents":[],"approvals":[]}'));

  doc.getElementById('lang').addEventListener('click', async () => {
    lang = lang === 'en' ? 'ar' : 'en';
    win.localStorage.setItem(langKey, lang);
    await refresh();
  });

  doc.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', async () => {
    lang = b.getAttribute('data-lang');
    win.localStorage.setItem(langKey, lang);
    await refresh();
  }));

  doc.getElementById('refresh').addEventListener('click', refresh);
  const showTab = (name) => {
    doc.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.getAttribute('data-tab') === name));
    for (const panel of ['ops', 'inbox', 'sales', 'settings']) {
      doc.getElementById(`panel-${panel}`).classList.toggle('hidden', panel !== name);
    }
  };
  doc.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => showTab(tab.getAttribute('data-tab'))));
  showTab(startTab);

  await refresh();
  win.setInterval(refresh, 60000);
  if ('serviceWorker' in win.navigator) win.navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') boot(document, window);
