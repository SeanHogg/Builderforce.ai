  // ---- voice: the story bar, the call window, the capture bar and the chat that answers from meetings ----
  const TILES = { dana: ['Dana Reyes', 'DR', '#4d9eff'], priya: ['Priya Shah', 'PS', '#34d399'], marcus: ['Marcus Bell', 'MB', '#fbbf24'], lena: ['Lena Ortiz', 'LO', '#f472b6'] };
  const vcite = (at, t) => `<button class="cite" data-sh="cite:${at}">${t}</button>`;
  const ANSWERS = [
    ['What does Northwind need before they sign?', `<div class="va"><p>An invoice export as a CSV, by 15 January. They do not need a direct connection. Priya said she would scope it this week.</p>${vcite(35, 'Marcus, 0:35')}${vcite(43, 'Priya, 0:43')}</div>`],
    ['What did I promise this week?', `<div class="va"><p>One thing: a revised quote for 80 seats at ten percent off, on a two-year term. Lena needs it by Friday.</p>${vcite(64, 'Lena, 1:04')}${vcite(80, 'You, 1:20')}</div>`],
    ['Who else has asked for an invoice export?', `<div class="va"><p>Three customers in the last two weeks. Northwind needs it to sign. Kestrel Labs asked for one each month. Harbor Goods copies invoices by hand.</p>${vcite(19, 'Northwind, today')}<button class="cite" data-sh="lib:kl">Kestrel Labs, 29 December</button><button class="cite" data-sh="lib:in">Harbor Goods, 22 December</button></div>`],
  ];
  LOGS.mtg = { title: 'Ask your meetings', log: [['bf', 'Ask about anything said in your meetings, sessions and recordings. Every answer shows where it was said.']] };
  const CAUGHT = [[43, 'CTO', 'Scope the invoice export as a CSV'], [64, 'CRO', 'Send the revised quote by Friday'], [73, 'Voice', 'Watch for Marcus’s security questions']];
  // two ways to carry the same room: straight between browsers while it is small, through BuilderForce when it grows
  const EXTRA = [['Ana Kovac', 'AK', '#a78bfa'], ['Sam Hill', 'SH', '#fb923c'], ...['RS', 'NB', 'EW', 'CM', 'OH'].map((i) => ['', i, '#8fa3bf'])];
  let stepNow = 'setup', callOpen = false, size = 4, noNotes = false; // five people, host included, is the most a free room holds
  const FREE_MAX = 5, NEXT = { 4: 5, 5: 6, 6: 24, 24: 4 }, freeRoom = () => st.account !== 'paid';
  // the invite panel of the room. A quick meeting opens on it, because nobody else is there yet
  const ROOM = { call: 'shop.builderforce.ai/meet/northwind', now: 'shop.builderforce.ai/meet/quick-7f3k' }, INV = { open: false, copied: false, error: '', sent: [], in: [], knock: '' };
  const roomUrl = () => ROOM[stepNow === 'now' ? 'now' : 'call'], who = (mail) => { const n = mail.split('@')[0].split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' '); return n || mail; };
  const roomFull = () => freeRoom() && INV.in.length + 1 >= FREE_MAX;
  function arrive(mail) { if (stepNow !== 'now' || !INV.sent.some((x) => x.mail === mail)) return; if (roomFull()) return; INV.sent.find((x) => x.mail === mail).here = true; INV.in.push(who(mail)); render(); }
  function invite(text) {
    const list = text.split(/[\s,;]+/).filter(Boolean), bad = list.find((m) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)); INV.error = !list.length ? 'Enter an email address.' : bad ? `${bad} is not an email address.` : ''; if (INV.error) return false;
    for (const mail of list) if (!INV.sent.some((x) => x.mail === mail)) { INV.sent.push({ mail, here: false }); setTimeout(() => arrive(mail), 3500); } return true;
  }
  function voiceAsk(q) { if (st.cur !== 'mtg') return false; add('you', q); const a = ANSWERS.find(([t]) => t === q); if (a) LOGS.mtg.log.push(['vx', a[1]]); else add('bf', 'This preview answers only the suggested questions.'); return true; }
  function voiceChat() { if (st.cur !== 'mtg') return ''; const left = ANSWERS.filter(([q]) => !LOGS.mtg.log.some(([k, t]) => k === 'you' && t === q)); return left.length ? `<div class="sugg">${left.map(([q]) => `<button class="ds-btn sm" data-say="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''; }
  // another app's call on this computer: Desktop notices it, asks once, and writes beside it
  const DTALK = [[2, 0, 'Hi Dana. We have five cafés now and want them on one account.'], [6, 1, 'Good to hear. When would you start?'], [9, 0, 'First of February, if the price works.'], [13, 1, 'I will send you a price for five sites tomorrow.'], [17, 0, 'Can staff see only their own café?'], [21, 1, 'I will check that and come back to you.']];
  const DN = { state: 'ring', t: 0, told: false, self: false }; let deskT = 0;
  function deskShell() {
    const open = stepNow === 'desk', on = DN.state === 'on' || DN.state === 'paused'; $('#desk').hidden = !open; if (!open) return;
    for (const [id, show] of [['#dRing', DN.state === 'ring'], ['#dOff', DN.state === 'no'], ['#dOn', on], ['#dWrite', DN.state === 'write']]) $(id).hidden = !show;
    $('#dT').textContent = DN.state === 'paused' ? 'Paused' : `${Math.floor(DN.t / 60)}:${String(DN.t % 60).padStart(2, '0')}`; $('#dPause').textContent = DN.state === 'paused' ? 'Resume' : 'Pause'; $('#dTell').textContent = DN.told ? 'Copied. Paste it in the chat' : 'Copy a note for the chat';
    const h = DTALK.filter(([at]) => at <= DN.t).map(([, me, t]) => `<p><b class="${me ? '' : 'th'}">${me ? 'You' : 'Them'}</b> ${t}</p>`).join('') || '<p class="sm">Listening.</p>', el = $('#dLines'); if (el._h !== h) { el._h = h; el.innerHTML = h; el.scrollTop = 9999; }
    $('#dWhere').textContent = live.voice?.local === false ? 'Sound is sent to Premium. It is not kept.' : 'The sound stays on this computer and is not kept.';
    $('#dCap').textContent = DN.state === 'ring' ? 'Desktop sees that a call app is using the microphone. It hears nothing until you press Take notes.' : DN.state === 'no' ? 'It will ask again at the next call.' : 'Press End in the call when you are ready. Notes stop by themselves.';
  }
  function deskTick() { clearInterval(deskT); deskT = setInterval(() => { if (stepNow !== 'desk') return clearInterval(deskT); if (DN.state === 'on') { DN.t++; deskShell(); } }, 1000); }
  function voiceShell() {
    deskShell();
    const v = live.voice, on = v?.phase === 'live', time = on ? `${Math.floor(v.t / 60)}:${String(v.t % 60).padStart(2, '0')}` : '';
    if (stepNow === 'call' && callOpen && v && v.phase !== 'live' && voiceShell.was === 'live') { callOpen = false; stepNow = 'minutes'; }
    if (v?.phase === 'done' && !voiceShell.told) { voiceShell.told = true; LOGS.sales ??= { title: 'Sales', log: [['bf', 'Review the weekly sales numbers and update the forecast.']] }; if (stepNow === 'minutes') st.cur = 'sales'; LOGS.sales.log.push(['bf', 'CRO · Northwind renewal just ended. You agreed to send a revised quote by Friday, so I am drafting it. I will not send it until you have read it.'], ['bf', 'CTO · I am scoping the invoice export with Priya.']); }
    if (v?.phase === 'live') voiceShell.told = false; voiceShell.was = v?.phase;
    if (!callOpen && v?.phase === 'writing') stepNow = 'minutes';
    $('#call').hidden = !callOpen; document.querySelectorAll('.story button').forEach((b) => { if (b.dataset.sh === 'step:' + (stepNow === 'now' ? 'call' : stepNow === 'deskdone' ? 'desk' : stepNow)) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $('#wbVoice').hidden = !on; $('#wbVoice').textContent = on ? `${v.paused ? 'Notes paused' : 'Taking notes'} ${time}, ${v.local ? 'on this computer' : 'with Premium'}` : '';
    if (!callOpen) return;
    const guest = stepNow === 'guest', put = (id, h) => { const el = $(id); if (el._h !== h) { el._h = h; el.innerHTML = h; } };
    const now = stepNow === 'now', full = !now && !guest && size > FREE_MAX && freeRoom(), hosted = size > FREE_MAX && !full; put('#cUrl', guest ? ROOM.call : roomUrl());
    $('#lobby').hidden = !guest; $('#cbody').hidden = $('#cap').hidden = $('#crowdB').hidden = guest;
    put('#cWho', guest ? 'Lena’s browser' : `${full ? FREE_MAX : size} people, ${hosted ? 'through BuilderForce' : 'straight between browsers'}`);
    put('#cNote', guest ? 'This is what a guest sees after opening the link.' : full ? 'The sixth person moves the room to BuilderForce’s relay. That costs money to run, so it comes with a paid plan.' : hosted ? 'From the sixth person, each browser sends its video once, so the room stays smooth. This comes with a paid plan.' : 'Up to five people, each browser sends straight to the others. That is private and free.');
    $('#full').hidden = !full; $('#side').hidden = INV.open || full; $('#inv').hidden = !INV.open || full; $('#cbody').dataset.inv = String(INV.open); $('#invB').setAttribute('aria-pressed', INV.open); put('#invU', roomUrl()); put('#invC', INV.copied ? 'Link copied' : 'Copy link'); put('#invX', esc(INV.error));
    put('#invL', (INV.knock ? `<div class="got"><span><strong>${INV.knock}</strong> wants to join</span><button class="go" data-sh="letin">Let in</button></div>` : '') + (now && !guest && roomFull() && INV.sent.some((x) => !x.here) ? '<div class="got"><span>Free rooms hold five people, including you.</span><button class="go" data-sh="upgrade">Upgrade to Pro</button></div>' : '') + INV.sent.map((x) => `<div class="got"><span>${esc(x.mail)}</span><small>${x.here ? 'Joined' : roomFull() ? 'Room is full' : 'Invited'}</small></div>`).join(''));
    for (const id of ['#capM', '#capP', '#capW', '#crowdB']) $(id).hidden = now || guest;
    if (now) {
      const n = INV.in.length; put('#cWho', n ? `${n + 1} people, ${n + 1 > FREE_MAX ? 'through BuilderForce' : 'straight between browsers'}` : 'Only you'); put('#cNote', n ? 'They opened the link and are in the meeting.' : 'Meet now opens your room at once. Share the link to bring people in.');
      $('#cap').dataset.on = String(n > 0); $('#capT').textContent = n ? 'Voice is taking notes' : 'Voice starts when someone joins'; put('#capL', n ? '' : 'You are the only one here.'); put('#caught', '<p class="sm">Nothing yet.</p>'); $('#tiles').dataset.crowd = 'false'; $('#tiles').dataset.mid = String(n > 3); $('#tiles').dataset.solo = String(!n);
      put('#tiles', ['Dana Reyes', ...INV.in].map((name, i) => `<div class="ctile" style="--c:${['#4d9eff', '#f472b6', '#fbbf24', '#34d399'][i % 4]}"><b>${esc(name.split(' ').map((w) => w[0]).join('').slice(0, 2))}</b><span>${esc(name)}</span></div>`).join('')); return;
    }
    $('#tiles').dataset.solo = 'false';
    if (guest) { put('#lobbyP', noNotes ? 'Dana was asked to turn notes off. You join when they are off.' : 'No account and nothing to install.'); return; }
    $('#crowdB').textContent = { 4: 'Add a fifth person', 5: 'Add a sixth person', 6: 'Show 24 people', 24: 'Back to 4 people' }[size]; $('#crowdB').hidden = full;
    $('#cap').dataset.on = String(on && !v.paused); $('#capT').textContent = on ? `${v.paused ? 'Notes paused' : 'Voice is taking notes'} ${time}` : 'Starting'; $('#capP').textContent = v?.paused ? 'Resume notes' : 'Pause notes';
    put('#capL', v?.text ? `<b style="--c:${TILES[v.who][2]}">${esc(v.name)}</b> ${esc(v.text)}` : 'Captions appear here');
    put('#caught', on ? CAUGHT.filter(([at]) => at <= v.t).map(([, by, t]) => `<div class="got"><b>${by}</b><span>${t}</span></div>`).join('') || '<p class="sm">Nothing yet.</p>' : '');
    const shown = full ? FREE_MAX : size; $('#tiles').dataset.crowd = String(shown > 6); $('#tiles').dataset.mid = String(shown === 5 || shown === 6);
    put('#tiles', Object.entries(TILES).map(([k, [n, i, c]]) => `<div class="ctile" style="--c:${c}" data-on="${on && !v.paused && v.who === k}"><b>${i}</b><span>${n}</span></div>`).join('') + EXTRA.slice(0, shown - 4).map(([n, i, c]) => `<div class="ctile" style="--c:${c}"><b>${i}</b>${n ? `<span>${n}</span>` : ''}</div>`).join('') + (shown > 11 ? `<div class="ctile" style="--c:#8fa3bf"><b>+${shown - 11}</b></div>` : ''));
  }
  const toVoice = (m) => { const msg = { do: 'voice', ...m }; if (frame.dataset.ready) send(msg); else voiceWait.push(msg); }, voiceWait = [];
  addEventListener('message', (e) => { if (e.source !== frame.contentWindow) return; if (e.data?.type === 'state' && voiceWait.length) { voiceWait.splice(0).forEach(send); if (stepNow === 'ask') { st.cur = 'mtg'; render(); } } if (e.data?.type === 'voicenow') { DO.step('now'); if (e.data.who) invite(e.data.who); render(); } if (e.data?.type === 'voiceshare') { DO.step('call'); INV.open = true; render(); } if (e.data?.type === 'voiceask') { DO.step('ask'); render(); } });
  Object.assign(DO, {
    dtake() { DN.state = 'on'; DN.t = 0; DN.self = $('#dSelf').checked; deskTick(); }, dno() { DN.state = 'no'; }, dpause() { DN.state = DN.state === 'on' ? 'paused' : 'on'; }, dtell() { DN.told = true; navigator.clipboard?.writeText('I am taking notes of this call with BuilderForce Voice. Tell me if you would rather I did not.').catch(() => {}); },
    dend() { const took = DN.state === 'on' || DN.state === 'paused'; if (!took) return DO.step('invite'); DN.state = 'write'; setTimeout(() => { if (stepNow !== 'desk' || DN.state !== 'write') return; stepNow = 'deskdone'; toVoice({ step: 'deskdone', notes: $('#dText').value, self: DN.self }); render(); }, 1500); },
    step(s) { stepNow = s; if (s === 'desk') Object.assign(DN, { state: 'ring', t: 0, told: false }); callOpen = ['call', 'guest', 'now'].includes(s); Object.assign(INV, { open: s === 'now', copied: false, error: '', sent: [], in: [], knock: '' }); noNotes = false; size = 4; Object.assign(st, { world: true, tab: 'world', pane: 'world', side: null }); if (s === 'ask') { st.cur = 'mtg'; st.chat = true; st.pane = 'chat'; if (live.voice?.phase !== 'done') toVoice({ step: 'minutes' }); } else toVoice({ step: s }); if (matchMedia('(max-width: 1300px)').matches && s !== 'ask') st.chat = false; },
    av(k) { const b = document.querySelector(`[data-sh="av:${k}"]`), off = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', off); },
    invite() { INV.open = !INV.open; }, letin() { if (!roomFull()) { INV.in.push(INV.knock); INV.knock = ''; } else INV.error = 'Your free room is full. Pro rooms hold more than five.'; }, endmeet() { if (stepNow === 'now') DO.step('invite'); else toVoice({ step: 'stop' }); },
    copy() { navigator.clipboard?.writeText('https://' + roomUrl()).catch(() => {}); INV.copied = true; if (stepNow === 'now' && !INV.in.includes('Lena Ortiz')) setTimeout(() => { if (stepNow === 'now' && !INV.in.includes('Lena Ortiz')) { INV.knock = 'Lena Ortiz'; INV.open = true; render(); } }, 3000); },
    crowd(n) { size = n === 'next' ? NEXT[size] : +n; }, upgrade() { DO.account('paid'); }, nonotes() { noNotes = true; },
    vx(s) { toVoice({ step: s }); }, cite(at) { st.pane = 'world'; toVoice({ step: 'cite', at: +at }); }, lib(id) { st.pane = 'world'; toVoice({ step: 'lib', at: id }); },
  });
  for (const k of ['host', 'account']) { const was = DO[k]; DO[k] = (v) => { was(v); if (!frame.dataset.ready) DO.step(stepNow); }; } // a reloaded World opens on the same step
  $('#invF').addEventListener('submit', (e) => { e.preventDefault(); if (invite($('#invE').value)) $('#invE').value = ''; render(); });
  $('#joinF').addEventListener('submit', (e) => { e.preventDefault(); DO.step('call'); render(); });
  const from = location.hash.slice(1); if (/^step-\w+$/.test(from)) { history.replaceState(null, '', location.pathname); DO.step(from.slice(5)); } else if (!from) DO.step('setup');
