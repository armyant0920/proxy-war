import { TICK_RATE, type Order, type RejectReason } from '../sim/index';

export const REASON_TEXT: Record<RejectReason, string> = {
  GAME_OVER: '遊戲已結束',
  BAD_ARGS: '指令參數錯誤',
  NO_UNITS: '沒有可指揮的單位',
  TARGET_INVALID: '目標無效或不在視野內',
  NOT_YOUR_BUILDING: '不是你的建築',
  BUILDING_NOT_READY: '建築尚未完成',
  CANNOT_PRODUCE: '這棟建築不能生產該單位',
  QUEUE_FULL: '排隊生產的已經滿了',
  NO_LARVAE: '幼體不夠：等一下就會長出來，多佔有收入的據點長得更快',
  NOT_ENOUGH_RESOURCES: '資源不足',
  POP_CAP: '人口已達上限',
  QUEUE_EMPTY: '沒有排隊中的生產',
  NOT_BUILDABLE: '無法建造',
  BLOCKED: '位置被擋住',
  UNEXPLORED: '不能蓋在未探索區域',
  OUT_OF_RANGE: '必須蓋在己方據點範圍內或主堡附近（採集點只能蓋在據點範圍內）',
  ALREADY_OWNED: '這個據點已經是你的',
  BAD_STANCE: '沒有這種姿態',
  BAD_NAME: '分隊名稱不能空白',
  NAME_TAKEN: '已經有同名的分隊',
  TOO_MANY_DETACHMENTS: '分隊數量已達這個模式的上限',
  SHARE_EXCEEDED: '分給分隊的預算加起來不能超過 100%',
  NO_DETACHMENT: '找不到這個分隊',
  COLLECTOR_EXISTS: '這個據點已經有採集點了（每個據點一座）',
  BAD_HERO: '沒有這位英雄',
  ALREADY_PICKED: '已經選過英雄了',
  NO_HERO: '還沒有英雄',
  HERO_DEAD: '英雄陣亡中，等復活',
  SKILL_LOCKED: '技能還沒解鎖（需要更高等級）',
  ON_COOLDOWN: '技能冷卻中',
  STUNNED: '被暈眩了，暫時不能行動',
  BUSY: '正在施放另一個技能',
  NO_TALENT_PENDING: '現在沒有可選的天賦',
  FORTIFIED: '敵方在這個據點範圍內還有建築，要全部打掉才能佔',
  NO_MISSION: '這裡沒有這個任務',
  NOT_NOW: '現在還不能做這件事',
  CARRYING: '手上搬著東西，不能開火（再按一次那個東西就放下）',
};

const GATEWAY_TEXT: Record<string, string> = {
  ACTION_BUDGET: '超過指令預算（下令太快）',
  OBSERVE_BUDGET: '超過觀察預算',
  NOT_SEATED: '你沒有座位',
  NOT_STARTED: '遊戲尚未開始',
  HERO_NOT_YOURS: '英雄由別人操作，指揮官不能對它下令',
  HERO_ONLY: '這個位置只操作英雄，不能指揮部隊或基地',
};

export function reasonText(reason: string): string {
  return (REASON_TEXT as Record<string, string>)[reason] ?? GATEWAY_TEXT[reason] ?? reason;
}

export const STANCE_TEXT: Record<string, { name: string; tip: string }> = {
  defensive: { name: '防守', tip: '預設：附近有敵人才交戰，追一小段；血少時退回據點回血' },
  aggressive: { name: '積極', tip: '視野內的敵人都會主動追打，血少也不退' },
  hold: { name: '固守', tip: '不離開原地，只打射程內的目標，血少也不退' },
  skirmish: { name: '游擊', tip: '遠程單位裝填時與太近的敵人拉開距離；血少時退回據點回血' },
};

export function orderText(o: Order | undefined, hasTarget: boolean): string {
  if (!o) return '';
  if (hasTarget) return '交戰中';
  switch (o.type) {
    case 'idle':
      return '待命';
    case 'steer':
      return o.dx || o.dy ? '移動' : '待命';
    case 'move':
      return '移動';
    case 'attackMove':
      return '攻擊移動';
    case 'attack':
      return '攻擊目標';
    case 'capture':
      return '佔領據點';
    case 'guard':
      return '駐守';
    case 'retreat':
      return '撤退回血';
    case 'interact':
      return '執行任務';
    case 'dodge':
      return '閃避';
    case 'breakProp':
      return '打掉障礙物';
  }
}

export const HELP_HTML = `
<h3>操作說明</h3>
<div class="first-steps"><b>第一次玩</b>（看說明時遊戲會暫停）
<ol>
<li>開局 30 秒內，在右下角選一位英雄。</li>
<li>用滑鼠左鍵框住自己的部隊，右鍵點地面就會走過去；右鍵點敵人就會攻擊。</li>
<li>地圖上有 A、B、C… 的圓圈是據點：把部隊帶進圈裡就會占領，再在圈裡蓋「採集點」（C）才有收入。</li>
<li>錢夠了就在主堡或兵營生產更多部隊，最後摧毀對方的主堡就贏了。</li>
</ol></div>
<table>
<tr><td>左鍵點選／拖曳框選</td><td>選取己方單位或建築（Shift 加選）</td></tr>
<tr><td>雙擊單位</td><td>選取畫面中同類型單位</td></tr>
<tr><td>右鍵</td><td>移動；點敵人＝攻擊；點據點中心＝佔領；選建築時＝設集結點</td></tr>
<tr><td>A ＋ 左鍵</td><td>攻擊移動（沿路遇敵會交戰）</td></tr>
<tr><td>G ＋ 左鍵</td><td>駐守：守住那個地點或據點，敵人靠近才打、不追遠，打完走回來</td></tr>
<tr><td>S</td><td>停止</td></tr>
<tr><td>E / R</td><td>英雄技能 1／2（指定地點或敵人的技能：按下後左鍵點目標）</td></tr>
<tr><td>F</td><td>選取英雄並移動鏡頭</td></tr>
<tr><td>C / T / B</td><td>蓋採集點／防禦塔／兵營（左鍵放置；採集點要蓋在己方據點範圍內，塔和兵營也可以蓋在主堡附近）</td></tr>
<tr><td>Q / W / Z / X</td><td>選中建築時生產第 1～4 種單位；Shift＋按鍵或 Shift＋點按鈕一次排滿（最多 5 個，看錢和人口）。建築右上角的數字是排隊中的數量</td></tr>
<tr><td>蟲族</td><td>沒有兵營：單位都從主巢孵化，要用「幼體」（頂部列看得到數量），所有的卵同時孵化。有收入的據點越多，幼體長得越快、能存得越多</td></tr>
<tr><td>Ctrl＋1~9 / 1~9</td><td>編隊 / 選取編隊</td></tr>
<tr><td>方向鍵、滑鼠推到螢幕邊緣、中鍵拖曳</td><td>移動鏡頭（上下邊緣在頂部列和底部面板上也有效）</td></tr>
<tr><td>滾輪</td><td>縮放</td></tr>
<tr><td>空白鍵</td><td>鏡頭移到選取單位（沒選取時回主堡）</td></tr>
<tr><td>P</td><td>暫停／繼續</td></tr>
<tr><td>觸控螢幕</td><td>點一下選取；選了部隊後點地面移動、點敵人攻擊、點據點佔領。單指拖曳移動畫面，雙指縮放，按住約半秒再拖曳框選。指令卡有「全選部隊」「取消選取」。蓋建築：先點位置，再點一次確認。</td></tr>
<tr><td>按住 V</td><td>對 AI 隊友說話下令，放開送出；開頭說名字（例如「北分隊，守住 C 點」）就給那一位</td></tr>
<tr><td>F10，或沒有選取東西時按 Esc</td><td>選單：重新開始、換對手、觀戰、匯出重播、設定、回主選單</td></tr>
<tr><td>小地圖</td><td>左鍵移動鏡頭，右鍵下移動指令；按 A 後左鍵＝攻擊移動</td></tr>
</table>
<p>勝利條件：摧毀敵方主堡。用右鍵點據點中心下達佔領指令，單位會進圈停下佔領（圈內有敵人時進度凍結）。佔領後可以在據點範圍（建造時會顯示範圍圈）內蓋建築：<b>採集點</b>是據點唯一的收入來源（每點一座、很脆弱），<b>防禦塔</b>、兵營用來保護它。己方據點範圍內，離開戰鬥 3 秒以上的單位每秒回 3 點血。敵方據點範圍內的建築要全部打掉才能佔；自己最後一座被打掉，據點回到中立。重裝兵和防禦塔射程相同，但重裝兵受到防禦塔的傷害只有 40%；突擊兵對建築傷害 1.5 倍。</p>
<p>英雄：開局 30 秒內在下方按鈕選一位（沒選會自動給指揮官）。英雄附近的敵人陣亡會給經驗，升級變強；2、4、6 級各選一個天賦。E／R 放技能，F 選取英雄。陣亡後在主堡倒數復活，等級和天賦保留。</p>
<p>移動指令會無視敵人直接走過去；要邊走邊打請用攻擊移動。</p>
<p>單位會自己打：優先打射程內血最少的敵人；防守、游擊姿態的單位交戰中血量剩三成會退回最近的己方據點回血，回到八成再回去做原本的事（積極、固守不退；移動和指定攻擊不會被打斷）。雙方的單位都一樣。</p>
<p><b>委派給 AI</b>：選取單位後按「委派給 AI…」，取名、寫準則（例如「守住 C 點，不要追過河」），交給 Claude 或電腦。遊戲不暫停，AI 照自己的速度下令，你的英雄和其他單位照常操作。右側面板可以改準則、對 Claude 喊話、收回分隊；選取單位可以加入或移出分隊。交給 Claude 要在 Claude 裡打開遊戲。</p>
<p class="dim">選單（F10）裡：「回報問題」把狀況複製給 AI 判斷；「匯出這一局」複製對局，或貼上之前的對局從頭觀看，看完可接手繼續玩；「對手」切換電腦的打法（穩健／速攻／不動）；「觀戰」讓我方也交給電腦；「切換操控方」改操作另一方。和 Claude 對戰、看 AI 對打、地圖與內容編輯器在主選單。</p>
`;

/** The art test area's 測試 bar, for the help (watching or playing there). */
export const ART_BAR_HELP = `<p><b>美術測試區</b>：畫面上方的「測試」列可以換藍軍、紅軍的角色模型、畫面風格和視角（正上方／斜角）；「角色編輯器」可以修改模型，改好的會用在這裡；「結束測試」回到原本的圖形和視角。</p>`;

/** Help while only watching the computer play both sides (no orders to give). */
export function watchHelpHtml(o: { touch: boolean; artTest: boolean; side: string }): string {
  return `
<h3>觀戰說明</h3>
<p>現在是看電腦對打：雙方都由電腦指揮，你不用下指令，看說明時遊戲會暫停。</p>
<table>
${o.touch ? '<tr><td>單指拖曳／雙指縮放</td><td>移動畫面／放大縮小</td></tr>' : '<tr><td>方向鍵、滑鼠推到螢幕邊緣、中鍵拖曳</td><td>移動鏡頭</td></tr>\n<tr><td>滾輪</td><td>縮放</td></tr>'}
<tr><td>${o.touch ? '點一下' : '左鍵點'}單位或建築</td><td>看它的血量和狀態</td></tr>
<tr><td>小地圖</td><td>${o.touch ? '點一下' : '左鍵'}移動鏡頭</td></tr>
${o.touch ? '' : '<tr><td>P</td><td>暫停／繼續</td></tr>\n'}<tr><td>${o.touch ? '「選單」' : 'F10，或沒有選取東西時按 Esc'}</td><td>選單：重新開始、回主選單；按「觀戰中」可以改成自己操控${o.side}</td></tr>
</table>
${o.artTest ? ART_BAR_HELP : ''}`;
}

/** Skill and talent descriptions for the UI (the data's own text is English, for agents). */
export const SKILL_TEXT: Record<string, string> = {
  rally: '周圍 6 格內的己方單位攻擊 +30%、移動 +20%，持續 6 秒',
  artillery: '指定 10 格內一點，1.5 秒後落彈，半徑 2.5 內不分敵我 120 傷害',
  charge: '衝向 7 格內的一個敵方單位，撞到時造成 60 傷害',
  guard: '6 秒內受到的傷害減半',
};
export const TALENT_TEXT: Record<string, string> = {
  rally_wide: '號令範圍 +3',
  rally_mend: '號令期間單位每秒回 5 血',
  arty_fast: '砲擊冷卻 −15 秒',
  arty_wide: '砲擊半徑 +1',
  cmd_range: '英雄射程 +1.5',
  rally_shield: '號令期間單位受到的傷害 −20%',
  charge_fast: '衝鋒冷卻 −5 秒',
  charge_hard: '衝鋒傷害 +40',
  guard_thorns: '堅守期間周圍 3 格敵人每秒受 15 傷害',
  guard_long: '堅守時間 +3 秒',
  van_hp: '生命上限 +25%',
  van_leech: '攻擊時吸血 20%',
};

/** Game time as m:ss. */
export function fmtTime(tick: number): string {
  const s = Math.floor(tick / TICK_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
