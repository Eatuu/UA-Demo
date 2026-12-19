const lengthSlider = document.getElementById('length');
const lengthValue = document.getElementById('lengthValue');
const passwordEl = document.getElementById('password');
const generateBtn = document.getElementById('generateBtn');
const copyBtn = document.getElementById('copyBtn');
const strengthSection = document.getElementById('strengthSection');
const strengthLabel = document.getElementById('strengthLabel');
const bars = [
  document.getElementById('bar1'),
  document.getElementById('bar2'),
  document.getElementById('bar3'),
  document.getElementById('bar4')
];

const charSets = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?'
};

lengthSlider.addEventListener('input', () => {
  lengthValue.textContent = lengthSlider.value;
});

function getSelectedChars() {
  let chars = '';
  if (document.getElementById('uppercase').checked) chars += charSets.uppercase;
  if (document.getElementById('lowercase').checked) chars += charSets.lowercase;
  if (document.getElementById('numbers').checked) chars += charSets.numbers;
  if (document.getElementById('symbols').checked) chars += charSets.symbols;
  return chars;
}

function generatePassword() {
  const length = parseInt(lengthSlider.value, 10);
  const chars = getSelectedChars();

  if (!chars) {
    alert('请至少选择一种字符类型！');
    return;
  }

  // 使用加密安全的随机数
  const array = new Uint32Array(length);
  crypto.getRandomValues(array);

  let password = '';
  for (let i = 0; i < length; i++) {
    password += chars[array[i] % chars.length];
  }

  // 保证至少包含每种已选类型的一个字符
  const guarantees = [];
  if (document.getElementById('uppercase').checked) guarantees.push(charSets.uppercase);
  if (document.getElementById('lowercase').checked) guarantees.push(charSets.lowercase);
  if (document.getElementById('numbers').checked) guarantees.push(charSets.numbers);
  if (document.getElementById('symbols').checked) guarantees.push(charSets.symbols);

  if (guarantees.length > 0 && length >= guarantees.length) {
    const positions = new Set();
    while (positions.size < guarantees.length) {
      positions.add(Math.floor(Math.random() * length));
    }
    const posArr = Array.from(positions);
    guarantees.forEach((set, idx) => {
      const rand = new Uint32Array(1);
      crypto.getRandomValues(rand);
      password = password.substring(0, posArr[idx]) +
                 set[rand[0] % set.length] +
                 password.substring(posArr[idx] + 1);
    });
  }

  passwordEl.textContent = password;
  passwordEl.classList.remove('placeholder');
  updateStrength(password);
  strengthSection.style.display = 'flex';
  copyBtn.classList.remove('copied');
}

function updateStrength(password) {
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;

  // 归一化到 0-4
  const level = Math.min(4, Math.floor(score / 1.5));

  const labels = ['弱', '一般', '良好', '强', '很强'];
  const classes = ['weak', 'fair', 'fair', 'good', 'strong'];

  bars.forEach((bar, i) => {
    bar.className = 'strength-bar';
    if (i < level) {
      bar.classList.add('active', classes[level - 1] || 'weak');
    }
  });

  strengthLabel.textContent = labels[level - 1] || '弱';
  strengthLabel.style.color = level <= 1 ? 'var(--danger)' :
                               level === 2 ? 'var(--warning)' :
                               level === 3 ? '#84cc16' : 'var(--success)';
}

generateBtn.addEventListener('click', generatePassword);

copyBtn.addEventListener('click', async () => {
  const text = passwordEl.textContent;
  if (passwordEl.classList.contains('placeholder') || !text) return;

  try {
    await navigator.clipboard.writeText(text);
    copyBtn.classList.add('copied');
    copyBtn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>`;
    setTimeout(() => {
      copyBtn.classList.remove('copied');
      copyBtn.innerHTML = `
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>`;
    }, 1500);
  } catch (err) {
    // 兼容旧浏览器
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    alert('密码已复制到剪贴板');
  }
});

// 页面加载后自动生成一次
generatePassword();
