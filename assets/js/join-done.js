// After the Yoco card payment: show whether the payment came through. With a Yoco payment link (opened in a new tab)
// this page keeps asking the portal, which asks Yoco, until the payment is confirmed. Only the signup's status is read,
// with the private token from the link.
(() => {
  const box = document.getElementById('done');
  if (!box) return;
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref') || '', token = params.get('t') || '';
  let result = params.get('result'), linkUrl = '', tries = 0;
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[ch]));
  const rand = cents => 'R' + (cents / 100).toLocaleString('en-ZA', {minimumFractionDigits: cents % 100 ? 2 : 0});
  const head = '<span class="section-kicker">REFERENCE ' + esc(ref) + '</span>';
  const other = cents => '<p>You can still pay ' + rand(cents) + ' by EFT or at the club bar, quoting <strong>' + esc(ref) + '</strong>. Questions: collegians.harriers@outlook.com</p>';
  const payButton = cents => '<p><button type="button" class="btn" data-pay-card>Pay ' + (cents ? rand(cents) + ' ' : '') + 'by card now</button> <span class="join-small">on Yoco\'s secure card page</span></p><p class="join-error" data-pay-error hidden></p>';
  function openPayTab() {
    const tab = window.open('', '_blank');
    if (tab) { try { tab.opener = null; tab.document.write('<p style="font-family:sans-serif;padding:24px">Opening Yoco\'s secure card page…</p>'); } catch (e) { /* ignore */ } }
    return tab;
  }
  async function payByCard(button) {
    const error = box.querySelector('[data-pay-error]');
    button.disabled = true; button.textContent = 'Opening Yoco…'; error.hidden = true;
    const tab = token ? openPayTab() : null;
    try {
      const response = await fetch(box.dataset.api + '/public/pay-card/' + encodeURIComponent(ref), {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({t: token})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.redirect_url) throw new Error(data.message || data.error || 'The card payment could not start. Try again, or pay by EFT.');
      if (data.payment_link && token) {
        if (tab) tab.location.href = data.redirect_url;
        result = 'link'; tries = 0; linkUrl = data.redirect_url;
        if (!tab) window.open(data.redirect_url, '_blank');
        check();
        return;
      }
      if (tab) tab.close();
      location.href = data.redirect_url;
    } catch (e) { if (tab) tab.close(); error.textContent = e.message; error.hidden = false; button.disabled = false; button.textContent = 'Pay by card now'; }
  }
  // Membership successful: new members go straight on to the Collegians Club form; renewing members (and new members
  // who have signed it) see their reference to show a committee member.
  function paid(data) {
    const names = data.names || [];
    const people = names.length ? '<ul class="join-success-names">' + names.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '';
    const forms = (data.club_forms || []).filter(form => !form.done);
    const formUrl = form => 'club-form.html?ref=' + encodeURIComponent(ref) + '&p=' + form.position + '&t=' + encodeURIComponent(token);
    let html = head + '<h2>Membership successful. Welcome to Collegians.</h2><p>Your 2027 membership is paid and confirmed for:</p>' + people;
    if (forms.length) {
      html += '<h3>Next step: the Collegians Club form</h3><p>New members also join the Collegians Club, our home club. Please complete and sign its application form'
        + (forms.length > 1 ? ' for each new member' : '') + ' (a parent or guardian signs for a junior).</p>';
      if (forms.length === 1) html += '<p><a class="btn" href="' + formUrl(forms[0]) + '">Continue to the club form for ' + esc(forms[0].name) + '</a></p><p class="join-small" data-countdown>Taking you to the form in 8 seconds…</p>';
      else html += '<ul>' + forms.map(form => '<li><a class="btn" href="' + formUrl(form) + '">Club form for ' + esc(form.name) + '</a></li>').join('') + '</ul>';
      html += '<p class="join-small">Your reference is <strong>' + esc(ref) + '</strong>. Keep this page\'s link if you want to finish later.</p>';
      box.innerHTML = html;
      if (forms.length === 1) {
        let left = 8;
        const note = box.querySelector('[data-countdown]');
        const timer = setInterval(() => { left -= 1; if (left <= 0) { clearInterval(timer); location.assign(formUrl(forms[0])); } else note.textContent = 'Taking you to the form in ' + left + ' seconds…'; }, 1000);
      }
      return;
    }
    html += '<p>Show this reference to a committee member when you collect your licence number or kit:</p><div class="join-ref-big">' + esc(ref) + '</div>'
      + (data.receipt ? '<p class="join-small">Yoco receipt ' + esc(data.receipt) + '</p>' : '')
      + '<p class="join-small">Take a screenshot of this page to keep it. Questions: collegians.harriers@outlook.com</p>';
    box.innerHTML = html;
  }
  const show = html => { box.innerHTML = html; const b = box.querySelector('[data-pay-card]'); if (b) b.addEventListener('click', () => payByCard(b)); };
  if (!/^CH\d{2}-\d{4}$/.test(ref)) { box.innerHTML = '<h2>We could not find that signup.</h2><p>Email collegians.harriers@outlook.com and we will help.</p>'; return; }
  // A card payment link from the club (reference only, no private token): offer the card page straight away.
  if (!token) { show(head + '<h2>Pay your Collegians membership by card</h2><p>Reference <strong>' + esc(ref) + '</strong>. Yoco shows the amount due on its secure card page.</p>' + payButton(0)); return; }
  async function check() {
    tries += 1;
    try {
      const response = await fetch(box.dataset.api + '/public/status/' + encodeURIComponent(ref) + '?t=' + encodeURIComponent(token), {cache: 'no-store'});
      if (!response.ok) throw new Error('not found');
      const data = await response.json();
      if (data.status === 'paid') { paid(data); return; }
      if (data.status === 'cancelled') { box.innerHTML = head + '<h2>This signup was cancelled.</h2><p>Sign up again on the <a class="text-link" href="join.html">join page</a>.</p>'; return; }
      const canPay = data.card_payments !== false && !data.committee_check;
      if (result === 'link') {
        const url = data.card_link || linkUrl;
        const open = url ? '<p><a class="btn" href="' + esc(url) + '" target="_blank" rel="noopener">Open Yoco\'s card page</a></p>' : '';
        if (tries <= 180) {
          box.innerHTML = head + '<h2>' + (params.get('open') && tries === 1 ? 'Pay on Yoco\'s card page' : 'Waiting for your card payment…') + '</h2>'
            + '<p>Yoco\'s secure card page ' + (params.get('open') ? 'opens when you press the button below' : 'opened in a new tab') + '. Pay ' + rand(data.total_cents) + ' there, then come back to this tab. It updates by itself once Yoco confirms the payment.</p>' + open + other(data.total_cents);
          setTimeout(check, tries < 30 ? 4000 : 8000); return;
        }
        show(head + '<h2>We have not seen your card payment yet.</h2><p>If Yoco showed the payment as successful, you do not need to do anything: the club will confirm it. Otherwise pay on Yoco\'s card page.</p>' + open + '<p><button type="button" class="btn" data-check-again>Check again</button></p>' + other(data.total_cents));
        const again = box.querySelector('[data-check-again]'); if (again) again.addEventListener('click', () => { tries = 0; check(); });
        return;
      }
      if (result === 'cancelled') { show(head + '<h2>You left the card payment.</h2><p>Your signup is saved but not paid.</p>' + (canPay ? payButton(data.total_cents) : '') + other(data.total_cents)); return; }
      if (result === 'failed') { show(head + '<h2>The card payment did not go through.</h2><p>Nothing was taken. Your signup is saved.</p>' + (canPay ? payButton(data.total_cents) : '') + other(data.total_cents)); return; }
      if (!result) { show(head + '<h2>' + (data.status === 'lapsed' ? 'This signup is still unpaid.' : 'Your signup is waiting for payment.') + '</h2>' + (canPay ? payButton(data.total_cents) : '') + other(data.total_cents)); return; }
      if (tries < 10) { box.innerHTML = head + '<h2>Confirming your payment…</h2><p>This usually takes a few seconds.</p>'; setTimeout(check, 3000); return; }
      box.innerHTML = head + '<h2>Your payment is still being confirmed.</h2><p>If Yoco showed the payment as successful, you do not need to do anything; the club will confirm it. Questions: collegians.harriers@outlook.com</p>';
    } catch (error) {
      box.innerHTML = '<h2>We could not check this signup.</h2><p>Email collegians.harriers@outlook.com with your reference ' + esc(ref) + '.</p>';
    }
  }
  check();
})();
