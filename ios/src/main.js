import { enamel, stars } from './art.js';
import { icon, stripes } from './icons.js';
import { Table } from './table.js';
import { makeView } from './view.js';
import { Motion, native, send } from './controls.js';

const $ = (id) => document.getElementById(id);
const sheet = $('sheet'),
  home = $('home'),
  table = $('table');
document.querySelectorAll('[data-ic]').forEach((el) => (el.outerHTML = icon(el.dataset.ic)));
document.querySelector('[data-mark]').outerHTML = stripes;
enamel($('ball'));
stars($('sky'));
const prefers = matchMedia('(prefers-reduced-motion: reduce)');
const settings = {
  best: 0,
  high: false,
  spin: false,
  mode: 'follow',
  reduce: false,
  sound: true,
  haptics: true,
  gain: 85,
};
try {
  const saved = window.ball8Settings || JSON.parse(localStorage.getItem('ball8-v1') || '{}');
  for (const key of Object.keys(settings)) {
    if (typeof saved[key] === typeof settings[key]) settings[key] = saved[key];
  }
  if (!['follow', 'gyro'].includes(settings.mode)) settings.mode = 'follow';
  settings.gain = Math.max(30, Math.min(130, settings.gain));
} catch {}
// A temporary system preference must never overwrite the player's choice.
let reduceChoice = settings.reduce;
const fmt = (x) =>
  String(x)
    .padStart(6, '0')
    .replace(/(\d)(?=(\d{3})+$)/g, '$1,');
const cameraButtons = () => document.querySelectorAll('.mode button');
function refresh() {
  const value = { ...settings, reduce: reduceChoice };
  settings.reduce = prefers.matches || reduceChoice;
  try {
    localStorage.setItem('ball8-v1', JSON.stringify(value));
  } catch {}
  send('preferences', { value });
  $('best').textContent = fmt(settings.best);
  document.body.classList.toggle('reduced', settings.reduce);
  const s = document.querySelector('#home [data-act="sound"]');
  s.innerHTML = icon(settings.sound ? 'sound' : 'mute');
  s.setAttribute('aria-pressed', settings.sound);
  cameraButtons().forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.act === settings.mode));
  $('recenter').hidden = !motion.active;
}
prefers.addEventListener('change', () => {
  refresh();
  if (panel === 'settings') setup();
});
let enterTime = 0,
  state = 'home',
  panel = '',
  view,
  playerScore = 0,
  number = 1,
  now = 0,
  frameID = 0,
  chargeAt = null,
  lastCue = 0,
  launchID = null,
  context,
  outTime = 0,
  record = false;
const voices = new Set();
const hands = [new Set(), new Set()];
function vibrate(type) {
  if (settings.haptics) send('impact', { type });
}
function audioReady() {
  if (!settings.sound) return;
  try {
    context ??= new AudioContext();
    // After a call or Siri, WebKit can report "interrupted" instead of "suspended".
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {}
}
// Short synthesized contact transients. No backing track or external audio.
function impact(freq = 220, len = 0.068, shape = 'sine') {
  if (!settings.sound || !context || context.state !== 'running') return;
  const osc = context.createOscillator(),
    env = context.createGain(),
    t = context.currentTime;
  osc.type = shape;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + len);
  env.gain.setValueAtTime(0.001, t);
  env.gain.exponentialRampToValueAtTime(0.14, t + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(env).connect(context.destination);
  voices.add(env);
  osc.onended = () => {
    env.disconnect();
    voices.delete(env);
  };
  osc.start();
  osc.stop(t + len + 0.01);
}
let eventTimer;
function toast(txt, delay = 750) {
  clearTimeout(eventTimer);
  $('event').textContent = txt;
  eventTimer = setTimeout(() => ($('event').textContent = ''), delay);
}
let model;
const playButton = document.querySelector('#home [data-act=start]');
playButton.disabled = true;
playButton.innerHTML = 'LOADING…';
Table.create()
  .then((game) => {
    model = game;
    playButton.innerHTML = icon('play') + 'PLAY';
    playButton.disabled = false;
  })
  .catch((error) => {
    console.error(error);
    playButton.disabled = false;
    playButton.innerHTML = 'RETRY LOADING';
    playButton.dataset.act = 'reload';
  });

function feedback(events) {
  for (const e of events) {
    switch (e.type) {
      case 'target':
      case 'bumper':
      case 'ramp':
        toast((e.name ? e.name + '  ' : '') + '+' + e.points, e.name ? 800 : 440);
        impact(e.type === 'ramp' ? 1040 : e.type === 'target' ? 620 : 910, 0.12);
        vibrate(e.type === 'target' ? 'target' : 'bumper');
        break;
      case 'flipper-hit':
        vibrate('save');
        impact(325, 0.09, 'triangle');
        break;
      case 'wall':
        if (e.speed > 3) impact(160, 0.06, 'triangle');
        if (e.speed > 12) vibrate('wall');
        break;
      case 'drain':
        vibrate('drain');
        impact(114, 0.32, 'triangle');
        break;
    }
  }
}
function endInput() {
  hands.forEach((h, i) => {
    h.clear();

    $(i ? 'right' : 'left').classList.remove('active');
  });
  model?.release();
  chargeAt = launchID = null;
  $('launch').lastElementChild.textContent = 'HOLD TO LAUNCH';
  $('power').style.clipPath = 'inset(0 100% 0 0)';
}
function freeze() {
  cancelAnimationFrame(frameID);
  motion.stop();
  endInput();
  now = 0;
  frameID = 0;
  if (model) model.sim.paused = true;
  view?.suspend();
  // A suspended tone would otherwise finish when play starts again.
  voices.forEach((env) => env.disconnect());
  voices.clear();
  if (context?.state === 'running') context.suspend().catch(() => {});
}
function modal(id, html) {
  panel = id;
  sheet.innerHTML = html;
  sheet.scrollTop = 0;
  if (!sheet.open) sheet.showModal();
  sheet.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
  refresh();
}
function close() {
  panel = '';
  sheet.close();
  refresh();
}
const label = (t) => '<div class="kicker">' + stripes + t + '</div>';
const heading = (t) => '<h1 id="sheetTitle">' + t + '</h1>';
const xButton =
  '<button class="round" aria-label="Close" data-act="close">' + icon('close') + '</button>';
const button = (act, title, ic = '', type = 'primary') =>
  '<button class="' + type + '" data-act="' + act + '">' + (ic ? icon(ic) : '') + title + '</button>';
const desc = (ic, t, x) => '<li>' + icon(ic) + '<p><strong>' + t + '</strong>' + x + '</p></li>';
function main() {
  freeze();
  state = 'home';
  table.hidden = true;
  home.hidden = false;
  close();
  toast('');
}
function setup() {
  const toggle = (key, title) =>
    '<button role="switch" aria-checked="' +
    settings[key] +
    '" class="full" data-toggle="' +
    key +
    '">' +
    title +
    '<span class="switch"></span></button>';
  modal(
    'settings',
    xButton +
      label('PREFERENCES') +
      heading('SETTINGS') +
      toggle('sound', 'Sound effects') +
      (native ? toggle('haptics', 'Haptics') : '') +
      toggle('reduce', 'Reduce motion') +
      toggle('high', 'High graphics') +
      toggle('spin', 'Surprise spin') +
      '<label class="range" for="gain"><span>Gyro sensitivity <output id="gainValue">' +
      settings.gain +
      '%</output></span><input type="range" min="30" max="130" step="5" value="' +
      settings.gain +
      '" id="gain"></label>' +
      '<p class="notes">High graphics adds shadows and glow. Surprise spin has a 5% chance per launch in Follow ball. Reduce motion disables spin and flashes.</p>' +
      button('licenses', 'Open source licenses', '', 'text') +
      button('close', 'Done'),
  );
  if (prefers.matches) {
    const control = sheet.querySelector('[data-toggle=reduce]');
    control.disabled = true;
    control.firstChild.textContent = 'Reduce motion (system)';
  }
  $('gain').oninput = (e) => {
    settings.gain = +e.target.value;
    $('gainValue').textContent = settings.gain + '%';
    refresh();
  };
}
function help() {
  modal(
    'help',
    xButton +
      label('NIGHT MARKET') +
      heading('HOW TO PLAY') +
      '<ul class="steps">' +
      desc(
        'bolt',
        'Launch three balls',
        'Hold and release to launch. Take the left, wire and sky ramps for 1,000, 1,500 and 2,500 points.',
      ) +
      desc(
        'flip',
        'Watch the return cue',
        'Tap the indicated side as the ball returns. The same thumbs control the flippers on both decks.',
      ) +
      desc(
        'gyro',
        'Look around',
        'With Gyro look, turn your phone to look left or right. Center view resets your grip. Movement never steers the ball.',
      ) +
      desc(
        'pause',
        'Take a break',
        'Pause to change the camera or adjust sensitivity. Your best score stays on this device.',
      ) +
      '</ul>' +
      button('close', 'Got it'),
  );
}
// The last ball is out, but the final score is not on screen yet.
const ending = () => state === 'drop' && model.sim.phase === 'over';
function pause() {
  if (state === 'home' || state === 'over') return;
  if (ending()) {
    completeGame();
    return;
  }
  freeze();
  modal(
    'pause',
    label('NIGHT MARKET') +
      heading('PAUSED') +
      '<div class="summary"><div><small>SCORE</small><b>' +
      fmt(playerScore) +
      '</b></div><div><small>BALL</small><b>' +
      number +
      ' / 3</b></div></div>' +
      '<small>CAMERA</small>' +
      document.querySelector('.mode').outerHTML +
      '<button class="full" data-act="settings"><span>' +
      icon('gear') +
      'Settings</span>' +
      icon('arrow') +
      '</button>' +
      button('continue', 'Resume', 'play') +
      button('quit', 'End game', 'home', 'text'),
  );
}
const phoneArt =
  '<svg class="phone" viewBox="0 0 272 174" fill="none" aria-hidden="true"><defs><radialGradient id="wash"><stop stop-color="#257693" stop-opacity=".65"/><stop offset="1" stop-color="#257693" stop-opacity="0"/></radialGradient></defs><ellipse cx="136" cy="90" rx="134" ry="81" fill="url(#wash)"/><g stroke="#7aeeef" stroke-width="1.5"><ellipse cx="136" cy="88" rx="102" ry="32" stroke-opacity=".5" stroke-dasharray="3 6"/><ellipse cx="136" cy="88" rx="122" ry="44" stroke-opacity=".34"/><g transform="rotate(14 136 87)"><rect x="98" y="10" width="76" height="152" rx="14" stroke-width="2.5" fill="#0a1525"/><rect x="104" y="16" width="64" height="140" rx="10" fill="#192e40" stroke-opacity=".35"/><path d="M128 24h16m-19 126h22" stroke-width="3" stroke-linecap="round"/></g><circle cx="136" cy="87" r="19" stroke="#fff4db" stroke-width="2"/><path d="M136 61v14m0 24v14m-26-26h14m24 0h14" stroke="#fff4db" stroke-width="2.5"/><circle cx="136" cy="87" r="3" fill="#ff6c22" stroke="none"/><path d="M14 88q0 36 97 44m50 0q97-8 97-44m-10 9 10-11 8 11M5 97l9-11 10 11" stroke="#ff7e3c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
const motion = new Motion(
  () => {
    if (panel !== 'gyro') return;
    $('liveStatus').textContent = 'Motion ready';
    $('enable').disabled = false;
    $('enable').innerHTML = icon('eye') + 'Center view';
    $('enable').dataset.act = 'calibrate';
  },
  (text) => {
    if (ending()) {
      pause();
      return;
    }
    if (panel !== 'gyro') calibrate();
    motion.stop();
    $('liveStatus').textContent = text;
    $('liveStatus').className = 'error';
    $('enable').disabled = false;
    $('enable').textContent = 'Retry motion';
    $('enable').dataset.act = 'enable';
  },
  settings,
);
window.ball8Motion = (gen, yaw, pitch, ...axes) => {
  if (motion.gen === gen) motion.input(yaw, pitch, gen, axes.length ? axes : undefined);
};
window.ball8MotionError = (gen) => {
  if (gen === motion.gen) motion.onError('Motion unavailable. Try again or use Follow ball.');
};
function calibrate() {
  freeze();
  modal(
    'gyro',
    xButton +
      label('GYRO LOOK') +
      heading('CENTER YOUR VIEW') +
      phoneArt +
      '<p>Hold your phone in your playing position. Turn to look around while the horizon stays level.</p>' +
      '<div id="liveStatus" role="status">Motion stays on this device.</div>' +
      '<button id="enable" class="primary" data-act="enable">' +
      icon('gyro') +
      'Enable motion</button>' +
      button('fallback', 'Use Follow ball', 'eye', 'text'),
  );
}
function enter() {
  close();
  home.hidden = true;
  table.hidden = false;
  audioReady();
  try {
    if (!view) {
      view = makeView($('world'), motion, settings, toast);
      const canvas = $('world').querySelector('canvas');
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (!table.hidden && !sheet.open) pause();
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (!table.hidden) view.resize();
      });
    }
  } catch (e) {
    freeze();
    console.error(e);
    modal(
      'error',
      heading('3D UNAVAILABLE') +
        '<p>Enable WebGL 2 or try Safari on your iPhone.</p>' +
        button('home', 'Back to menu'),
    );
    return;
  }
  view.resize();
  view.resetLook();
  model.sim.paused = false;
  now = 0;
  enterTime = performance.now();
  if (state === 'home' || state === 'over') {
    model.start();
    playerScore = 0;
    number = 1;
    $('score').textContent = fmt(0);
    serve();
  }
  cancelAnimationFrame(frameID);
  frameID = requestAnimationFrame(loop);
}
function begin() {
  if (settings.mode === 'gyro') calibrate();
  else enter();
}
function serve() {
  state = 'serve';
  view.reset();
  enterTime = performance.now();
  if (motion.active) motion.center();
  lastCue = 0;
  endInput();
  toast('');
  $('count').textContent = number;
  $('flippers').hidden = true;
  $('serve').hidden = false;
  $('cue').hidden = true;
}
function completeGame() {
  state = 'over';
  freeze();
  modal(
    'over',
    label(record ? 'NEW PERSONAL BEST' : 'NIGHT MARKET') +
      heading('GAME OVER') +
      '<small>FINAL SCORE</small><h1 class="scoreBig">' +
      fmt(playerScore) +
      '</h1>' +
      '<div class="best" style="justify-content:flex-start">' +
      icon('trophy') +
      'BEST <b>' +
      fmt(settings.best) +
      '</b></div>' +
      button('start', 'Play again', 'replay') +
      button('home', 'Main menu', 'home', 'text'),
  );
}
function power(t) {
  return Math.min(1, Math.max(0, (t - chargeAt) / 1100));
}
function loop(t) {
  if (sheet.open || state === 'over' || state === 'home') return;
  const frameMs = now ? Math.max(0, t - now) : 0;
  const dt = Math.min(0.1, frameMs / 1000);
  now = t;
  const sim = model.sim;
  model.update(dt);
  if (playerScore !== sim.score) {
    playerScore = sim.score;
    $('score').textContent = fmt(playerScore);
  }
  feedback(sim.events);
  if ((sim.phase === 'draining' || sim.phase === 'over') && state !== 'drop') {
    endInput();
    state = 'drop';
    outTime = 0;
    if (sim.phase === 'over') {
      // Save now. iOS can close the app before the final score appears.
      record = playerScore > settings.best;
      settings.best = Math.max(settings.best, playerScore);
      refresh();
    }
    toast('BALL OUT', 790);
    $('cue').hidden = true;
    $('flippers').hidden = true;
  }
  if (sim.phase === 'ready' && state === 'drop') {
    number = 4 - sim.balls;
    serve();
  }
  if (state === 'live' && sim.phase === 'playing') {
    const cue = model.cue();
    if (cue !== lastCue) {
      $('cue').hidden = !cue;
      $('cue').innerHTML =
        cue === 'danger'
          ? 'WATCH THE DRAIN'
          : cue === 'both'
            ? 'BOTH FLIPPERS'
            : cue === 'left'
              ? icon('left') + ' LEFT FLIPPER'
              : 'RIGHT FLIPPER ' + icon('arrow');
      if (cue && cue !== 'danger') impact(cue === 'left' ? 410 : cue === 'right' ? 810 : 600, 0.09);
      lastCue = cue;
    }
  }
  if (chargeAt !== null) $('power').style.clipPath = 'inset(0 ' + (100 - 100 * power(t)) + '% 0 0)';
  view.frame(sim, dt, frameMs);
  sim.events.length = 0;
  // Match the pause after the first two balls. Without it, a flipper tap could
  // land on Play again and skip the final score.
  if (sim.phase === 'over' && (outTime += dt) > 0.9) {
    completeGame();
    return;
  }
  if (state === 'serve' && chargeAt === null && !motion.active && t - enterTime > 850) {
    now = 0;
    frameID = 0;
    return;
  }
  frameID = requestAnimationFrame(loop);
}
function charge(id) {
  if (state !== 'serve' || launchID !== null || sheet.open) return;
  audioReady();
  if (!frameID) frameID = requestAnimationFrame(loop);
  launchID = id;
  chargeAt = performance.now();
  $('launch').lastElementChild.textContent = 'RELEASE TO LAUNCH';
  vibrate('flipper');
}
function shoot(id, cancel = false) {
  if (id !== launchID || chargeAt === null) return;
  const p = power(performance.now());
  endInput();
  if (cancel || sheet.open || state !== 'serve') return;
  model.sim.launch(p);
  state = 'live';
  $('serve').hidden = true;
  $('flippers').hidden = false;
  impact(300, 0.16, 'triangle');
  vibrate('bumper');
}
function flipper(i, id, on) {
  if (sheet.open || state !== 'live') return;
  const set = hands[i];
  on ? set.add(id) : set.delete(id);
  if (!model.pressed[i] && set.size) {
    impact(225, 0.054, 'triangle');
    vibrate('flipper');
  }
  model.flip(i, set.size > 0);
  $(i ? 'right' : 'left').classList.toggle('active', model.pressed[i]);
}
['launch', 'left', 'right'].forEach((id, i) => {
  const b = $(id);
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    if (i) flipper(i - 1, e.pointerId, true);
    else charge(e.pointerId);
  };
  function release(e) {
    if (i) flipper(i - 1, e.pointerId, false);
    else shoot(e.pointerId, e.type !== 'pointerup');
  }
  b.onlostpointercapture = b.onpointercancel = b.onpointerup = release;
  b.onclick = (e) => {
    if (e.detail !== 0) return;
    if (i) {
      flipper(i - 1, 'ax', true);
      setTimeout(() => flipper(i - 1, 'ax', false), 150);
    } else {
      charge('ax');
      shoot('ax');
    }
  };
});
function back() {
  if (panel === 'over' || panel === 'error') {
    main();
    return;
  }
  if (panel === 'licenses') {
    setup();
    return;
  }
  if (panel === 'pause') {
    begin();
    return;
  }
  motion.stop();
  if (state === 'home') close();
  else if (state === 'over') main();
  else pause();
}
sheet.oncancel = (e) => {
  e.preventDefault();
  back();
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.toggle) {
    let k = b.dataset.toggle;
    if (k === 'reduce' && prefers.matches) return;
    settings[k] = !settings[k];
    if (k === 'reduce') reduceChoice = settings.reduce;
    b.setAttribute('aria-checked', settings[k]);
    refresh();
    return;
  }
  switch (b.dataset.act) {
    case 'reload':
      location.reload();
      break;
    case 'start':
    case 'continue':
      begin();
      break;
    case 'pause':
      pause();
      break;
    case 'close':
      back();
      break;
    case 'home':
      main();
      break;
    case 'quit':
      modal(
        'quit',
        label('NIGHT MARKET') +
          heading('END THIS GAME?') +
          '<p>Your current run will be lost. Your previous best will stay saved.</p>' +
          button('home', 'End game') +
          button('pause', 'Keep playing', '', 'text'),
      );
      break;
    case 'sound':
      settings.sound = !settings.sound;
      refresh();
      audioReady();
      if (settings.sound) impact();
      break;
    case 'settings':
      setup();
      break;
    case 'licenses':
      modal(
        'licenses',
        xButton +
          heading('LICENSES') +
          '<pre id="notices" style="white-space:pre-wrap;font:13px/1.55 var(--mono)"></pre>',
      );
      $('notices').textContent = $('thirdParty').content.textContent;
      break;
    case 'help':
      help();
      break;
    case 'gyro':
    case 'follow':
      settings.mode = b.dataset.act;
      refresh();
      break;
    case 'fallback':
      motion.stop();
      settings.mode = 'follow';
      enter();
      break;
    case 'center':
      if (motion.center()) {
        view.resetLook();
        toast('CENTERED', 500);
      }
      break;
    case 'calibrate':
      if (motion.center()) enter();
      break;
    case 'enable':
      b.disabled = true;
      $('liveStatus').textContent = 'Waiting for motion…';
      $('liveStatus').className = '';
      motion.start();
      break;
  }
});
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.repeat) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    pause();
    return;
  }
  if (state === 'home') return;
  if (e.target.closest?.('button:focus-visible') && e.code === 'Space' && e.target.id !== 'launch')
    return;
  if (e.code === 'Space') {
    e.preventDefault();
    charge('key');
  }
  if (['ArrowLeft', 'KeyA'].includes(e.code)) flipper(0, e.code, true);
  if (['ArrowRight', 'KeyD'].includes(e.code)) flipper(1, e.code, true);
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space') shoot('key');
  flipper(0, e.code, false);
  flipper(1, e.code, false);
});
window.ball8Pause = () => {
  if (panel === 'gyro') calibrate();
  else if (!sheet.open) pause();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) window.ball8Pause();
});
window.addEventListener('pagehide', window.ball8Pause);
window.addEventListener('blur', () => {
  // A browser permission prompt can blur the calibration screen.
  if (!sheet.open) pause();
});
window.addEventListener('resize', () => {
  if (!table.hidden && view) {
    view.resize();
    view.frame(model.sim, 0, 0);
  }
});
window.addEventListener('orientationchange', () => {
  if (!motion.active) return;
  if (ending()) pause();
  else calibrate();
});
refresh();
