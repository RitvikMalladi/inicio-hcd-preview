import { Mail, Lock, Eye, EyeOff, PenLine, Image as ImageIcon, Share2, ShieldCheck } from 'lucide';
import { h, icon, notice } from './dom.js';
import { getRemember, setRemember } from './api.js';

function siteLogo() {
  const img = document.querySelector('header img, .site-header img, [class*="brand"] img');
  if (!img?.src) return null;
  return h('img', { src: img.src, alt: '', className: 'ia-login-logo' });
}

export function renderLogin({ sb, onSignedIn, message }) {
  const status = h('div', { 'aria-live': 'polite' }, message ? [notice(message, 'error')] : []);
  const email = h('input', { type: 'email', id: 'ia-login-email', autocomplete: 'username', required: true, maxLength: 254, placeholder: 'name@iniciohcd.com' });
  const password = h('input', { type: 'password', id: 'ia-login-password', autocomplete: 'current-password', required: true, placeholder: 'Your password' });
  const caps = h('p', { className: 'ia-caps', hidden: true, text: 'Caps Lock is on.' });
  const eyeBtn = h('button', { type: 'button', className: 'ia-eye', 'aria-label': 'Show password', title: 'Show password' }, [icon(Eye, 18)]);
  eyeBtn.addEventListener('click', () => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    eyeBtn.replaceChildren(icon(show ? EyeOff : Eye, 18));
    eyeBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    password.focus();
  });
  password.addEventListener('keyup', (e) => {
    caps.hidden = !(e.getModifierState && e.getModifierState('CapsLock'));
  });
  const remember = h('input', { type: 'checkbox', id: 'ia-login-remember', checked: getRemember() });
  const submit = h('button', { type: 'submit', className: 'ia-btn ia-btn-primary ia-btn-block' }, [h('span', { text: 'Sign In' })]);

  const form = h('form', { className: 'ia-login-form', noValidate: true }, [
    h('p', { className: 'ia-eyebrow', text: 'Private Editor' }),
    h('h2', { text: 'Welcome Back' }),
    h('p', { className: 'ia-muted', text: 'Sign in to write, publish and share your articles.' }),
    status,
    h('div', { className: 'ia-field' }, [
      h('label', { htmlFor: email.id, text: 'Email Address' }),
      h('div', { className: 'ia-input-icon' }, [icon(Mail, 18), email]),
    ]),
    h('div', { className: 'ia-field' }, [
      h('label', { htmlFor: password.id, text: 'Password' }),
      h('div', { className: 'ia-input-icon' }, [icon(Lock, 18), password, eyeBtn]),
      caps,
    ]),
    h('label', { className: 'ia-check', htmlFor: remember.id }, [remember, h('span', { text: 'Keep me signed in on this device' })]),
    submit,
    h('p', { className: 'ia-hint ia-center' }, [
      'Forgot your password? Ask the website administrator to reset it. ',
      'Only the approved account can sign in.',
    ]),
  ]);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.replaceChildren();
    if (!email.value.trim() || !password.value) {
      status.append(notice('Enter your email address and password.', 'error'));
      (!email.value.trim() ? email : password).focus();
      return;
    }
    submit.disabled = true;
    submit.replaceChildren(h('span', { className: 'ia-spinner', 'aria-hidden': 'true' }), h('span', { text: 'Signing In…' }));
    setRemember(remember.checked);
    try {
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
      password.value = '';
      if (error) {
        status.append(notice('That email and password did not match. Please try again.', 'error'));
        password.focus();
        return;
      }
      await onSignedIn();
    } catch {
      status.append(notice('Could not reach the server. Check your connection and try again.', 'error'));
    } finally {
      submit.disabled = false;
      submit.replaceChildren(h('span', { text: 'Sign In' }));
    }
  });

  const brand = h('div', { className: 'ia-login-brand' }, [
    siteLogo(),
    h('p', { className: 'ia-eyebrow ia-on-dark', text: 'Inicio HCD' }),
    h('h2', { text: 'Your Articles, Your Voice.' }),
    h('ul', { className: 'ia-login-points' }, [
      h('li', {}, [icon(PenLine, 18), h('span', { text: 'Write with headings, text sizes, colours and more' })]),
      h('li', {}, [icon(ImageIcon, 18), h('span', { text: 'Add photos, videos and tables' })]),
      h('li', {}, [icon(Share2, 18), h('span', { text: 'Publish and share the link on LinkedIn' })]),
      h('li', {}, [icon(ShieldCheck, 18), h('span', { text: 'Drafts stay private until you publish' })]),
    ]),
  ]);

  const view = h('div', { className: 'ia-login' }, [brand, form]);
  setTimeout(() => email.focus(), 50);
  return view;
}
