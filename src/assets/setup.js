$('suggest').onclick = () => {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789', out = [];
  while (out.length < 20) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 248) out.push(letters[n % 31]); }
  $('password').value = out.join('').replace(/.{5}(?=.)/g, '$&-'); $('password').select();
};
const step = n => { for (const li of document.querySelectorAll('[data-step]')) if (li.dataset.step === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); };
$('setup').onsubmit = () => step('2');   // the answer is a file, so this page stays open
