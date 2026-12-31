const shapes = {
  gear: '<path d="M10 3 10.6 1.8h2.8L14 3l.55 1.5 1.95.85 2.2-.8 1.9 2-1 2.25.7 1.75 2.3.85v2.4l-2.3.8-.76 1.8.86 2.1-2 2-2.1-.86-1.8.76-.8 2.1h-3l-.8-2.1-1.8-.76-2.1.86-2-2 .86-2.1-.76-1.8-2.1-.8V11l2.1-.8.76-1.8-.86-2.1 2-2 2.1.86 1.8-.76Z"/><circle cx="12" cy="12" r="3.7"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q3 4 0 8m3-11q5 7 0 14"/>',
  mute: '<path d="M2 9h4l5-4v14l-5-4H2zM16 9l6 6m0-6-6 6"/>',
  gyro: '<g transform="rotate(20 12 12)"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 19h2"/></g><path d="M5 5Q0 6 3 13m15 6q5-1 3-8"/>',
  eye: '<circle cx="12" cy="12" r="7.8"/><path d="M2 12h4m12 0h4M12 2v4m0 12v4"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  play: '<path stroke="none" fill="currentColor" d="M5 4q0-3 3-1l13 8q2 1 0 2L8 21q-3 2-3-1Z"/>',
  pause: '<path stroke-width="4.2" d="M8 5v14m8-14v14"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  trophy: '<path d="M6 3h12v5c0 9-12 9-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-4 1h8"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  replay: '<path d="M5 7a9 9 0 1 1-1.8 8M4 2v6h6"/>',
  home: '<path d="m2 11 10-9 10 9m-18-1v11h6v-6h4v6h6V10"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5 2.3Q12 12 12 14m0 3v.1"/>',
  bolt: '<path fill="currentColor" stroke="none" d="M11 2h9l-6 8h6L6 23l4-10H4Z"/>',
  flip: '<path d="M5 6a4 4 0 1 0-2 7l17 3a2.3 2.3 0 0 0 1.5-4Z" transform="translate(1,1) scale(.95)" fill="currentColor" stroke="none"/>',
  left: '<path d="M21 12H4m6-6-6 6 6 6"/>',
};
export const icon = (k) =>
  '<svg class="ic ' +
  k +
  '" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">' +
  shapes[k] +
  '</svg>';
export const stripes =
  '<svg aria-hidden="true" class="stripes" viewBox="0 0 40 20"><path fill="#59e6ed" d="M1 20 10 0h7L8 20Z"/><path fill="#ffebbd" d="M11 20 20 0h7l-9 20Z"/><path fill="#ff641f" d="M21 20 30 0h10l-9 20Z"/></svg>';
