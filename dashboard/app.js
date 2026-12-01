// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, filterable and sortable, a per-protocol detail view with the model's own figures
// and the protocol's farm plan, and the live-token set the model learned its multiples from.
// No network: every byte it shows is in data.js, and every farm plan shown is the string board.json
// carries for that row.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlist: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0') + 'x'; }

  // The model in one function: the page recomputes a row's implied value from the printed figures
  // (TVL, the family multiple, the growth and maturity multipliers) and the detail view checks it
  // against the value board.json carries, so page and board are visibly the same arithmetic.
  function impliedOf(row) {
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * row.growth_multiplier * row.maturity_multiplier));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var h = window.location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'row' && parts[1]) {
      var slug = decodeURIComponent(parts[1]);
      if (DATA.rows.some(function (r) { return r.slug === slug; })) { state.selected = slug; return; }
    }
    state.selected = null;
    var params = new URLSearchParams(parts[0] || '');
    if (params.has('q')) state.q = params.get('q');
    if (params.has('cat')) state.category = params.get('cat');
    if (params.has('chain')) state.chain = params.get('chain');
    if (params.has('w')) state.watchlist = params.get('w') === '1';
    if (params.has('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    if (state.selected) { window.location.hash = '/row/' + encodeURIComponent(state.selected); return; }
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchlist) params.set('w', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    var s = params.toString();
    history.replaceState(null, '', s ? '#/' + s : '#/');
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function sortedRows(list) {
    var key = state.sort, dir = state.dir;
    var val = function (r) {
      if (key === 'rank') return r.rank;
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'change') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? -1 : r.age_days;
      return r.implied_value_usd;
    };
    return list.slice().sort(function (a, b) {
      var d = val(a) - val(b);
      if (d !== 0) return d * dir;
      return a.rank - b.rank;
    });
  }

  function masthead() {
    return el('header', { 'class': 'masthead' },
      el('p', { 'class': 'eyebrow', text: 'Token launch radar · model ' + DATA.model_version }),
      el('h1', { text: 'Pre-token protocols, ranked by what their token would be worth' }),
      el('p', { 'class': 'lede' },
        document.createTextNode('Every protocol in the sealed snapshot that records no token was scored by one model: its TVL priced at the multiple the market already pays for live tokens in its category, adjusted for seven-day growth and for how long it has run without a token. Wrapped, staked and bridged products of tokens that already trade never rank. '),
        el('strong', { text: DATA.board_size + ' protocols ranked, all ' + DATA.watchlist_size + ' watchlist protocols covered.' })),
      el('dl', { 'class': 'stats' },
        el('div', null, el('dt', { text: 'Ranked pre-token' }), el('dd', { text: String(DATA.board_size) })),
        el('div', null, el('dt', { text: 'Watchlist covered' }), el('dd', null, document.createTextNode(DATA.watchlist_size + ' '), el('small', { text: 'of ' + DATA.watchlist_size }))),
        el('div', null, el('dt', { text: 'Found below the floor' }), el('dd', { text: String(DATA.early_size) })),
        el('div', null, el('dt', { text: 'Live tokens set aside' }), el('dd', { text: String(DATA.live_size) })),
        el('div', null, el('dt', { text: 'Snapshot date' }), el('dd', { text: DATA.as_of }))));
  }

  function modelPanel() {
    var used = {};
    DATA.rows.forEach(function (r) { used[r.family] = true; });
    var fams = DATA.families.filter(function (f) { return used[f.family] || f.family === 'market'; });
    var body = fams.map(function (f) {
      return el('tr', null,
        el('td', { text: f.family === 'market' ? 'Whole market (fallback)' : f.family }),
        el('td', { text: String(f.comps) }),
        el('td', { text: f.median.toFixed(3) + 'x' }),
        el('td', { text: f.multiple.toFixed(3) + 'x' }));
    });
    return el('section', { 'class': 'model', 'aria-label': 'The value model' },
      el('h2', { text: 'How a row is priced' }),
      el('p', null,
        document.createTextNode('Implied value = TVL x '),
        el('code', { text: 'category multiple' }),
        document.createTextNode(' x growth x maturity. The category multiple is the median market-cap-to-TVL ratio of the live tokens in the same family, shrunk toward the whole-market median when a family has few live tokens to learn from (trust = n / (n + ' + DATA.model.comp_shrink + ')), and held inside ' + DATA.model.multiple_floor + 'x to ' + DATA.model.multiple_cap + 'x. Growth adds half the seven-day TVL change, clamped between ' + DATA.model.growth_floor + '% and +' + DATA.model.growth_cap + '%. Maturity runs from ' + DATA.model.maturity_floor + ' to ' + (DATA.model.maturity_floor + DATA.model.maturity_range) + ' over three years tracked without a token. No name is special-cased; open any row and the page recomputes its value from these figures.')),
      el('table', { 'class': 'families' },
        el('thead', null, el('tr', null,
          el('th', { text: 'Family' }), el('th', { text: 'Live tokens' }), el('th', { text: 'Median mcap/TVL' }), el('th', { text: 'Multiple used' }))),
        el('tbody', null, body)));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []))).sort();
    var search = el('input', { type: 'search', placeholder: 'Search protocols...', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { 'aria-label': 'Category' },
      [el('option', { value: 'all', text: 'All categories', selected: state.category === 'all' ? 'selected' : null })].concat(
        categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })));
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var chain = el('select', { 'aria-label': 'Chain' },
      [el('option', { value: 'all', text: 'All chains', selected: state.chain === 'all' ? 'selected' : null })].concat(
        chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })));
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl' });
    if (state.watchlist) wl.setAttribute('checked', 'checked');
    wl.addEventListener('change', function () { state.watchlist = wl.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live tokens', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var count = state.tab === 'live' ? DATA.live.length + ' live tokens' : filteredRows().length + ' of ' + DATA.rows.length + ' protocols';
    return el('div', { 'class': 'controls' },
      el('div', { 'class': 'tabs' }, pre, live), search, cat, chain,
      el('label', { 'class': 'toggle', 'for': 'wl' }, wl, document.createTextNode('Watchlist only')),
      el('span', { 'class': 'count', text: count }));
  }

  function sortHeader(key, label, cls) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ↓' : ' ↑') : '';
    return el('th', { 'class': cls || '' },
      el('button', { type: 'button', text: label + arrow, onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'rank' ? 1 : -1; }
        render();
      } }));
  }

  function chainText(chains) {
    if (!chains.length) return 'n/a';
    return chains.length <= 2 ? chains.join(', ') : chains.slice(0, 2).join(', ') + ' +' + (chains.length - 2);
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (!list.length) {
      return el('div', { 'class': 'board-wrap' },
        el('div', { 'class': 'empty' },
          el('p', { text: 'No protocol matches those filters.' }),
          el('button', { 'class': 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlist = false; writeHash(); render(); } })));
    }
    var body = list.map(function (r) {
      var nameCell = el('td', { 'class': 'name l' },
        document.createTextNode(r.name),
        r.watchlist ? el('span', { 'class': 'badge', text: 'Watchlist' }) : null,
        el('span', { 'class': 'sub', text: r.slug }));
      return el('tr', { tabindex: '0', 'data-slug': r.slug, onclick: function () { state.selected = r.slug; writeHash(); render(); } },
        el('td', { 'class': 'rank', text: String(r.rank) }),
        nameCell,
        el('td', { 'class': 'l', text: r.category || 'Other' }),
        el('td', { 'class': 'l chains', text: chainText(r.chains) }),
        el('td', { text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { text: fmtAge(r.age_days) }),
        el('td', { 'class': 'implied', text: fmtUsd(r.implied_value_usd) }));
    });
    return el('div', { 'class': 'board-wrap' },
      el('table', { 'class': 'board' },
        el('thead', null, el('tr', null,
          sortHeader('rank', '#'),
          sortHeader('implied', 'Protocol', 'l'),
          el('th', { 'class': 'l', text: 'Category' }),
          el('th', { 'class': 'l', text: 'Chains' }),
          sortHeader('tvl', 'TVL'),
          sortHeader('change', '7d change'),
          sortHeader('age', 'Age'),
          sortHeader('implied', 'Implied value'))),
        el('tbody', null, body)));
  }

  function liveTable() {
    var body = DATA.live.map(function (r, i) {
      return el('tr', null,
        el('td', { 'class': 'rank', text: String(i + 1) }),
        el('td', { 'class': 'name l' }, document.createTextNode(r.name), el('span', { 'class': 'sub', text: r.slug })),
        el('td', { 'class': 'l', text: r.category || 'Other' }),
        el('td', { 'class': 'l chains', text: chainText(r.chains) }),
        el('td', { text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { 'class': 'implied', text: fmtUsd(r.mcap_usd) }));
    });
    return el('div', null,
      el('p', { 'class': 'lede', text: 'These protocols already have a token, so the board shows the market\u2019s own market cap instead of a model value. They are the comparables the pre-token multiples are learned from, and they are never mixed into the ranked board.' }),
      el('div', { 'class': 'board-wrap' },
        el('table', { 'class': 'board' },
          el('thead', null, el('tr', null,
            el('th', { text: '#' }), el('th', { 'class': 'l', text: 'Protocol' }), el('th', { 'class': 'l', text: 'Category' }),
            el('th', { 'class': 'l', text: 'Chains' }), el('th', { text: 'TVL' }), el('th', { text: '7d change' }), el('th', { text: 'Market cap' }))),
          el('tbody', null, body))));
  }

  function detailView(row) {
    var recomputed = impliedOf(row);
    var matches = recomputed === row.implied_value_usd;
    var kv = function (pairs) {
      return el('dl', { 'class': 'kv' }, pairs.map(function (p) {
        return [el('dt', { text: p[0] }), el('dd', { text: p[1] })];
      }).reduce(function (a, b) { return a.concat(b); }, []));
    };
    return el('div', null,
      el('a', { 'class': 'back', href: '#/', text: '← Back to the board', onclick: function (e) { e.preventDefault(); state.selected = null; writeHash(); render(); } }),
      el('div', { 'class': 'detail-head' },
        el('div', null,
          el('p', { 'class': 'rankline', text: 'Rank #' + row.rank + ' of ' + DATA.board_size + ' · ' + row.slug }),
          el('h1', null, document.createTextNode(row.name), row.watchlist ? el('span', { 'class': 'badge', text: 'Watchlist' }) : null)),
        el('div', null,
          el('p', { 'class': 'rankline', text: 'Implied value' }),
          el('p', { 'class': 'formula' }, el('span', { 'class': 'result', text: fmtUsd(row.implied_value_usd) })))),
      el('div', { 'class': 'panels' },
        el('section', { 'class': 'panel' },
          el('h2', { text: 'Snapshot record' }),
          kv([
            ['Category', row.category || 'Other'],
            ['Chains', row.chains.length ? row.chains.join(', ') : 'n/a'],
            ['TVL', fmtUsd(row.tvl_usd)],
            ['7d TVL change', fmtPct(row.change_7d)],
            ['Tracked since', row.listed_at || 'unknown'],
            ['Age without a token', fmtAge(row.age_days)],
            ['Token', 'none recorded'],
          ])),
        el('section', { 'class': 'panel' },
          el('h2', { text: 'How the model prices it' }),
          el('p', { 'class': 'formula' },
            document.createTextNode(fmtUsd(row.tvl_usd) + ' TVL'), el('br', null),
            document.createTextNode('x ' + row.category_multiple.toFixed(3) + ' — the ' + row.family + ' family multiple (median of ' + row.comp_count + ' live tokens, shrunk toward the market)'), el('br', null),
            document.createTextNode('x ' + row.growth_multiplier.toFixed(3) + ' — growth (' + fmtPct(row.change_7d) + ' over seven days)'), el('br', null),
            document.createTextNode('x ' + row.maturity_multiplier.toFixed(3) + ' — maturity (' + fmtAge(row.age_days) + ' tracked, no token)'), el('br', null),
            el('strong', { text: '= ' }), el('span', { 'class': 'result', text: fmtUsd(row.implied_value_usd) })),
          el('p', { 'class': 'check', text: matches ? '✓ This page recomputed the value from those figures and it matches board.json to the dollar.' : 'Recomputed on this page: ' + fmtUsd(recomputed) }))),
      el('section', { 'class': 'panel' },
        el('h2', { text: 'Farm plan — what to do before any token exists' }),
        el('ol', { 'class': 'farm' }, row.farm_steps.map(function (s) { return el('li', { text: s }); }))));
  }

  function footer() {
    return el('footer', null,
      document.createTextNode('Snapshot: ' + DATA.source + ' · as of ' + DATA.as_of + '. Implied values are this entry\u2019s own model claims about what a future token would be worth if each protocol\u2019s record stayed as it is; they are not predictions that a token will be issued. A protocol shown here records no token on DefiLlama, which is not proof it has none.'));
  }

  function render() {
    app.setAttribute('aria-busy', 'true');
    app.textContent = '';
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) { app.appendChild(detailView(row)); app.appendChild(footer()); app.setAttribute('aria-busy', 'false'); window.scrollTo(0, 0); return; }
      state.selected = null;
    }
    app.appendChild(masthead());
    app.appendChild(controls());
    app.appendChild(state.tab === 'live' ? liveTable() : boardTable());
    if (state.tab !== 'live') app.appendChild(modelPanel());
    app.appendChild(footer());
    app.setAttribute('aria-busy', 'false');
  }

  window.addEventListener('hashchange', function () { readHash(); render(); });
  readHash();
  render();
})();
