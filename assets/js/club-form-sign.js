// Proposer or seconder signing a new member's Collegians Club application from a private WhatsApp link
// (Werner, 12 Dec 2026). The proposer signs first, then the seconder; the portal checks the link, shows the
// form as signed so far (PDF) and files the finished form once the last signature is in.
(() => {
  const box = document.getElementById('club-sign-box');
  const form = document.getElementById('club-sign-form');
  if (!box || !form) return;
  const api = box.dataset.api;
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref') || '', position = params.get('p') || '', token = params.get('t') || '';
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[ch]));
  const failed = text => { box.innerHTML = '<h2>We could not open this form.</h2><p>' + esc(text) + ' Ask the club for a new link.</p>'; form.hidden = true; };
  const finished = (name, next) => { box.innerHTML = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span><h2>Thank you. Your signature is on ' + esc(name) + '\'s application.</h2><p>'
    + (next === 'seconder' ? 'The seconder signs next. The club sends them the link.' : 'The application is now fully signed and goes to the Collegians Club.') + '</p>'; form.hidden = true; };

  // Signature pad: pen strokes as points between 0 and 1 across the box (y down), as on the member's form.
  const canvas = document.getElementById('club-sign-pad');
  const ink = canvas.getContext('2d');
  let strokes = [], drawing = null;
  const at = event => { const r = canvas.getBoundingClientRect(); return [Math.min(Math.max((event.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((event.clientY - r.top) / r.height, 0), 1)]; };
  const paint = () => {
    ink.clearRect(0, 0, canvas.width, canvas.height);
    ink.strokeStyle = '#0d1a59'; ink.lineWidth = 2.5; ink.lineCap = ink.lineJoin = 'round';
    for (const s of strokes) { ink.beginPath(); s.forEach(([x, y], i) => ink[i ? 'lineTo' : 'moveTo'](x * canvas.width, y * canvas.height)); if (s.length === 1) ink.lineTo(s[0][0] * canvas.width + 1, s[0][1] * canvas.height); ink.stroke(); }
  };
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = [at(e)]; strokes.push(drawing); paint(); });
  canvas.addEventListener('pointermove', e => { if (!drawing) return; const [x, y] = at(e), [lx, ly] = drawing[drawing.length - 1]; if (Math.abs(x - lx) + Math.abs(y - ly) > 0.004) { drawing.push([x, y]); paint(); } });
  canvas.addEventListener('pointerup', () => { drawing = null; });
  canvas.addEventListener('pointercancel', () => { drawing = null; });
  document.getElementById('club-sign-clear').addEventListener('click', () => { strokes = []; paint(); });

  if (!/^CH\d{2}-\d{4}$/.test(ref) || !/^\d{1,2}$/.test(position) || !token) { failed('This link is incomplete.'); return; }
  const url = api + '/public/club-form/' + encodeURIComponent(ref) + '/' + position;
  let name = '', role = 'proposer';

  fetch(url + '/sign?t=' + encodeURIComponent(token), {cache: 'no-store'}).then(async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { failed(response.status === 404 ? 'The link is not valid any more (it may already have been used).' : (data.message || 'Please try again later.')); return; }
    name = data.name; role = data.role;
    const title = data.kind === 'junior' && role === 'proposer' ? 'sub-section chairman' : role;
    if (data.waiting_for !== role) {
      box.innerHTML = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span><h2>' + esc(name) + '\'s application is not waiting for the ' + esc(title) + '.</h2><p>'
        + (role === 'seconder' && data.waiting_for === 'proposer' ? 'The proposer signs first. Please try again once they have.' : 'It may already be signed.') + '</p>';
      return;
    }
    document.getElementById('club-sign-pdf').href = url + '/pdf?t=' + encodeURIComponent(token);
    document.getElementById('club-sign-role').textContent = title;
    form.elements.name.value = data.default_name || '';
    box.innerHTML = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span><h2>Sign ' + esc(name) + '\'s Collegians Club application as ' + esc(title) + '</h2>'
      + (role === 'seconder' && data.proposer_name ? '<p>Proposed by ' + esc(data.proposer_name) + '.</p>' : '<p>Please open the application, check it, then sign below.</p>');
    form.hidden = false;
  }).catch(() => failed('The club system could not be reached.'));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = document.getElementById('club-sign-error');
    error.hidden = true;
    const points = strokes.reduce((n, s) => n + s.length, 0);
    const problem = !form.elements.name.value.trim() ? 'Please give your full name.'
      : points < 8 ? 'Please sign in the box.'
      : !form.elements.confirm.checked ? 'Please tick that you have checked the application.' : '';
    if (problem) { error.textContent = problem; error.hidden = false; return; }
    const body = {t: token, confirm: true, name: form.elements.name.value.trim(), joined: form.elements.joined.value.trim() || undefined,
      signature: {strokes: strokes.map(s => s.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000])), aspect: canvas.width / canvas.height}};
    const button = form.querySelector('[type=submit]');
    button.disabled = true; button.textContent = 'Signing…';
    try {
      const response = await fetch(url + '/sign', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'The signature could not be sent. Please try again.');
      finished(name, data.next_signer);
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (e) { error.textContent = e.message; error.hidden = false; button.disabled = false; button.textContent = 'Sign the application'; }
  });
})();
