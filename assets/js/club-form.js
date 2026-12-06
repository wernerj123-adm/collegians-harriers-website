// Collegians Club application form for new members, after they have paid. The portal checks the private
// link (reference, member number and token), stores the answers and the on-screen signature, and fills
// the Collegians Club's own PDF form, which the proposer and seconder then sign at the club.
(() => {
  const box = document.getElementById('club-form-box');
  const form = document.getElementById('club-form');
  if (!box || !form) return;
  const api = box.dataset.api;
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref') || '', position = params.get('p') || '', token = params.get('t') || '';
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[ch]));
  const failed = text => { box.innerHTML = '<h2>We could not open this form.</h2><p>' + esc(text) + ' Email collegians.harriers@outlook.com with your reference and we will send a new link.</p>'; form.hidden = true; };
  const done = name => { box.innerHTML = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span><h2>Thank you. The club form' + (name ? ' for ' + esc(name) : '') + ' is signed.</h2><p>The proposer and seconder sign it at the club, and it goes to the Collegians Club with your membership. You do not need to do anything else.</p>'; form.hidden = true; };

  // Signature pad: pen strokes as points between 0 and 1 across the box (y down).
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
  let kind = 'senior', name = '';

  fetch(url + '?t=' + encodeURIComponent(token), {cache: 'no-store'}).then(async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { failed(response.status === 404 ? 'The link is not valid, or the membership is not paid yet.' : (data.message || 'Please try again later.')); return; }
    kind = data.kind; name = data.name;
    if (data.done) { done(name); return; }
    for (const el of form.querySelectorAll('[data-senior]')) el.hidden = kind === 'junior';
    for (const el of form.querySelectorAll('[data-junior]')) el.hidden = kind !== 'junior';
    form.elements.signed_name.required = kind === 'junior';
    const p = data.prefill;
    const known = [['Name', p.first_name + ' ' + p.last_name], ['ID number or date of birth', p.id_or_dob], ['Email', p.email], ['Cell', p.cell]];
    if (kind === 'junior' && p.guardian_name) known.push(['Parent or guardian', p.guardian_name]);
    document.getElementById('club-form-known').innerHTML = known.filter(([, v]) => v).map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
    for (const key of ['occupation', 'telephone', 'residential_address', 'business_address', 'previous_club_1', 'resign_date_1', 'previous_club_2', 'resign_date_2', 'guardian_cell']) {
      if (p[key] && form.elements[key]) form.elements[key].value = p[key];
    }
    if (kind === 'junior') { form.elements.signed_name.value = p.guardian_name || ''; form.elements.guardian_cell.value = p.guardian_cell || p.cell || ''; }
    const chosen = new Set(p.sub_sections || ['harriers']);
    document.getElementById('club-form-subs').innerHTML = data.sub_sections.map(s => '<label><input type="checkbox" name="sub" value="' + esc(s.code) + '"'
      + (s.code === 'harriers' ? ' checked disabled' : chosen.has(s.code) ? ' checked' : '') + '> ' + esc(s.label) + '</label>').join('');
    box.innerHTML = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span><h2>' + (kind === 'junior' ? 'Junior membership application for ' : 'Membership application for ') + esc(name) + '</h2>'
      + '<p>Collegians Harriers is a section of the Collegians Club in Pietermaritzburg, so every new member also applies to the Club. This takes two minutes.</p>';
    form.hidden = false;
  }).catch(() => failed('The club system could not be reached.'));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = document.getElementById('club-form-error');
    error.hidden = true;
    const points = strokes.reduce((n, s) => n + s.length, 0);
    const problem = !form.elements.residential_address.value.trim() ? 'Please give your residential address.'
      : kind === 'junior' && !form.elements.signed_name.value.trim() ? 'Please give the parent or guardian\'s full name.'
      : !form.elements.rules.checked ? 'Please tick that you agree to abide by the Constitution and Rules of the Club.'
      : points < 8 ? 'Please sign in the box.' : '';
    if (problem) { error.textContent = problem; error.hidden = false; return; }
    const value = key => (form.elements[key] && !form.elements[key].closest('[hidden]') ? form.elements[key].value.trim() : '') || undefined;
    const body = {t: token, rules: true, residential_address: value('residential_address'), occupation: value('occupation'), telephone: value('telephone'),
      business_address: value('business_address'), previous_club_1: value('previous_club_1'), resign_date_1: value('resign_date_1'),
      previous_club_2: value('previous_club_2'), resign_date_2: value('resign_date_2'), signed_name: value('signed_name'), guardian_cell: value('guardian_cell'),
      sub_sections: [...form.querySelectorAll('input[name=sub]:checked')].map(input => input.value),
      signature: {strokes: strokes.map(s => s.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000])), aspect: canvas.width / canvas.height}};
    const button = form.querySelector('[type=submit]');
    button.disabled = true; button.textContent = 'Sending…';
    try {
      const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const data = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 409) throw new Error(data.message || 'The form could not be sent. Please try again.');
      done(name);
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (e) { error.textContent = e.message; error.hidden = false; button.disabled = false; button.textContent = 'Sign and send the form'; }
  });
})();
