(() => {
  const screen = document.querySelector('.auth-screen');
  if (!screen) return;

  const card = screen.querySelector('.auth-card');
  const form = screen.querySelector('.auth-form');
  const title = screen.querySelector('#auth-title');
  const intro = screen.querySelector('.auth-intro');
  const switchLine = screen.querySelector('.auth-switch');
  const switchButton = screen.querySelector('.auth-toggle');
  const codeRow = screen.querySelector('.auth-code-row');
  const codeInput = screen.querySelector('#auth-code');
  const password = screen.querySelector('#auth-password');
  const confirm = screen.querySelector('#auth-confirm');
  const message = screen.querySelector('.auth-message');
  const submit = screen.querySelector('.auth-submit');
  const sendCode = screen.querySelector('.send-code');
  const email = screen.querySelector('#auth-email');
  const DEMO_EMAIL = 'painter.demo@example.com';
  const DEMO_PASSWORD = 'Arena2026!';
  let mode = 'login';
  let countdown;

  const setMessage = (text, state = 'error') => {
    message.textContent = text;
    message.dataset.state = state;
  };

  function setMode(nextMode) {
    mode = nextMode;
    const registering = mode === 'register';
    title.textContent = registering ? '创建你的画师账号' : '欢迎回来';
    intro.textContent = registering ? '注册后开始答题对决' : '登录后继续答题对决';
    codeRow.hidden = !registering;
    confirm.hidden = !registering;
    screen.querySelector('label[for="auth-confirm"]').hidden = !registering;
    password.autocomplete = registering ? 'new-password' : 'current-password';
    codeInput.required = registering;
    confirm.required = registering;
    password.minLength = registering ? 8 : 1;
    submit.textContent = registering ? '创建账号并进入' : '登录并进入';
    switchLine.innerHTML = registering
      ? '已有账号？ <button type="button" class="auth-toggle">登录</button>'
      : '还没有账号？ <button type="button" class="auth-toggle">注册</button>';
    switchLine.querySelector('.auth-toggle').addEventListener('click', () => setMode(registering ? 'login' : 'register'));
    form.reset();
    setMessage('');
    if (countdown) clearInterval(countdown);
    sendCode.disabled = false;
    sendCode.textContent = '获取验证码';
    (registering ? email : password).focus({ preventScroll: true });
  }

  switchButton.addEventListener('click', () => setMode('register'));

  sendCode.addEventListener('click', () => {
    if (!email.reportValidity()) return;
    let seconds = 60;
    sendCode.disabled = true;
    sendCode.textContent = `演示倒计时 ${seconds}s`;
    setMessage('这是界面演示：尚未连接邮件服务，未实际发送验证码。', 'success');
    countdown = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        clearInterval(countdown);
        sendCode.disabled = false;
        sendCode.textContent = '获取验证码';
      } else {
        sendCode.textContent = `演示倒计时 ${seconds}s`;
      }
    }, 1000);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (mode === 'register' && password.value !== confirm.value) {
      confirm.setCustomValidity('两次输入的密码不一致');
      confirm.reportValidity();
      confirm.addEventListener('input', () => confirm.setCustomValidity(''), { once: true });
      return;
    }
    if (mode === 'register') {
      setMessage('注册接口尚未接入，账号未创建。', 'error');
      return;
    }
    if (email.value.trim().toLowerCase() === DEMO_EMAIL.toLowerCase() && password.value === DEMO_PASSWORD) {
      screen.hidden = true;
      screen.setAttribute('aria-hidden', 'true');
      const picker = document.querySelector('.picker');
      if (picker) picker.hidden = false;
      return;
    }
    setMessage('账号或密码不正确。', 'error');
  });

  codeInput.required = false;
  confirm.required = false;
  password.minLength = 1;

  card.addEventListener('input', event => {
    if (event.target === codeInput) codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
  });
})();
