const $ = (q, root = document) => root.querySelector(q);
const api = async (method, path, body) => {
  const res = await fetch(`/api/${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Un problème est survenu.'), { status: res.status });
  return data;
};
const fields = (form) => Object.fromEntries(new FormData(form));
const fail = (root, e) => { $('.error', root).textContent = e?.message ?? ''; };
const done = (form, text) => { const p = document.createElement('p'); p.className = 'msg'; p.setAttribute('role', 'status'); p.textContent = text; form.replaceChildren(p); };

/* Confirming an email: used by the first vote, a question, or the newsletter form. */
const mail = $('#mail'), form = $('form', mail);
let robot = '', widget, details, resolve;
const siteKey = document.body.dataset.turnstile;
function loadRobotCheck() {
  if (!siteKey || widget !== undefined) return;
  widget = null;
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.onload = () => { widget = turnstile.render('#robot', { sitekey: siteKey, appearance: 'interaction-only', callback: (t) => { robot = t; } }); };
  document.head.append(s);
}
function step(n) {
  $('.step1', mail).hidden = n !== 1; $('.step2', mail).hidden = n !== 2;
  form.elements.code.required = n === 2;
  $('.btn', mail).textContent = n === 1 ? 'Recevoir mon code' : 'Valider';
  fail(mail);
}
function confirmEmail(known = {}) {
  details = known; form.reset(); step(1); loadRobotCheck();
  if (known.email) { form.elements.email.value = known.email; form.elements.news.checked = true; }
  mail.showModal();
  return new Promise((r) => { resolve = r; });
}
form.onsubmit = async (e) => {
  e.preventDefault();
  const button = $('.btn', mail), { email, code } = fields(form);
  button.disabled = true;
  try {
    if (!$('.step1', mail).hidden) {
      await api('POST', 'code', { email, turnstile: robot });
      step(2); form.elements.code.focus();
    } else {
      await api('POST', 'session', { ...details, email, code, news: form.elements.news.checked });
      resolve(true); mail.close();
    }
  } catch (err) { fail(mail, err); }
  if (widget) { robot = ''; turnstile.reset(widget); }
  button.disabled = false;
};
$('.plain', mail).onclick = () => mail.close();
mail.onclose = () => resolve?.(false);

// Runs an action, asking for an email first if the server wants one.
async function signedIn(action) {
  try { return await action(); } catch (e) {
    if (e.status !== 401) throw e;
    return await confirmEmail() ? action() : null;
  }
}

/* Votes */
const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const UP = arrow('M12 4l8 9h-5v7H9v-7H4z'), DOWN = arrow('M12 20l8-9h-5V4H9v7H4z');
function row(q) {
  const li = document.createElement('li');
  li.innerHTML = `<div class="vote"><button aria-label="Pour">${UP}</button><b></b><button aria-label="Contre">${DOWN}</button></div><div><strong></strong><small></small></div>`;
  $('strong', li).textContent = q.text; $('small', li).textContent = `${q.name}, ${q.city}`;
  const [up, down] = li.querySelectorAll('button');
  const show = () => { up.ariaPressed = q.mine === 1; down.ariaPressed = q.mine === -1; $('b', li).textContent = q.score ?? '–'; };
  const cast = (value) => async () => {
    fail($('#open'));
    try {
      const result = await signedIn(() => api('POST', 'votes', { question: q.id, value: q.mine === value ? 0 : value }));
      if (result) { Object.assign(q, result); show(); }
    } catch (e) { fail($('#open'), e); }
  };
  up.onclick = cast(1); down.onclick = cast(-1); show();
  return li;
}
api('GET', 'questions').then(({ questions }) => {
  if (!questions.length) return;
  $('#open .list').replaceChildren(...questions.map(row)); $('#open').hidden = false;
}).catch(() => {});

/* Forms */
$('#join').onsubmit = async (e) => {
  e.preventDefault();
  if (await confirmEmail(fields(e.target))) done(e.target, 'C’est confirmé. Merci et à bientôt.');
};
$('#ask').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target, body = fields(f); fail(f);
  try { if (await signedIn(() => api('POST', 'questions', body))) done(f, 'Bien reçu. Votre question sera relue avant publication.'); } catch (err) { fail(f, err); }
};

/* Videos: nothing loads from the video host's player until someone presses play. */
const player = $('#player');
document.querySelectorAll('.card').forEach((c) => c.addEventListener('click', () => { $('iframe', player).src = `${c.dataset.video}/iframe?autoplay=true`; player.ariaLabel = c.dataset.question; player.showModal(); }));
$('.close', player).onclick = () => player.close();
player.onclose = () => $('iframe', player).removeAttribute('src');

api('GET', 'articles').then((list) => {
  if (!list.length) return;
  $('#articles .arts').replaceChildren(...list.map((a) => {
    const li = document.createElement('li'), link = document.createElement('a'), date = document.createElement('span');
    link.href = a.url; link.lang = 'en'; link.textContent = a.title;
    date.textContent = new Date(a.date).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    li.append(link, date); return li;
  })); $('#articles').hidden = false;
}).catch(() => {});
