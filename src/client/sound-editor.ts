// 音效編輯器: every sound in the game, played, pictured and changed — by sliders, by editing the
// recipe, by asking Claude in plain words, or by any other AI through copy and paste. Like the
// character editor, the sounds are data (src/audio/recipe.ts) kept in this browser.
import { check, FORMAT, length, scaled, type Recipe } from '../audio/recipe';
import { DEFAULT_SOUNDS, SLOTS, type Slot } from '../audio/sounds';
import { isCustom, isCustomSong, saveSong, saveSound, songFor, soundFor } from '../audio/store';
import { checkSong, MUSIC_FORMAT, songSeconds, type Song, type SongPlayer } from '../audio/music';
import { DEFAULT_SONGS, MUSIC_SLOTS } from '../audio/songs';
import { preview } from '../audio/game-music';
import { play, render, unlockAudio } from '../audio/synth';
import { claudeApp, isSampleError, sampleErrorText } from '../llm/claude-app';
import { esc } from './html';

export class SoundEditor {
  private root: HTMLElement;
  private id = SLOTS[0]!.id;
  /** A sound not kept yet (from Claude, or the sliders): played and shown until kept or dropped. */
  private draft: Recipe | null = null;
  private k = { volume: 1, pitch: 1, time: 1 };
  private busy: AbortController | null = null;
  /** Music (音樂 in the list): which song, its unsaved version, and what is playing. */
  private song: string | null = null;
  private songDraft: Song | null = null;
  private playing: SongPlayer | null = null;

  constructor(private onClose: () => void, private toast: (m: string) => void) {
    this.root = document.createElement('div');
    this.root.id = 'soundeditor';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="me-top"><b>音效編輯器</b><span class="ch-test">測試中</span>
        <span class="dim">遊戲裡的聲音都是即時合成的：點一個聲音試聽、調整，或描述你想要的樣子請 Claude 做。</span>
        <span class="grow"></span><button data-se="close">返回</button></div>
      <div class="me-body"><div class="ce-list" id="seList"></div><div class="se-main" id="seMain"></div></div>`;
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('pointerdown', () => unlockAudio());
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.k) {
        this.k[t.dataset.k as 'volume' | 'pitch' | 'time'] = Number(t.value);
        (t.nextElementSibling as HTMLElement).textContent = `${Math.round(Number(t.value) * 100)}%`;
      }
    });
    this.root.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.k) { this.draft = scaled(this.current(true), this.k); this.render(); this.play(); }
    });
  }

  get isOpen(): boolean { return !this.root.hidden; }

  open(): void {
    this.root.hidden = false;
    unlockAudio();
    this.render();
  }

  close(): void {
    this.busy?.abort();
    this.stopSong();
    this.root.hidden = true;
    this.onClose();
  }

  private slot(): Slot { return SLOTS.find((s) => s.id === this.id)!; }
  /** What plays now: the draft, else the kept sound (`base`: never the draft). */
  private current(base = false): Recipe { return (!base && this.draft) || soundFor(this.id) || DEFAULT_SOUNDS[this.id]!; }

  private q<T extends HTMLElement>(id: string): T { return this.root.querySelector('#' + id) as T; }

  private render(): void {
    let html = '';
    let group = '';
    for (const s of SLOTS) {
      if (s.group !== group) { group = s.group; html += `<div class="ce-group">${esc(group)}</div>`; }
      html += `<button data-se="pick:${s.id}" class="${!this.song && s.id === this.id ? 'on' : ''}">${esc(s.name)}${isCustom(s.id) ? ' <small title="已改過">●</small>' : ''}</button>`;
    }
    html += `<div class="ce-group">音樂</div>`;
    for (const m of MUSIC_SLOTS) html += `<button data-se="song:${m.id}" class="${m.id === this.song ? 'on' : ''}">${esc(m.name)}${isCustomSong(m.id) ? ' <small title="已改過">●</small>' : ''}</button>`;
    this.q('seList').innerHTML = html;
    if (this.song) { this.renderSong(); return; }
    const s = this.slot();
    const r = this.current();
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    this.q('seMain').innerHTML = `
      <h3>${esc(s.name)} ${this.draft ? '<span class="se-draft">（還沒存）</span>' : isCustom(s.id) ? '<span class="dim">（你改過的）</span>' : ''}</h3>
      <p class="dim">${esc(s.when)}</p>
      <p><button data-se="play" class="me-play">▶ 播放</button>
        ${this.draft ? '<button data-se="keep" class="me-play">存下來</button> <button data-se="drop">不要</button>' : ''}
        ${isCustom(s.id) && !this.draft ? '<button data-se="reset">恢復預設</button>' : ''}</p>
      <canvas id="seWave" width="560" height="90"></canvas>
      <p class="dim" id="seLen">${length(r).toFixed(2)} 秒・${r.layers.length} 層</p>
      <div class="se-sliders">
        <label>音量 <input type="range" min="0.2" max="2" step="0.05" value="${this.k.volume}" data-k="volume"><span>${pct(this.k.volume)}</span></label>
        <label>音高 <input type="range" min="0.5" max="2" step="0.05" value="${this.k.pitch}" data-k="pitch"><span>${pct(this.k.pitch)}</span></label>
        <label>長度 <input type="range" min="0.5" max="2" step="0.05" value="${this.k.time}" data-k="time"><span>${pct(this.k.time)}</span></label>
      </div>
      <h4>請 Claude 做</h4>
      <textarea id="seAsk" rows="2" placeholder="描述你想要的聲音，例如「更低沉，像金屬撞擊」「改成噁心的黏液聲」"></textarea>
      <p><button data-se="ask" ${this.busy ? 'disabled' : ''}>請 Claude 做</button> ${this.busy ? '<button data-se="stop">停止</button>' : ''} <span id="seSaid" class="dim"></span></p>
      <details><summary>完整資料</summary>
        <p class="dim">這個聲音的配方。可以直接修改，或貼上別人（或其他 AI）給的配方。</p>
        <textarea id="seJson" rows="8">${esc(JSON.stringify(r, null, 1))}</textarea>
        <p><button data-se="json">套用</button> <button data-se="copy">複製</button> <button data-se="copyAi" title="格式說明加上這個聲音，貼給任何 AI 請它幫忙做">複製給其他 AI</button></p>
      </details>`;
    void this.picture();
  }

  private songNow(base = false): Song { return (!base && this.songDraft) || songFor(this.song!) || DEFAULT_SONGS[this.song!]!; }

  private renderSong(): void {
    const m = MUSIC_SLOTS.find((x) => x.id === this.song)!;
    const s = this.songNow();
    const custom = isCustomSong(m.id);
    this.q('seMain').innerHTML = `
      <h3>音樂：${esc(m.name)} ${this.songDraft ? '<span class="se-draft">（還沒存）</span>' : custom ? '<span class="dim">（你改過的）</span>' : ''}</h3>
      <p class="dim">${esc(m.when)}</p>
      <p>${this.playing && !this.playing.done ? '<button data-se="songStop" class="me-play">■ 停止</button>' : '<button data-se="songPlay" class="me-play">▶ 播放</button>'}
        ${this.songDraft ? '<button data-se="songKeep" class="me-play">存下來</button> <button data-se="songDrop">不要</button>' : ''}
        ${custom && !this.songDraft ? '<button data-se="songReset">恢復預設</button>' : ''}</p>
      <p class="dim" id="seLen">${s.bpm} bpm・一輪 ${songSeconds(s).toFixed(1)} 秒・${s.tracks.length} 條音軌・${s.loop === false ? '只播一次' : '循環'}</p>
      <h4>請 Claude 做</h4>
      <textarea id="seAsk" rows="2" placeholder="描述你想要的音樂，例如「更陰森，加一點心跳般的低音」「節奏再快一點，像追逐」"></textarea>
      <p><button data-se="songAsk" ${this.busy ? 'disabled' : ''}>請 Claude 做</button> ${this.busy ? '<button data-se="stop">停止</button>' : ''} <span id="seSaid" class="dim"></span></p>
      <details><summary>完整資料</summary>
        <p class="dim">這首曲子的曲譜。可以直接修改，或貼上其他 AI 給的曲譜。</p>
        <textarea id="seJson" rows="10">${esc(JSON.stringify(s, null, 1))}</textarea>
        <p><button data-se="songJson">套用</button> <button data-se="songCopy">複製</button> <button data-se="songCopyAi" title="格式說明加上這首曲子，貼給任何 AI 請它幫忙做">複製給其他 AI</button></p>
      </details>`;
  }

  private stopSong(): void {
    this.playing?.stop(0.3);
    this.playing = null;
  }

  private playSong(): void {
    unlockAudio();
    this.stopSong();
    const go = () => { this.playing = preview(this.songNow()); return !!this.playing; };
    if (!go()) setTimeout(() => { if (!go()) this.toast('沒有聲音：請確認裝置沒有靜音、音量有開'); else this.render(); }, 150);
    this.root.dataset.played = String(Number(this.root.dataset.played ?? 0) + 1);
    this.render();
  }

  private onSong(k: string): boolean {
    switch (k) {
      case 'songPlay': this.playSong(); return true;
      case 'songStop': this.stopSong(); this.render(); return true;
      case 'songKeep':
        if (this.songDraft) saveSong(this.song!, this.songDraft);
        this.songDraft = null; this.render(); this.toast('存好了：遊戲裡會用這首音樂'); return true;
      case 'songDrop': this.songDraft = null; this.stopSong(); this.render(); return true;
      case 'songReset': saveSong(this.song!, null); this.render(); this.playSong(); return true;
      case 'songJson': {
        let r: unknown;
        try { r = JSON.parse(this.q<HTMLTextAreaElement>('seJson').value); } catch { this.toast('格式不對：不是完整的曲譜'); return true; }
        const errs = checkSong(r);
        if (errs.length) { this.toast(`這個曲譜有問題：${errs.slice(0, 2).join('；')}`); return true; }
        this.songDraft = r as Song; this.playSong(); return true;
      }
      case 'songCopy':
        void navigator.clipboard?.writeText(JSON.stringify(this.songNow())).then(() => this.toast('已複製'), () => this.toast('沒辦法複製'));
        return true;
      case 'songCopyAi': {
        const m = MUSIC_SLOTS.find((x) => x.id === this.song)!;
        const text = `請幫我改一首遊戲背景音樂。${MUSIC_FORMAT}\n\nThe song is "${m.name}": it plays ${m.when}. The game is a top-down sci-fi squad shooter against alien bugs in an infested base.\nCurrent song:\n${JSON.stringify(this.songNow())}\n\n我想要：（在這裡寫你想怎麼改）\n\nReply with ONLY the complete new song as one JSON object.`;
        void navigator.clipboard?.writeText(text).then(() => this.toast('已複製：貼給任何 AI，寫上想怎麼改，再把它回的曲譜貼回「完整資料」→「套用」'), () => this.toast('沒辦法複製，請改用「複製」'));
        return true;
      }
      case 'songAsk': void this.askSong(this.q<HTMLTextAreaElement>('seAsk').value.trim()); return true;
    }
    return false;
  }

  private async askSong(want: string): Promise<void> {
    if (this.busy) return;
    const sample = await claudeApp();
    if (!sample) { this.toast('要在 Claude 裡打開遊戲，才能請 Claude 做音樂'); return; }
    if (!want) { this.toast('先寫下想要什麼樣的音樂'); return; }
    const m = MUSIC_SLOTS.find((x) => x.id === this.song)!;
    this.busy = new AbortController();
    this.render();
    const said = () => this.root.querySelector('#seSaid');
    said()!.textContent = 'Claude 正在寫曲子，通常要二三十秒…';
    const prompt = `You write background music for a browser game: a top-down sci-fi squad shooter against alien bugs in an infested base.

${MUSIC_FORMAT}

The song is "${m.name}" — it plays ${m.when}.
Current song:
${JSON.stringify(this.songNow(true))}

The player asks (in Chinese, maybe): ${want}

Reply with ONLY one JSON object: {"say": "one short sentence in Traditional Chinese saying what the new music is like", "song": { ...the complete song... }}`;
    try {
      const r = await sample(prompt, { signal: this.busy.signal, modelTier: 'default', cache: false });
      const a = r.text.indexOf('{'), z = r.text.lastIndexOf('}');
      const parsed = JSON.parse(r.text.slice(a, z + 1)) as { say?: string; song?: Song };
      const errs = parsed.song ? checkSong(parsed.song) : ['回覆裡沒有曲子'];
      if (errs.length) throw new Error(errs.join('；'));
      this.busy = null;
      this.songDraft = parsed.song!;
      this.playSong();
      said()!.textContent = `Claude：${parsed.say ?? '寫好了'}（聽聽看，喜歡就按「存下來」）`;
    } catch (e) {
      this.busy = null;
      this.render();
      const msg = isSampleError(e) ? sampleErrorText(e) : e instanceof SyntaxError ? 'Claude 的回覆不完整，再試一次。' : e instanceof Error && e.name === 'AbortError' ? '已停止。' : `Claude 寫的曲子有問題（${e instanceof Error ? e.message : String(e)}），再試一次或換個說法。`;
      said()!.textContent = msg;
    }
  }

  /** The sound's shape: its loudness over time. */
  private async picture(): Promise<void> {
    const cv = this.root.querySelector('#seWave') as HTMLCanvasElement | null;
    if (!cv) return;
    const r = this.current();
    const secs = Math.max(0.2, length(r) + 0.05);
    let data: Float32Array | null = null;
    try { data = await render(r, secs); } catch { data = null; }
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#10140d'; g.fillRect(0, 0, cv.width, cv.height);
    if (!data) { cv.dataset.peak = '-1'; return; }
    g.fillStyle = '#7cc265';
    const mid = cv.height / 2;
    let peak = 0;
    const per = Math.max(1, Math.floor(data.length / cv.width));
    for (let x = 0; x < cv.width; x++) {
      let lo = 0, hi = 0;
      for (let i = x * per; i < Math.min(data.length, (x + 1) * per); i++) { const v = data[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      peak = Math.max(peak, hi, -lo);
      g.fillRect(x, mid - hi * mid * 0.95, 1, Math.max(1, (hi - lo) * mid * 0.95));
    }
    cv.dataset.peak = peak.toFixed(3);
    const len = this.root.querySelector('#seLen');
    if (len) len.textContent = `${length(r).toFixed(2)} 秒・${r.layers.length} 層`;
  }

  private play(): void {
    unlockAudio();
    // (The first touch may still be starting the sound system: try again in a moment.)
    if (!play(this.current())) setTimeout(() => { if (!play(this.current())) this.toast('沒有聲音：請確認裝置沒有靜音、音量有開'); }, 150);
    this.root.dataset.played = String(Number(this.root.dataset.played ?? 0) + 1);
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-se]') as HTMLElement | null;
    if (!b) return;
    const [k, v] = (b.dataset.se ?? '').split(':');
    if (this.onSong(k!)) return;
    switch (k) {
      case 'close': this.close(); return;
      case 'song':
        this.stopSong(); this.song = v!; this.songDraft = null; this.playSong(); return;
      case 'pick':
        this.stopSong(); this.song = null;
        this.id = v!; this.draft = null; this.k = { volume: 1, pitch: 1, time: 1 };
        this.render(); this.play(); return;
      case 'play': this.play(); return;
      case 'keep':
        if (this.draft) saveSound(this.id, this.draft);
        this.draft = null; this.k = { volume: 1, pitch: 1, time: 1 };
        this.render(); this.toast('存好了：遊戲裡會用這個聲音'); return;
      case 'drop': this.draft = null; this.k = { volume: 1, pitch: 1, time: 1 }; this.render(); return;
      case 'reset': saveSound(this.id, null); this.render(); this.play(); return;
      case 'json': {
        let r: unknown;
        try { r = JSON.parse(this.q<HTMLTextAreaElement>('seJson').value); } catch { this.toast('格式不對：不是完整的配方'); return; }
        const errs = check(r);
        if (errs.length) { this.toast(`這個配方有問題：${errs.slice(0, 2).join('；')}`); return; }
        this.draft = r as Recipe; this.render(); this.play(); return;
      }
      case 'copy':
        void navigator.clipboard?.writeText(JSON.stringify(this.current())).then(() => this.toast('已複製'), () => this.toast('沒辦法複製'));
        return;
      case 'copyAi': {
        const s = this.slot();
        const text = `請幫我改一個遊戲音效。${FORMAT}\n\nThe sound is for "${s.name}": ${s.when}. The game is a top-down squad shooter against alien bugs.\nCurrent recipe:\n${JSON.stringify(this.current())}\n\n我想要：（在這裡寫你想怎麼改）\n\nReply with ONLY the complete new recipe as one JSON object.`;
        void navigator.clipboard?.writeText(text).then(() => this.toast('已複製：貼給任何 AI，寫上想怎麼改，再把它回的配方貼回「完整資料」→「套用」'), () => this.toast('沒辦法複製，請改用「複製」'));
        return;
      }
      case 'ask': void this.ask(this.q<HTMLTextAreaElement>('seAsk').value.trim()); return;
      case 'stop': this.busy?.abort(); return;
    }
  }

  private async ask(want: string): Promise<void> {
    if (this.busy) return;
    const sample = await claudeApp();
    if (!sample) { this.toast('要在 Claude 裡打開遊戲，才能請 Claude 做聲音'); return; }
    if (!want) { this.toast('先寫下想要什麼樣的聲音'); return; }
    const s = this.slot();
    this.busy = new AbortController();
    this.render();
    const said = () => this.root.querySelector('#seSaid');
    said()!.textContent = 'Claude 正在做，通常要十幾秒…';
    const prompt = `You design a short sound effect for a browser game: a top-down sci-fi squad shooter against alien bugs.

${FORMAT}

The sound is for "${s.name}" — it plays when: ${s.when}.
Current recipe:
${JSON.stringify(this.current(true))}

The player asks (in Chinese, maybe): ${want}

Reply with ONLY one JSON object: {"say": "one short sentence in Traditional Chinese saying what the new sound is like", "sound": { ...the complete recipe... }}`;
    try {
      const r = await sample(prompt, { signal: this.busy.signal, modelTier: 'default', cache: false });
      const a = r.text.indexOf('{'), z = r.text.lastIndexOf('}');
      const parsed = JSON.parse(r.text.slice(a, z + 1)) as { say?: string; sound?: Recipe };
      const errs = parsed.sound ? check(parsed.sound) : ['回覆裡沒有聲音'];
      if (errs.length) throw new Error(errs.join('；'));
      this.busy = null;
      this.draft = parsed.sound!;
      this.render();
      said()!.textContent = `Claude：${parsed.say ?? '做好了'}（聽聽看，喜歡就按「存下來」）`;
      this.play();
    } catch (e) {
      this.busy = null;
      this.render();
      const msg = isSampleError(e) ? sampleErrorText(e) : e instanceof SyntaxError ? 'Claude 的回覆不完整，再試一次。' : e instanceof Error && e.name === 'AbortError' ? '已停止。' : `Claude 做的聲音有問題（${e instanceof Error ? e.message : String(e)}），再試一次或換個說法。`;
      said()!.textContent = msg;
    }
  }
}
