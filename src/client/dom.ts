// The page skeleton (everything inside #app) and the elements the game keeps hold of.
// Importing this file builds the page, so main.ts imports it after every other module.
import { BUILD } from '../bots/replay';
import { mainMenuHtml } from './menu';

document.getElementById('app')!.innerHTML = `
  <div id="topbar"></div>
  <div id="view">
    <canvas id="game"></canvas>
    <div id="debugbanner"></div>
    <div id="sidebanner"></div>
    <div id="toasts"></div>
    <div id="replaybar"></div>
    <div id="arttest" hidden></div>
    <div id="dock"><div id="llmpanel" hidden></div><div id="notes"></div></div>
  </div>
  <div id="bottom">
    <canvas id="minimap" width="220" height="151"></canvas>
    <div id="info"></div>
    <div id="commands"></div>
    <div id="morecue" hidden>▼ 往下捲還有按鈕</div>
  </div>
  <div id="mainmenu" hidden></div>
  <div id="overlay"><div class="card"></div></div>`;

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const canvas = $<HTMLCanvasElement>('game');
export const minimap = $<HTMLCanvasElement>('minimap');
export const topbar = $('topbar');
topbar.innerHTML = '<span id="stats"></span><span id="sides"></span><span class="grow"></span><span id="controls"></span>';
export const sidesEl = $('sides');
export const statsEl = $('stats');
export const controlsEl = $('controls');
export const info = $('info');
export const commands = $('commands');
export const moreCue = $('morecue');
moreCue.addEventListener('click', () => commands.scrollBy({ top: commands.clientHeight * 0.7, behavior: 'smooth' }));
commands.addEventListener('scroll', () => {
  const more = commands.scrollHeight - commands.scrollTop - commands.clientHeight > 4;
  commands.classList.toggle('more', more);
  moreCue.hidden = !more;
});
export const toasts = $('toasts');
export const overlay = $('overlay');
export const overlayCard = overlay.querySelector('.card') as HTMLElement;
export const debugBanner = $('debugbanner');
export const sideBanner = $('sidebanner');
export const replayBar = $('replaybar');
export const notesEl = $('notes');
export const llmPanel = $('llmpanel');
export const mainMenu = $('mainmenu');
mainMenu.innerHTML = mainMenuHtml(BUILD);
export const mmPanel = $('mmPanel');
replayBar.innerHTML = `
  <span class="tag">重播中</span>
  <button data-action="pause" id="rbPlay"></button>
  ${[1, 2, 4, 8].map((v) => `<button data-action="speed" data-v="${v}">${v}×</button>`).join('')}
  <input id="rbSlider" type="range" min="0" value="0" step="20">
  <span id="rbTime"></span>
  <button data-action="takeOver" title="從目前這一刻開始自己操作，電腦接手另一方">接手繼續玩</button>
  <button data-action="exitPlayback">離開重播</button>`;
export const rbSlider = $<HTMLInputElement>('rbSlider');
