// The game's mark and wordmark, drawn in the same flat vector style as the battlefield.
// Two sides' arrows meet at a node in the middle: the proxy — an AI — between them.
// "PROXY WAR" is the working title (the code name) until there is an official one.

const BLUE = '#4da3ff';
const RED = '#ff6b57';
const GOLD = '#ffc83d';
const INK = '#14120e';

/** The emblem alone (square). */
export const EMBLEM_SVG = `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="lgShield" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a4431"/><stop offset="1" stop-color="#1d2318"/>
    </linearGradient>
  </defs>
  <polygon points="60,4 108,30 108,90 60,116 12,90 12,30" fill="url(#lgShield)" stroke="#8f957f" stroke-width="3"/>
  <polygon points="60,14 99,35 99,85 60,106 21,85 21,35" fill="none" stroke="#5b6650" stroke-width="1.5"/>
  <!-- circuit traces from the node -->
  <g stroke="${GOLD}" stroke-width="2.2" fill="none" opacity="0.85" stroke-linecap="round">
    <path d="M60 46 V30 H70"/><path d="M60 74 V90 H50"/>
    <circle cx="72" cy="30" r="2.6" fill="${GOLD}"/><circle cx="48" cy="90" r="2.6" fill="${GOLD}"/>
  </g>
  <!-- blue advances from the left, red from the right, both into the node -->
  <path d="M48 60 L31 45 L31 54 L17 54 L17 66 L31 66 L31 75 Z" fill="${BLUE}"/>
  <path d="M72 60 L89 45 L89 54 L103 54 L103 66 L89 66 L89 75 Z" fill="${RED}"/>
  <!-- the proxy -->
  <rect x="51" y="51" width="18" height="18" transform="rotate(45 60 60)" fill="${INK}" stroke="${GOLD}" stroke-width="3"/>
  <circle cx="60" cy="60" r="3.4" fill="${GOLD}"/>
</svg>`;

/** Emblem with the wordmark, for the main menu. */
export const LOGO_HTML = `<div class="logo">
  <div class="logo-mark">${EMBLEM_SVG}</div>
  <div class="logo-words">
    <div class="logo-title"><span style="color:${BLUE}">PROXY</span> <span style="color:${RED}">WAR</span></div>
    <div class="logo-sub">代理戰爭<span class="logo-code">開發代號</span></div>
  </div>
</div>`;
