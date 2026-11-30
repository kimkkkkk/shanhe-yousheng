import { AuthApiError, createAuthApi } from './client.js';

const api = createAuthApi();
const mode = document.body.dataset.authMode;
const form = document.getElementById(mode === 'register' ? 'register-form' : 'login-form');
const alertBox = document.getElementById('auth-alert');
const alertText = document.getElementById('auth-alert-text');
const submit = document.getElementById('auth-submit');
const params = new URLSearchParams(location.search);

function safeNext() {
  const next = params.get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/login') || next.startsWith('/register')) {
    return '/';
  }
  return next;
}

const next = safeNext();

const guestLink = document.getElementById('guest-link');
if (guestLink) guestLink.href = next;

const toRegister = document.getElementById('to-register');
if (toRegister) toRegister.href = `/register.html?next=${encodeURIComponent(next)}`;

const toLogin = document.getElementById('to-login');
if (toLogin) toLogin.href = `/login.html?next=${encodeURIComponent(next)}`;

function showError(message) {
  if (!alertBox || !alertText) return;
  alertText.textContent = message;
  alertBox.hidden = false;
}

function clearError() {
  if (alertBox) alertBox.hidden = true;
}

function setBusy(busy) {
  if (!submit) return;
  submit.disabled = busy;
  submit.setAttribute('aria-busy', String(busy));
  submit.innerHTML = busy
    ? '<span class="auth-spinner" aria-hidden="true"></span>请稍候…'
    : mode === 'register'
      ? '注册并登录'
      : '进入山河';
}

function errorMessage(error) {
  if (!(error instanceof AuthApiError)) return '出了点问题，请稍后再试';
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return '用户名或密码错误。';
    case 'RATE_LIMITED':
      return error.details?.retryAfter
        ? `尝试次数过多，请 ${Math.ceil(error.details.retryAfter / 60)} 分钟后再试。`
        : '尝试次数过多，请稍后再试。';
    case 'USERNAME_TAKEN':
      return '这个用户名已经被使用了，换一个试试。';
    case 'INVALID_USERNAME':
    case 'WEAK_PASSWORD':
      return error.message;
    case 'NETWORK_TIMEOUT':
    case 'NETWORK_ERROR':
      return '连不上服务器，请检查网络或稍后再试。';
    default:
      return error.message || '请求失败，请稍后再试。';
  }
}

function validateLogin() {
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  if (!username || !password) {
    showError('请填写用户名和密码。');
    return null;
  }
  return { username, password };
}

function validateRegister() {
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const confirm = document.getElementById('password-confirm').value;

  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{3,20}$/.test(username) || /^\d+$/.test(username)) {
    showError('用户名需为 3–20 位中文、字母、数字或下划线，且不能是纯数字。');
    return null;
  }
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(password)) {
    showError('密码需为 8–64 位，并至少包含一个字母和一个数字。');
    return null;
  }
  if (password !== confirm) {
    showError('两次输入的密码不一致。');
    return null;
  }
  return { username, password };
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError();
    const values = mode === 'register' ? validateRegister() : validateLogin();
    if (!values) return;

    setBusy(true);
    try {
      if (mode === 'register') {
        await api.register(values.username, values.password);
      } else {
        const remember = document.getElementById('remember')?.checked === true;
        await api.login(values.username, values.password, remember);
      }
      location.replace(next);
    } catch (error) {
      showError(errorMessage(error));
      setBusy(false);
    }
  });
}

document.querySelectorAll('[data-toggle-password]').forEach((button) => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.getAttribute('data-toggle-password'));
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    button.textContent = show ? '隐藏' : '显示';
  });
});

// 已登录用户访问登录/注册页时，直接回首页
api
  .me()
  .then(() => {
    location.replace(next);
  })
  .catch(() => {
    // 未登录，正常展示表单
  });
