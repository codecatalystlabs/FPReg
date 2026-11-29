document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('loginForm');
  if (!form) return;

  if (App.isLoggedIn()) {
    window.location.href = APP_BASE + '/dashboard';
    return;
  }

  const SUBMIT_LABEL = 'Sign in <i class="ph ph-arrow-right" aria-hidden="true"></i>';

  const pwd = document.getElementById('password');
  const toggle = document.getElementById('togglePassword');
  if (toggle && pwd) {
    toggle.addEventListener('click', () => {
      const show = pwd.type === 'password';
      pwd.type = show ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(show));
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      toggle.innerHTML = `<i class="ph ${show ? 'ph-eye-slash' : 'ph-eye'}" aria-hidden="true"></i>`;
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = pwd.value;
    const btn = form.querySelector('button[type="submit"]');
    const errorEl = document.getElementById('loginError');

    if (!email || !password) {
      errorEl.textContent = 'Enter your email address and password.';
      errorEl.classList.remove('d-none');
      (email ? pwd : document.getElementById('email')).focus();
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span>Signing in…';
    errorEl.classList.add('d-none');

    try {
      const data = await App.api('POST', '/auth/login', { email, password });
      App.setAuth(data.data.tokens, data.data.user);
      window.location.href = APP_BASE + '/dashboard';
    } catch (err) {
      errorEl.textContent = err.message || 'Email or password is incorrect. Check them and try again.';
      errorEl.classList.remove('d-none');
    } finally {
      btn.disabled = false;
      btn.innerHTML = SUBMIT_LABEL;
    }
  });
});
