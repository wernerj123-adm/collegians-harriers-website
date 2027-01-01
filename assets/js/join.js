// 2027 membership signup: talks to the club portal, which works out the fees, keeps the signup
// and starts the Yoco card checkout. Nothing here decides an amount; it only shows what the portal says.
(() => {
  const form = document.getElementById('join-form');
  if (!form) return;
  const API = form.dataset.api;
  const YEAR = Number(form.dataset.year);
  const people = document.getElementById('people');
  const template = document.getElementById('person-template');
  const quoteBox = document.getElementById('quote');
  const errorBox = document.getElementById('join-error');
  const MAX = 8;
  let options = null, quoteTimer = null, quoteVersion = 0, sending = false;

  const esc = value => String(value ?? '').replace(/[&<>'"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[ch]));
  const rand = cents => (cents < 0 ? '−R' : 'R') + (Math.abs(cents) / 100).toLocaleString('en-ZA', {minimumFractionDigits: cents % 100 ? 2 : 0});
  const show = (id, visible) => { document.getElementById(id).hidden = !visible; };

  async function api(path, body) {
    const response = await fetch(API + path, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {});
    let data = {};
    try { data = await response.json(); } catch (e) { /* not JSON */ }
    if (!response.ok) throw new Error(data.message || data.error || 'Something went wrong. Please try again.');
    return data;
  }

  function age(dob) {
    if (!dob) return null;
    const born = new Date(dob + 'T00:00:00'), today = new Date();
    let years = today.getFullYear() - born.getFullYear();
    if (today < new Date(today.getFullYear(), born.getMonth(), born.getDate())) years -= 1;
    return years;
  }

  // Age on 31 December of the membership year decides the category (the portal checks the same rule).
  function ageAtYearEnd(dob) {
    if (!dob) return null;
    const born = new Date(dob + 'T00:00:00');
    return YEAR - born.getFullYear();
  }

  // A 13-digit SA ID number starts with the date of birth (YYMMDD): fill the birth date when it is empty.
  function dobFromId(block) {
    const id = block.querySelector('[data-f=id_number]').value.replace(/\s/g, '');
    const field = block.querySelector('[data-f=date_of_birth]');
    if (field.value || !/^\d{13}$/.test(id)) return;
    const yy = Number(id.slice(0, 2)), mm = id.slice(2, 4), dd = id.slice(4, 6);
    const year = (yy > new Date().getFullYear() % 100 ? 1900 : 2000) + yy;
    const iso = year + '-' + mm + '-' + dd;
    if (!Number.isNaN(new Date(iso + 'T00:00:00').getTime())) field.value = iso;
  }

  function checkCategory(block) {
    const select = block.querySelector('[data-f=category]');
    const note = block.querySelector('[data-category-note]');
    const category = options.categories.find(c => c.name === select.value);
    const years = ageAtYearEnd(block.querySelector('[data-f=date_of_birth]').value);
    let message = '';
    if (category && years !== null && category.min_age != null && (years < category.min_age || years > category.max_age)) {
      const fits = options.categories.filter(c => c.min_age != null && c.name !== 'Student' && years >= c.min_age && years <= c.max_age).map(c => c.name);
      message = category.name + ' is not available: this member will be ' + years + ' on 31 December ' + YEAR + '.'
        + (fits.length ? ' Choose ' + fits.join(' or ') + '.' : '');
    }
    select.setCustomValidity(message);
    note.textContent = message;
    note.hidden = !message;
    return !message;
  }

  function refresh(block) {
    dobFromId(block);
    checkCategory(block);
    const kind = (block.querySelector('[data-f=member_kind]:checked') || {}).value;
    const years = age(block.querySelector('[data-f=date_of_birth]').value);
    block.querySelector('[data-show=renewing]').hidden = kind !== 'renewing';
    block.querySelector('[data-show=joining]').hidden = !(kind === 'new' || kind === 'returning');
    block.querySelector('[data-show=minor]').hidden = !(years !== null && years < 18);
    const minor = years !== null && years < 18;
    const section = block.querySelector('[data-f=other_section]').checked;
    block.querySelector('[data-show=section]').hidden = !section;
    block.querySelector('[data-f=other_section_name]').required = section;
    updateRoutes();
    block.querySelector('[data-show=adult]').hidden = minor;
    for (const key of ['emergency_name', 'emergency_phone', 'email', 'phone']) block.querySelector('[data-f=' + key + ']').required = !minor;
    for (const key of ['guardian_name', 'guardian_phone', 'guardian_email']) block.querySelector('[data-f=' + key + ']').required = minor;
    block.querySelectorAll('[data-own-contact]').forEach(star => { star.textContent = minor ? '(if they have one)' : '*'; });
    const chosen = options.categories.find(c => c.name === block.querySelector('[data-f=category]').value);
    const tags = chosen ? chosen.tags_cents : null;
    block.querySelector('[data-show=tags]').hidden = !tags;
    block.querySelector('[data-tags-price]').textContent = tags ? '(R' + (tags / 100).toFixed(tags % 100 ? 2 : 0) + ')' : '';
    const kit = block.querySelector('[data-f=kit_choice]').value;
    block.querySelector('[data-f=kit_size]').disabled = !kit;
  }

  // A subsection claim waits for the committee, so it cannot be paid online straight away.
  function updateRoutes() {
    const claim = [...people.querySelectorAll('[data-f=other_section]')].some(box => box.checked);
    const card = document.querySelector('#route-card-wrap input');
    if (!options || !options.card_payments) return;
    card.disabled = claim;
    document.getElementById('route-card-wrap').classList.toggle('join-off', claim);
    if (claim && card.checked) card.checked = false;
  }

  function addPerson() {
    if (people.children.length >= MAX) return;
    const block = template.content.firstElementChild.cloneNode(true);
    const n = people.children.length + 1;
    block.querySelectorAll('[data-f=member_kind]').forEach(input => { input.name = 'member_kind_' + Date.now() + '_' + n; });
    block.querySelector('[data-f=category]').innerHTML = '<option value="">Choose</option>' + options.categories.map(c =>
      '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>').join('');
    block.querySelector('[data-f=kit_size]').innerHTML = '<option value="">Size</option>' + options.kit_sizes.map(s => '<option>' + esc(s) + '</option>').join('');
    if (n > 1) {
      const first = people.firstElementChild;
      for (const key of ['last_name', 'emergency_name', 'emergency_phone', 'guardian_name', 'guardian_phone', 'guardian_email']) block.querySelector('[data-f=' + key + ']').value = first.querySelector('[data-f=' + key + ']').value;
    }
    people.appendChild(block);
    renumber(); refresh(block);
  }

  function renumber() {
    [...people.children].forEach((block, i) => {
      block.querySelector('[data-n]').textContent = i + 1;
      block.querySelector('[data-remove]').hidden = people.children.length === 1;
    });
    document.getElementById('add-person').hidden = people.children.length >= MAX;
  }

  function readPerson(block) {
    const value = key => block.querySelector('[data-f=' + key + ']');
    const person = {member_kind: (block.querySelector('[data-f=member_kind]:checked') || {}).value || ''};
    for (const key of ['first_name', 'last_name', 'date_of_birth', 'gender', 'id_number', 'category', 'email', 'phone', 'emergency_name',
      'emergency_phone', 'previous_asa_number', 'previous_club', 'kit_choice', 'kit_size', 'guardian_name', 'guardian_phone', 'guardian_email', 'other_section_name']) {
      const field = value(key);
      if (field.closest('[hidden]')) continue;
      if (field.value.trim()) person[key] = field.value.trim();
    }
    person.other_section = value('other_section').checked;
    person.needs_licence = value('needs_licence').checked;
    person.card_lost = !value('card_lost').closest('[hidden]') && value('card_lost').checked;
    person.age_tags = !value('age_tags').closest('[hidden]') && value('age_tags').checked;
    if (block.dataset.renewal) person.renewal_token = block.dataset.renewal;
    return person;
  }

  const kitLines = document.getElementById('kit-lines');

  function kitItem(id) { return (options.extra_kit || []).find(item => item.id === id); }

  function addKitLine() {
    if (kitLines.children.length >= 20) return;
    const line = document.createElement('div');
    line.className = 'join-kit-line';
    line.innerHTML = '<label>Item<select data-k="item"><option value="">Choose</option>' + options.extra_kit.map(item =>
      '<option value="' + esc(item.id) + '"' + (item.in_stock === false ? ' disabled' : '') + '>' + esc(item.name) + ' ('
      + (item.in_stock === false ? 'out of stock' : rand(item.price_cents)) + ')</option>').join('') + '</select></label>'
      + '<label data-k-wrap hidden>Size or type<select data-k="option"></select></label>'
      + '<label>Quantity<input data-k="quantity" type="number" min="1" max="10" value="1"></label>'
      + '<button type="button" class="join-remove" data-kit-remove>Remove</button>';
    kitLines.appendChild(line);
  }

  function refreshKitLine(line) {
    const item = kitItem(line.querySelector('[data-k=item]').value);
    const wrap = line.querySelector('[data-k-wrap]'), select = line.querySelector('[data-k=option]');
    const choices = item ? item.options : [];
    if (select.dataset.for !== (item ? item.id : '')) {
      select.innerHTML = '<option value="">Choose</option>' + choices.map(o => '<option>' + esc(o) + '</option>').join('');
      select.dataset.for = item ? item.id : '';
    }
    wrap.hidden = !choices.length;
  }

  function readExtras() {
    return [...kitLines.children].map(line => {
      const item = kitItem(line.querySelector('[data-k=item]').value);
      const option = line.querySelector('[data-k=option]').value;
      const quantity = Math.max(1, Math.min(10, parseInt(line.querySelector('[data-k=quantity]').value, 10) || 1));
      return item && item.in_stock !== false && (!item.options.length || option) ? {item_id: item.id, option: option || undefined, quantity} : null;
    }).filter(Boolean);
  }

  function body() {
    return {year: YEAR, people: [...people.children].map(readPerson), extras: readExtras(),
      coupon_code: form.elements.coupon_code.value.trim() || undefined};
  }

  function ready(person) {
    const contact = (person.emergency_name && person.emergency_phone) || (person.guardian_name && person.guardian_phone);
    return person.first_name && person.last_name && person.date_of_birth && person.gender && person.category && person.member_kind && contact;
  }

  function scheduleQuote() {
    clearTimeout(quoteTimer);
    quoteTimer = setTimeout(quote, 500);
  }

  async function quote() {
    const data = body();
    if (![...people.children].every(checkCategory)) { quoteBox.innerHTML = '<p class="join-error">Fix the category above to see the amount.</p>'; return; }
    if (!data.people.every(ready)) { quoteBox.innerHTML = '<p class="join-small">Fill in the members above to see the amount.</p>'; return; }
    const current = ++quoteVersion;
    try {
      const result = await api('/public/quote', data);
      if (current !== quoteVersion) return;
      quoteBox.innerHTML = result.people.map(p => '<div class="join-quote-person"><h3>' + esc(p.name) + '</h3><table class="join-quote">'
        + p.lines.map(l => '<tr><td>' + esc(l.label) + (l.note ? '<small class="join-rate-note">' + esc(l.note) + '</small>' : '') + '</td><td>' + rand(l.amount_cents) + '</td></tr>').join('')
        + '</table></div>').join('')
        + ((result.extras || []).length ? '<div class="join-quote-person"><h3>Extra club kit</h3><table class="join-quote">'
          + result.extras.map(l => '<tr><td>' + esc(l.label) + '</td><td>' + rand(l.amount_cents) + '</td></tr>').join('') + '</table></div>' : '')
        + '<p class="join-total">Total <strong>' + rand(result.total_cents) + '</strong></p>';
    } catch (error) {
      if (current === quoteVersion) quoteBox.innerHTML = '<p class="join-error">' + esc(error.message) + '</p>';
    }
  }

  function eftPanel(result) {
    const lines = options.eft_details.length
      ? '<ul class="join-bank">' + options.eft_details.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>'
      : '<p>The club will email the bank details to you.</p>';
    return lines + '<p>Use <strong>' + esc(result.reference) + '</strong> as the payment reference. Your membership starts once the club sees the payment.</p>';
  }

  function payCardButton() {
    return '<p><button type="button" class="btn" data-pay-card>Pay by card now</button> <span class="join-small">on Yoco\'s secure card page</span></p><p class="join-error" data-pay-error hidden></p>';
  }

  // Yoco's payment link page does not come back to the website, so it opens in a new tab and this tab goes to the
  // status page, which updates once Yoco confirms the payment. The tab is opened at the click so browsers allow it.
  function openPayTab() {
    const tab = window.open('', '_blank');
    if (tab) { try { tab.opener = null; tab.document.write('<p style="font-family:sans-serif;padding:24px">Opening Yoco\'s secure card page…</p>'); } catch (e) { /* ignore */ } }
    return tab;
  }

  function goToCard(result, data, tab) {
    if (data.payment_link && result.status_token) {
      if (tab) tab.location.href = data.redirect_url;
      location.assign('join-done.html?ref=' + encodeURIComponent(result.reference) + '&t=' + encodeURIComponent(result.status_token) + '&result=link' + (tab ? '' : '&open=1'));
      return;
    }
    if (tab) tab.close();
    location.href = data.redirect_url;
  }

  async function payByCard(result, button) {
    const error = button.closest('#join-result, #done').querySelector('[data-pay-error]');
    button.disabled = true; button.textContent = 'Opening Yoco…'; error.hidden = true;
    const tab = openPayTab();
    try {
      const response = await fetch(API + '/public/pay-card/' + encodeURIComponent(result.reference), {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({t: result.status_token || ''})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.redirect_url) throw new Error(data.message || data.error || 'The card payment could not start. Try again, or pay by EFT.');
      goToCard(result, data, tab);
    } catch (e) {
      if (tab) tab.close();
      error.textContent = e.message; error.hidden = false; button.disabled = false; button.textContent = 'Pay by card now';
    }
  }

  function showResult(result, route) {
    const box = document.getElementById('join-result');
    let html = '<span class="section-kicker">REFERENCE ' + esc(result.reference) + '</span><h2>';
    if (result.committee_check) html += 'Thank you. The committee will confirm your subsection membership.</h2><p>Please wait before paying: the club will contact you with the amount due (' + rand(result.total_cents) + ' if confirmed). Then pay by ' + (route === 'bar' ? 'card or cash at the club bar' : 'EFT') + ', quoting <strong>' + esc(result.reference) + '</strong>.</p>' + (route === 'eft' ? eftPanel(result) : '');
    else if (result.status === 'paid') html += 'You are signed up.</h2><p>Nothing was due, so your membership is confirmed. Welcome to Collegians.</p>';
    else if (route === 'eft') html += 'Thank you. Now pay ' + rand(result.total_cents) + ' by EFT.</h2>' + eftPanel(result);
    else if (route === 'bar') html += 'Thank you. Pay ' + rand(result.total_cents) + ' at the club bar.</h2><p>Your bar tab is open. Show this number and your name at the Collegians Club bar and pay by card or cash:</p><div class="join-ref-big">' + esc(result.reference) + '</div><p>The bar already has your membership' + ((result.people || []).some(p => (p.lines || []).some(l => l.code.startsWith('licence'))) ? ', KZNA licence' : '') + ' and any discount on the tab. Your membership starts once you have paid.</p>';
    else html += 'Your signup is saved.</h2><p>' + esc(result.card_error || 'The card payment could not start.') + ' You can pay ' + rand(result.total_cents) + ' by EFT instead.</p>' + eftPanel(result);
    // EFT or bar chosen, or the card did not start: they can still pay by card now (when card payments are on).
    if (!result.committee_check && result.status !== 'paid' && options.card_payments) html += payCardButton();
    html += '<p class="join-small">Keep this reference. Questions: collegians.harriers@outlook.com</p>';
    box.innerHTML = html;
    const pay = box.querySelector('[data-pay-card]');
    if (pay) pay.addEventListener('click', () => payByCard(result, pay));
    form.hidden = true; box.hidden = false;
    box.scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  form.addEventListener('input', event => {
    const block = event.target.closest('.join-person');
    if (block) refresh(block);
    scheduleQuote();
  });
  form.addEventListener('change', event => {
    const block = event.target.closest('.join-person'); if (block) refresh(block);
    const line = event.target.closest('.join-kit-line'); if (line) { refreshKitLine(line); scheduleQuote(); }
  });
  kitLines.addEventListener('click', event => {
    if (!event.target.matches('[data-kit-remove]')) return;
    event.target.closest('.join-kit-line').remove(); scheduleQuote();
  });
  document.getElementById('add-kit').addEventListener('click', addKitLine);
  people.addEventListener('click', event => {
    if (!event.target.matches('[data-remove]')) return;
    event.target.closest('.join-person').remove(); renumber(); scheduleQuote();
  });
  document.getElementById('add-person').addEventListener('click', () => { addPerson(); scheduleQuote(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    errorBox.hidden = true;
    const route = (form.querySelector('[name=payment_route]:checked') || {}).value;
    const problem = !form.checkValidity() ? 'Please fill in every field marked *.' : !route ? 'Choose how you will pay.' : null;
    if (problem) { form.reportValidity(); errorBox.textContent = problem; errorBox.hidden = false; return; }
    sending = true;
    let payTab = null;
    const button = form.querySelector('.join-submit');
    button.disabled = true; button.textContent = 'Sending…';
    try {
      const data = Object.assign(body(), {payment_route: route, contact_email: form.elements.contact_email.value.trim(),
        contact_phone: form.elements.contact_phone.value.trim() || undefined, consent: form.elements.consent.checked, disclaimer: form.elements.disclaimer.checked, website: form.elements.website.value});
      payTab = route === 'card' && options.card_payments ? openPayTab() : null;
      const result = await api('/public/apply', data);
      if (result.redirect_url && result.redirect_url.startsWith('https://')) { goToCard(result, result, payTab); return; }
      if (payTab) payTab.close();
      showResult(result, route);
    } catch (error) {
      if (payTab) payTab.close();
      errorBox.textContent = error.message; errorBox.hidden = false;
    } finally {
      sending = false; button.disabled = false; button.textContent = 'Sign up';
    }
  });

  (async () => {
    try {
      options = await api('/public/options?year=' + YEAR);
    } catch (error) {
      document.getElementById('join-loading').textContent = 'The signup form could not load. Please try again later, or email collegians.harriers@outlook.com.';
      return;
    }
    show('join-loading', false);
    if (!options.open) { show('join-closed', true); return; }
    if (!options.card_payments) {
      document.getElementById('route-card-wrap').hidden = true;
      document.querySelector('#route-card-wrap input').disabled = true;
    }
    showRates();
    addPerson();
    if ((options.extra_kit || []).some(item => item.in_stock !== false)) document.getElementById('extra-kit').hidden = false;
    form.hidden = false;
    const renew = new URLSearchParams(location.search).get('renew');
    if (renew) await useRenewalLink(renew);
  })();

  // The year's rates, so people can see how their amount is made up before they fill anything in.
  function showRates() {
    const box = document.getElementById('rates-table');
    if (!box || !options.categories.length) return;
    const months = options.new_member_months ?? 12;
    const newLabel = months >= 12 ? 'New or returning (full year)'
      : 'New or returning, joining in ' + esc(options.new_member_from || 'this month') + ' (' + months + ' of 12 months)';
    const money = cents => cents == null ? '-' : rand(cents);
    const sum = (...parts) => parts.reduce((total, part) => total + (part || 0), 0);
    let html = '<div class="join-rates-scroll"><table class="join-quote join-rates-table"><thead><tr><th>Category</th><th>Harriers</th><th>Collegians Club</th><th>KZNA licence</th><th>Renewing (full year)</th><th>' + newLabel + '</th></tr></thead><tbody>'
      + options.categories.map(c => '<tr><td>' + esc(c.name) + '</td><td>' + money(c.harriers_cents) + '</td><td>' + money(c.club_cents) + (c.club_by_age ? '*' : '') + '</td><td>' + money(c.licence_cents)
        + '</td><td><b>' + rand(sum(c.harriers_cents, c.club_cents, c.licence_cents)) + '</b></td><td><b>'
        + rand(sum(c.new_harriers_cents ?? c.harriers_cents, c.new_club_cents ?? c.club_cents, c.licence_cents, c.card_cents)) + '</b></td></tr>').join('')
      + '</tbody></table></div><ul class="join-small join-rates-notes">'
      + '<li>Renewing members pay the full ' + YEAR + ' rate whenever they renew.</li>'
      + '<li>New and returning members pay the Harriers and Collegians Club fees from the month they join to December, rounded to R5' + (months >= 12 ? ' (joining before or in January: the full year)' : '') + '. The KZNA licence is the same for the whole year.</li>'
      + '<li>The new-member column includes the once-off Collegians Club card' + (options.categories.some(c => !c.card_cents) ? ' (juniors get no card)' : '') + '. Club kit, age tags and a replacement card are added only if you choose them.</li>'
      + '<li>Members of another Collegians subsection (for example bowls) pay no Collegians Club fee once the committee confirms it.</li>'
      + '<li>Honorary members: choose the category for your age and type the code the committee gave you under "Club or discount code". Honorary Members pay no Harriers fee but pay the Collegians Club fee for their age; Honorary Life Members pay no club or Harriers fee.</li>'
      + '<li>The KZNA licence is optional: untick "I need a KZN Athletics licence" if you do not want one, for example an honorary member who no longer races.</li></ul>';
    box.innerHTML = html;
  }

  // A member's personal renewal link (?renew=...): their details come pre-filled and the signup is tied to their record.
  async function useRenewalLink(token) {
    const note = document.createElement('p');
    note.className = 'join-renewal';
    form.querySelector('.join-intro').appendChild(note);
    let data;
    try { data = await api('/public/renewal/' + encodeURIComponent(token)); }
    catch (error) { note.textContent = 'This renewal link is not valid or has expired. Please fill in the form below, or ask the club for a new link.'; return; }
    if (data.year !== YEAR) { note.textContent = 'This renewal link is for ' + data.year + '. Please sign up below.'; return; }
    if (data.renewed) {
      note.innerHTML = '<b>' + esc(data.first_name) + ', your ' + YEAR + ' membership is already paid.</b> Thank you. You can still use this form to sign up family members.';
      return;
    }
    const block = people.firstElementChild;
    const field = key => block.querySelector('[data-f=' + key + ']');
    block.dataset.renewal = token;
    const renewing = block.querySelector('[data-f=member_kind][value=renewing]');
    renewing.checked = true;
    block.querySelectorAll('[data-f=member_kind]').forEach(input => { if (input !== renewing) input.disabled = true; });
    for (const key of ['first_name', 'last_name', 'date_of_birth', 'email', 'phone']) if (data[key]) field(key).value = data[key];
    if (data.previous_asa_number) field('previous_asa_number').value = data.previous_asa_number;
    if (['Male', 'Female', 'Other'].includes(data.gender)) field('gender').value = data.gender;
    const category = data.previous_category && options.categories.find(c => c.name.toLowerCase() === String(data.previous_category).toLowerCase());
    if (category) field('category').value = category.name;
    if (data.id_on_file) {
      field('id_number').placeholder = 'On file with the club';
      field('id_number').nextElementSibling.textContent = 'Leave empty to keep the number the club has on file';
    }
    if (data.email && !form.elements.contact_email.value) form.elements.contact_email.value = data.email;
    if (data.phone && form.elements.contact_phone && !form.elements.contact_phone.value) form.elements.contact_phone.value = data.phone;
    note.innerHTML = '<b>Welcome back, ' + esc(data.first_name) + '.</b> Your details from last year are filled in below. Please check them, update anything that has changed, and choose how you will pay.';
    refresh(block); checkCategory(block); scheduleQuote();
  }
})();
