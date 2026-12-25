// What each HUD button does. Every button carries data-action; input.ts sends the pressed element
// here. The actions are grouped by area; each group is a switch over its own action names.
import type { BuildingType, HeroId, Stance, UnitType } from '../sim/index';
import type { App } from './main';
import { mmPanel, overlay, overlayCard } from './dom';
import { settingsHtml } from './menu';
import { OPPONENTS, opponentName } from './opponents';
import { saveFile } from './save-file';
import { bigScreenHelpHtml, toggleFullscreen } from './screen';
import { fmtTime } from './text';
import { PLAYER_NAMES } from './view';

/** The title screen: pick a mode, open a panel, start a match. */
function titleActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'mmPlay':
      app.showMenuPanel('skirmish');
      return;
    case 'mmSettings':
      app.showMenuPanel('settings');
      return;
    case 'mmBack':
      if (app.inMenu) mmPanel.hidden = true;
      else app.renderGameMenu();
      return;
    case 'skStart':
      app.startSkirmish();
      return;
    case 'mmOnline':
      app.onlineRooms.openOnlineDialog();
      if (app.onlineRooms.lobbyBase && !app.onlineRooms.lobbyInfo) void app.onlineRooms.onlineConnect();
      return;
    case 'mmLlm':
      app.openLlmDialog();
      return;
    case 'mmVsAi':
      app.showMenuPanel('vsAi');
      return;
    case 'mmWatchAi':
      app.showMenuPanel('watch');
      return;
    case 'mmMore':
      app.showMenuPanel('more');
      return;
    case 'mmDesktop':
      app.showMenuPanel('desktop');
      return;
    case 'copySay':
      app.copy('我們來打一局 proxy-war', '已複製，到 Claude 桌面版的新對話貼上送出');
      return;
    case 'aiStart':
      app.startAiMatch();
      return;
    case 'mmReplay':
      app.showReplay();
      return;
    case 'mmHeroVs':
      app.showMenuPanel('heroVs');
      return;
    case 'hvStart':
      app.startHeroVersusFromPanel();
      return;
  }
}

/** The title screen's tools: editors, the hero test area, the art test, help. */
function toolActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'mmMapEditor':
      app.openEditor();
      return;
    case 'mmContentEditor':
      app.openContentEditor();
      return;
    case 'mmArtTest':
      app.showMenuPanel('art');
      return;
    case 'mmCharEditor':
      void app.openCharEditor();
      return;
    case 'mmSoundEditor':
      void app.openSoundEditor();
      return;
    case 'mmHeroLab':
      void app.openHeroLab();
      return;
    case 'mmSquad':
      void app.openHeroLab('squad');
      return;
    case 'mmArcade':
      void app.openHeroLab('squad', 'arcade');
      return;
    case 'mmHeroLanes':
      void app.openHeroLab('lanes');
      return;
    case 'artStart':
      void app.startArtTest();
      return;
    case 'artEnd':
      app.artOn = false;
      void app.setArt('classic', 'top');
      app.renderArtBar();
      return;
    case 'mmHelp':
      app.toggleHelp();
      return;
  }
}

/** The AI banner's buttons, full screen and the in-game menu. */
function menuActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'aiToComputer':
      app.handToComputer(Number(el.dataset.v));
      return;
    case 'aiRetry':
      app.llm?.commanders.find((c) => c.seat === Number(el.dataset.v))?.retry();
      return;
    case 'fullscreen':
      void toggleFullscreen().then((r) => {
        if (r !== 'refused') return;
        overlayCard.dataset.kind = 'bigscreen';
        overlayCard.innerHTML = bigScreenHelpHtml(app.hasClaudeApp === true, app.touch || matchMedia('(pointer: coarse)').matches);
        overlay.classList.add('show');
      });
      return;
    // ---- in-game menu ----
    case 'gameMenu':
      if (app.gameMenuOpen) app.closeGameMenu();
      else app.openGameMenu();
      return;
    case 'gmClose':
      app.closeGameMenu();
      return;
    case 'unitLook':
      app.unitLook.toggle();
      // (Drawn again, not opened again: opening it twice left the game paused after it was closed.)
      app.renderGameMenu();
      return;
    case 'toMenu':
      app.enterMenu();
      return;
    case 'settingsInGame':
      overlayCard.innerHTML = settingsHtml(app.settings);
      return;
  }
}

/** The match itself: pause, speed, whole-map view, opponent, sides, restart, a new map. */
function matchActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'pause':
      app.togglePause();
      break;
    case 'speed':
      if (app.remote) app.remote.control('speed', Number(el.dataset.v));
      else app.speed = Number(el.dataset.v);
      break;
    case 'reveal':
      if (app.remote) {
        app.remote.control('reveal');
        break;
      }
      app.revealAll = !app.revealAll;
      app.obs = app.observe();
      app.prev = null;
      if (app.gameMenuOpen) app.renderGameMenu();
      break;
    case 'opponent': {
      // Hero versus: the other side stays a hero with a commander; only how it plays changes.
      const list = app.heroDrive ? (['duo', 'duoRush'] as typeof OPPONENTS) : OPPONENTS;
      const i = list.indexOf(app.opponent);
      app.opponent = list[(i + 1) % list.length]!;
      app.rebuildBots();
      app.toast(`對手：${opponentName(app.opponent)}`);
      if (app.gameMenuOpen) app.renderGameMenu();
      break;
    }
    case 'spectate':
      app.spectate = !app.spectate;
      app.rebuildBots();
      app.toast(app.spectate ? '觀戰：雙方都由電腦操控' : '觀戰結束：你重新操控' + PLAYER_NAMES[app.pid]);
      if (app.gameMenuOpen) app.renderGameMenu();
      break;
    case 'switch':
      app.pid = (app.pid + 1) % app.state.players.length;
      app.selection.clear();
      app.pending = [];
      app.rebuildBots();
      app.obs = app.observe();
      app.prev = null;
      app.centerOnHq();
      app.toast(`現在操控：${PLAYER_NAMES[app.pid]}`);
      if (app.gameMenuOpen) app.renderGameMenu();
      break;
    case 'mapEditor':
      app.openEditor();
      break;
    case 'contentEditor':
      app.openContentEditor();
      break;
    case 'newMap':
      if (app.llm?.heroVs) app.heroVsAi.restart(false);
      else if (app.coop?.ownRoom) {
        app.leaveCoop();
        app.start((Math.random() * 1e9) | 0, app.customContent);
      } else if (app.remote) app.remote.control('restart');
      else app.start((Math.random() * 1e9) | 0, app.customContent);
      app.closeGameMenu(false);
      overlay.classList.remove('show');
      app.paused = false;
      break;
    case 'restart':
      if (app.llm?.heroVs) app.heroVsAi.restart(true);
      else if (app.coop?.ownRoom) {
        app.leaveCoop();
        app.start(app.seed, app.customContent, app.customMap);
      } else if (app.remote) app.remote.control('restart', app.seed);
      else app.start(app.seed, app.customContent, app.customMap);
      app.closeGameMenu(false);
      overlay.classList.remove('show');
      app.paused = false;
      break;
    case 'notes':
      app.showNotes = !app.showNotes;
      app.notesKey = '';
      break;
    case 'copySeed':
      app.copy(String(app.seed), '已複製種子');
      break;
  }
}

/** Online rooms, LLM matches and detachments handed to an AI. */
function aiActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'llm':
      app.openLlmDialog();
      break;
    case 'online':
      app.onlineRooms.openOnlineDialog();
      if (app.onlineRooms.lobbyBase && !app.onlineRooms.lobbyInfo) void app.onlineRooms.onlineConnect();
      break;
    case 'onlineConnect':
      void app.onlineRooms.onlineConnect();
      break;
    case 'onlineCreate':
      void app.onlineRooms.onlineCreate();
      break;
    case 'onlineJoin':
    case 'onlineWatch':
      app.onlineRooms.joinRoom(app.onlineRooms.lobbyBase, el.dataset.code!, a === 'onlineJoin' ? 'human' : 'spectator', Number(el.dataset.seat));
      break;
    case 'onlineLeave':
      app.onlineRooms.leaveOnline();
      break;
    case 'llmGo':
      app.llmGo();
      break;
    case 'llmSave':
      if (app.readLlmDialog()) {
        if (app.pendingDelegate.length) app.openDelegateDialog();
        else { app.closeDialog(); app.toast('已儲存 LLM 設定'); }
      }
      break;
    case 'llmSetup':
      app.openLlmDialog(true);
      break;
    case 'delegate':
      app.openDelegateDialog();
      break;
    case 'delegateGo':
      app.delegateGo();
      break;
    case 'assignDet': {
      const ids = app.selectedUnits().map((u) => u.id);
      const det = el.dataset.v === '' ? null : Number(el.dataset.v);
      if (ids.length) app.send({ type: 'assignUnits', unitIds: ids, detachmentId: det });
      app.toast(det === null ? `${ids.length} 個單位回到你手上` : `${ids.length} 個單位加入「${app.obs.detachments.find((d) => d.id === det)?.name ?? '?'}」`);
      break;
    }
    case 'llmModels':
      void app.llmModels();
      break;
    case 'llmLeave':
      app.leaveLlmMatch();
      break;
  }
}

/** Replays and reports: export, copy, save, play back, take over; closing dialogs. */
function replayActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'replay':
      if (app.remote && app.lost) {
        overlayCard.dataset.kind = 'lost';
        overlayCard.innerHTML = '<h3>匯出這一局</h3><p>這一局已經停止，遊戲那一邊的紀錄也跟著關掉了，沒辦法匯出。遇到問題時可以用「回報問題」。</p><p><button data-action="report">回報問題</button> <button data-action="closeOverlay">關閉</button></p>';
        overlay.classList.add('show');
        app.gameMenuOpen = false;
      } else if (app.remote) app.remote.control('export');
      else app.showReplay();
      break;
    case 'copyReplay': {
      const ta = overlayCard.querySelector('#replayOut') as HTMLTextAreaElement;
      ta.select();
      app.copy(ta.value, '已複製重播');
      break;
    }
    case 'playReplay':
    case 'jumpReplay': {
      const ta = overlayCard.querySelector('#replayIn') as HTMLTextAreaElement;
      app.startPlayback(ta.value, a === 'jumpReplay');
      break;
    }
    case 'takeOver':
      app.takeOver();
      break;
    case 'exitPlayback':
      app.enterMenu();
      app.toast('已離開重播');
      break;
    case 'closeOverlay':
      app.closeDialog();
      break;
    case 'help':
    case 'closeHelp':
      app.toggleHelp();
      break;
    case 'mmReport':
    case 'report':
      void app.showReport();
      break;
    case 'copyReport': {
      const ta = overlayCard.querySelector('#reportOut') as HTMLTextAreaElement;
      ta.select();
      app.copy(ta.value, '已複製，貼給 AI 就可以了');
      break;
    }
    case 'saveReport': {
      const ta = overlayCard.querySelector('#reportOut') as HTMLTextAreaElement;
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
      void saveFile(`proxy-war 問題回報 ${stamp}.txt`, ta.value).then((m) => m && app.toast(m, 4000));
      break;
    }
    case 'saveReplay':
    {
      // What the dialog shows: app page's log, or the server's record in an online room.
      const text = (overlayCard.querySelector('#replayOut') as HTMLTextAreaElement | null)?.value ?? app.replayJson();
      let r: { seed?: number; tick?: number } = {};
      try {
        r = JSON.parse(text) as typeof r;
      } catch {
        // keep the default name
      }
      void saveFile(`proxy-war-${r.seed ?? app.seed}-${fmtTime(r.tick ?? app.state.tick).replace(':', 'm')}s.json`, text).then((m) => m && app.toast(m, 4000));
    }
      break;
  }
}

/** Orders for the selection: production, movement modes, stances, building, hero picks and skills. */
function orderActions(app: App, el: HTMLElement, a: string | undefined): void {
  switch (a) {
    case 'produce':
      app.produce(Number(el.dataset.b), el.dataset.t as UnitType, app.shiftClick);
      break;
    case 'cancel':
      app.send({ type: 'cancelProduce', buildingId: Number(el.dataset.b) });
      break;
    case 'guard':
      app.setMode({ kind: 'guard' });
      break;
    case 'selectArmy':
      app.selectArmy();
      break;
    case 'deselect':
      app.selection.clear();
      break;
    case 'cancelMode':
      app.setMode({ kind: 'normal' });
      break;
    case 'attackMove':
      app.setMode({ kind: 'attackMove' });
      break;
    case 'stance': {
      const ids = app.selectedUnits().map((u) => u.id);
      if (ids.length) app.send({ type: 'setStance', unitIds: ids, stance: el.dataset.v as Stance });
      break;
    }
    case 'stop': {
      const ids = app.selectedUnits().map((u) => u.id);
      if (ids.length) app.send({ type: 'stop', unitIds: ids });
      break;
    }
    case 'build':
      app.beginBuild(el.dataset.t as BuildingType);
      break;
    case 'pickHero':
      app.send({ type: 'pickHero', hero: el.dataset.t as HeroId });
      break;
    case 'talent':
      app.send({ type: 'chooseTalent', option: Number(el.dataset.v) });
      break;
    case 'skill':
      app.castSkill(Number(el.dataset.v));
      break;
  }
}

/**
 * Run the action of a pressed button. An action name belongs to exactly one group, so the groups
 * are simply tried in turn and the others do nothing.
 */
export function onHudAction(app: App, el: HTMLElement): void {
  const a = el.dataset.action;
  if (app.heroDrive && !app.playback && app.heroDrive.action(el)) return;
  titleActions(app, el, a);
  toolActions(app, el, a);
  menuActions(app, el, a);
  matchActions(app, el, a);
  aiActions(app, el, a);
  replayActions(app, el, a);
  orderActions(app, el, a);
}
