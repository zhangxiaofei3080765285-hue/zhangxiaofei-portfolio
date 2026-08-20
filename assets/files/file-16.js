const canvas = document.getElementById('game-canvas');
const stage = document.getElementById('game-stage');
const ctx = canvas.getContext('2d');
const startScreen = document.getElementById('start-screen');
const pauseBadge = document.getElementById('pause-badge');
const startButton = document.getElementById('start-btn');
const scoreEl = document.getElementById('score');
const timeEl = document.getElementById('time');
const comboEl = document.getElementById('combo');
const missionCountEl = document.getElementById('mission-count');
const missionProgressEl = document.getElementById('mission-progress');
const stageMessage = document.getElementById('stage-message');
const highScoreEl = document.getElementById('high-score');
const soundBtn = document.getElementById('sound-btn');
const currentPlayerEl = document.getElementById('current-player');
const usernameModal = document.getElementById('username-modal');
const usernameForm = document.getElementById('username-form');
const usernameInput = document.getElementById('username-input');
const usernameError = document.getElementById('username-error');
const modalNote = document.getElementById('modal-note');
const changePlayerBtn = document.getElementById('change-player-btn');
const refreshBoardBtn = document.getElementById('refresh-board');
const leaderboardList = document.getElementById('leaderboard-list');
const boardStatus = document.getElementById('board-status');

const config = window.STARLIGHT_CONFIG || {};
const localPlayerKey = 'starlight-player';
const localBoardKey = 'starlight-local-leaderboard';
const hasCloudLeaderboard = Boolean(config.supabaseUrl && config.supabaseAnonKey);
const gameDuration = 45;

const state = {
  running: false,
  paused: false,
  score: 0,
  time: gameDuration,
  elapsed: 0,
  combo: 0,
  maxCombo: 0,
  caught: 0,
  misses: 0,
  playerX: 0,
  playerY: 0,
  items: [],
  particles: [],
  stars: [],
  keys: new Set(),
  lastTime: 0,
  spawnTimer: 0,
  timer: 0,
  sound: true,
  player: null,
  best: Number(localStorage.getItem('starlight-best') || 0)
};

let audioContext;

function width() { return stage.clientWidth; }
function height() { return stage.clientHeight; }
function random(min, max) { return Math.random() * (max - min) + min; }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function normaliseUsername(username) { return username.trim().toLocaleLowerCase(); }
function createToken() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function resize() {
  const rect = stage.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = rect.width * ratio;
  canvas.height = rect.height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  state.playerX = state.playerX || rect.width / 2;
  state.playerY = state.playerY || rect.height - 42;
  state.playerX = clamp(state.playerX, 35, Math.max(35, rect.width - 35));
  state.playerY = clamp(state.playerY, 35, Math.max(35, rect.height - 30));
}

function makeBackground() {
  state.stars = Array.from({ length: 70 }, () => ({
    x: random(0, width()), y: random(0, height()), r: random(.4, 1.6), a: random(.15, .7), tw: random(0, 6.3)
  }));
}

function setScore() {
  scoreEl.textContent = String(state.score).padStart(4, '0');
  timeEl.textContent = state.time;
  comboEl.textContent = state.combo;
  missionCountEl.textContent = `${Math.min(state.caught, 20)} / 20`;
  missionProgressEl.style.width = `${Math.min(state.caught / 20 * 100, 100)}%`;
  highScoreEl.textContent = `最高分 ${Math.max(state.best, state.score)}`;
}

function beep(freq = 440, duration = .06) {
  if (!state.sound) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = freq;
    oscillator.type = 'sine';
    gain.gain.setValueAtTime(.045, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (error) {
    // Audio is optional and can be blocked by browser autoplay rules.
  }
}

function readLocalBoard() {
  try { return JSON.parse(localStorage.getItem(localBoardKey) || '[]'); } catch (error) { return []; }
}

function writeLocalBoard(records) {
  localStorage.setItem(localBoardKey, JSON.stringify(records.slice(0, 100)));
}

const leaderboard = {
  async request(functionName, body = {}) {
    const response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${functionName}`, {
      method: 'POST',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`leaderboard request failed: ${response.status}`);
    return response.json();
  },

  async claim(username) {
    const key = normaliseUsername(username);
    const token = createToken();
    if (hasCloudLeaderboard) {
      const result = await this.request('claim_game_username', { p_username: username.trim(), p_token: token });
      if (!result.ok) throw new Error(result.error === 'taken' ? '这个用户名已经被使用，请换一个。' : '用户名注册失败，请稍后再试。');
      return { name: username.trim(), key, token, mode: 'cloud' };
    }
    const records = readLocalBoard();
    if (records.some(record => record.usernameKey === key && (!state.player || record.usernameKey !== state.player.key))) {
      throw new Error('这个用户名已经在本机使用，请换一个。');
    }
    return { name: username.trim(), key, token, mode: 'local' };
  },

  async get() {
    if (hasCloudLeaderboard) {
      const rows = await this.request('get_game_leaderboard');
      return rows.map(row => ({ username: row.username, usernameKey: row.username_key, score: row.score, updatedAt: row.updated_at }));
    }
    return readLocalBoard().sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt).slice(0, 100);
  },

  async submit(player, score) {
    if (!player || score <= 0) return;
    if (hasCloudLeaderboard) {
      await this.request('submit_game_score', { p_username_key: player.key, p_token: player.token, p_score: score });
      return;
    }
    const records = readLocalBoard();
    const current = records.find(record => record.usernameKey === player.key);
    if (current) {
      current.score = Math.max(current.score, score);
      current.updatedAt = Date.now();
    } else {
      records.push({ username: player.name, usernameKey: player.key, score, updatedAt: Date.now() });
    }
    writeLocalBoard(records.sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt));
  }
};

function setBoardStatus(message, offline = false) {
  boardStatus.classList.toggle('offline', offline);
  boardStatus.innerHTML = `<span class="status-dot"></span><span>${message}</span>`;
}

function renderLeaderboard(records) {
  const rows = records.slice().sort((a, b) => b.score - a.score || (a.updatedAt || 0) - (b.updatedAt || 0)).slice(0, 100);
  if (!rows.length) {
    leaderboardList.innerHTML = '<div class="empty-board">还没有玩家成绩。<br>成为第一个登上榜单的人吧。</div>';
    return;
  }
  leaderboardList.innerHTML = rows.map((record, index) => {
    const isCurrent = state.player && record.usernameKey === state.player.key;
    return `<div class="rank-row${isCurrent ? ' current' : ''}"><span class="rank-number">${index + 1}</span><span class="rank-name">${escapeHtml(record.username)}</span><span class="rank-score">${record.score}</span></div>`;
  }).join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

async function refreshLeaderboard() {
  setBoardStatus(hasCloudLeaderboard ? '在线榜单同步中…' : '本机演示榜 · 未配置云端', !hasCloudLeaderboard);
  try {
    const records = await leaderboard.get();
    renderLeaderboard(records);
    setBoardStatus(hasCloudLeaderboard ? '在线榜单 · 实时同步' : '本机演示榜 · 配置云端后共享', !hasCloudLeaderboard);
  } catch (error) {
    renderLeaderboard(readLocalBoard());
    setBoardStatus('在线榜单暂时不可用 · 显示本机榜', true);
  }
}

function showUsernameModal(isChanging = false) {
  usernameModal.classList.remove('hidden');
  usernameModal.setAttribute('aria-hidden', 'false');
  usernameError.textContent = '';
  usernameInput.value = isChanging && state.player ? state.player.name : '';
  modalNote.textContent = hasCloudLeaderboard ? '用户名会在所有玩家之间保持唯一。' : '当前是本机演示榜；配置云端后，所有玩家共享同一榜单。';
  window.setTimeout(() => usernameInput.focus(), 30);
}

function hideUsernameModal() {
  usernameModal.classList.add('hidden');
  usernameModal.setAttribute('aria-hidden', 'true');
}

function restorePlayer() {
  try {
    const player = JSON.parse(localStorage.getItem(localPlayerKey) || 'null');
    return player && player.mode === (hasCloudLeaderboard ? 'cloud' : 'local') ? player : null;
  } catch (error) { return null; }
}

function setPlayer(player) {
  state.player = player;
  localStorage.setItem(localPlayerKey, JSON.stringify(player));
  currentPlayerEl.textContent = player.name;
  state.best = Number(localStorage.getItem(`starlight-best-${player.key}`) || 0);
  setScore();
}

async function handleUsernameSubmit(event) {
  event.preventDefault();
  const username = usernameInput.value.trim();
  const length = Array.from(username).length;
  if (length < 2 || length > 16) { usernameError.textContent = '用户名需要 2–16 个字符。'; return; }
  if (!/^[\p{L}\p{N}_-]+$/u.test(username)) { usernameError.textContent = '只能使用中文、字母、数字、下划线或短横线。'; return; }
  if (state.player && normaliseUsername(username) === state.player.key) { hideUsernameModal(); return; }
  const submit = usernameForm.querySelector('button');
  submit.disabled = true;
  usernameError.textContent = '';
  try {
    const player = await leaderboard.claim(username);
    setPlayer(player);
    hideUsernameModal();
    await refreshLeaderboard();
  } catch (error) {
    usernameError.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}

function startGame() {
  if (!state.player) { showUsernameModal(); return; }
  state.running = true;
  state.paused = false;
  state.score = 0;
  state.time = gameDuration;
  state.elapsed = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.caught = 0;
  state.misses = 0;
  state.items = [];
  state.particles = [];
  state.spawnTimer = 0;
  state.timer = 0;
  state.playerX = width() / 2;
  state.playerY = height() - 42;
  startScreen.querySelector('.small-kicker').textContent = 'READY WHEN YOU ARE';
  startScreen.querySelector('h2').innerHTML = '准备好接住<br><span>第一束星光了吗？</span>';
  startScreen.querySelector('p:not(.small-kicker)').textContent = '星星 +10 分 · 黑洞 -10 分';
  startScreen.classList.add('hidden');
  pauseBadge.classList.remove('show');
  stageMessage.textContent = '收集星光中';
  setScore();
  beep(660, .11);
  state.lastTime = performance.now();
  requestAnimationFrame(loop);
}

async function endGame() {
  state.running = false;
  state.paused = false;
  state.best = Math.max(state.best, state.score);
  localStorage.setItem(`starlight-best-${state.player.key}`, state.best);
  localStorage.setItem('starlight-best', state.best);
  highScoreEl.textContent = `最高分 ${state.best}`;
  stageMessage.textContent = '排行榜更新中';
  startButton.innerHTML = '再来一局 <span>↻</span>';
  startScreen.querySelector('h2').innerHTML = `本局获得 <span>${state.score} 分</span>`;
  startScreen.querySelector('.small-kicker').textContent = 'ROUND COMPLETE';
  startScreen.querySelector('p:not(.small-kicker)').textContent = `接住 ${state.caught} 颗星星 · 连击峰值 ${state.maxCombo}x`;
  startScreen.classList.remove('hidden');
  beep(220, .25);
  try { await leaderboard.submit(state.player, state.score); } catch (error) { /* The local score remains available if the cloud is offline. */ }
  await refreshLeaderboard();
  stageMessage.textContent = '本局结束';
}

function spawn() {
  const isHole = Math.random() < .18;
  state.items.push({
    x: random(26, width() - 26), y: -24, r: isHole ? 13 : random(10, 14),
    speed: random(105, 160), type: isHole ? 'hole' : 'star', rot: random(0, Math.PI), spin: random(-2, 2)
  });
}

function burst(x, y, color) {
  for (let index = 0; index < 12; index += 1) state.particles.push({ x, y, vx: random(-90, 90), vy: random(-120, 20), life: random(.35, .7), max: .7, color, r: random(1, 3) });
}

function draw(timestamp) {
  ctx.clearRect(0, 0, width(), height());
  const gradient = ctx.createRadialGradient(width() * .5, height() * .25, 0, width() * .5, height() * .25, height() * .8);
  gradient.addColorStop(0, '#26205d');
  gradient.addColorStop(1, '#090c2b');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width(), height());
  state.stars.forEach(star => {
    ctx.globalAlpha = star.a * (.72 + .28 * Math.sin(timestamp / 600 + star.tw));
    ctx.fillStyle = '#a9d8ff';
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  state.particles.forEach(particle => {
    ctx.globalAlpha = Math.max(0, particle.life / particle.max);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  state.items.forEach(item => drawItem(item));
  drawPlayer();
}

function drawItem(item) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(item.rot);
  if (item.type === 'star') {
    ctx.shadowColor = '#72e7f4';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#8df0ff';
    ctx.beginPath();
    for (let index = 0; index < 10; index += 1) {
      const angle = -Math.PI / 2 + index * Math.PI / 5;
      const radius = index % 2 ? item.r * .42 : item.r;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = .8;
    ctx.beginPath();
    ctx.arc(-2, -3, 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.shadowColor = '#ff70b8';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ff70b8';
    ctx.beginPath();
    ctx.arc(0, 0, item.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd2ec';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, item.r * .6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#2b163f';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer() {
  ctx.save();
  ctx.translate(state.playerX, state.playerY);
  ctx.shadowColor = '#72e7f4';
  ctx.shadowBlur = 25;
  ctx.fillStyle = '#72e7f4';
  ctx.beginPath();
  ctx.moveTo(-30, 10);
  ctx.quadraticCurveTo(-25, -8, 0, -17);
  ctx.quadraticCurveTo(25, -8, 30, 10);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#111535';
  ctx.beginPath();
  ctx.moveTo(-23, 6);
  ctx.quadraticCurveTo(-18, -4, 0, -11);
  ctx.quadraticCurveTo(18, -4, 23, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d9fbff';
  ctx.globalAlpha = .8;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ff70b8';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function movePlayer(deltaTime) {
  let xDirection = 0;
  let yDirection = 0;
  if (state.keys.has('ArrowLeft') || state.keys.has('a')) xDirection -= 1;
  if (state.keys.has('ArrowRight') || state.keys.has('d')) xDirection += 1;
  if (state.keys.has('ArrowUp') || state.keys.has('w')) yDirection -= 1;
  if (state.keys.has('ArrowDown') || state.keys.has('s')) yDirection += 1;
  const directionLength = Math.hypot(xDirection, yDirection) || 1;
  const moveSpeed = 280;
  state.playerX = clamp(state.playerX + xDirection / directionLength * moveSpeed * deltaTime, 35, width() - 35);
  state.playerY = clamp(state.playerY + yDirection / directionLength * moveSpeed * deltaTime, 32, height() - 30);
}

function update(deltaTime) {
  state.elapsed += deltaTime;
  state.timer += deltaTime;
  state.spawnTimer += deltaTime;
  state.time = Math.max(0, gameDuration - Math.floor(state.elapsed));

  movePlayer(deltaTime);
  const speedMultiplier = 1 + Math.min(state.elapsed / gameDuration, 1) * 1.45;
  const spawnInterval = Math.max(.29, .58 - state.elapsed * .0045);
  if (state.spawnTimer >= spawnInterval) {
    spawn();
    state.spawnTimer = 0;
  }
  state.items.forEach(item => {
    item.y += item.speed * speedMultiplier * deltaTime;
    item.rot += item.spin * deltaTime;
  });

  for (let index = state.items.length - 1; index >= 0; index -= 1) {
    const item = state.items[index];
    if (Math.hypot(item.x - state.playerX, item.y - state.playerY) < item.r + 30) {
      if (item.type === 'star') {
        state.caught += 1;
        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        state.score += 10 + Math.min(state.combo, 10) * 2;
        burst(item.x, item.y, '#72e7f4');
        beep(580 + state.combo * 20, .06);
      } else {
        state.misses += 1;
        state.combo = 0;
        state.score = Math.max(0, state.score - 10);
        burst(item.x, item.y, '#ff70b8');
        beep(130, .13);
      }
      state.items.splice(index, 1);
      setScore();
      continue;
    }
    if (item.y > height() + 30) {
      if (item.type === 'star') state.combo = 0;
      state.items.splice(index, 1);
      setScore();
    }
  }
  state.particles.forEach(particle => {
    particle.x += particle.vx * deltaTime;
    particle.y += particle.vy * deltaTime;
    particle.vy += 250 * deltaTime;
    particle.life -= deltaTime;
  });
  state.particles = state.particles.filter(particle => particle.life > 0);
  if (state.time <= 0) return false;
  setScore();
  return true;
}

function loop(timestamp) {
  if (!state.running) return;
  const deltaTime = Math.min((timestamp - state.lastTime) / 1000, .05);
  state.lastTime = timestamp;
  if (!state.paused && !update(deltaTime)) {
    draw(timestamp);
    endGame();
    return;
  }
  draw(timestamp);
  requestAnimationFrame(loop);
}

function moveToPointer(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  state.playerX = clamp(clientX - rect.left, 35, width() - 35);
  state.playerY = clamp(clientY - rect.top, 32, height() - 30);
}

window.addEventListener('resize', () => { resize(); makeBackground(); });
document.addEventListener('keydown', event => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', ' '].includes(key)) event.preventDefault();
  if (key === ' ' && state.running) {
    state.paused = !state.paused;
    pauseBadge.classList.toggle('show', state.paused);
    stageMessage.textContent = state.paused ? '已暂停' : '收集星光中';
    return;
  }
  state.keys.add(key);
});
document.addEventListener('keyup', event => state.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
canvas.addEventListener('pointerdown', event => { moveToPointer(event.clientX, event.clientY); canvas.setPointerCapture?.(event.pointerId); });
canvas.addEventListener('pointermove', event => { if (event.buttons || event.pointerType === 'touch') moveToPointer(event.clientX, event.clientY); });
startButton.addEventListener('click', startGame);
soundBtn.addEventListener('click', () => {
  state.sound = !state.sound;
  soundBtn.classList.toggle('off', !state.sound);
  soundBtn.querySelector('span').textContent = state.sound ? 'ON' : 'OFF';
});
usernameForm.addEventListener('submit', handleUsernameSubmit);
changePlayerBtn.addEventListener('click', () => showUsernameModal(true));
refreshBoardBtn.addEventListener('click', refreshLeaderboard);

resize();
makeBackground();
setScore();
draw(0);

(async function initialise() {
  const player = restorePlayer();
  if (player) {
    setPlayer(player);
    hideUsernameModal();
  } else {
    showUsernameModal();
  }
  await refreshLeaderboard();
})();
