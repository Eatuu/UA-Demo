(() => {
  // 本地存储 Key
  const STORAGE_KEY_LAST = 'workout_timer_last_state_v1';
  const STORAGE_KEY_PLANS = 'workout_timer_saved_plans_v1';

  // DOM 元素
  const statusBadge = document.getElementById('statusBadge');
  const currentExerciseEl = document.getElementById('currentExercise');
  const nextExerciseEl = document.getElementById('nextExercise');
  const timeDisplay = document.getElementById('timeDisplay');
  const setDisplay = document.getElementById('setDisplay');
  const ringProgress = document.getElementById('ringProgress');
  const startPauseBtn = document.getElementById('startPauseBtn');
  const resetBtn = document.getElementById('resetBtn');
  const skipBtn = document.getElementById('skipBtn');
  const settingsPanel = document.getElementById('settingsPanel');
  const totalDurationEl = document.getElementById('totalDuration');

  const prepInput = document.getElementById('prepInput');
  const workInput = document.getElementById('workInput');
  const restInput = document.getElementById('restInput');
  const setsInput = document.getElementById('setsInput');
  const exerciseInputsList = document.getElementById('exerciseInputsList');
  const fillCopyBtn = document.getElementById('fillCopyBtn');

  const categoryTabs = document.getElementById('categoryTabs');
  const exerciseChips = document.getElementById('exerciseChips');

  const planNameInput = document.getElementById('planNameInput');
  const savePlanBtn = document.getElementById('savePlanBtn');
  const savedPlansList = document.getElementById('savedPlansList');
  const autoSaveTip = document.getElementById('autoSaveTip');

  const voiceStyleSelect = document.getElementById('voiceStyleSelect');
  const voiceSelect = document.getElementById('voiceSelect');
  const voiceToggle = document.getElementById('voiceToggle');
  const beepToggle = document.getElementById('beepToggle');
  const testVoiceBtn = document.getElementById('testVoiceBtn');

  const RING_CIRCUMFERENCE = 2 * Math.PI * 116;
  ringProgress.style.strokeDasharray = RING_CIRCUMFERENCE;

  // 常用运动备选词库
  const EXERCISE_LIBRARY = {
    cardio: ['开合跳', '高抬腿', '波比跳', '登山跑', '小碎步冲刺', '跳绳', '后踢腿跑', '侧滑步摸地', '深蹲跳', '拳击出拳'],
    upper: ['标准俯卧撑', '跪姿俯卧撑', '宽距俯卧撑', '钻石俯卧撑', '俯卧划船', '俯卧YTW伸展', '凳上臂屈伸', '哑铃推举', '哑铃弯举', '平板支撑摸肩'],
    lower: ['徒手深蹲', '相扑深蹲', '交替箭步蹲', '后撤箭步蹲', '保加利亚深蹲', '臀桥', '单腿臀桥', '靠墙静蹲', '侧卧抬腿', '站姿提踵'],
    core: ['标准平板支撑', '侧平板支撑', '仰卧卷腹', '反向卷腹', '俄罗斯转体', '死虫式', '仰卧举腿', '空中蹬车', '两头起', '鸟狗式'],
    stretch: ['猫牛式伸展', '婴儿式放松', '下犬式拉伸', '大腿前侧拉伸', '腘绳肌拉伸', '蝴蝶式开髋', '肩颈绕环', '胸大肌拉伸', '眼镜蛇式', '深呼吸调整']
  };

  // 内置预设模板
  const PRESETS = {
    tabata: {
      prep: 5,
      work: 30,
      rest: 10,
      sets: 8,
      exercises: ['开合跳', '高抬腿', '波比跳', '深蹲跳', '登山跑', '标准俯卧撑', '俄罗斯转体', '标准平板支撑']
    },
    hiit: {
      prep: 5,
      work: 45,
      rest: 15,
      sets: 6,
      exercises: ['深蹲跳', '宽距俯卧撑', '交替箭步蹲', '仰卧卷腹', '开合跳', '平板支撑摸肩']
    },
    core: {
      prep: 5,
      work: 40,
      rest: 15,
      sets: 5,
      exercises: ['仰卧卷腹', '仰卧举腿', '俄罗斯转体', '死虫式', '标准平板支撑']
    },
    stretch: {
      prep: 5,
      work: 30,
      rest: 5,
      sets: 6,
      exercises: ['肩颈绕环', '猫牛式伸展', '下犬式拉伸', '大腿前侧拉伸', '蝴蝶式开髋', '婴儿式放松']
    }
  };

  // 5种语音播报风格
  const VOICE_STYLES = {
    coach: {
      rate: 1.08,
      pitch: 1.12,
      prep: (ex) => `准备好了吗？第一个动作，${ex}，倒计时开始！`,
      work: (set, total, ex) => `第${set}组，${ex}，开始！全力以赴！`,
      halfway: () => `时间过半，坚持住，保持节奏！`,
      rest: (nextEx) => nextEx ? `休息一下，调整呼吸。下一组动作，${nextEx}` : `最后一组结束，放松一下！`,
      countdown: (sec) => `${sec}`,
      done: () => `太棒了！全部训练完成，记得拉伸放松哦！`,
      sample: `准备好了吗？第1组，开合跳，开始！全力以赴！`
    },
    gentle: {
      rate: 0.95,
      pitch: 1.05,
      prep: (ex) => `请做好准备，马上开始第一个动作，${ex}`,
      work: (set, total, ex) => `现在进入第${set}组，${ex}，注意呼吸节奏，慢慢来`,
      halfway: () => `已经完成一半啦，做得很棒，继续保持`,
      rest: (nextEx) => nextEx ? `辛苦了，休息一会吧。待会我们做${nextEx}` : `马上就要结束啦`,
      countdown: (sec) => `还有${sec}秒`,
      done: () => `恭喜你完成了今天的全部运动，真棒，喝口水休息一下吧！`,
      sample: `现在进入第1组，徒手深蹲，注意呼吸节奏，做得很棒`
    },
    strict: {
      rate: 1.18,
      pitch: 0.92,
      prep: (ex) => `全体注意！准备动作，${ex}！`,
      work: (set, total, ex) => `第${set}组！${ex}！动起来，不要停！`,
      halfway: () => `过半了！加快速度，不许偷懒！`,
      rest: (nextEx) => nextEx ? `停！原地休息！准备下一组，${nextEx}！` : `停！`,
      countdown: (sec) => `${sec}`,
      done: () => `训练结束！表现合格，解散！`,
      sample: `全体注意！第1组，波比跳，动起来，不许偷懒！`
    },
    concise: {
      rate: 1.05,
      pitch: 1.0,
      prep: (ex) => `准备，${ex}`,
      work: (set, total, ex) => `第${set}组，${ex}`,
      halfway: () => `时间过半`,
      rest: (nextEx) => nextEx ? `休息，下一组${nextEx}` : `休息`,
      countdown: (sec) => `${sec}`,
      done: () => `训练完成`,
      sample: `第1组，开合跳`
    },
    english: {
      rate: 1.05,
      pitch: 1.05,
      prep: (ex) => `Get ready for ${ex}`,
      work: (set, total, ex) => `Set ${set} of ${total}. ${ex}. Go!`,
      halfway: () => `Halfway there! Keep pushing!`,
      rest: (nextEx) => nextEx ? `Rest time. Next up, ${nextEx}` : `Rest time`,
      countdown: (sec) => `${sec}`,
      done: () => `Workout complete! Great job!`,
      sample: `Set 1. Jumping Jacks. Let's go!`
    }
  };

  let config = {
    prep: 5,
    work: 30,
    rest: 10,
    sets: 8
  };

  let exerciseNames = [...PRESETS.tabata.exercises];
  let activeExerciseIndex = 0; // 当前选中要填入备选词的组索引
  let currentCategory = 'cardio';
  let savedPlans = [];

  // 状态机: 'idle' | 'prep' | 'work' | 'rest' | 'done'
  let phase = 'idle';
  let currentSet = 1;
  let phaseTotalSeconds = 30;
  let remainingSeconds = 30;
  let isRunning = false;
  let timerInterval = null;
  let wakeLock = null;
  let audioCtx = null;
  let availableVoices = [];

  // --- 本地存储：自动保存与读取 ---
  function saveCurrentStateToStorage() {
    try {
      const payload = {
        config,
        exerciseNames: exerciseNames.slice(0, config.sets),
        voiceStyle: voiceStyleSelect.value,
        voiceEnabled: voiceToggle.checked,
        beepEnabled: beepToggle.checked
      };
      localStorage.setItem(STORAGE_KEY_LAST, JSON.stringify(payload));
      autoSaveTip.textContent = '已自动记忆';
      setTimeout(() => {
        autoSaveTip.textContent = '浏览器已自动保存';
      }, 1200);
    } catch (e) {}
  }

  function loadLastStateFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_LAST);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (data.config) {
        prepInput.value = data.config.prep ?? 5;
        workInput.value = data.config.work ?? 30;
        restInput.value = data.config.rest ?? 10;
        setsInput.value = data.config.sets ?? 8;
      }
      if (Array.isArray(data.exerciseNames) && data.exerciseNames.length > 0) {
        exerciseNames = [...data.exerciseNames];
      }
      if (data.voiceStyle && VOICE_STYLES[data.voiceStyle]) {
        voiceStyleSelect.value = data.voiceStyle;
      }
      if (typeof data.voiceEnabled === 'boolean') {
        voiceToggle.checked = data.voiceEnabled;
      }
      if (typeof data.beepEnabled === 'boolean') {
        beepToggle.checked = data.beepEnabled;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadSavedPlansFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PLANS);
      savedPlans = raw ? JSON.parse(raw) : [];
    } catch (e) {
      savedPlans = [];
    }
    renderSavedPlans();
  }

  function persistSavedPlans() {
    try {
      localStorage.setItem(STORAGE_KEY_PLANS, JSON.stringify(savedPlans));
    } catch (e) {}
    renderSavedPlans();
  }

  function renderSavedPlans() {
    savedPlansList.innerHTML = '';
    if (savedPlans.length === 0) {
      const hint = document.createElement('span');
      hint.className = 'empty-plans-hint';
      hint.textContent = '暂无收藏方案，调整下方参数和动作后可点击“收藏方案”永久保存';
      savedPlansList.appendChild(hint);
      return;
    }

    savedPlans.forEach((plan, idx) => {
      const chip = document.createElement('div');
      chip.className = 'saved-plan-chip';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'saved-plan-name';
      nameSpan.textContent = `${plan.name} (${plan.config.sets}组)`;
      nameSpan.title = '点击加载此方案';
      nameSpan.addEventListener('click', () => {
        applyPlanData(plan);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'delete-plan-btn';
      delBtn.textContent = '×';
      delBtn.title = '删除此方案';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        savedPlans.splice(idx, 1);
        persistSavedPlans();
      });

      chip.appendChild(nameSpan);
      chip.appendChild(delBtn);
      savedPlansList.appendChild(chip);
    });
  }

  function applyPlanData(data) {
    prepInput.value = data.config ? data.config.prep : data.prep;
    workInput.value = data.config ? data.config.work : data.work;
    restInput.value = data.config ? data.config.rest : data.rest;
    setsInput.value = data.config ? data.config.sets : data.sets;
    exerciseNames = [...data.exercises];
    activeExerciseIndex = 0;

    stopTimer();
    phase = 'idle';
    currentSet = 1;
    syncConfigFromInputs(true);
    saveCurrentStateToStorage();
  }

  // --- 常用动作备选词渲染 ---
  function renderExerciseChips(category) {
    currentCategory = category;
    exerciseChips.innerHTML = '';
    const words = EXERCISE_LIBRARY[category] || [];

    words.forEach(word => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ex-chip';
      chip.textContent = word;
      chip.addEventListener('click', () => {
        if (activeExerciseIndex >= config.sets) {
          activeExerciseIndex = 0;
        }
        exerciseNames[activeExerciseIndex] = word;

        // 填充当前组后，自动将焦点移至下一组，方便连续点选
        const nextIdx = activeExerciseIndex + 1 < config.sets ? activeExerciseIndex + 1 : 0;
        activeExerciseIndex = nextIdx;

        renderExerciseInputs();
        updateUI();
        saveCurrentStateToStorage();
      });
      exerciseChips.appendChild(chip);
    });
  }

  // --- 渲染自定义动作名称输入框 ---
  function renderExerciseInputs() {
    const targetCount = config.sets;
    while (exerciseNames.length < targetCount) {
      exerciseNames.push(`动作 ${exerciseNames.length + 1}`);
    }
    if (activeExerciseIndex >= targetCount) {
      activeExerciseIndex = 0;
    }

    exerciseInputsList.innerHTML = '';
    for (let i = 0; i < targetCount; i++) {
      const row = document.createElement('div');
      row.className = 'exercise-row' + (i === activeExerciseIndex ? ' active-target' : '');

      const idxLabel = document.createElement('span');
      idxLabel.className = 'exercise-index';
      idxLabel.textContent = `第 ${i + 1} 组`;

      const input = document.createElement('input');
      input.type = 'text';
      input.value = exerciseNames[i] || `动作 ${i + 1}`;
      input.placeholder = `输入或点选第 ${i + 1} 组动作`;

      input.addEventListener('focus', () => {
        activeExerciseIndex = i;
        document.querySelectorAll('.exercise-row').forEach((r, rIdx) => {
          r.classList.toggle('active-target', rIdx === i);
        });
      });

      input.addEventListener('input', (e) => {
        exerciseNames[i] = e.target.value.trim() || `动作 ${i + 1}`;
        updateUI();
        saveCurrentStateToStorage();
      });

      row.appendChild(idxLabel);
      row.appendChild(input);
      exerciseInputsList.appendChild(row);
    }
  }

  function getExerciseName(setNumber) {
    return exerciseNames[setNumber - 1] || `动作 ${setNumber}`;
  }

  // --- TTS 语音播报 ---
  function populateVoices() {
    if (!('speechSynthesis' in window)) return;
    availableVoices = window.speechSynthesis.getVoices();
    const currentSelected = voiceSelect.value;

    voiceSelect.innerHTML = '<option value="">自动匹配默认语音</option>';
    availableVoices.forEach((voice, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = `${voice.name} (${voice.lang})`;
      voiceSelect.appendChild(option);
    });

    if (currentSelected !== '') {
      voiceSelect.value = currentSelected;
    }
  }

  if ('speechSynthesis' in window) {
    populateVoices();
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  function speak(text, interrupt = true) {
    if (!voiceToggle.checked || !('speechSynthesis' in window) || !text) return;

    if (interrupt) {
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const styleKey = voiceStyleSelect.value;
    const styleObj = VOICE_STYLES[styleKey] || VOICE_STYLES.coach;

    utterance.rate = styleObj.rate;
    utterance.pitch = styleObj.pitch;

    if (voiceSelect.value !== '' && availableVoices[voiceSelect.value]) {
      utterance.voice = availableVoices[voiceSelect.value];
    } else {
      const targetLang = styleKey === 'english' ? 'en' : 'zh';
      const matchedVoice = availableVoices.find(v => v.lang.toLowerCase().includes(targetLang));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
    }

    window.speechSynthesis.speak(utterance);
  }

  // --- Web Audio API 提示音 ---
  function initAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        audioCtx = new AudioContext();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playTone(freq, duration, type = 'sine', delay = 0) {
    if (!beepToggle.checked) return;
    initAudio();
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);

    gain.gain.setValueAtTime(0.22, audioCtx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(audioCtx.currentTime + delay);
    osc.stop(audioCtx.currentTime + delay + duration);
  }

  function playCountdownBeep() {
    playTone(660, 0.12, 'sine');
  }

  function playPhaseStartSound(nextPhase) {
    if (nextPhase === 'work') {
      playTone(880, 0.14, 'triangle', 0);
      playTone(1174.66, 0.22, 'triangle', 0.15);
    } else if (nextPhase === 'rest') {
      playTone(587.33, 0.14, 'sine', 0);
      playTone(440, 0.22, 'sine', 0.15);
    } else if (nextPhase === 'done') {
      playTone(523.25, 0.14, 'triangle', 0);
      playTone(659.25, 0.14, 'triangle', 0.15);
      playTone(783.99, 0.32, 'triangle', 0.30);
    }
  }

  // --- 屏幕常亮控制 ---
  async function requestWakeLock() {
    if ('wakeLock' in navigator) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
      } catch (err) {}
    }
  }

  function releaseWakeLock() {
    if (wakeLock !== null) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function syncConfigFromInputs(rebuildList = true) {
    config.prep = Math.max(0, parseInt(prepInput.value, 10) || 0);
    config.work = Math.max(1, parseInt(workInput.value, 10) || 30);
    config.rest = Math.max(0, parseInt(restInput.value, 10) || 0);
    config.sets = Math.max(1, parseInt(setsInput.value, 10) || 1);

    prepInput.value = config.prep;
    workInput.value = config.work;
    restInput.value = config.rest;
    setsInput.value = config.sets;

    if (rebuildList) {
      renderExerciseInputs();
    }

    const totalSec = config.prep + config.work * config.sets + config.rest * Math.max(0, config.sets - 1);
    totalDurationEl.textContent = `预计总时长: ${formatTime(totalSec)}`;

    if (phase === 'idle') {
      currentSet = 1;
      phaseTotalSeconds = config.work;
      remainingSeconds = config.work;
      updateUI();
    }
  }

  function updateUI() {
    document.body.className = phase !== 'idle' ? `phase-${phase}` : '';

    const statusMap = {
      idle: '准备就绪',
      prep: '准备倒计时',
      work: '运动中 · 全力以赴',
      rest: '组间休息 · 调整呼吸',
      done: '训练完成！'
    };

    statusBadge.textContent = statusMap[phase];
    timeDisplay.textContent = formatTime(remainingSeconds);
    setDisplay.textContent = `第 ${currentSet} / ${config.sets} 组`;

    const currExName = getExerciseName(currentSet);
    const hasNextSet = currentSet < config.sets;
    const nextExName = hasNextSet ? getExerciseName(currentSet + 1) : '';

    if (phase === 'idle') {
      currentExerciseEl.textContent = `第 1 组：${getExerciseName(1)}`;
      nextExerciseEl.textContent = config.sets > 1 ? `下一组：${getExerciseName(2)}` : '共 1 组训练';
    } else if (phase === 'prep') {
      currentExerciseEl.textContent = `即将开始：${currExName}`;
      nextExerciseEl.textContent = hasNextSet ? `之后：${nextExName}` : '最后一组准备';
    } else if (phase === 'work') {
      currentExerciseEl.textContent = currExName;
      nextExerciseEl.textContent = hasNextSet ? `下一组：${nextExName}` : '最后一组，加油！';
    } else if (phase === 'rest') {
      currentExerciseEl.textContent = `休息中`;
      nextExerciseEl.textContent = hasNextSet ? `下一组准备：${nextExName}` : '';
    } else if (phase === 'done') {
      currentExerciseEl.textContent = '全部动作已完成';
      nextExerciseEl.textContent = `累计完成 ${config.sets} 组训练`;
    }

    const progress = phaseTotalSeconds > 0 ? remainingSeconds / phaseTotalSeconds : 0;
    const offset = RING_CIRCUMFERENCE * (1 - progress);
    ringProgress.style.strokeDashoffset = offset;

    if (phase === 'done') {
      startPauseBtn.textContent = '再来一轮';
    } else {
      startPauseBtn.textContent = isRunning ? '暂停' : (phase === 'idle' ? '开始运动' : '继续');
    }

    if (phase === 'idle' || phase === 'done') {
      settingsPanel.classList.remove('disabled');
    } else {
      settingsPanel.classList.add('disabled');
    }
  }

  function enterPhase(newPhase) {
    phase = newPhase;
    const style = VOICE_STYLES[voiceStyleSelect.value] || VOICE_STYLES.coach;

    if (newPhase === 'prep') {
      phaseTotalSeconds = config.prep;
      remainingSeconds = config.prep;
      speak(style.prep(getExerciseName(1)));
    } else if (newPhase === 'work') {
      phaseTotalSeconds = config.work;
      remainingSeconds = config.work;
      playPhaseStartSound('work');
      speak(style.work(currentSet, config.sets, getExerciseName(currentSet)));
    } else if (newPhase === 'rest') {
      phaseTotalSeconds = config.rest;
      remainingSeconds = config.rest;
      playPhaseStartSound('rest');
      const nextEx = currentSet < config.sets ? getExerciseName(currentSet + 1) : '';
      speak(style.rest(nextEx));
    } else if (newPhase === 'done') {
      phaseTotalSeconds = 1;
      remainingSeconds = 0;
      stopTimer();
      playPhaseStartSound('done');
      speak(style.done());
    }
    updateUI();
  }

  function advanceNextPhase() {
    if (phase === 'idle') {
      currentSet = 1;
      if (config.prep > 0) {
        enterPhase('prep');
      } else {
        enterPhase('work');
      }
    } else if (phase === 'prep') {
      enterPhase('work');
    } else if (phase === 'work') {
      if (currentSet < config.sets) {
        if (config.rest > 0) {
          enterPhase('rest');
        } else {
          currentSet += 1;
          enterPhase('work');
        }
      } else {
        enterPhase('done');
      }
    } else if (phase === 'rest') {
      currentSet += 1;
      enterPhase('work');
    }
  }

  function tick() {
    const style = VOICE_STYLES[voiceStyleSelect.value] || VOICE_STYLES.coach;

    if (remainingSeconds > 1) {
      remainingSeconds -= 1;

      if (phase === 'work' && phaseTotalSeconds >= 20 && remainingSeconds === Math.floor(phaseTotalSeconds / 2)) {
        speak(style.halfway(), false);
      }

      if (remainingSeconds <= 3) {
        playCountdownBeep();
        speak(style.countdown(remainingSeconds), true);
      }

      updateUI();
    } else {
      advanceNextPhase();
    }
  }

  function startTimer() {
    initAudio();
    if (phase === 'done') {
      resetTimer();
    }
    if (phase === 'idle') {
      advanceNextPhase();
    }
    isRunning = true;
    requestWakeLock();
    updateUI();

    clearInterval(timerInterval);
    timerInterval = setInterval(tick, 1000);
  }

  function stopTimer() {
    isRunning = false;
    clearInterval(timerInterval);
    timerInterval = null;
    releaseWakeLock();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    updateUI();
  }

  function resetTimer() {
    stopTimer();
    phase = 'idle';
    currentSet = 1;
    syncConfigFromInputs(false);
  }

  // --- 事件绑定 ---
  startPauseBtn.addEventListener('click', () => {
    if (isRunning) {
      stopTimer();
    } else {
      startTimer();
    }
  });

  resetBtn.addEventListener('click', resetTimer);

  skipBtn.addEventListener('click', () => {
    if (phase === 'idle' || phase === 'done') return;
    advanceNextPhase();
  });

  document.querySelectorAll('.step-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const step = parseInt(btn.getAttribute('data-step'), 10);
      const input = document.getElementById(targetId);
      const currentVal = parseInt(input.value, 10) || 0;
      const minVal = parseInt(input.min, 10);
      const maxVal = parseInt(input.max, 10);
      const nextVal = Math.min(maxVal, Math.max(minVal, currentVal + step));
      input.value = nextVal;
      syncConfigFromInputs(targetId === 'setsInput');
      saveCurrentStateToStorage();
    });
  });

  [prepInput, workInput, restInput, setsInput].forEach(input => {
    input.addEventListener('change', () => {
      syncConfigFromInputs(input.id === 'setsInput');
      saveCurrentStateToStorage();
    });
  });

  fillCopyBtn.addEventListener('click', () => {
    const firstVal = exerciseNames[0] || '动作 1';
    for (let i = 0; i < config.sets; i++) {
      exerciseNames[i] = firstVal;
    }
    renderExerciseInputs();
    updateUI();
    saveCurrentStateToStorage();
  });

  // 备选词分类切换
  categoryTabs.querySelectorAll('.cat-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      categoryTabs.querySelectorAll('.cat-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderExerciseChips(tab.getAttribute('data-cat'));
    });
  });

  // 收藏自定义方案
  savePlanBtn.addEventListener('click', () => {
    const rawName = planNameInput.value.trim();
    const planName = rawName || `自定义训练 ${savedPlans.length + 1}`;
    const newPlan = {
      name: planName,
      config: { ...config },
      exercises: exerciseNames.slice(0, config.sets)
    };
    savedPlans.unshift(newPlan);
    planNameInput.value = '';
    persistSavedPlans();
  });

  // 语音设置变更自动记忆
  [voiceStyleSelect, voiceToggle, beepToggle].forEach(el => {
    el.addEventListener('change', saveCurrentStateToStorage);
  });

  testVoiceBtn.addEventListener('click', () => {
    const style = VOICE_STYLES[voiceStyleSelect.value] || VOICE_STYLES.coach;
    speak(style.sample, true);
  });

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const presetKey = btn.getAttribute('data-preset');
      const data = PRESETS[presetKey];
      if (!data) return;
      applyPlanData(data);
    });
  });

  // --- 启动初始化 ---
  loadSavedPlansFromStorage();
  loadLastStateFromStorage();
  renderExerciseChips('cardio');
  syncConfigFromInputs(true);
})();
