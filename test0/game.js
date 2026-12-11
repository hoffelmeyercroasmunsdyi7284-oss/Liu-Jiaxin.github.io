(function () {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const CELL = 30;

  const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
  };

  const COLORS = {
    I: '#22d3ee', O: '#ffd166', T: '#a78bfa', S: '#4ade80',
    Z: '#fb7185', J: '#60a5fa', L: '#fb923c'
  };

  const boardCanvas = document.getElementById('board');
  const ctx = boardCanvas.getContext('2d');
  const nextCanvas = document.getElementById('nextCanvas');
  const nextCtx = nextCanvas.getContext('2d');
  const holdCanvas = document.getElementById('holdCanvas');
  const holdCtx = holdCanvas.getContext('2d');

  const ui = {
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    level: document.getElementById('level'),
    lines: document.getElementById('lines'),
    overlay: document.getElementById('overlay'),
    kicker: document.getElementById('overlayKicker'),
    title: document.getElementById('overlayTitle'),
    text: document.getElementById('overlayText'),
    startBtn: document.getElementById('startBtn'),
    soundBtn: document.getElementById('soundBtn'),
    pauseBtn: document.getElementById('pauseBtn')
  };

  let board, current, queue, bag, heldType, canHold;
  let score, lines, level, best = 0;
  let started = false, paused = false, gameOver = false;
  let dropAccumulator = 0, lockTimer = 0, lockResets = 0;
  let softDropping = false, lastTime = 0;
  let soundOn = true, audioCtx = null;

  try { best = parseInt(localStorage.getItem('tetris-best'), 10) || 0; } catch (e) { best = 0; }

  function makeBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function takeFromBag() {
    if (!bag.length) bag = shuffle(['I', 'O', 'T', 'S', 'Z', 'J', 'L']);
    return bag.pop();
  }

  function collides(piece, px, py, matrix) {
    const m = matrix || piece.matrix;
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const bx = px + x;
        const by = py + y;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && board[by][bx]) return true;
      }
    }
    return false;
  }

  function spawn(type) {
    const matrix = SHAPES[type].map(row => row.slice());
    current = {
      type: type,
      matrix: matrix,
      x: Math.floor((COLS - matrix.length) / 2),
      y: 0
    };
    canHold = true;
    lockTimer = 0;
    lockResets = 0;
    dropAccumulator = 0;
    if (collides(current, current.x, current.y)) endGame();
  }

  function resetLock() {
    if (lockResets < 15) {
      lockTimer = 0;
      lockResets++;
    }
  }

  function move(dx) {
    if (!current || paused || gameOver) return;
    if (!collides(current, current.x + dx, current.y)) {
      current.x += dx;
      resetLock();
      sfx('move');
    }
  }

  function rotate(dir) {
    if (!current || paused || gameOver) return;
    const old = current.matrix;
    const n = old.length;
    const next = old.map(row => row.slice());
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        next[y][x] = dir > 0 ? old[n - 1 - x][y] : old[x][n - 1 - y];
      }
    }
    const kicks = [0, -1, 1, -2, 2];
    for (let i = 0; i < kicks.length; i++) {
      if (!collides(current, current.x + kicks[i], current.y, next)) {
        current.x += kicks[i];
        current.matrix = next;
        resetLock();
        sfx('rotate');
        return;
      }
    }
  }

  function stepDown() {
    if (!current || gameOver || paused) return;
    if (!collides(current, current.x, current.y + 1)) {
      current.y++;
      if (softDropping) score += 1;
      updateHUD();
    }
  }

  function hardDrop() {
    if (!current || paused || gameOver) return;
    let dropped = 0;
    while (!collides(current, current.x, current.y + 1)) {
      current.y++;
      dropped++;
    }
    score += dropped * 2;
    updateHUD();
    sfx('drop');
    lockPiece();
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(Boolean)) {
        board.splice(y, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        y++;
      }
    }
    if (!cleared) return;
    const points = [0, 100, 300, 500, 800];
    score += (points[cleared] || 800) * level;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    updateHUD();
    sfx('clear');
  }

  function lockPiece() {
    if (!current) return;
    const m = current.matrix;
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const by = current.y + y;
        if (by >= 0) board[by][current.x + x] = current.type;
      }
    }
    clearLines();
    const nextType = queue.shift();
    queue.push(takeFromBag());
    spawn(nextType);
    drawNext();
  }

  function holdPiece() {
    if (!current || !canHold || paused || gameOver) return;
    const type = current.type;
    if (heldType) {
      const swap = heldType;
      heldType = type;
      spawn(swap);
    } else {
      heldType = type;
      const nextType = queue.shift();
      queue.push(takeFromBag());
      spawn(nextType);
      drawNext();
    }
    canHold = false;
    drawHold();
    sfx('hold');
  }

  function updateHUD() {
    ui.score.textContent = score.toLocaleString('en-US');
    ui.best.textContent = best.toLocaleString('en-US');
    ui.level.textContent = level;
    ui.lines.textContent = lines;
  }

  function showOverlay(kicker, title, text, button) {
    ui.kicker.textContent = kicker;
    ui.title.textContent = title;
    ui.text.innerHTML = text;
    ui.startBtn.textContent = button;
    ui.overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    ui.overlay.classList.add('hidden');
  }

  function startGame() {
    board = makeBoard();
    bag = [];
    queue = [];
    for (let i = 0; i < 5; i++) queue.push(takeFromBag());
    heldType = null;
    score = 0;
    lines = 0;
    level = 1;
    started = true;
    paused = false;
    gameOver = false;
    dropAccumulator = 0;
    softDropping = false;
    canHold = true;
    updateHUD();
    spawn(queue.shift());
    queue.push(takeFromBag());
    drawNext();
    drawHold();
    hideOverlay();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }

  function togglePause() {
    if (!started || gameOver) return;
    paused = !paused;
    ui.pauseBtn.textContent = paused ? '▶' : 'Ⅱ';
    if (paused) {
      showOverlay('PAUSED', '已暂停', '休息一下，随时可以继续。', '继续游戏');
    } else {
      hideOverlay();
      lastTime = performance.now();
    }
  }

  function endGame() {
    gameOver = true;
    started = false;
    if (score > best) {
      best = score;
      try { localStorage.setItem('tetris-best', String(best)); } catch (e) {}
    }
    updateHUD();
    showOverlay('GAME OVER', '游戏结束', '本次得分 <strong style="color:#59e1c8">' + score.toLocaleString('en-US') + '</strong><br>最高分 ' + best.toLocaleString('en-US'), '再来一局');
    sfx('over');
  }

  function roundRect(c, x, y, w, h, r) {
    if (c.roundRect) {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      return;
    }
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawCell(c, px, py, size, color, ghost) {
    c.save();
    c.globalAlpha = ghost ? 0.22 : 1;
    c.fillStyle = color;
    roundRect(c, px + 1, py + 1, size - 2, size - 2, Math.max(2, size * 0.14));
    c.fill();
    if (!ghost) {
      c.fillStyle = 'rgba(255,255,255,0.20)';
      roundRect(c, px + 3, py + 3, size - 6, (size - 6) * 0.32, 2);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(px + 4, py + size - 6, size - 8, 3);
    }
    c.restore();
  }

  function drawMatrix(c, type, matrix, ox, oy, size, ghost) {
    for (let y = 0; y < matrix.length; y++) {
      for (let x = 0; x < matrix[y].length; x++) {
        if (!matrix[y][x]) continue;
        drawCell(c, ox + x * size, oy + y * size, size, COLORS[type], ghost);
      }
    }
  }

  function drawBoard() {
    ctx.fillStyle = '#080d19';
    ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * CELL + 0.5, 0);
      ctx.lineTo(x * CELL + 0.5, ROWS * CELL);
      ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * CELL + 0.5);
      ctx.lineTo(COLS * CELL, y * CELL + 0.5);
      ctx.stroke();
    }

    if (!board) return;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (board[y][x]) drawCell(ctx, x * CELL, y * CELL, CELL, COLORS[board[y][x]], false);
      }
    }

    if (!current) return;

    let ghostY = current.y;
    while (!collides(current, current.x, ghostY + 1)) ghostY++;
    if (ghostY !== current.y) {
      drawMatrix(ctx, current.type, current.matrix, current.x * CELL, ghostY * CELL, CELL, true);
    }
    drawMatrix(ctx, current.type, current.matrix, current.x * CELL, current.y * CELL, CELL, false);
  }

  function drawHold() {
    holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
    if (!heldType) return;
    const m = SHAPES[heldType];
    const size = 20;
    const w = m.length * size;
    const h = m.length * size;
    drawMatrix(holdCtx, heldType, m, (holdCanvas.width - w) / 2, (holdCanvas.height - h) / 2, size, false);
  }

  function drawNext() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!queue) return;
    const slotH = 72;
    const size = 20;
    for (let i = 0; i < Math.min(4, queue.length); i++) {
      const type = queue[i];
      const m = SHAPES[type];
      const w = m.length * size;
      const h = m.length * size;
      const ox = (nextCanvas.width - w) / 2;
      const oy = i * slotH + (slotH - h) / 2;
      drawMatrix(nextCtx, type, m, ox, oy, size, false);
    }
  }

  function sfx(kind) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') return;
      const freqs = {
        move: 180, rotate: 300, drop: 110, clear: 660, hold: 420, over: 90
      };
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = kind === 'clear' ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(freqs[kind] || 220, audioCtx.currentTime);
      if (kind === 'clear') osc.frequency.exponentialRampToValueAtTime(990, audioCtx.currentTime + 0.12);
      if (kind === 'over') osc.frequency.exponentialRampToValueAtTime(45, audioCtx.currentTime + 0.35);
      gain.gain.setValueAtTime(0.045, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (kind === 'over' ? 0.35 : 0.09));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (kind === 'over' ? 0.36 : 0.1));
    } catch (e) {}
  }

  function handleAction(action) {
    if (!started || paused || gameOver) return;
    switch (action) {
      case 'left': move(-1); break;
      case 'right': move(1); break;
      case 'down': stepDown(); break;
      case 'rotate': rotate(1); break;
      case 'drop': hardDrop(); break;
      case 'hold': holdPiece(); break;
    }
  }

  function loop(time) {
    const dt = Math.min(time - lastTime, 100);
    lastTime = time;
    if (started && !paused && !gameOver) {
      const interval = softDropping ? 45 : Math.max(70, 800 - (level - 1) * 65);
      dropAccumulator += dt;
      if (dropAccumulator >= interval) {
        dropAccumulator = 0;
        stepDown();
      }
      if (current && !collides(current, current.x, current.y + 1)) {
        lockTimer = 0;
      } else {
        lockTimer += dt;
        if (lockTimer >= 500) lockPiece();
      }
    }
    drawBoard();
    requestAnimationFrame(loop);
  }

  document.addEventListener('keydown', function (e) {
    const key = e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' ', 'Spacebar'].indexOf(key) !== -1) e.preventDefault();

    if (!started && !paused) {
      if (key === 'Enter' || key === ' ' || key === 'Spacebar') startGame();
      return;
    }
    if (key === 'p' || key === 'P' || key === 'Escape') { togglePause(); return; }
    if (key === 'r' || key === 'R') { startGame(); return; }
    if (paused || gameOver) {
      if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
        if (gameOver) startGame(); else togglePause();
      }
      return;
    }

    switch (key) {
      case 'ArrowLeft': move(-1); break;
      case 'ArrowRight': move(1); break;
      case 'ArrowDown': softDropping = true; stepDown(); break;
      case 'ArrowUp': case 'x': case 'X': rotate(1); break;
      case 'z': case 'Z': rotate(-1); break;
      case ' ': case 'Spacebar': hardDrop(); break;
      case 'c': case 'C': holdPiece(); break;
    }
  });

  document.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowDown') softDropping = false;
  });

  ui.startBtn.addEventListener('click', function () {
    if (paused) togglePause();
    else startGame();
  });

  ui.pauseBtn.addEventListener('click', togglePause);

  ui.soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    ui.soundBtn.classList.toggle('off', !soundOn);
    ui.soundBtn.textContent = soundOn ? '♪' : '♪';
    if (soundOn) sfx('rotate');
  });

  document.querySelectorAll('[data-action]').forEach(function (btn) {
    const action = btn.dataset.action;
    let delayTimer = null;
    let repeatTimer = null;
    const repeatable = action === 'left' || action === 'right' || action === 'down';

    function stop() {
      clearTimeout(delayTimer);
      clearInterval(repeatTimer);
      delayTimer = null;
      repeatTimer = null;
      if (action === 'down') softDropping = false;
    }

    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (action === 'down') softDropping = true;
      handleAction(action);
      if (repeatable) {
        delayTimer = setTimeout(function () {
          repeatTimer = setInterval(function () { handleAction(action); }, 70);
        }, 220);
      }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (evt) {
      btn.addEventListener(evt, stop);
    });
  });

  let touchStart = null;
  boardCanvas.addEventListener('touchstart', function (e) {
    if (!e.touches.length) return;
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });

  boardCanvas.addEventListener('touchend', function (e) {
    if (!touchStart || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStart.x;
    const dy = e.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) {
      handleAction(dx > 0 ? 'right' : 'left');
    } else if (dy < -40) {
      handleAction('drop');
    } else if (dy > 40) {
      for (let i = 0; i < 3; i++) handleAction('down');
    } else {
      handleAction('rotate');
    }
  }, { passive: true });

  window.addEventListener('blur', function () {
    softDropping = false;
    if (started && !paused && !gameOver) togglePause();
  });

  updateHUD();
  drawHold();
  drawNext();
  drawBoard();
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
