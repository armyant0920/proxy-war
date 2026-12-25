# proxy-war 模型資料包（給其他 AI 參考）

這份檔案由 `npm run art:pack` 產生，內容和遊戲裡角色編輯器「請 Claude 做」送出的說明相同。
用法：把「給 AI 的說明」整段貼給 AI，再加上要改的模型資料和你的要求；請它回傳完整的模型 JSON，貼回編輯器的「完整資料」→「套用」。

## 給 AI 的說明

```text
You design low-detail 3D models for a top-down strategy game. They are drawn small (about 40 pixels tall) from a tilted camera, so silhouette, proportions, colour areas and one or two signature features matter; fine detail does not.

A model is JSON: {"name", "palette": {slot: "#rrggbb"}, "bones": [{"id","parent"?,"at":[x,y,z],"rot"?:[deg,deg,deg],"scale"?: number (0 hides it until an animation grows it, e.g. a muzzle flash)}],
"parts": [{"bone"?, "shape", "size", "at"?:[x,y,z], "rot"?:[deg x,y,z], "color": palette slot | "team" | "teamDark", "shade"?: slot (colour at the part's bottom, blending up to "color" at its top: cheap volume, e.g. a pauldron team -> teamDark), "outline"?: false (no ink line: tiny or thin details), "mirror"?: true | boneId, "glow"?: bool, "seg"?, "cut"?, "round"?, "arc"?, "detail"?, "points"?, "depth"?, "bevel"?}],
"style"?: {"outline"?: ink width (0 = none), "rim"?: 0..1 edge light (heroes)},
"anims": {"idle"|"walk"|"attack": {"length": seconds, "loop"?: false, "tracks": {"<bone>.rot.<x|y|z>" (degrees) | "<bone>.pos.<x|y|z>" | "<bone>.scale.<all|x|y|z>": [[time, value, ease?], ...]}}}}
Shapes and size: box [w,h,d] (round = corner radius); sphere [w,h,d] (cut 0..1 keeps the top part); cyl [rTop,h,rBottom]; cone [r,h]; capsule [r,length]; torus [r,thickness] (arc degrees); rock [w,h,d] faceted lump (detail 0|1); gem [w,h,d] octahedron; lathe points [[r,y],...]; extrude points [[x,y],...] outline in the x/y plane, depth along z.
Space: y up, the model faces +z, its right hand is -x. Parts sit at "at" relative to their bone; bones are relative to their parent. "mirror": a copy at -x (on the same bone, or on the named bone, e.g. armR -> armL).
Units: about 1.2-1.8 tall, feet at y=0, centred on the origin. Buildings: 1 unit = 1 map tile, footprint centred on the origin, ground at y=0.
Team colour: use "team" and "teamDark" on parts that should show which side the model is on (the game recolours them per player); keep enough of it to read at 40 pixels. Keep every other colour away from team-like hues (blue, red, yellow, green), or a unit can read as the wrong side.
Ease: sine (default), linear, in, out, back. Units need idle, walk and attack, and may have death ("loop": false, ending lying still; without one the game topples the model backwards); buildings need idle (attack if they shoot) and sink into the ground on their own when destroyed.
Keep it readable from above at small size: a clear silhouette, a few big signature features, not many tiny parts.
```

## 遊戲裡的大小

- 戰場上一格約 34～48 像素；步兵約 1 格高，建築照格數。斜角視角是仰角 50°，地面壓扁成 sin 50°。
- 每個模型會烘成 8 個方向 × 待命 4、走路 6、攻擊 6 格 × 各隊顏色的圖片，風格可以是卡通描邊、低多邊形或像素（同一份資料）。
- 戰場上看得到的是輪廓、比例、隊伍色和一兩個招牌特徵；小細節看不到。

## 套組：未來戰爭（統一風格）

「未來戰爭」套組（第一版統一風格）：
- 背景：陰暗、工業化的未來戰爭（使用者說先用最初類似戰錘的方向），但全部是原創設計，不使用任何既有作品的徽記、頭盔或角色。
- 共用調色盤：槍鐵灰、深鋼、黃銅鑲邊、橄欖布料、皮革、羊皮紙、淡青色鏡片光、橘色噴口光；建築加混凝土。
- 隊伍色放在大面積：頭盔、肩甲、胸甲（指揮官是整件大衣），戰場上 40px 也看得出是哪一方。其他顏色避開藍、紅、黃、綠。
- 同一副骨架（腰、身體、頭、上下臂、上下腿），同一套走路與呼吸動作；體型用寬度（bulk）與身高變化區分兵種。
- 頭盔家族：步兵防毒面具（兩個圓鏡片＋呼吸器）、重甲的封閉頭盔（一條發光細縫）、軍官的大簷帽。
- 開火時槍口有閃光（骨架 scale 從 0 長出來再縮回）。

### 步槍兵（rifleman）：鐵衛步槍兵

- 角色：基本遠程步兵，數量最多。
- 數值：hp 100、damage 10、range 5、speed 2.5、radius 0.3、cost 60
- 零件 33 個；動作：idle、walk、attack、death

```json
{"name":"鐵衛步槍兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.62,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.62,0.02]},{"id":"armR","parent":"torso","at":[-0.34,0.5,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.34,0.5,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.15,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.3,0]},{"id":"legL","parent":"hip","at":[0.15,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.3,0]},{"id":"gun","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"gun","at":[0,0.04,0.62],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.46,0.5,0.32],"at":[0,0.27,0],"color":"coat","round":0.06},{"bone":"torso","shape":"box","size":[0.4,0.26,0.08],"at":[0,0.34,0.15],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.12,0.04,0.02],"at":[0,0.4,0.2],"color":"brass"},{"bone":"torso","shape":"box","size":[0.48,0.07,0.34],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.18],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.14,0.02,0.17],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.24,0.17,0.26],"at":[-0.02,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.11,0.018],"at":[-0.02,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.065,0.14],"at":[0,-0.13,0],"color":"coat","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.07,0.17,0.065],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.11,0.1,0.11],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.08,0.16],"at":[0,-0.15,0],"color":"coat","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.08,0.24,0.09],"at":[0,-0.135,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.1,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.14,0.08,0.22],"at":[0,-0.26,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"hip","shape":"cyl","size":[0.2,0.26,0.27],"at":[0,-0.08,0],"color":"coat","seg":10},{"bone":"head","shape":"sphere","size":[0.27,0.25,0.29],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.3],"at":[0,0.15,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.2,0.17,0.16],"at":[0,-0.01,0.06],"color":"steelDark","round":0.05},{"bone":"head","shape":"cyl","size":[0.035,0.02,0.035],"at":[-0.05,0.03,0.14],"color":"lens","rot":[90,0,0],"glow":true,"mirror":true},{"bone":"head","shape":"cyl","size":[0.04,0.08,0.05],"at":[0,-0.07,0.15],"color":"steel","rot":[90,0,0],"seg":8},{"bone":"head","shape":"cyl","size":[0.13,0.08,0.15],"at":[0,-0.12,0],"color":"coatDark","seg":10},{"bone":"hip","shape":"cyl","size":[0.24,0.34,0.32],"at":[0,-0.14,-0.02],"color":"coat","seg":10,"cut":1},{"bone":"torso","shape":"box","size":[0.32,0.3,0.14],"at":[0,0.3,-0.21],"color":"steelDark","round":0.03},{"bone":"torso","shape":"cyl","size":[0.06,0.38,0.06],"at":[0,0.5,-0.21],"color":"parchment","rot":[0,0,90],"seg":8},{"bone":"gun","shape":"box","size":[0.06,0.1,0.2],"at":[0,-0.02,-0.14],"color":"leather","round":0.02},{"bone":"gun","shape":"box","size":[0.075,0.1,0.3],"at":[0,0.02,0.1],"color":"gunmetal","round":0.02},{"bone":"gun","shape":"box","size":[0.05,0.13,0.06],"at":[0,-0.07,0.12],"color":"steelDark"},{"bone":"gun","shape":"cyl","size":[0.024,0.34,0.024],"at":[0,0.04,0.42],"color":"steelDark","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"cyl","size":[0.034,0.06,0.034],"at":[0,0.04,0.58],"color":"brass","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"box","size":[0.03,0.05,0.12],"at":[0,0.09,0.1],"color":"steel"},{"bone":"muzzle","shape":"gem","size":[0.12,0.12,0.216],"at":[0,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.192,0.06,0.06],"at":[0,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":1.8,"tracks":{"hip.pos.y":[[0,0],[0.9,-0.012],[1.8,0]],"torso.rot.x":[[0,0],[0.9,2],[1.8,0]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"walk":{"length":0.8,"tracks":{"legR.rot.x":[[0,22],[0.4,-22],[0.8,22]],"legL.rot.x":[[0,-22],[0.4,22],[0.8,-22]],"shinR.rot.x":[[0,5],[0.24,35],[0.4,5],[0.8,5]],"shinL.rot.x":[[0,5],[0.4,5],[0.6400000000000001,35],[0.8,5]],"hip.pos.y":[[0,-0.022],[0.2,0.022],[0.4,-0.022],[0.6000000000000001,0.022],[0.8,-0.022]],"torso.rot.y":[[0,-5],[0.4,5],[0.8,-5]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"attack":{"length":0.6,"loop":false,"tracks":{"armR.rot.x":[[0,-32],[0.05,-42,"out"],[0.3,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-62],[0.05,-70,"out"],[0.3,-62]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]],"torso.rot.x":[[0,0],[0.05,-5,"out"],[0.35,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1,"linear"],[0.09,0.6,"linear"],[0.13,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.49,"in"],[1,-0.47]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-32],[0.6,-9.6]],"foreR.rot.x":[[0,-58],[0.6,-17.4]],"armL.rot.x":[[0,-58],[0.6,-17.4]],"foreL.rot.x":[[0,-42],[0.6,-12.6]],"armR.rot.z":[[0,12],[0.75,-55]],"armL.rot.z":[[0,-38],[0.75,55]]}}}}
```

### 突擊兵（assault）：鐵衛突擊兵

- 角色：快速近戰，打建築加成 1.5 倍。
- 數值：hp 140、damage 18、range 0.5、speed 3.5、radius 0.32、cost 70
- 零件 33 個；動作：idle、walk、attack、death

```json
{"name":"鐵衛突擊兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.62,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.6224,0.02]},{"id":"armR","parent":"torso","at":[-0.3808000000000001,0.5,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.3808000000000001,0.5,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.168,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.3,0]},{"id":"legL","parent":"hip","at":[0.168,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.3,0]},{"id":"blade","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"pack","parent":"torso","at":[0,0.36,-0.24]},{"id":"fire","parent":"pack","at":[0,-0.26,0],"scale":0.6}],"parts":[{"bone":"torso","shape":"box","size":[0.515,0.5,0.358],"at":[0,0.27,0],"color":"steelDark","round":0.06},{"bone":"torso","shape":"box","size":[0.448,0.26,0.08],"at":[0,0.34,0.168],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.134,0.04,0.02],"at":[0,0.4,0.224],"color":"brass"},{"bone":"torso","shape":"box","size":[0.538,0.07,0.381],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.202],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.157,0.02,0.19],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.269,0.19,0.291],"at":[-0.022,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.123,0.018],"at":[-0.022,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.073,0.14],"at":[0,-0.13,0],"color":"steelDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.078,0.17,0.073],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.123,0.112,0.123],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.09,0.16],"at":[0,-0.15,0],"color":"steelDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.09,0.24,0.101],"at":[0,-0.135,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.112,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.157,0.08,0.246],"at":[0,-0.26,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.302,0.28,0.325],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.336],"at":[0,0.168,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.269,0.224,0.246],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.202,0.03,0.02],"at":[0,0.03,0.162],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.146],"color":"steelDark","points":[[-0.09,0],[0.09,0],[0.056,-0.07],[-0.056,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.4,0.16,0.3],"at":[0,-0.04,0],"color":"steelDark","round":0.04},{"bone":"hip","shape":"box","size":[0.16,0.2,0.04],"at":[0,-0.12,0.17],"color":"team","round":0.02},{"bone":"pack","shape":"box","size":[0.42,0.34,0.16],"color":"gunmetal","round":0.05},{"bone":"pack","shape":"cyl","size":[0.07,0.36,0.09],"at":[0.15,-0.08,-0.04],"color":"steel","seg":10,"mirror":true},{"bone":"pack","shape":"cyl","size":[0.06,0.03,0.06],"at":[0.15,-0.27,-0.04],"color":"vent","seg":10,"glow":true,"mirror":true},{"bone":"pack","shape":"box","size":[0.06,0.12,0.04],"at":[0,0.05,-0.09],"color":"brass"},{"bone":"fire","shape":"cone","size":[0.07,0.3],"at":[0.15,-0.1,-0.04],"color":"vent","rot":[180,0,0],"glow":true,"seg":8,"mirror":true},{"bone":"blade","shape":"cyl","size":[0.03,0.16,0.03],"at":[0,0,-0.02],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"blade","shape":"box","size":[0.1,0.12,0.05],"at":[0,0,0.08],"color":"brass","round":0.02},{"bone":"blade","shape":"box","size":[0.05,0.13,0.52],"at":[0,0.02,0.36],"color":"gunmetal","round":0.02},{"bone":"blade","shape":"extrude","at":[0,0.08,0.1],"color":"steel","points":[[0,0],[0.035,0.09],[0.07,0.06],[0.105,0.09],[0.14,0.06],[0.175,0.09],[0.21,0.06],[0.245,0.09],[0.28,0.06],[0.315,0.09],[0.35,0.06],[0.385,0.09],[0.42,0.06],[0.455,0.09],[0.49,0.06],[0.5,0]],"depth":0.03,"rot":[0,-90,0]},{"bone":"blade","shape":"box","size":[0.04,0.06,0.08],"at":[0,-0.07,0.1],"color":"steelDark"},{"bone":"foreL","shape":"box","size":[0.05,0.1,0.16],"at":[0,-0.24,0.06],"color":"gunmetal","round":0.02}],"anims":{"idle":{"length":1.6,"tracks":{"hip.pos.y":[[0,0],[0.8,-0.012],[1.6,0]],"torso.rot.x":[[0,0],[0.8,2],[1.6,0]],"armR.rot.x":[[0,-18]],"foreR.rot.x":[[0,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"fire.scale.all":[[0,0.5],[0.8,0.7],[1.6,0.5]]}},"walk":{"length":0.62,"tracks":{"legR.rot.x":[[0,30],[0.31,-30],[0.62,30]],"legL.rot.x":[[0,-30],[0.31,30],[0.62,-30]],"shinR.rot.x":[[0,5],[0.186,35],[0.31,5],[0.62,5]],"shinL.rot.x":[[0,5],[0.31,5],[0.496,35],[0.62,5]],"hip.pos.y":[[0,-0.035],[0.155,0.035],[0.31,-0.035],[0.46499999999999997,0.035],[0.62,-0.035]],"torso.rot.y":[[0,-5],[0.31,5],[0.62,-5]],"armR.rot.x":[[0,-18]],"foreR.rot.x":[[0,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"torso.rot.x":[[0,8]],"fire.scale.all":[[0,0.8],[0.31,1.1],[0.62,0.8]]}},"attack":{"length":0.75,"loop":false,"tracks":{"armR.rot.x":[[0,-18],[0.25,-165,"out"],[0.33,-165],[0.43,15,"in"],[0.75,-18]],"foreR.rot.x":[[0,-55],[0.25,-20],[0.43,-5,"in"],[0.75,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"torso.rot.x":[[0,0],[0.25,-10,"out"],[0.43,18,"in"],[0.75,0]],"torso.rot.y":[[0,0],[0.25,20],[0.43,-20,"in"],[0.75,0]],"hip.pos.y":[[0,0],[0.25,0.04],[0.43,-0.05,"in"],[0.75,0]],"fire.scale.all":[[0,0.5],[0.2,1.4],[0.43,0.6],[0.75,0.5]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.49,"in"],[1,-0.47]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-18],[0.6,-5.3999999999999995]],"foreR.rot.x":[[0,-55],[0.6,-16.5]],"armL.rot.x":[[0,-25],[0.6,-7.5]],"foreL.rot.x":[[0,-45],[0.6,-13.5]],"armR.rot.z":[[0,8],[0.75,-55]],"armL.rot.z":[[0,-10],[0.75,55]]}}}}
```

### 重裝兵（heavy）：鐵衛重砲兵

- 角色：慢、耐打、遠程重火力。
- 數值：hp 280、damage 32、range 6.5、speed 1.8、radius 0.45、cost 140
- 零件 33 個；動作：idle、walk、attack、death

```json
{"name":"鐵衛重砲兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.59,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.597,0.02]},{"id":"armR","parent":"torso","at":[-0.4590000000000001,0.475,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.4590000000000001,0.475,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.2025,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.285,0]},{"id":"legL","parent":"hip","at":[0.2025,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.285,0]},{"id":"cannon","parent":"torso","at":[-0.2,0.66,0]},{"id":"muzzle","parent":"cannon","at":[0,0,0.78],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.621,0.475,0.432],"at":[0,0.257,0],"color":"gunmetal","round":0.06},{"bone":"torso","shape":"box","size":[0.54,0.247,0.08],"at":[0,0.323,0.203],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.162,0.04,0.02],"at":[0,0.38,0.27],"color":"brass"},{"bone":"torso","shape":"box","size":[0.648,0.07,0.459],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.243],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.189,0.02,0.23],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.324,0.23,0.351],"at":[-0.027,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.149,0.018],"at":[-0.027,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.088,0.14],"at":[0,-0.13,0],"color":"gunmetal","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.095,0.17,0.088],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.149,0.135,0.149],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.108,0.152],"at":[0,-0.142,0],"color":"gunmetal","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.108,0.228,0.121],"at":[0,-0.128,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.135,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.189,0.08,0.297],"at":[0,-0.245,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.284,0.263,0.304],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.315],"at":[0,0.158,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.252,0.21,0.231],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.189,0.03,0.02],"at":[0,0.03,0.152],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.137],"color":"steelDark","points":[[-0.084,0],[0.084,0],[0.053,-0.07],[-0.053,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.52,0.18,0.36],"at":[0,-0.04,0],"color":"steelDark","round":0.04},{"bone":"torso","shape":"box","size":[0.62,0.36,0.4],"at":[0,0.36,-0.02],"color":"steel","round":0.08},{"bone":"torso","shape":"box","size":[0.5,0.22,0.06],"at":[0,0.4,0.2],"color":"team","round":0.03},{"bone":"torso","shape":"cyl","size":[0.2,0.34,0.2],"at":[0.06,0.38,-0.3],"color":"gunmetal","rot":[0,0,90],"seg":12},{"bone":"torso","shape":"cyl","size":[0.21,0.04,0.21],"at":[0.06,0.38,-0.3],"color":"brass","rot":[0,0,90],"seg":12},{"bone":"torso","shape":"torus","size":[0.18,0.03],"at":[-0.14,0.58,-0.12],"color":"steelDark","rot":[0,90,0],"arc":180,"seg":10},{"bone":"cannon","shape":"box","size":[0.2,0.2,0.42],"at":[0,0,0.12],"color":"gunmetal","round":0.04},{"bone":"cannon","shape":"box","size":[0.21,0.06,0.3],"at":[0,0.1,0.1],"color":"team","round":0.02},{"bone":"cannon","shape":"cyl","size":[0.05,0.5,0.06],"at":[0,0,0.5],"color":"steelDark","rot":[90,0,0],"seg":10},{"bone":"cannon","shape":"cyl","size":[0.08,0.1,0.08],"at":[0,0,0.74],"color":"brass","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"box","size":[0.06,0.06,0.1],"at":[0.1,0.06,0.2],"color":"lens","glow":true},{"bone":"muzzle","shape":"gem","size":[0.2,0.2,0.36],"at":[0,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.32,0.1,0.1],"at":[0,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"cannon.rot.y":[[0,-6],[1.1,6],[2.2,-6]]}},"walk":{"length":1,"tracks":{"legR.rot.x":[[0,18],[0.5,-18],[1,18]],"legL.rot.x":[[0,-18],[0.5,18],[1,-18]],"shinR.rot.x":[[0,5],[0.3,35],[0.5,5],[1,5]],"shinL.rot.x":[[0,5],[0.5,5],[0.8,35],[1,5]],"hip.pos.y":[[0,-0.03],[0.25,0.03],[0.5,-0.03],[0.75,0.03],[1,-0.03]],"torso.rot.y":[[0,-5],[0.5,5],[1,-5]],"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"torso.rot.z":[[0,-4],[0.5,4],[1,-4]]}},"attack":{"length":1.2,"loop":false,"tracks":{"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"cannon.pos.z":[[0,0],[0.05,-0.14,"out"],[0.6,0]],"cannon.rot.x":[[0,0],[0.05,-8,"out"],[0.6,0]],"torso.rot.x":[[0,0],[0.06,-6,"out"],[0.7,0]],"hip.pos.z":[[0,0],[0.06,-0.04,"out"],[0.8,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1.3,"linear"],[0.09,0.78,"linear"],[0.13,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.45999999999999996,"in"],[1,-0.43999999999999995]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-35],[0.6,-10.5]],"foreR.rot.x":[[0,-50],[0.6,-15]],"armL.rot.x":[[0,-30],[0.6,-9]],"foreL.rot.x":[[0,-50],[0.6,-15]],"armR.rot.z":[[0,12],[0.75,-55]],"armL.rot.z":[[0,-12],[0.75,55]]}}}}
```

### 指揮官（commander）：鐵衛指揮官

- 角色：英雄：集結（範圍增益）與砲擊（指定區域）。技能：集結號令、砲擊。
- 數值：hp 450、damage 18、range 6、speed 2.6、radius 0.45、cost 0
- 零件 43 個；動作：idle、walk、attack、death

```json
{"name":"鐵衛指揮官","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.65,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.6516,0.02]},{"id":"armR","parent":"torso","at":[-0.3672,0.525,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.3672,0.525,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.162,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.315,0]},{"id":"legL","parent":"hip","at":[0.162,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.315,0]},{"id":"sword","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"foreL","at":[0,-0.24,0.22],"scale":0},{"id":"banner","parent":"torso","at":[0.12,0.9,-0.26]},{"id":"cape","parent":"torso","at":[0,0.52,-0.18]}],"parts":[{"bone":"torso","shape":"box","size":[0.497,0.525,0.346],"at":[0,0.284,0],"color":"teamDark","round":0.06},{"bone":"torso","shape":"box","size":[0.432,0.273,0.08],"at":[0,0.357,0.162],"color":"steel","round":0.03},{"bone":"torso","shape":"box","size":[0.13,0.04,0.02],"at":[0,0.42,0.216],"color":"brass"},{"bone":"torso","shape":"box","size":[0.518,0.07,0.367],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.194],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.151,0.02,0.184],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.259,0.184,0.281],"at":[-0.022,0.02,0],"color":"steel","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.119,0.018],"at":[-0.022,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.07,0.14],"at":[0,-0.13,0],"color":"teamDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.076,0.17,0.07],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.119,0.108,0.119],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.086,0.168],"at":[0,-0.158,0],"color":"teamDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.086,0.252,0.097],"at":[0,-0.142,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.108,0.09,0.08],"at":[0,-0.02,0.05],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.151,0.08,0.238],"at":[0,-0.275,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.2,0.22,0.21],"at":[0,0.02,0.02],"color":"skin"},{"bone":"head","shape":"box","size":[0.12,0.03,0.02],"at":[0,0.05,0.12],"color":"steelDark"},{"bone":"head","shape":"cyl","size":[0.13,0.08,0.12],"at":[0,0.15,0],"color":"team","seg":12},{"bone":"head","shape":"cyl","size":[0.155,0.02,0.155],"at":[0,0.11,0.02],"color":"steelDark","seg":12},{"bone":"head","shape":"box","size":[0.16,0.03,0.08],"at":[0,0.11,0.13],"color":"steelDark","round":0.01},{"bone":"head","shape":"gem","size":[0.06,0.06,0.02],"at":[0,0.16,0.13],"color":"brass"},{"bone":"head","shape":"cyl","size":[0.12,0.08,0.14],"at":[0,-0.12,0],"color":"coatDark","seg":10},{"bone":"hip","shape":"cyl","size":[0.25,0.5,0.36],"at":[0,-0.2,-0.02],"color":"teamDark","seg":12},{"bone":"torso","shape":"box","size":[0.03,0.4,0.02],"at":[0,0.27,0.19],"color":"brass"},{"bone":"torso","shape":"box","size":[0.5,0.07,0.36],"at":[0,0.18,0],"color":"brass","rot":[0,0,25]},{"bone":"torso","shape":"sphere","size":[0.36,0.12,0.3],"at":[0,0.52,0],"color":"parchment","cut":0.5},{"bone":"cape","shape":"extrude","color":"team","points":[[-0.24,0],[0.24,0],[0.32,-0.86],[0,-0.8],[-0.32,-0.86]],"depth":0.03,"rot":[8,0,0]},{"bone":"torso","shape":"cyl","size":[0.018,1,0.018],"at":[0.12,0.55,-0.26],"color":"brass","seg":6},{"bone":"banner","shape":"box","size":[0.34,0.02,0.02],"at":[-0.14,0.02,0],"color":"brass"},{"bone":"banner","shape":"box","size":[0.3,0.42,0.015],"at":[-0.14,-0.22,0],"color":"team","round":0.005},{"bone":"banner","shape":"gem","size":[0.14,0.18,0.02],"at":[-0.14,-0.2,0.012],"color":"parchment"},{"bone":"banner","shape":"extrude","at":[-0.14,-0.43,0],"color":"team","points":[[-0.15,0],[0.15,0],[0,-0.1]],"depth":0.015},{"bone":"torso","shape":"box","size":[0.18,0.2,0.1],"at":[-0.1,0.32,-0.22],"color":"gunmetal","round":0.03},{"bone":"torso","shape":"cyl","size":[0.008,0.5,0.008],"at":[-0.15,0.62,-0.24],"color":"steelDark","seg":4},{"bone":"torso","shape":"sphere","size":[0.03,0.03,0.03],"at":[-0.15,0.88,-0.24],"color":"lens","glow":true,"seg":6},{"bone":"sword","shape":"cyl","size":[0.025,0.14,0.025],"at":[0,0,-0.03],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"sword","shape":"box","size":[0.16,0.04,0.04],"at":[0,0,0.05],"color":"brass"},{"bone":"sword","shape":"box","size":[0.02,0.07,0.6],"at":[0,0,0.36],"color":"steel"},{"bone":"sword","shape":"box","size":[0.024,0.02,0.58],"at":[0,0.04,0.36],"color":"lens","glow":true},{"bone":"foreL","shape":"box","size":[0.05,0.1,0.18],"at":[0,-0.24,0.07],"color":"gunmetal","round":0.02},{"bone":"foreL","shape":"cyl","size":[0.02,0.1,0.02],"at":[0,-0.22,0.18],"color":"brass","rot":[90,0,0],"seg":6},{"bone":"muzzle","shape":"gem","size":[0.09,0.09,0.162],"at":[0,0,0.03],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.144,0.045,0.045],"at":[0,0,0.03],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2,"tracks":{"hip.pos.y":[[0,0],[1,-0.012],[2,0]],"torso.rot.x":[[0,0],[1,2],[2,0]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-12],[1,12],[2,-12]],"cape.rot.x":[[0,8],[1,12],[2,8]]}},"walk":{"length":0.82,"tracks":{"legR.rot.x":[[0,22],[0.41,-22],[0.82,22]],"legL.rot.x":[[0,-22],[0.41,22],[0.82,-22]],"shinR.rot.x":[[0,5],[0.24599999999999997,35],[0.41,5],[0.82,5]],"shinL.rot.x":[[0,5],[0.41,5],[0.656,35],[0.82,5]],"hip.pos.y":[[0,-0.022],[0.205,0.022],[0.41,-0.022],[0.615,0.022],[0.82,-0.022]],"torso.rot.y":[[0,-5],[0.41,5],[0.82,-5]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-20],[0.41,20],[0.82,-20]],"cape.rot.x":[[0,18],[0.41,26],[0.82,18]]}},"attack":{"length":0.7,"loop":false,"tracks":{"armR.rot.x":[[0,-10],[0.12,-60,"out"],[0.5,-60],[0.7,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15],[0.12,-85,"out"],[0.45,-85],[0.7,-15]],"foreL.rot.x":[[0,-20],[0.12,-5,"out"],[0.45,-5],[0.7,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"muzzle.scale.all":[[0,0,"linear"],[0.14,0,"linear"],[0.16,1,"linear"],[0.23,0.6,"linear"],[0.27,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.52,"in"],[1,-0.5]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-10],[0.6,-3]],"foreR.rot.x":[[0,-70],[0.6,-21]],"armL.rot.x":[[0,-15],[0.6,-4.5]],"foreL.rot.x":[[0,-20],[0.6,-6]],"armR.rot.z":[[0,12],[0.75,-55]],"armL.rot.z":[[0,-8],[0.75,55]]}}}}
```

### 先鋒（vanguard）：鐵衛先鋒

- 角色：英雄：衝鋒與防護，近戰坦克。技能：衝鋒、堅守。
- 數值：hp 650、damage 30、range 0.6、speed 3.2、radius 0.45、cost 0
- 零件 37 個；動作：idle、walk、attack、death

```json
{"name":"鐵衛先鋒","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.668,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.677,0.02]},{"id":"armR","parent":"torso","at":[-0.493,0.54,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.493,0.54,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.2175,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.324,0]},{"id":"legL","parent":"hip","at":[0.2175,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.324,0]},{"id":"hammer","parent":"foreR","at":[0,-0.22,0],"rot":[70,0,0]},{"id":"shield","parent":"foreL","at":[0.06,-0.16,0.1]}],"parts":[{"bone":"torso","shape":"box","size":[0.667,0.54,0.464],"at":[0,0.292,0],"color":"steel","round":0.06},{"bone":"torso","shape":"box","size":[0.58,0.281,0.08],"at":[0,0.367,0.217],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.174,0.04,0.02],"at":[0,0.432,0.29],"color":"brass"},{"bone":"torso","shape":"box","size":[0.696,0.07,0.493],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.261],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.203,0.02,0.246],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.348,0.246,0.377],"at":[-0.029,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.16,0.018],"at":[-0.029,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.094,0.14],"at":[0,-0.13,0],"color":"steel","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.102,0.17,0.094],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.16,0.145,0.16],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.116,0.173],"at":[0,-0.162,0],"color":"steel","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.116,0.259,0.131],"at":[0,-0.146,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.145,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.203,0.08,0.319],"at":[0,-0.284,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.31,0.287,0.333],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.345],"at":[0,0.172,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.276,0.23,0.253],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.207,0.03,0.02],"at":[0,0.03,0.167],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.149],"color":"steelDark","points":[[-0.092,0],[0.092,0],[0.057,-0.07],[-0.057,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.56,0.2,0.4],"at":[0,-0.05,0],"color":"steelDark","round":0.05},{"bone":"hip","shape":"box","size":[0.22,0.28,0.04],"at":[0,-0.16,0.21],"color":"team","round":0.02},{"bone":"torso","shape":"box","size":[0.72,0.42,0.46],"at":[0,0.38,-0.02],"color":"steel","round":0.1},{"bone":"torso","shape":"box","size":[0.56,0.28,0.06],"at":[0,0.42,0.22],"color":"team","round":0.04},{"bone":"torso","shape":"extrude","at":[0,0.42,0.25],"color":"brass","points":[[-0.12,0.06],[0.12,0.06],[0,-0.12]],"depth":0.03},{"bone":"head","shape":"box","size":[0.04,0.14,0.3],"at":[0,0.27,-0.02],"color":"team","round":0.02},{"bone":"torso","shape":"cyl","size":[0.07,0.3,0.08],"at":[0.18,0.7,-0.24],"color":"gunmetal","seg":8,"mirror":true},{"bone":"torso","shape":"cyl","size":[0.04,0.03,0.04],"at":[0.18,0.86,-0.24],"color":"vent","glow":true,"seg":8,"mirror":true},{"bone":"hammer","shape":"cyl","size":[0.035,0.8,0.035],"at":[0,0,0.18],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"hammer","shape":"box","size":[0.34,0.24,0.24],"at":[0,0,0.6],"color":"gunmetal","round":0.04},{"bone":"hammer","shape":"box","size":[0.36,0.08,0.26],"at":[0,0,0.6],"color":"brass","round":0.02},{"bone":"hammer","shape":"box","size":[0.1,0.1,0.27],"at":[0,0,0.6],"color":"lens","glow":true},{"bone":"shield","shape":"box","size":[0.07,0.86,0.52],"at":[0.04,0,0.08],"color":"team","round":0.04,"rot":[0,-10,0]},{"bone":"shield","shape":"box","size":[0.08,0.88,0.04],"at":[0.04,0,-0.18],"color":"brass","rot":[0,-10,0]},{"bone":"shield","shape":"box","size":[0.08,0.04,0.54],"at":[0.04,0.42,0.08],"color":"brass","rot":[0,-10,0]},{"bone":"shield","shape":"extrude","at":[0.085,0.05,0.08],"color":"parchment","points":[[-0.16,0.08],[0,-0.06],[0.16,0.08],[0.16,-0.02],[0,-0.16],[-0.16,-0.02]],"depth":0.02,"rot":[0,80,0]},{"bone":"shield","shape":"gem","size":[0.04,0.12,0.12],"at":[0.085,0.24,0.08],"color":"brass","rot":[0,-10,0]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]]}},"walk":{"length":0.9,"tracks":{"legR.rot.x":[[0,20],[0.45,-20],[0.9,20]],"legL.rot.x":[[0,-20],[0.45,20],[0.9,-20]],"shinR.rot.x":[[0,5],[0.27,35],[0.45,5],[0.9,5]],"shinL.rot.x":[[0,5],[0.45,5],[0.7200000000000001,35],[0.9,5]],"hip.pos.y":[[0,-0.035],[0.225,0.035],[0.45,-0.035],[0.675,0.035],[0.9,-0.035]],"torso.rot.y":[[0,-5],[0.45,5],[0.9,-5]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]],"torso.rot.z":[[0,-4],[0.45,4],[0.9,-4]]}},"attack":{"length":1,"loop":false,"tracks":{"armR.rot.x":[[0,-20],[0.4,-170,"out"],[0.5,-170],[0.62,10,"in"],[1,-20]],"foreR.rot.x":[[0,-40],[0.4,-10],[0.62,-5,"in"],[1,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]],"torso.rot.x":[[0,0],[0.4,-10,"out"],[0.62,20,"in"],[1,0]],"hip.pos.y":[[0,0],[0.4,0.03],[0.62,-0.08,"in"],[1,0]],"shinR.rot.x":[[0,0],[0.62,25,"in"],[1,0]],"shinL.rot.x":[[0,0],[0.62,25,"in"],[1,0]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.538,"in"],[1,-0.518]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-20],[0.6,-6]],"foreR.rot.x":[[0,-40],[0.6,-12]],"armL.rot.x":[[0,-30],[0.6,-9]],"foreL.rot.x":[[0,-60],[0.6,-18]],"armR.rot.z":[[0,10],[0.75,-55]],"armL.rot.z":[[0,-6],[0.75,55]]}}}}
```

### 主堡（hq）：鐵衛主堡

- 角色：主堡，3×3 格，被摧毀就輸。生產步兵。
- 數值：hp 2500、w 3、h 3、cost 0
- 零件 23 個；動作：idle

```json
{"name":"鐵衛主堡","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"light","at":[0,2.1,0]},{"id":"beacon","at":[0,3.05,0]}],"parts":[{"shape":"box","size":[2.92,0.18,2.92],"at":[0,0.09,0],"color":"concreteDark","round":0.05},{"shape":"box","size":[2.5,0.75,2.5],"at":[0,0.55,0],"color":"concrete","round":0.08},{"shape":"box","size":[2.56,0.08,2.56],"at":[0,0.92,0],"color":"steelDark","round":0.02},{"shape":"box","size":[1.7,0.6,1.7],"at":[0,1.26,0],"color":"steel","round":0.06},{"shape":"box","size":[1.76,0.08,1.76],"at":[0,1.56,0],"color":"team","round":0.02},{"shape":"box","size":[1,0.45,1],"at":[0,1.82,0],"color":"gunmetal","round":0.05},{"shape":"cone","size":[0.42,0.9],"at":[0,2.5,0],"color":"team","seg":4,"rot":[0,45,0]},{"shape":"cyl","size":[0.02,0.5,0.02],"at":[0,2.85,0],"color":"steelDark","seg":4},{"shape":"extrude","at":[-1.2,0.18,-1.2],"color":"concreteDark","points":[[-0.2,0],[0.2,0],[0.05,0.9],[-0.05,0.9]],"depth":0.36,"rot":[0,45,0]},{"shape":"extrude","at":[-1.2,0.18,1.2],"color":"concreteDark","points":[[-0.2,0],[0.2,0],[0.05,0.9],[-0.05,0.9]],"depth":0.36,"rot":[0,-45,0]},{"shape":"extrude","at":[1.2,0.18,-1.2],"color":"concreteDark","points":[[-0.2,0],[0.2,0],[0.05,0.9],[-0.05,0.9]],"depth":0.36,"rot":[0,-45,0]},{"shape":"extrude","at":[1.2,0.18,1.2],"color":"concreteDark","points":[[-0.2,0],[0.2,0],[0.05,0.9],[-0.05,0.9]],"depth":0.36,"rot":[0,45,0]},{"shape":"box","size":[0.7,0.62,0.06],"at":[0,0.5,1.26],"color":"steelDark","round":0.03},{"shape":"box","size":[0.04,0.62,0.02],"at":[0,0.5,1.3],"color":"gunmetal"},{"shape":"box","size":[0.82,0.08,0.08],"at":[0,0.84,1.26],"color":"brass"},{"shape":"box","size":[0.34,0.6,0.02],"at":[0.72,0.6,1.27],"color":"team","round":0.01,"mirror":true},{"shape":"gem","size":[0.14,0.18,0.02],"at":[0.72,0.66,1.29],"color":"parchment","mirror":true},{"shape":"box","size":[0.12,0.08,0.04],"at":[0.6,1.24,0.86],"color":"lens","glow":true,"mirror":true},{"shape":"cyl","size":[0.12,0.7,0.14],"at":[0.55,1.45,-0.95],"color":"gunmetal","seg":10,"mirror":true},{"shape":"cyl","size":[0.13,0.05,0.13],"at":[0.55,1.82,-0.95],"color":"brass","seg":10,"mirror":true},{"bone":"light","shape":"cyl","size":[0.1,0.12,0.12],"at":[0,0,0.5],"color":"steelDark","rot":[90,0,0],"seg":10},{"bone":"light","shape":"cyl","size":[0.09,0.02,0.09],"at":[0,0,0.57],"color":"lens","rot":[90,0,0],"seg":10,"glow":true},{"bone":"beacon","shape":"sphere","size":[0.08,0.08,0.08],"color":"vent","glow":true,"seg":8}],"anims":{"idle":{"length":4,"tracks":{"light.rot.y":[[0,-50],[2,50],[4,-50]],"beacon.scale.all":[[0,1],[0.3,1.6],[0.6,1],[4,1]]}}}}
```

### 兵營（barracks）：鐵衛兵營

- 角色：兵營，3×2 格，生產部隊。
- 數值：hp 900、w 3、h 2、cost 150
- 零件 20 個；動作：idle

```json
{"name":"鐵衛兵營","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"flag","at":[1.2,1.35,0.7]}],"parts":[{"shape":"box","size":[2.92,0.14,1.92],"at":[0,0.07,0],"color":"concreteDark","round":0.04},{"shape":"extrude","at":[0,0.14,-0.15],"color":"steel","points":[[0.82,0],[0.78,0.253],[0.663,0.482],[0.482,0.663],[0.253,0.78],[0,0.82],[-0.253,0.78],[-0.482,0.663],[-0.663,0.482],[-0.78,0.253],[-0.82,0]],"depth":2.5,"rot":[0,90,0]},{"shape":"extrude","at":[0,0.15,-0.15],"color":"team","points":[[0.845,0],[0.803,0.261],[0.683,0.496],[0.496,0.683],[0.261,0.803],[0,0.845],[-0.261,0.803],[-0.496,0.683],[-0.683,0.496],[-0.803,0.261],[-0.845,0]],"depth":0.16,"rot":[0,90,0]},{"shape":"extrude","at":[-0.8,0.15,-0.15],"color":"steelDark","points":[[0.836,0],[0.795,0.258],[0.677,0.492],[0.492,0.677],[0.258,0.795],[0,0.836],[-0.258,0.795],[-0.492,0.677],[-0.677,0.492],[-0.795,0.258],[-0.836,0]],"depth":0.05,"rot":[0,90,0]},{"shape":"extrude","at":[-0.4,0.15,-0.15],"color":"steelDark","points":[[0.836,0],[0.795,0.258],[0.677,0.492],[0.492,0.677],[0.258,0.795],[0,0.836],[-0.258,0.795],[-0.492,0.677],[-0.677,0.492],[-0.795,0.258],[-0.836,0]],"depth":0.05,"rot":[0,90,0]},{"shape":"extrude","at":[0.4,0.15,-0.15],"color":"steelDark","points":[[0.836,0],[0.795,0.258],[0.677,0.492],[0.492,0.677],[0.258,0.795],[0,0.836],[-0.258,0.795],[-0.492,0.677],[-0.677,0.492],[-0.795,0.258],[-0.836,0]],"depth":0.05,"rot":[0,90,0]},{"shape":"extrude","at":[0.8,0.15,-0.15],"color":"steelDark","points":[[0.836,0],[0.795,0.258],[0.677,0.492],[0.492,0.677],[0.258,0.795],[0,0.836],[-0.258,0.795],[-0.492,0.677],[-0.677,0.492],[-0.795,0.258],[-0.836,0]],"depth":0.05,"rot":[0,90,0]},{"shape":"extrude","at":[0,0.14,0.66],"color":"gunmetal","points":[[0.82,0],[0.78,0.253],[0.663,0.482],[0.482,0.663],[0.253,0.78],[0,0.82],[-0.253,0.78],[-0.482,0.663],[-0.663,0.482],[-0.78,0.253],[-0.82,0]],"depth":0.06},{"shape":"box","size":[0.46,0.52,0.04],"at":[0,0.4,0.7],"color":"steelDark","round":0.02},{"shape":"box","size":[0.56,0.06,0.05],"at":[0,0.68,0.7],"color":"team"},{"shape":"box","size":[0.1,0.08,0.03],"at":[0.4,0.55,0.7],"color":"lens","glow":true,"mirror":true},{"shape":"capsule","size":[0.07,0.14],"at":[-1.3,0.21,0.85],"color":"parchment","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-1.05,0.21,0.85],"color":"parchment","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.8,0.21,0.85],"color":"parchment","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-1.17,0.33,0.85],"color":"parchment","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.92,0.33,0.85],"color":"parchment","rot":[0,0,90]},{"shape":"box","size":[0.28,0.24,0.24],"at":[1.15,0.26,0.7],"color":"coat","round":0.02},{"shape":"box","size":[0.22,0.2,0.2],"at":[0.9,0.24,0.75],"color":"coatDark","round":0.02},{"shape":"cyl","size":[0.02,1.25,0.02],"at":[1.2,0.76,0.7],"color":"steelDark","seg":6},{"bone":"flag","shape":"box","size":[0.34,0.24,0.015],"at":[-0.18,-0.12,0],"color":"team","round":0.005}],"anims":{"idle":{"length":2.4,"tracks":{"flag.rot.y":[[0,-14],[1.2,14],[2.4,-14]]}}}}
```

### 採集點（collector）：鐵衛採礦井

- 角色：採集點，2×2 格，蓋在資源上提高收入。
- 數值：hp 400、w 2、h 2、cost 100
- 零件 21 個；動作：idle

```json
{"name":"鐵衛採礦井","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"drill","at":[0,0.9,0.1]}],"parts":[{"shape":"box","size":[1.92,0.14,1.92],"at":[0,0.07,0],"color":"concreteDark","round":0.04},{"shape":"cyl","size":[0.42,0.04,0.42],"at":[0,0.15,0.1],"color":"ore","seg":10,"glow":true},{"shape":"torus","size":[0.44,0.05],"at":[0,0.17,0.1],"color":"steelDark","rot":[90,0,0],"seg":12},{"shape":"box","size":[0.06,1.5,0.06],"at":[-0.42,0.8,-0.32],"color":"gunmetal","rot":[12,0,-12]},{"shape":"box","size":[0.06,1.5,0.06],"at":[-0.42,0.8,0.52],"color":"gunmetal","rot":[-12,0,-12]},{"shape":"box","size":[0.06,1.5,0.06],"at":[0.42,0.8,-0.32],"color":"gunmetal","rot":[12,0,12]},{"shape":"box","size":[0.06,1.5,0.06],"at":[0.42,0.8,0.52],"color":"gunmetal","rot":[-12,0,12]},{"shape":"box","size":[0.62,0.08,0.62],"at":[0,1.52,0.1],"color":"team","round":0.02},{"shape":"box","size":[0.66,0.04,0.04],"at":[0,1,0.42],"color":"brass"},{"shape":"box","size":[0.04,0.04,0.66],"at":[0.33,1,0.1],"color":"brass","mirror":true},{"bone":"drill","shape":"cyl","size":[0.06,0.9,0.06],"at":[0,0.2,0],"color":"steel","seg":8},{"bone":"drill","shape":"cone","size":[0.14,0.34],"at":[0,-0.4,0],"color":"steelDark","rot":[180,0,0],"seg":8},{"bone":"drill","shape":"box","size":[0.24,0.16,0.24],"at":[0,0.5,0],"color":"gunmetal","round":0.03},{"shape":"cyl","size":[0.22,0.6,0.22],"at":[-0.62,0.44,-0.6],"color":"steel","seg":12},{"shape":"cyl","size":[0.23,0.08,0.23],"at":[-0.62,0.52,-0.6],"color":"team","seg":12},{"shape":"sphere","size":[0.44,0.2,0.44],"at":[-0.62,0.74,-0.6],"color":"steel","cut":0.5,"seg":12},{"shape":"cyl","size":[0.17,0.46,0.17],"at":[0.66,0.37,-0.62],"color":"steel","seg":12},{"shape":"cyl","size":[0.18,0.07,0.18],"at":[0.66,0.42,-0.62],"color":"team","seg":12},{"shape":"torus","size":[0.32,0.04],"at":[-0.32,0.2,-0.25],"color":"brass","rot":[0,45,0],"arc":180,"seg":10},{"shape":"box","size":[0.24,0.2,0.2],"at":[0.68,0.24,0.66],"color":"ore","glow":true,"round":0.02},{"shape":"box","size":[0.28,0.22,0.24],"at":[0.68,0.22,0.66],"color":"coatDark","round":0.02}],"anims":{"idle":{"length":1.6,"tracks":{"drill.pos.y":[[0,0],[0.8,-0.18],[1.6,0]],"drill.rot.y":[[0,0],[1.6,360,"linear"]]}}}}
```

### 防禦塔（tower）：鐵衛防禦砲塔

- 角色：防禦塔，2×2 格，會自動攻擊範圍內的敵人。
- 數值：hp 1200、w 2、h 2、cost 150
- 零件 16 個；動作：idle、attack

```json
{"name":"鐵衛防禦砲塔","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"turret","at":[0,1.3,0]},{"id":"barrels","parent":"turret","at":[0,0.08,0.2]},{"id":"muzzle","parent":"barrels","at":[0,0,0.72],"scale":0}],"parts":[{"shape":"box","size":[1.9,0.16,1.9],"at":[0,0.08,0],"color":"concreteDark","round":0.04},{"shape":"extrude","at":[0,0.16,0],"color":"concrete","points":[[-0.8,0],[0.8,0],[0.62,0.95],[-0.62,0.95]],"depth":1.4},{"shape":"box","size":[1.28,0.1,1.28],"at":[0,1.12,0],"color":"team","round":0.02},{"shape":"box","size":[0.9,0.08,0.04],"at":[0,0.6,0.71],"color":"steelDark"},{"shape":"box","size":[0.7,0.05,0.02],"at":[0,0.6,0.73],"color":"lens","glow":true},{"shape":"box","size":[0.3,0.5,0.05],"at":[0,0.4,0.72],"color":"steelDark","round":0.02},{"bone":"turret","shape":"cyl","size":[0.38,0.22,0.44],"color":"gunmetal","seg":8},{"bone":"turret","shape":"box","size":[0.5,0.2,0.46],"at":[0,0.16,0.02],"color":"steel","round":0.05},{"bone":"turret","shape":"box","size":[0.52,0.05,0.3],"at":[0,0.27,-0.04],"color":"team","round":0.02},{"bone":"turret","shape":"box","size":[0.1,0.06,0.04],"at":[0.12,0.2,0.25],"color":"lens","glow":true},{"bone":"barrels","shape":"cyl","size":[0.045,0.66,0.05],"at":[0.09,0,0.34],"color":"steelDark","rot":[90,0,0],"seg":8,"mirror":true},{"bone":"barrels","shape":"cyl","size":[0.065,0.08,0.065],"at":[0.09,0,0.66],"color":"brass","rot":[90,0,0],"seg":8,"mirror":true},{"bone":"muzzle","shape":"gem","size":[0.14,0.14,0.252],"at":[0.09,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.224,0.07,0.07],"at":[0.09,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]},{"bone":"muzzle","shape":"gem","size":[0.14,0.14,0.252],"at":[-0.09,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.224,0.07,0.07],"at":[-0.09,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":5,"tracks":{"turret.rot.y":[[0,-35],[2.5,35],[5,-35]]}},"attack":{"length":0.5,"loop":false,"tracks":{"barrels.pos.z":[[0,0],[0.04,-0.12,"out"],[0.4,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1.2,"linear"],[0.09,0.72,"linear"],[0.13,0,"linear"]]}}}}
```

## 套組：廢土拾荒（設定稿）

「廢土拾荒」套組：照使用者提供的設定稿「同世界觀 A｜廢土拾荒軍團」逐段做出（和未來戰爭同一副骨架與動作，只換材質語言：鏽蝕鋼板、拼裝零件、布條、單邊隊伍色護肩與斜背帶）。

### 步槍兵（rifleman）：拾荒步槍手

- 角色：基本遠程步兵，數量最多。
- 數值：hp 100、damage 10、range 5、speed 2.5、radius 0.3、cost 60
- 零件 36 個；動作：idle、walk、attack、death

```json
{"name":"拾荒步槍手","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"hip","at":[0,0.62,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.62,0.02]},{"id":"armR","parent":"torso","at":[-0.34,0.5,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.34,0.5,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.15,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.3,0]},{"id":"legL","parent":"hip","at":[0.15,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.3,0]},{"id":"gun","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"gun","at":[0,0.04,0.56],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.44,0.5,0.3],"at":[0,0.27,0],"color":"dust","round":0.05},{"bone":"torso","shape":"box","size":[0.3,0.22,0.07],"at":[0.04,0.34,0.15],"color":"rust","round":0.02,"rot":[0,0,6]},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[-0.06,0.42,0.19],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[0.13,0.26,0.19],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.46,0.06,0.32],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.5,0.07,0.04],"at":[0,0.32,0.17],"color":"team","rot":[0,0,-32]},{"bone":"armR","shape":"capsule","size":[0.065,0.14],"at":[0,-0.13,0],"color":"dust","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.068,0.17,0.062],"at":[0,-0.09,0],"color":"dustDark","mirror":"foreL"},{"bone":"foreR","shape":"box","size":[0.05,0.06,0.14],"at":[0,-0.05,0.03],"color":"bone","rot":[0,0,40],"mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.1,0.1,0.1],"at":[0,-0.21,0],"color":"leather","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.078,0.16],"at":[0,-0.15,0],"color":"dustDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.076,0.24,0.086],"at":[0,-0.135,0],"color":"leather","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.1,0.12,0.05],"at":[0,-0.04,0.06],"color":"rust","rot":[-8,0,0],"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.14,0.08,0.22],"at":[0,-0.26,0.04],"color":"coal","round":0.03,"mirror":"shinL"},{"bone":"armL","shape":"box","size":[0.24,0.12,0.26],"at":[0.03,0.04,0],"color":"team","round":0.03,"rot":[0,0,-18]},{"bone":"armL","shape":"box","size":[0.06,0.05,0.27],"at":[0.1,0,0],"color":"scrap","rot":[0,0,-18]},{"bone":"hip","shape":"cyl","size":[0.2,0.24,0.26],"at":[0,-0.08,0],"color":"dust","seg":8},{"bone":"head","shape":"sphere","size":[0.29,0.27,0.3],"at":[0,0.06,-0.01],"color":"dust","cut":0.62},{"bone":"head","shape":"box","size":[0.2,0.17,0.15],"at":[0,-0.01,0.07],"color":"scrapDark","round":0.05},{"bone":"head","shape":"cyl","size":[0.04,0.02,0.04],"at":[-0.05,0.03,0.145],"color":"lens","rot":[90,0,0],"glow":true},{"bone":"head","shape":"box","size":[0.07,0.05,0.02],"at":[0.055,0.03,0.145],"color":"rust","rot":[0,0,15]},{"bone":"head","shape":"cyl","size":[0.05,0.09,0.06],"at":[0,-0.08,0.15],"color":"scrap","rot":[90,0,0],"seg":6},{"bone":"head","shape":"box","size":[0.34,0.05,0.05],"at":[0.02,0.1,-0.12],"color":"team","rot":[0,0,10]},{"bone":"torso","shape":"box","size":[0.07,0.11,0.05],"at":[-0.1,0.36,-0.17],"color":"scrap","rot":[0,0,10]},{"bone":"torso","shape":"box","size":[0.07,0.11,0.05],"at":[0,0.33,-0.17],"color":"scrap","rot":[0,0,10]},{"bone":"torso","shape":"box","size":[0.04,0.5,0.02],"at":[0,0.3,-0.16],"color":"leather","rot":[0,0,35]},{"bone":"hip","shape":"box","size":[0.06,0.3,0.02],"at":[0.16,-0.15,0.12],"color":"bone","rot":[0,0,8]},{"bone":"hip","shape":"box","size":[0.06,0.24,0.02],"at":[-0.12,-0.15,0.13],"color":"dustDark","rot":[0,0,-10]},{"bone":"gun","shape":"box","size":[0.04,0.12,0.16],"at":[0,-0.03,-0.13],"color":"scrap"},{"bone":"gun","shape":"box","size":[0.08,0.11,0.24],"at":[0,0.02,0.08],"color":"rustDark","round":0.02},{"bone":"gun","shape":"box","size":[0.05,0.14,0.06],"at":[0,-0.08,0.1],"color":"scrap","rot":[12,0,0]},{"bone":"gun","shape":"box","size":[0.055,0.03,0.065],"at":[0,-0.07,0.1],"color":"bone"},{"bone":"gun","shape":"cyl","size":[0.03,0.3,0.03],"at":[0,0.04,0.35],"color":"coal","rot":[90,0,0],"seg":6},{"bone":"gun","shape":"cyl","size":[0.045,0.05,0.045],"at":[0,0.04,0.5],"color":"scrap","rot":[90,0,0],"seg":6},{"bone":"muzzle","shape":"gem","size":[0.12,0.12,0.216],"at":[0,0,0.04],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.192,0.06,0.06],"at":[0,0,0.04],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":1.8,"tracks":{"hip.pos.y":[[0,0],[0.9,-0.012],[1.8,0]],"torso.rot.x":[[0,0],[0.9,2],[1.8,0]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"walk":{"length":0.8,"tracks":{"legR.rot.x":[[0,22],[0.4,-22],[0.8,22]],"legL.rot.x":[[0,-22],[0.4,22],[0.8,-22]],"shinR.rot.x":[[0,5],[0.24,35],[0.4,5],[0.8,5]],"shinL.rot.x":[[0,5],[0.4,5],[0.6400000000000001,35],[0.8,5]],"hip.pos.y":[[0,-0.022],[0.2,0.022],[0.4,-0.022],[0.6000000000000001,0.022],[0.8,-0.022]],"torso.rot.y":[[0,-5],[0.4,5],[0.8,-5]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"attack":{"length":0.6,"loop":false,"tracks":{"armR.rot.x":[[0,-32],[0.05,-42,"out"],[0.3,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58],[0.05,-66,"out"],[0.3,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]],"torso.rot.x":[[0,0],[0.05,-5,"out"],[0.35,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1,"linear"],[0.09,0.6,"linear"],[0.13,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.49,"in"],[1,-0.47]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-32],[0.6,-9.6]],"foreR.rot.x":[[0,-58],[0.6,-17.4]],"armL.rot.x":[[0,-58],[0.6,-17.4]],"foreL.rot.x":[[0,-42],[0.6,-12.6]],"armR.rot.z":[[0,12],[0.75,-55]],"armL.rot.z":[[0,-38],[0.75,55]]}}}}
```

### 突擊兵（assault）：破門突擊手

- 角色：快速近戰，打建築加成 1.5 倍。
- 數值：hp 140、damage 18、range 0.5、speed 3.5、radius 0.32、cost 70
- 零件 32 個；動作：idle、walk、attack、death

```json
{"name":"破門突擊手","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"hip","at":[0,0.59,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.5923999999999999,0.02]},{"id":"armR","parent":"torso","at":[-0.3808000000000001,0.475,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.3808000000000001,0.475,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.168,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.285,0]},{"id":"legL","parent":"hip","at":[0.168,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.285,0]},{"id":"blade","parent":"foreR","at":[0,-0.2,0.02]},{"id":"burn","parent":"torso","at":[0,0.18,-0.36],"scale":0.5}],"parts":[{"bone":"torso","shape":"box","size":[0.493,0.475,0.336],"at":[0,0.257,0],"color":"dustDark","round":0.05},{"bone":"torso","shape":"box","size":[0.336,0.209,0.07],"at":[0.04,0.323,0.168],"color":"rust","round":0.02,"rot":[0,0,6]},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[-0.06,0.399,0.213],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[0.13,0.247,0.213],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.515,0.06,0.358],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.56,0.07,0.04],"at":[0,0.304,0.19],"color":"team","rot":[0,0,-32]},{"bone":"armR","shape":"capsule","size":[0.073,0.14],"at":[0,-0.13,0],"color":"dustDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.076,0.17,0.069],"at":[0,-0.09,0],"color":"dustDark","mirror":"foreL"},{"bone":"foreR","shape":"box","size":[0.05,0.06,0.14],"at":[0,-0.05,0.03],"color":"bone","rot":[0,0,40],"mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.112,0.112,0.112],"at":[0,-0.21,0],"color":"leather","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.087,0.152],"at":[0,-0.142,0],"color":"dustDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.085,0.228,0.096],"at":[0,-0.128,0],"color":"leather","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.112,0.12,0.05],"at":[0,-0.04,0.06],"color":"rust","rot":[-8,0,0],"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.157,0.08,0.246],"at":[0,-0.245,0.04],"color":"coal","round":0.03,"mirror":"shinL"},{"bone":"armR","shape":"box","size":[0.269,0.12,0.291],"at":[-0.034,0.04,0],"color":"team","round":0.03,"rot":[0,0,18]},{"bone":"armR","shape":"box","size":[0.06,0.05,0.302],"at":[-0.112,0,0],"color":"scrap","rot":[0,0,18]},{"bone":"head","shape":"box","size":[0.284,0.263,0.284],"at":[0,0.05,0.01],"color":"rust","round":0.04},{"bone":"head","shape":"box","size":[0.304,0.05,0.304],"at":[0,0.179,0.01],"color":"scrapDark","round":0.01},{"bone":"head","shape":"box","size":[0.21,0.03,0.02],"at":[0,0.06,0.152],"color":"vent","glow":true},{"bone":"head","shape":"box","size":[0.03,0.231,0.02],"at":[0.06,0.03,0.152],"color":"scrap"},{"bone":"head","shape":"box","size":[0.04,0.12,0.263],"at":[0,0.252,0],"color":"team","round":0.01},{"bone":"hip","shape":"box","size":[0.4,0.14,0.28],"at":[0,-0.04,0],"color":"leather","round":0.03},{"bone":"hip","shape":"box","size":[0.18,0.2,0.03],"at":[0,-0.12,0.16],"color":"team","round":0.02},{"bone":"torso","shape":"capsule","size":[0.09,0.26],"at":[0.11,0.36,-0.24],"color":"rust","mirror":true},{"bone":"torso","shape":"cyl","size":[0.095,0.04,0.095],"at":[0.11,0.42,-0.24],"color":"team","mirror":true},{"bone":"torso","shape":"cyl","size":[0.03,0.06,0.03],"at":[0.11,0.6,-0.24],"color":"scrapDark","mirror":true},{"bone":"torso","shape":"torus","size":[0.2,0.02],"at":[-0.18,0.4,-0.1],"color":"coal","rot":[0,90,0],"arc":150,"seg":8},{"bone":"burn","shape":"cone","size":[0.08,0.24],"at":[0.11,-0.02,0],"color":"vent","rot":[180,0,0],"glow":true,"seg":6,"mirror":true},{"bone":"foreR","shape":"box","size":[0.14,0.2,0.14],"at":[0,-0.12,0],"color":"scrap","round":0.03},{"bone":"blade","shape":"extrude","color":"scrap","points":[[0,0.08],[0.62,0.02],[0.66,-0.1],[0,-0.16]],"depth":0.05,"rot":[0,-90,0]},{"bone":"blade","shape":"extrude","at":[0,0,0.004],"color":"bone","points":[[0.1,-0.12],[0.62,-0.06],[0.66,-0.1],[0.05,-0.17]],"depth":0.055,"rot":[0,-90,0]},{"bone":"blade","shape":"box","size":[0.07,0.06,0.06],"at":[0,-0.02,0.18],"color":"rustDark"}],"anims":{"idle":{"length":1.5,"tracks":{"hip.pos.y":[[0,0],[0.75,-0.012],[1.5,0]],"torso.rot.x":[[0,14]],"armR.rot.x":[[0,-25]],"foreR.rot.x":[[0,-60]],"armL.rot.x":[[0,-10]],"foreL.rot.x":[[0,-35]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-8]],"burn.scale.all":[[0,0.4],[0.75,0.6],[1.5,0.4]]}},"walk":{"length":0.58,"tracks":{"legR.rot.x":[[0,32],[0.29,-32],[0.58,32]],"legL.rot.x":[[0,-32],[0.29,32],[0.58,-32]],"shinR.rot.x":[[0,5],[0.174,35],[0.29,5],[0.58,5]],"shinL.rot.x":[[0,5],[0.29,5],[0.46399999999999997,35],[0.58,5]],"hip.pos.y":[[0,-0.04],[0.145,0.04],[0.29,-0.04],[0.43499999999999994,0.04],[0.58,-0.04]],"torso.rot.y":[[0,-5],[0.29,5],[0.58,-5]],"armR.rot.x":[[0,-25]],"foreR.rot.x":[[0,-60]],"armL.rot.x":[[0,-10]],"foreL.rot.x":[[0,-35]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-8]],"torso.rot.x":[[0,18]],"burn.scale.all":[[0,0.9],[0.29,1.2],[0.58,0.9]]}},"attack":{"length":0.75,"loop":false,"tracks":{"armR.rot.x":[[0,-25],[0.28,-150,"out"],[0.36,-150],[0.46,10,"in"],[0.75,-25]],"foreR.rot.x":[[0,-60],[0.28,-30],[0.46,-5,"in"],[0.75,-60]],"armL.rot.x":[[0,-10]],"foreL.rot.x":[[0,-35]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-8]],"torso.rot.x":[[0,14],[0.28,-2,"out"],[0.46,30,"in"],[0.75,14]],"hip.pos.y":[[0,0],[0.28,0.04],[0.46,-0.06,"in"],[0.75,0]],"burn.scale.all":[[0,0.4],[0.25,1.4],[0.46,0.5],[0.75,0.4]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.45999999999999996,"in"],[1,-0.43999999999999995]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-25],[0.6,-7.5]],"foreR.rot.x":[[0,-60],[0.6,-18]],"armL.rot.x":[[0,-10],[0.6,-3]],"foreL.rot.x":[[0,-35],[0.6,-10.5]],"armR.rot.z":[[0,8],[0.75,-55]],"armL.rot.z":[[0,-8],[0.75,55]]}}}}
```

### 重裝兵（heavy）：廢鐵重火力手

- 角色：慢、耐打、遠程重火力。
- 數值：hp 280、damage 32、range 6.5、speed 1.8、radius 0.45、cost 140
- 零件 36 個；動作：idle、walk、attack、death

```json
{"name":"廢鐵重火力手","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"hip","at":[0,0.59,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.598,0.02]},{"id":"armR","parent":"torso","at":[-0.476,0.475,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.476,0.475,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.21,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.285,0]},{"id":"legL","parent":"hip","at":[0.21,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.285,0]},{"id":"cannon","parent":"torso","at":[-0.22,0.64,0]},{"id":"muzzle","parent":"cannon","at":[0,0,0.66],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.616,0.475,0.42],"at":[0,0.257,0],"color":"leather","round":0.05},{"bone":"torso","shape":"box","size":[0.42,0.209,0.07],"at":[0.04,0.323,0.21],"color":"scrap","round":0.02,"rot":[0,0,6]},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[-0.06,0.399,0.266],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[0.13,0.247,0.266],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.644,0.06,0.448],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.7,0.07,0.04],"at":[0,0.304,0.238],"color":"team","rot":[0,0,-32]},{"bone":"armR","shape":"capsule","size":[0.091,0.14],"at":[0,-0.13,0],"color":"leather","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.095,0.17,0.087],"at":[0,-0.09,0],"color":"dustDark","mirror":"foreL"},{"bone":"foreR","shape":"box","size":[0.05,0.06,0.14],"at":[0,-0.05,0.03],"color":"bone","rot":[0,0,40],"mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.14,0.14,0.14],"at":[0,-0.21,0],"color":"leather","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.109,0.152],"at":[0,-0.142,0],"color":"dustDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.106,0.228,0.12],"at":[0,-0.128,0],"color":"leather","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.14,0.12,0.05],"at":[0,-0.04,0.06],"color":"scrap","rot":[-8,0,0],"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.196,0.08,0.308],"at":[0,-0.245,0.04],"color":"coal","round":0.03,"mirror":"shinL"},{"bone":"armL","shape":"box","size":[0.336,0.12,0.364],"at":[0.042,0.04,0],"color":"team","round":0.03,"rot":[0,0,-18]},{"bone":"armL","shape":"box","size":[0.06,0.05,0.378],"at":[0.14,0,0],"color":"scrap","rot":[0,0,-18]},{"bone":"head","shape":"box","size":[0.297,0.275,0.297],"at":[0,0.05,0.01],"color":"rust","round":0.04},{"bone":"head","shape":"box","size":[0.319,0.05,0.319],"at":[0,0.187,0.01],"color":"scrapDark","round":0.01},{"bone":"head","shape":"box","size":[0.22,0.03,0.02],"at":[0,0.06,0.16],"color":"vent","glow":true},{"bone":"head","shape":"box","size":[0.03,0.242,0.02],"at":[0.06,0.03,0.16],"color":"scrap"},{"bone":"head","shape":"box","size":[0.04,0.12,0.275],"at":[0,0.264,0],"color":"team","round":0.01},{"bone":"hip","shape":"box","size":[0.54,0.18,0.36],"at":[0,-0.04,0],"color":"leather","round":0.04},{"bone":"torso","shape":"box","size":[0.62,0.38,0.4],"at":[0,0.36,-0.02],"color":"rustDark","round":0.06},{"bone":"torso","shape":"box","size":[0.52,0.3,0.07],"at":[0.02,0.38,0.21],"color":"scrap","round":0.02,"rot":[0,0,-4]},{"bone":"torso","shape":"box","size":[0.28,0.16,0.03],"at":[-0.08,0.44,0.25],"color":"team","round":0.01,"rot":[0,0,-4]},{"bone":"torso","shape":"box","size":[0.3,0.26,0.2],"at":[0.04,0.36,-0.3],"color":"scrapDark","round":0.03},{"bone":"torso","shape":"box","size":[0.31,0.04,0.21],"at":[0.04,0.4,-0.3],"color":"team"},{"bone":"cannon","shape":"box","size":[0.22,0.22,0.4],"at":[0,0,0.1],"color":"rustDark","round":0.03},{"bone":"cannon","shape":"cyl","size":[0.09,0.36,0.09],"at":[0,0,0.44],"color":"scrap","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"cyl","size":[0.1,0.03,0.1],"at":[0,0,0.36],"color":"coal","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"cyl","size":[0.1,0.03,0.1],"at":[0,0,0.5],"color":"coal","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"cyl","size":[0.06,0.06,0.06],"at":[0,0,0.64],"color":"coal","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"torus","size":[0.16,0.03],"at":[0.12,-0.12,0.05],"color":"bone","rot":[0,90,0],"arc":200,"seg":10},{"bone":"cannon","shape":"box","size":[0.06,0.08,0.1],"at":[0,0.15,0.06],"color":"scrap"},{"bone":"muzzle","shape":"gem","size":[0.2,0.2,0.36],"at":[0,0,0.03],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.32,0.1,0.1],"at":[0,0,0.03],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-60]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,24]],"armL.rot.z":[[0,-12]],"cannon.rot.y":[[0,-5],[1.1,5],[2.2,-5]]}},"walk":{"length":1,"tracks":{"legR.rot.x":[[0,16],[0.5,-16],[1,16]],"legL.rot.x":[[0,-16],[0.5,16],[1,-16]],"shinR.rot.x":[[0,5],[0.3,35],[0.5,5],[1,5]],"shinL.rot.x":[[0,5],[0.5,5],[0.8,35],[1,5]],"hip.pos.y":[[0,-0.025],[0.25,0.025],[0.5,-0.025],[0.75,0.025],[1,-0.025]],"torso.rot.y":[[0,-5],[0.5,5],[1,-5]],"armR.rot.x":[[0,-60]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,24]],"armL.rot.z":[[0,-12]],"torso.rot.z":[[0,-4],[0.5,4],[1,-4]]}},"attack":{"length":1,"loop":false,"tracks":{"armR.rot.x":[[0,-60]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,24]],"armL.rot.z":[[0,-12]],"cannon.pos.z":[[0,0],[0.04,-0.08,"out"],[0.12,0],[0.16,-0.08,"out"],[0.24,0],[0.28,-0.08,"out"],[0.5,0]],"torso.rot.x":[[0,0],[0.06,-5,"out"],[0.6,0]],"muzzle.scale.all":[[0,0,"linear"],[0.02,1.2,"linear"],[0.08,0,"linear"],[0.14,1.2,"linear"],[0.2,0,"linear"],[0.26,1.2,"linear"],[0.32,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.45999999999999996,"in"],[1,-0.43999999999999995]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-60],[0.6,-18]],"foreR.rot.x":[[0,-70],[0.6,-21]],"armL.rot.x":[[0,-30],[0.6,-9]],"foreL.rot.x":[[0,-50],[0.6,-15]],"armR.rot.z":[[0,24],[0.75,-55]],"armL.rot.z":[[0,-12],[0.75,55]]}}}}
```

### 指揮官（commander）：戰團旗官

- 角色：英雄：集結（範圍增益）與砲擊（指定區域）。技能：集結號令、砲擊。
- 數值：hp 450、damage 18、range 6、speed 2.6、radius 0.45、cost 0
- 零件 37 個；動作：idle、walk、attack、death

```json
{"name":"戰團旗官","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"hip","at":[0,0.65,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.651,0.02]},{"id":"armR","parent":"torso","at":[-0.35700000000000004,0.525,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.35700000000000004,0.525,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.1575,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.315,0]},{"id":"legL","parent":"hip","at":[0.1575,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.315,0]},{"id":"sword","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"foreL","at":[0,-0.24,0.24],"scale":0},{"id":"banner","parent":"torso","at":[-0.1,1,-0.24]}],"parts":[{"bone":"torso","shape":"box","size":[0.462,0.525,0.315],"at":[0,0.284,0],"color":"teamDark","round":0.05},{"bone":"torso","shape":"box","size":[0.315,0.231,0.07],"at":[0.04,0.357,0.158],"color":"scrap","round":0.02,"rot":[0,0,6]},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[-0.06,0.441,0.2],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[0.13,0.273,0.2],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.483,0.06,0.336],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.525,0.07,0.04],"at":[0,0.336,0.179],"color":"team","rot":[0,0,-32]},{"bone":"armR","shape":"capsule","size":[0.068,0.14],"at":[0,-0.13,0],"color":"teamDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.071,0.17,0.065],"at":[0,-0.09,0],"color":"dustDark","mirror":"foreL"},{"bone":"foreR","shape":"box","size":[0.05,0.06,0.14],"at":[0,-0.05,0.03],"color":"bone","rot":[0,0,40],"mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.105,0.105,0.105],"at":[0,-0.21,0],"color":"leather","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.082,0.168],"at":[0,-0.158,0],"color":"dustDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.08,0.252,0.09],"at":[0,-0.142,0],"color":"leather","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.105,0.12,0.05],"at":[0,-0.04,0.06],"color":"scrap","rot":[-8,0,0],"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.147,0.08,0.231],"at":[0,-0.275,0.04],"color":"coal","round":0.03,"mirror":"shinL"},{"bone":"armR","shape":"box","size":[0.252,0.12,0.273],"at":[-0.032,0.04,0],"color":"team","round":0.03,"rot":[0,0,18]},{"bone":"armR","shape":"box","size":[0.06,0.05,0.284],"at":[-0.105,0,0],"color":"scrap","rot":[0,0,18]},{"bone":"head","shape":"sphere","size":[0.296,0.275,0.306],"at":[0,0.06,-0.01],"color":"dust","cut":0.62},{"bone":"head","shape":"box","size":[0.204,0.173,0.15],"at":[0,-0.01,0.07],"color":"scrapDark","round":0.05},{"bone":"head","shape":"cyl","size":[0.04,0.02,0.04],"at":[-0.05,0.03,0.145],"color":"lens","rot":[90,0,0],"glow":true},{"bone":"head","shape":"box","size":[0.07,0.05,0.02],"at":[0.055,0.03,0.145],"color":"rust","rot":[0,0,15]},{"bone":"head","shape":"cyl","size":[0.05,0.09,0.06],"at":[0,-0.08,0.15],"color":"scrap","rot":[90,0,0],"seg":6},{"bone":"head","shape":"box","size":[0.347,0.05,0.05],"at":[0.02,0.1,-0.12],"color":"team","rot":[0,0,10]},{"bone":"hip","shape":"cyl","size":[0.24,0.52,0.36],"at":[0,-0.21,-0.02],"color":"teamDark","seg":8},{"bone":"hip","shape":"box","size":[0.1,0.16,0.02],"at":[0.2,-0.44,0.2],"color":"teamDark","rot":[0,0,20]},{"bone":"hip","shape":"box","size":[0.12,0.14,0.02],"at":[-0.18,-0.45,0.22],"color":"teamDark","rot":[0,0,-15]},{"bone":"armL","shape":"box","size":[0.2,0.06,0.22],"at":[0.04,0.05,0],"color":"scrap","rot":[0,0,15]},{"bone":"armL","shape":"box","size":[0.22,0.02,0.02],"at":[0.04,0.02,0.12],"color":"bone","rot":[0,0,15]},{"bone":"torso","shape":"cyl","size":[0.02,1.1,0.02],"at":[-0.1,0.55,-0.24],"color":"scrapDark","seg":6},{"bone":"banner","shape":"extrude","color":"team","points":[[0,0],[0.44,0.02],[0.38,-0.16],[0.46,-0.3],[0.3,-0.36],[0.34,-0.5],[0,-0.46]],"depth":0.015},{"bone":"banner","shape":"extrude","at":[0.1,-0.2,0.012],"color":"bone","points":[[0,0.06],[0.12,0.06],[0.06,-0.08]],"depth":0.01},{"bone":"sword","shape":"cyl","size":[0.025,0.12,0.025],"at":[0,0,-0.03],"color":"leather","rot":[90,0,0],"seg":6},{"bone":"sword","shape":"box","size":[0.12,0.03,0.03],"at":[0,0,0.04],"color":"scrap"},{"bone":"sword","shape":"extrude","at":[0,0,0.05],"color":"bone","points":[[0,0.03],[0.4,0.02],[0.46,-0.02],[0,-0.03]],"depth":0.02,"rot":[0,-90,0]},{"bone":"foreL","shape":"box","size":[0.05,0.1,0.1],"at":[0,-0.25,0.04],"color":"rustDark","round":0.02},{"bone":"foreL","shape":"cyl","size":[0.04,0.16,0.04],"at":[0,-0.23,0.14],"color":"vent","rot":[90,0,0],"seg":8},{"bone":"muzzle","shape":"gem","size":[0.12,0.12,0.216],"at":[0,0,0.02],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.192,0.06,0.06],"at":[0,0,0.02],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2,"tracks":{"hip.pos.y":[[0,0],[1,-0.012],[2,0]],"torso.rot.x":[[0,0],[1,2],[2,0]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-60]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-14],[1,14],[2,-14]]}},"walk":{"length":0.82,"tracks":{"legR.rot.x":[[0,22],[0.41,-22],[0.82,22]],"legL.rot.x":[[0,-22],[0.41,22],[0.82,-22]],"shinR.rot.x":[[0,5],[0.24599999999999997,35],[0.41,5],[0.82,5]],"shinL.rot.x":[[0,5],[0.41,5],[0.656,35],[0.82,5]],"hip.pos.y":[[0,-0.022],[0.205,0.022],[0.41,-0.022],[0.615,0.022],[0.82,-0.022]],"torso.rot.y":[[0,-5],[0.41,5],[0.82,-5]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-60]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-24],[0.41,20],[0.82,-24]]}},"attack":{"length":0.7,"loop":false,"tracks":{"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-60]],"armL.rot.x":[[0,-15],[0.12,-120,"out"],[0.45,-120],[0.7,-15]],"foreL.rot.x":[[0,-20],[0.12,-10,"out"],[0.45,-10],[0.7,-20]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-8]],"muzzle.scale.all":[[0,0,"linear"],[0.14,0,"linear"],[0.16,1.2,"linear"],[0.23,0.72,"linear"],[0.27,0,"linear"]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.52,"in"],[1,-0.5]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-10],[0.6,-3]],"foreR.rot.x":[[0,-60],[0.6,-18]],"armL.rot.x":[[0,-15],[0.6,-4.5]],"foreL.rot.x":[[0,-20],[0.6,-6]],"armR.rot.z":[[0,10],[0.75,-55]],"armL.rot.z":[[0,-8],[0.75,55]]}}}}
```

### 先鋒（vanguard）：鐵壁破陣者

- 角色：英雄：衝鋒與防護，近戰坦克。技能：衝鋒、堅守。
- 數值：hp 650、damage 30、range 0.6、speed 3.2、radius 0.45、cost 0
- 零件 33 個；動作：idle、walk、attack、death

```json
{"name":"鐵壁破陣者","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"hip","at":[0,0.668,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.677,0.02]},{"id":"armR","parent":"torso","at":[-0.493,0.54,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.493,0.54,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.2175,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.324,0]},{"id":"legL","parent":"hip","at":[0.2175,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.324,0]},{"id":"hammer","parent":"foreR","at":[0,-0.22,0],"rot":[70,0,0]},{"id":"shield","parent":"foreL","at":[0.02,-0.12,0.12]}],"parts":[{"bone":"torso","shape":"box","size":[0.638,0.54,0.435],"at":[0,0.292,0],"color":"scrapDark","round":0.05},{"bone":"torso","shape":"box","size":[0.435,0.238,0.07],"at":[0.04,0.367,0.217],"color":"rust","round":0.02,"rot":[0,0,6]},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[-0.06,0.454,0.275],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.04,0.04,0.02],"at":[0.13,0.281,0.275],"color":"scrap"},{"bone":"torso","shape":"box","size":[0.667,0.06,0.464],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.725,0.07,0.04],"at":[0,0.346,0.246],"color":"team","rot":[0,0,-32]},{"bone":"armR","shape":"capsule","size":[0.094,0.14],"at":[0,-0.13,0],"color":"scrapDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.099,0.17,0.09],"at":[0,-0.09,0],"color":"dustDark","mirror":"foreL"},{"bone":"foreR","shape":"box","size":[0.05,0.06,0.14],"at":[0,-0.05,0.03],"color":"bone","rot":[0,0,40],"mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.145,0.145,0.145],"at":[0,-0.21,0],"color":"leather","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.113,0.173],"at":[0,-0.162,0],"color":"dustDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.11,0.259,0.125],"at":[0,-0.146,0],"color":"leather","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.145,0.12,0.05],"at":[0,-0.04,0.06],"color":"rust","rot":[-8,0,0],"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.203,0.08,0.319],"at":[0,-0.284,0.04],"color":"coal","round":0.03,"mirror":"shinL"},{"bone":"armR","shape":"box","size":[0.348,0.12,0.377],"at":[-0.043,0.04,0],"color":"team","round":0.03,"rot":[0,0,18]},{"bone":"armR","shape":"box","size":[0.06,0.05,0.392],"at":[-0.145,0,0],"color":"scrap","rot":[0,0,18]},{"bone":"head","shape":"box","size":[0.324,0.3,0.324],"at":[0,0.05,0.01],"color":"rust","round":0.04},{"bone":"head","shape":"box","size":[0.348,0.05,0.348],"at":[0,0.204,0.01],"color":"scrapDark","round":0.01},{"bone":"head","shape":"box","size":[0.24,0.03,0.02],"at":[0,0.06,0.174],"color":"vent","glow":true},{"bone":"head","shape":"box","size":[0.03,0.264,0.02],"at":[0.06,0.03,0.174],"color":"scrap"},{"bone":"head","shape":"box","size":[0.04,0.12,0.3],"at":[0,0.288,0],"color":"team","round":0.01},{"bone":"hip","shape":"box","size":[0.56,0.2,0.4],"at":[0,-0.05,0],"color":"leather","round":0.04},{"bone":"torso","shape":"box","size":[0.72,0.44,0.46],"at":[0,0.38,-0.02],"color":"rust","round":0.06},{"bone":"torso","shape":"box","size":[0.4,0.24,0.06],"at":[-0.08,0.46,0.22],"color":"scrap","rot":[0,0,8]},{"bone":"torso","shape":"box","size":[0.3,0.2,0.06],"at":[0.14,0.28,0.22],"color":"rustDark","rot":[0,0,-6]},{"bone":"hammer","shape":"cyl","size":[0.035,0.46,0.035],"at":[0,0,0.12],"color":"leather","rot":[90,0,0],"seg":6},{"bone":"hammer","shape":"box","size":[0.28,0.22,0.24],"at":[0,0,0.38],"color":"scrapDark","round":0.03},{"bone":"hammer","shape":"box","size":[0.3,0.06,0.26],"at":[0,0.06,0.38],"color":"rust"},{"bone":"shield","shape":"box","size":[0.07,1,0.66],"at":[0.06,0.02,0.1],"color":"team","round":0.02,"rot":[0,-12,0]},{"bone":"shield","shape":"box","size":[0.08,0.06,0.68],"at":[0.06,0.3,0.1],"color":"scrap","rot":[0,-12,0]},{"bone":"shield","shape":"box","size":[0.08,0.06,0.68],"at":[0.06,-0.26,0.1],"color":"scrap","rot":[0,-12,0]},{"bone":"shield","shape":"box","size":[0.085,0.3,0.05],"at":[0.06,0.02,0.17],"color":"bone","rot":[28,-12,0]},{"bone":"shield","shape":"box","size":[0.085,0.3,0.05],"at":[0.06,0.02,0.03],"color":"bone","rot":[-28,-12,0]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-35]],"foreL.rot.x":[[0,-55]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-10]]}},"walk":{"length":0.95,"tracks":{"legR.rot.x":[[0,18],[0.475,-18],[0.95,18]],"legL.rot.x":[[0,-18],[0.475,18],[0.95,-18]],"shinR.rot.x":[[0,5],[0.285,35],[0.475,5],[0.95,5]],"shinL.rot.x":[[0,5],[0.475,5],[0.76,35],[0.95,5]],"hip.pos.y":[[0,-0.03],[0.2375,0.03],[0.475,-0.03],[0.7124999999999999,0.03],[0.95,-0.03]],"torso.rot.y":[[0,-5],[0.475,5],[0.95,-5]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-35]],"foreL.rot.x":[[0,-55]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-10]],"torso.rot.z":[[0,-4],[0.47,4],[0.95,-4]]}},"attack":{"length":1,"loop":false,"tracks":{"armR.rot.x":[[0,-20],[0.4,-165,"out"],[0.5,-165],[0.62,10,"in"],[1,-20]],"foreR.rot.x":[[0,-40],[0.4,-10],[0.62,-5,"in"],[1,-40]],"armL.rot.x":[[0,-35]],"foreL.rot.x":[[0,-55]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-10]],"torso.rot.x":[[0,0],[0.4,-10,"out"],[0.62,20,"in"],[1,0]],"hip.pos.y":[[0,0],[0.4,0.03],[0.62,-0.07,"in"],[1,0]]}},"death":{"length":1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.3,-0.1,"in"],[0.75,-0.538,"in"],[1,-0.518]],"hip.rot.x":[[0,0],[0.3,-8],[0.75,-86,"in"],[1,-82]],"shinR.rot.x":[[0,0],[0.3,45],[0.75,12],[1,8]],"shinL.rot.x":[[0,0],[0.3,35],[0.75,6],[1,4]],"head.rot.x":[[0,0],[0.75,10],[1,20]],"armR.rot.x":[[0,-20],[0.6,-6]],"foreR.rot.x":[[0,-40],[0.6,-12]],"armL.rot.x":[[0,-35],[0.6,-10.5]],"foreL.rot.x":[[0,-55],[0.6,-16.5]],"armR.rot.z":[[0,10],[0.75,-55]],"armL.rot.z":[[0,-10],[0.75,55]]}}}}
```

### 主堡（hq）：拾荒軍團堡壘

- 角色：主堡，3×3 格，被摧毀就輸。生產步兵。
- 數值：hp 2500、w 3、h 3、cost 0
- 零件 37 個；動作：idle

```json
{"name":"拾荒軍團堡壘","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"light","at":[0.2,2.35,0.2]},{"id":"beacon","at":[-0.35,3.25,-0.2]}],"parts":[{"shape":"box","size":[2.92,0.16,2.92],"at":[0,0.08,0],"color":"concreteDark","round":0.04},{"shape":"box","size":[1.2,0.68,0.6],"at":[-0.7,0.5,0.2],"color":"rust","round":0.02,"rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[-1,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[-0.7,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[-0.4,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[1.2,0.68,0.6],"at":[0.7,0.5,0.2],"color":"team","round":0.02,"rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[0.4,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[0.7,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.612],"at":[1,0.5,0.2],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[2.4,0.68,0.7],"at":[0,0.5,-0.75],"color":"rustDark","round":0.02,"rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.714],"at":[-0.6,0.5,-0.75],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.714],"at":[0,0.5,-0.75],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.03,0.687,0.714],"at":[0.6,0.5,-0.75],"color":"scrapDark","rot":[0,0,0]},{"shape":"box","size":[0.62,0.62,0.6],"at":[0,0.47,0.95],"color":"concrete","round":0.03},{"shape":"box","size":[0.4,0.44,0.04],"at":[0,0.4,1.26],"color":"coal","round":0.02},{"shape":"box","size":[0.5,0.06,0.05],"at":[0,0.66,1.26],"color":"team"},{"shape":"box","size":[1.5,0.66,0.6],"at":[0.1,1.18,-0.35],"color":"scrap","round":0.02,"rot":[0,90,0]},{"shape":"box","size":[0.03,0.667,0.612],"at":[0.1,1.18,-0.725],"color":"scrapDark","rot":[0,90,0]},{"shape":"box","size":[0.03,0.667,0.612],"at":[0.1,1.18,-0.35],"color":"scrapDark","rot":[0,90,0]},{"shape":"box","size":[0.03,0.667,0.612],"at":[0.1,1.18,0.025],"color":"scrapDark","rot":[0,90,0]},{"shape":"box","size":[0.9,0.5,0.9],"at":[0.1,1.76,-0.2],"color":"concrete","round":0.04},{"shape":"box","size":[0.94,0.06,0.94],"at":[0.1,2.03,-0.2],"color":"team"},{"shape":"cyl","size":[0.025,1.3,0.03],"at":[-0.35,2.6,-0.2],"color":"scrapDark","seg":4},{"shape":"cyl","size":[0.02,1,0.025],"at":[-0.22,2.48,-0.2],"color":"scrapDark","seg":4},{"shape":"box","size":[0.16,0.02,0.02],"at":[-0.28,2.1,-0.2],"color":"scrap"},{"shape":"box","size":[0.16,0.02,0.02],"at":[-0.28,2.35,-0.2],"color":"scrap"},{"shape":"box","size":[0.16,0.02,0.02],"at":[-0.28,2.6,-0.2],"color":"scrap"},{"shape":"box","size":[0.16,0.02,0.02],"at":[-0.28,2.85,-0.2],"color":"scrap"},{"shape":"extrude","at":[-0.2,3.05,-0.2],"color":"team","points":[[0,0],[0.34,-0.04],[0.3,-0.14],[0.36,-0.22],[0,-0.2]],"depth":0.01},{"shape":"cyl","size":[0.03,0.32,0.03],"at":[0.2,2.2,0.2],"color":"scrapDark","seg":4},{"bone":"light","shape":"cyl","size":[0.12,0.16,0.14],"at":[0,0,0.1],"color":"scrapDark","rot":[90,0,0],"seg":8},{"bone":"light","shape":"cyl","size":[0.11,0.02,0.11],"at":[0,0,0.19],"color":"lens","rot":[90,0,0],"seg":8,"glow":true},{"bone":"beacon","shape":"sphere","size":[0.08,0.08,0.08],"color":"vent","glow":true,"seg":6},{"shape":"capsule","size":[0.07,0.14],"at":[-1.2,0.22,1.25],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.95,0.22,1.25],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[0.95,0.22,1.25],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[1.2,0.22,1.25],"color":"dust","rot":[0,0,90]}],"anims":{"idle":{"length":4,"tracks":{"light.rot.y":[[0,-60],[2,50],[4,-60]],"beacon.scale.all":[[0,1],[0.3,1.7],[0.6,1],[4,1]]}}}}
```

### 兵營（barracks）：拼裝兵站

- 角色：兵營，3×2 格，生產部隊。
- 數值：hp 900、w 3、h 2、cost 150
- 零件 20 個；動作：idle

```json
{"name":"拼裝兵站","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"flag","at":[-1.25,1.3,0.72]}],"parts":[{"shape":"box","size":[2.92,0.12,1.92],"at":[0,0.06,0],"color":"concreteDark","round":0.03},{"shape":"extrude","at":[0,0.12,-0.2],"color":"scrap","points":[[0.85,0],[0.808,0.263],[0.688,0.5],[0.5,0.688],[0.263,0.808],[0,0.85],[-0.263,0.808],[-0.5,0.688],[-0.688,0.5],[-0.808,0.263],[-0.85,0]],"depth":2.4,"rot":[0,90,0]},{"shape":"extrude","at":[-0.8,0.13,-0.2],"color":"rust","points":[[0.867,0],[0.825,0.268],[0.701,0.51],[0.51,0.701],[0.268,0.825],[0,0.867],[-0.268,0.825],[-0.51,0.701],[-0.701,0.51],[-0.825,0.268],[-0.867,0]],"depth":0.4,"rot":[0,90,0]},{"shape":"extrude","at":[0,0.13,-0.2],"color":"team","points":[[0.867,0],[0.825,0.268],[0.701,0.51],[0.51,0.701],[0.268,0.825],[0,0.867],[-0.268,0.825],[-0.51,0.701],[-0.701,0.51],[-0.825,0.268],[-0.867,0]],"depth":0.4,"rot":[0,90,0]},{"shape":"extrude","at":[0.8,0.13,-0.2],"color":"rustDark","points":[[0.867,0],[0.825,0.268],[0.701,0.51],[0.51,0.701],[0.268,0.825],[0,0.867],[-0.268,0.825],[-0.51,0.701],[-0.701,0.51],[-0.825,0.268],[-0.867,0]],"depth":0.4,"rot":[0,90,0]},{"shape":"extrude","at":[0,0.12,0.62],"color":"scrapDark","points":[[0.85,0],[0.808,0.263],[0.688,0.5],[0.5,0.688],[0.263,0.808],[0,0.85],[-0.263,0.808],[-0.5,0.688],[-0.688,0.5],[-0.808,0.263],[-0.85,0]],"depth":0.05},{"shape":"box","size":[0.9,0.62,0.08],"at":[0,0.43,0.64],"color":"coal","round":0.02},{"shape":"box","size":[1,0.07,0.1],"at":[0,0.76,0.64],"color":"team"},{"shape":"box","size":[0.5,0.05,0.05],"at":[0.95,0.56,0.82],"color":"leather"},{"shape":"box","size":[0.05,0.48,0.05],"at":[0.72,0.36,0.82],"color":"leather","mirror":false},{"shape":"box","size":[0.05,0.48,0.05],"at":[1.18,0.36,0.82],"color":"leather"},{"shape":"box","size":[0.03,0.42,0.03],"at":[0.8,0.38,0.86],"color":"scrapDark","rot":[8,0,0]},{"shape":"box","size":[0.03,0.42,0.03],"at":[0.9,0.38,0.86],"color":"scrapDark","rot":[8,0,0]},{"shape":"box","size":[0.03,0.42,0.03],"at":[1,0.38,0.86],"color":"scrapDark","rot":[8,0,0]},{"shape":"box","size":[0.03,0.42,0.03],"at":[1.1,0.38,0.86],"color":"scrapDark","rot":[8,0,0]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.95,0.19,0.86],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.7,0.19,0.86],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.07,0.14],"at":[-0.82,0.31,0.86],"color":"dust","rot":[0,0,90]},{"shape":"cyl","size":[0.02,1.2,0.02],"at":[-1.25,0.72,0.72],"color":"scrapDark","seg":4},{"bone":"flag","shape":"extrude","color":"team","points":[[0,0],[0.32,-0.02],[0.26,-0.12],[0.33,-0.22],[0,-0.22]],"depth":0.01}],"anims":{"idle":{"length":2.4,"tracks":{"flag.rot.y":[[0,-14],[1.2,14],[2.4,-14]]}}}}
```

### 採集點（collector）：廢脈抽取架

- 角色：採集點，2×2 格，蓋在資源上提高收入。
- 數值：hp 400、w 2、h 2、cost 100
- 零件 16 個；動作：idle

```json
{"name":"廢脈抽取架","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"drill","at":[0,1,0.1]}],"parts":[{"shape":"box","size":[1.92,0.12,1.92],"at":[0,0.06,0],"color":"concreteDark","round":0.03},{"shape":"extrude","at":[0,0.13,0.1],"color":"ore","points":[[-0.5,0.05],[-0.1,0.12],[0.2,0],[0.55,0.1],[0.5,-0.05],[0.15,-0.12],[-0.2,-0.02],[-0.5,-0.08]],"depth":0.02,"rot":[90,0,0],"glow":true},{"shape":"box","size":[0.07,1.6,0.07],"at":[0.401,0.82,0.224],"color":"rust","rot":[-3.546,0,11.464]},{"shape":"box","size":[0.07,1.6,0.07],"at":[-0.31,0.82,0.384],"color":"rust","rot":[-8.106,0,-8.849]},{"shape":"box","size":[0.07,1.6,0.07],"at":[-0.129,0.82,-0.3],"color":"rust","rot":[11.419,0,-3.688]},{"shape":"cyl","size":[0.24,0.12,0.26],"at":[0,1.6,0.1],"color":"team","seg":6},{"bone":"drill","shape":"cyl","size":[0.06,1,0.06],"at":[0,0.1,0],"color":"scrap","seg":6},{"bone":"drill","shape":"cone","size":[0.13,0.3],"at":[0,-0.52,0],"color":"scrapDark","rot":[180,0,0],"seg":6},{"bone":"drill","shape":"box","size":[0.22,0.16,0.22],"at":[0,0.4,0],"color":"rustDark","round":0.02},{"shape":"cyl","size":[0.15,0.4,0.15],"at":[-0.66,0.32,0.62],"color":"rust","seg":10},{"shape":"cyl","size":[0.155,0.05,0.155],"at":[-0.66,0.38,0.62],"color":"team","seg":10},{"shape":"cyl","size":[0.15,0.4,0.15],"at":[-0.66,0.32,0.28],"color":"oil","seg":10},{"shape":"cyl","size":[0.15,0.4,0.15],"at":[0.7,0.32,0.66],"color":"rustDark","seg":10,"rot":[0,0,80]},{"shape":"capsule","size":[0.22,0.6],"at":[0.55,0.36,-0.6],"color":"scrap","rot":[0,0,90]},{"shape":"cyl","size":[0.23,0.08,0.23],"at":[0.55,0.36,-0.6],"color":"team","rot":[0,0,90],"seg":10},{"shape":"torus","size":[0.3,0.035],"at":[0.25,0.18,-0.3],"color":"coal","rot":[0,40,0],"arc":180,"seg":10}],"anims":{"idle":{"length":1.8,"tracks":{"drill.pos.y":[[0,0],[0.9,-0.2],[1.8,0]],"drill.rot.y":[[0,0],[1.8,360,"linear"]]}}}}
```

### 防禦塔（tower）：回收砲台

- 角色：防禦塔，2×2 格，會自動攻擊範圍內的敵人。
- 數值：hp 1200、w 2、h 2、cost 150
- 零件 18 個；動作：idle、attack

```json
{"name":"回收砲台","palette":{"rust":"#8a5a3c","rustDark":"#5e3d2a","scrap":"#6e6a62","scrapDark":"#45423d","coal":"#2b2927","leather":"#4f3a2a","dust":"#9a8f7b","dustDark":"#6f6656","bone":"#d9d0bb","lens":"#d9e6e0","flash":"#ffe9a6","vent":"#ffb04a","concrete":"#8b877d","concreteDark":"#67645c","oil":"#2e2a24","ore":"#c9a46a"},"bones":[{"id":"turret","at":[0,1.15,0]},{"id":"barrel","parent":"turret","at":[0,0.1,0.18]},{"id":"muzzle","parent":"barrel","at":[0,0,0.82],"scale":0}],"parts":[{"shape":"box","size":[1.92,0.14,1.92],"at":[0,0.07,0],"color":"concreteDark","round":0.03},{"shape":"extrude","at":[0,0.14,0],"color":"concrete","points":[[-0.82,0],[0.82,0],[0.66,0.9],[-0.66,0.9]],"depth":1.5},{"shape":"capsule","size":[0.08,0.16],"at":[-0.55,0.24,0.84],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.08,0.16],"at":[-0.27,0.24,0.84],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.08,0.16],"at":[0.27,0.24,0.84],"color":"dust","rot":[0,0,90]},{"shape":"capsule","size":[0.08,0.16],"at":[0.55,0.24,0.84],"color":"dust","rot":[0,0,90]},{"shape":"box","size":[1.36,0.1,1.36],"at":[0,1.07,0],"color":"team","round":0.02},{"shape":"box","size":[0.6,0.06,0.04],"at":[0,0.66,0.76],"color":"coal"},{"bone":"turret","shape":"cyl","size":[0.42,0.2,0.46],"color":"scrapDark","seg":6},{"bone":"turret","shape":"box","size":[0.5,0.26,0.5],"at":[0,0.18,-0.02],"color":"rust","round":0.04,"rot":[0,6,0]},{"bone":"turret","shape":"box","size":[0.14,0.2,0.3],"at":[0.34,0.12,-0.1],"color":"rustDark","round":0.02},{"bone":"turret","shape":"box","size":[0.15,0.05,0.31],"at":[0.34,0.2,-0.1],"color":"team"},{"bone":"turret","shape":"box","size":[0.1,0.06,0.06],"at":[-0.14,0.32,0.2],"color":"lens","glow":true},{"bone":"barrel","shape":"cyl","size":[0.06,0.76,0.075],"at":[0,0,0.42],"color":"scrap","rot":[90,0,0],"seg":6},{"bone":"barrel","shape":"cyl","size":[0.085,0.1,0.085],"at":[0,0,0.78],"color":"coal","rot":[90,0,0],"seg":6},{"bone":"barrel","shape":"cyl","size":[0.09,0.05,0.09],"at":[0,0,0.3],"color":"bone","rot":[90,0,0],"seg":6},{"bone":"muzzle","shape":"gem","size":[0.17,0.17,0.306],"at":[0,0,0.04],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.272,0.085,0.085],"at":[0,0,0.04],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":5,"tracks":{"turret.rot.y":[[0,-35],[2.5,35],[5,-35]]}},"attack":{"length":0.55,"loop":false,"tracks":{"barrel.pos.z":[[0,0],[0.04,-0.16,"out"],[0.45,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1.3,"linear"],[0.09,0.78,"linear"],[0.13,0,"linear"]]}}}}
```

## 套組：外星蟲族（設定稿）

「外星蟲族」套組：照設定稿「異世界 C｜外星蟲族」逐段做出。完全不同的身體：多足昆蟲骨架（兩段式腳、交替步態）、甲殼、骨刺、囊袋與膜；隊伍色在大片甲殼上，酸液青綠只用在發射口與核心。

### 步槍兵（rifleman）：酸液噴射蟲

- 角色：基本遠程步兵，數量最多。
- 數值：hp 100、damage 10、range 5、speed 2.5、radius 0.3、cost 60
- 零件 19 個；動作：idle、walk、attack、death

```json
{"name":"酸液噴射蟲","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"body","at":[0,0.5,0],"rot":[-18,0,0]},{"id":"abd","parent":"body","at":[0,-0.04,-0.28]},{"id":"sac","parent":"body","at":[0,0.2,-0.1]},{"id":"head","parent":"body","at":[0,0.2,0.22]},{"id":"muzzle","parent":"head","at":[0,-0.1,0.36],"scale":0},{"id":"l1","parent":"body","at":[0.12,0,0.14],"rot":[0,-25,0]},{"id":"r1","parent":"body","at":[-0.12,0,0.14],"rot":[0,25,0]},{"id":"l2","parent":"body","at":[0.12,0,-0.14],"rot":[0,25,0]},{"id":"r2","parent":"body","at":[-0.12,0,-0.14],"rot":[0,-25,0]}],"parts":[{"bone":"l1","shape":"capsule","size":[0.033,0.447],"at":[0.212,0.07,0],"color":"chitin","rot":[0,0,-71.768],"mirror":"r1"},{"bone":"l1","shape":"capsule","size":[0.025,0.678],"at":[0.537,-0.18,0],"color":"chitin","rot":[0,0,19.37],"mirror":"r1"},{"bone":"l1","shape":"cone","size":[0.028,0.08],"at":[0.65,-0.46,0],"color":"boneDark","rot":[180,0,0],"mirror":"r1","seg":6},{"bone":"l2","shape":"capsule","size":[0.033,0.447],"at":[0.212,0.07,0],"color":"chitin","rot":[0,0,-71.768],"mirror":"r2"},{"bone":"l2","shape":"capsule","size":[0.025,0.678],"at":[0.537,-0.18,0],"color":"chitin","rot":[0,0,19.37],"mirror":"r2"},{"bone":"l2","shape":"cone","size":[0.028,0.08],"at":[0.65,-0.46,0],"color":"boneDark","rot":[180,0,0],"mirror":"r2","seg":6},{"bone":"abd","shape":"sphere","size":[0.4,0.34,0.56],"at":[0,0,-0.08],"color":"team","rot":[10,0,0]},{"bone":"abd","shape":"sphere","size":[0.36,0.2,0.5],"at":[0,-0.07,-0.08],"color":"fleshDark","rot":[10,0,0]},{"bone":"abd","shape":"box","size":[0.42,0.03,0.06],"at":[0,0.1,-0.2],"color":"chitin"},{"bone":"abd","shape":"box","size":[0.4,0.03,0.06],"at":[0,0.07,0.04],"color":"chitin"},{"bone":"body","shape":"sphere","size":[0.3,0.34,0.34],"at":[0,0.05,0],"color":"chitinLight"},{"bone":"body","shape":"sphere","size":[0.28,0.2,0.3],"at":[0,0.14,0.02],"color":"teamDark","cut":0.5},{"bone":"sac","shape":"sphere","size":[0.2,0.24,0.24],"at":[0,0.04,0],"color":"acid","glow":true,"seg":10},{"bone":"sac","shape":"torus","size":[0.1,0.025],"color":"bone","rot":[90,0,0],"seg":10},{"bone":"head","shape":"sphere","size":[0.2,0.17,0.22],"at":[0,0,0.04],"color":"chitin"},{"bone":"head","shape":"sphere","size":[0.05,0.05,0.05],"at":[0.07,0.04,0.12],"color":"acid","glow":true,"mirror":true,"seg":6},{"bone":"head","shape":"cone","size":[0.045,0.26],"at":[0.06,-0.08,0.22],"color":"bone","rot":[90,0,0],"mirror":true,"seg":6},{"bone":"head","shape":"cone","size":[0.06,0.08],"at":[0.06,-0.08,0.1],"color":"boneDark","rot":[90,0,0],"mirror":true,"seg":6},{"bone":"muzzle","shape":"sphere","size":[0.16,0.16,0.224],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":1.6,"tracks":{"body.pos.y":[[0,0],[0.8,-0.015],[1.6,0]],"sac.scale.all":[[0,1],[0.8,1.12],[1.6,1]],"head.rot.y":[[0,-8],[0.8,8],[1.6,-8]]}},"walk":{"length":0.6,"tracks":{"body.pos.y":[[0,0],[0.15,0.02],[0.3,0],[0.44999999999999996,0.02],[0.6,0]],"l1.rot.y":[[0,22],[0.3,-22],[0.6,22]],"l1.pos.y":[[0,0],[0.15,0.06],[0.3,0],[0.6,0]],"r1.rot.y":[[0,22],[0.3,-22],[0.6,22]],"r1.pos.y":[[0,0],[0.3,0],[0.44999999999999996,0.06],[0.6,0]],"l2.rot.y":[[0,-22],[0.3,22],[0.6,-22]],"l2.pos.y":[[0,0],[0.3,0],[0.44999999999999996,0.06],[0.6,0]],"r2.rot.y":[[0,-22],[0.3,22],[0.6,-22]],"r2.pos.y":[[0,0],[0.15,0.06],[0.3,0],[0.6,0]]}},"attack":{"length":0.6,"loop":false,"tracks":{"body.rot.x":[[0,0],[0.06,-10,"out"],[0.35,0]],"sac.scale.all":[[0,1],[0.05,0.8,"out"],[0.4,1]],"muzzle.scale.all":[[0,0,"linear"],[0.03,0,"linear"],[0.05,1.1,"linear"],[0.12,0.66,"linear"],[0.16,0,"linear"]]}},"death":{"length":0.9,"loop":false,"tracks":{"body.pos.y":[[0,0],[0.135,0.05,"out"],[0.63,-0.36,"in"],[0.9,-0.33999999999999997]],"body.rot.z":[[0,0],[0.63,16,"in"],[0.9,14]],"l1.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r1.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l2.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r2.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]]}}}}
```

### 突擊兵（assault）：鐮刃突襲蟲

- 角色：快速近戰，打建築加成 1.5 倍。
- 數值：hp 140、damage 18、range 0.5、speed 3.5、radius 0.32、cost 70
- 零件 20 個；動作：idle、walk、attack、death

```json
{"name":"鐮刃突襲蟲","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"body","at":[0,0.34,0]},{"id":"abd","parent":"body","at":[0,0.02,-0.26]},{"id":"abd2","parent":"abd","at":[0,0.02,-0.24]},{"id":"head","parent":"body","at":[0,0.08,0.24]},{"id":"sL","parent":"body","at":[0.14,0.06,0.2],"rot":[-60,0,-18]},{"id":"sR","parent":"body","at":[-0.14,0.06,0.2],"rot":[-60,0,18]},{"id":"l1","parent":"body","at":[0.14,0,0.18],"rot":[0,-25,0]},{"id":"r1","parent":"body","at":[-0.14,0,0.18],"rot":[0,25,0]},{"id":"l2","parent":"body","at":[0.14,0,0],"rot":[0,0,0]},{"id":"r2","parent":"body","at":[-0.14,0,0],"rot":[0,0,0]},{"id":"l3","parent":"body","at":[0.14,0,-0.18],"rot":[0,25,0]},{"id":"r3","parent":"body","at":[-0.14,0,-0.18],"rot":[0,-25,0]}],"parts":[{"bone":"l1","shape":"capsule","size":[0.031,0.442],"at":[0.212,0.06,0],"color":"chitin","rot":[0,0,-74.233],"mirror":"r1"},{"bone":"l1","shape":"capsule","size":[0.024,0.512],"at":[0.537,-0.11,0],"color":"chitin","rot":[0,0,26.065],"mirror":"r1"},{"bone":"l1","shape":"cone","size":[0.026,0.08],"at":[0.65,-0.3,0],"color":"boneDark","rot":[180,0,0],"mirror":"r1","seg":6},{"bone":"l2","shape":"capsule","size":[0.031,0.442],"at":[0.212,0.06,0],"color":"chitin","rot":[0,0,-74.233],"mirror":"r2"},{"bone":"l2","shape":"capsule","size":[0.024,0.512],"at":[0.537,-0.11,0],"color":"chitin","rot":[0,0,26.065],"mirror":"r2"},{"bone":"l2","shape":"cone","size":[0.026,0.08],"at":[0.65,-0.3,0],"color":"boneDark","rot":[180,0,0],"mirror":"r2","seg":6},{"bone":"l3","shape":"capsule","size":[0.031,0.442],"at":[0.212,0.06,0],"color":"chitin","rot":[0,0,-74.233],"mirror":"r3"},{"bone":"l3","shape":"capsule","size":[0.024,0.512],"at":[0.537,-0.11,0],"color":"chitin","rot":[0,0,26.065],"mirror":"r3"},{"bone":"l3","shape":"cone","size":[0.026,0.08],"at":[0.65,-0.3,0],"color":"boneDark","rot":[180,0,0],"mirror":"r3","seg":6},{"bone":"sL","shape":"capsule","size":[0.045,0.24],"at":[0,0.14,0],"color":"chitinLight","mirror":"sR"},{"bone":"sL","shape":"extrude","at":[0,0.26,0],"color":"bone","points":[[0,0],[0.06,0.08],[0.12,0.2],[0.16,0.36],[0.12,0.5],[0.02,0.58],[0.06,0.46],[0.04,0.3],[-0.02,0.14],[-0.06,0.02]],"depth":0.05,"rot":[0,-90,0],"mirror":"sR"},{"bone":"body","shape":"sphere","size":[0.36,0.26,0.44],"at":[0,0.02,0],"color":"chitinLight"},{"bone":"body","shape":"sphere","size":[0.34,0.16,0.42],"at":[0,0.08,0],"color":"team","cut":0.5},{"bone":"abd","shape":"sphere","size":[0.4,0.26,0.32],"color":"team"},{"bone":"abd","shape":"box","size":[0.42,0.03,0.05],"at":[0,0.1,0.08],"color":"chitin"},{"bone":"abd2","shape":"sphere","size":[0.3,0.2,0.3],"at":[0,0,-0.04],"color":"teamDark"},{"bone":"abd2","shape":"cone","size":[0.06,0.16],"at":[0,0,-0.24],"color":"bone","rot":[-80,0,0],"seg":6},{"bone":"head","shape":"sphere","size":[0.24,0.18,0.24],"at":[0,0,0.06],"color":"chitin"},{"bone":"head","shape":"sphere","size":[0.06,0.05,0.06],"at":[0.08,0.04,0.15],"color":"acid","glow":true,"mirror":true,"seg":6},{"bone":"head","shape":"cone","size":[0.03,0.12],"at":[0.05,-0.06,0.2],"color":"bone","rot":[70,0,0],"mirror":true,"seg":6}],"anims":{"idle":{"length":1.2,"tracks":{"sL.rot.x":[[0,0]],"sR.rot.x":[[0,0]],"body.pos.y":[[0,0],[0.6,-0.02],[1.2,0]],"abd2.rot.x":[[0,0],[0.6,10],[1.2,0]]}},"walk":{"length":0.45,"tracks":{"body.pos.y":[[0,0],[0.1125,0.03],[0.225,0],[0.3375,0.03],[0.45,0]],"l1.rot.y":[[0,24],[0.225,-24],[0.45,24]],"l1.pos.y":[[0,0],[0.1125,0.06],[0.225,0],[0.45,0]],"r1.rot.y":[[0,24],[0.225,-24],[0.45,24]],"r1.pos.y":[[0,0],[0.225,0],[0.3375,0.06],[0.45,0]],"l2.rot.y":[[0,-24],[0.225,24],[0.45,-24]],"l2.pos.y":[[0,0],[0.225,0],[0.3375,0.06],[0.45,0]],"r2.rot.y":[[0,-24],[0.225,24],[0.45,-24]],"r2.pos.y":[[0,0],[0.1125,0.06],[0.225,0],[0.45,0]],"l3.rot.y":[[0,24],[0.225,-24],[0.45,24]],"l3.pos.y":[[0,0],[0.1125,0.06],[0.225,0],[0.45,0]],"r3.rot.y":[[0,24],[0.225,-24],[0.45,24]],"r3.pos.y":[[0,0],[0.225,0],[0.3375,0.06],[0.45,0]],"sL.rot.x":[[0,0]],"sR.rot.x":[[0,0]]}},"attack":{"length":0.6,"loop":false,"tracks":{"sL.rot.x":[[0,0],[0.22,-50,"out"],[0.32,60,"in"],[0.6,0]],"sR.rot.x":[[0,0],[0.26,-50,"out"],[0.36,60,"in"],[0.6,0]],"body.pos.z":[[0,0],[0.22,-0.06],[0.32,0.12,"in"],[0.6,0]],"body.rot.x":[[0,0],[0.22,-8],[0.32,10,"in"],[0.6,0]]}},"death":{"length":0.9,"loop":false,"tracks":{"body.pos.y":[[0,0],[0.135,0.05,"out"],[0.63,-0.2,"in"],[0.9,-0.18000000000000002]],"body.rot.z":[[0,0],[0.63,16,"in"],[0.9,14]],"l1.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r1.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l2.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r2.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l3.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r3.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]]}}}}
```

### 重裝兵（heavy）：甲殼重砲蟲

- 角色：慢、耐打、遠程重火力。
- 數值：hp 280、damage 32、range 6.5、speed 1.8、radius 0.45、cost 140
- 零件 25 個；動作：idle、walk、attack、death

```json
{"name":"甲殼重砲蟲","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"body","at":[0,0.6,0]},{"id":"gun","parent":"body","at":[-0.12,0.32,0.18]},{"id":"muzzle","parent":"gun","at":[0,0.02,0.62],"scale":0},{"id":"head","parent":"body","at":[0,-0.06,0.46]},{"id":"l1","parent":"body","at":[0.3,0,0.28],"rot":[0,-25,0]},{"id":"r1","parent":"body","at":[-0.3,0,0.28],"rot":[0,25,0]},{"id":"l2","parent":"body","at":[0.3,0,-0.28],"rot":[0,25,0]},{"id":"r2","parent":"body","at":[-0.3,0,-0.28],"rot":[0,-25,0]}],"parts":[{"bone":"l1","shape":"capsule","size":[0.072,0.349],"at":[0.17,0.04,0],"color":"chitin","rot":[0,0,-76.759],"mirror":"r1"},{"bone":"l1","shape":"capsule","size":[0.055,0.703],"at":[0.43,-0.26,0],"color":"chitin","rot":[0,0,14.826],"mirror":"r1"},{"bone":"l1","shape":"cone","size":[0.061,0.08],"at":[0.52,-0.56,0],"color":"boneDark","rot":[180,0,0],"mirror":"r1","seg":6},{"bone":"l2","shape":"capsule","size":[0.072,0.349],"at":[0.17,0.04,0],"color":"chitin","rot":[0,0,-76.759],"mirror":"r2"},{"bone":"l2","shape":"capsule","size":[0.055,0.703],"at":[0.43,-0.26,0],"color":"chitin","rot":[0,0,14.826],"mirror":"r2"},{"bone":"l2","shape":"cone","size":[0.061,0.08],"at":[0.52,-0.56,0],"color":"boneDark","rot":[180,0,0],"mirror":"r2","seg":6},{"bone":"body","shape":"sphere","size":[1,0.7,1.12],"at":[0,0.02,-0.06],"color":"team","cut":0.62},{"bone":"body","shape":"sphere","size":[0.92,0.4,1.02],"at":[0,-0.08,-0.06],"color":"fleshDark"},{"bone":"body","shape":"box","size":[0.78,0.04,0.08],"at":[0,0.18,-0.3],"color":"chitin","rot":[-18,0,0]},{"bone":"body","shape":"box","size":[0.88,0.04,0.08],"at":[0,0.255,-0.05],"color":"chitin","rot":[-3,0,0]},{"bone":"body","shape":"box","size":[0.82,0.04,0.08],"at":[0,0.21,0.2],"color":"chitin","rot":[12,0,0]},{"bone":"body","shape":"sphere","size":[0.18,0.2,0.18],"at":[0.24,0.32,-0.3],"color":"flesh"},{"bone":"body","shape":"sphere","size":[0.16,0.18,0.16],"at":[0.08,0.34,-0.42],"color":"flesh"},{"bone":"body","shape":"sphere","size":[0.12,0.12,0.12],"at":[0.3,0.28,-0.46],"color":"acid","glow":true,"seg":8},{"bone":"head","shape":"sphere","size":[0.34,0.24,0.3],"color":"chitinLight"},{"bone":"head","shape":"cone","size":[0.05,0.22],"at":[0.1,-0.08,0.14],"color":"bone","rot":[80,0,0],"mirror":true,"seg":6},{"bone":"head","shape":"sphere","size":[0.06,0.05,0.06],"at":[0.1,0.05,0.13],"color":"acid","glow":true,"mirror":true,"seg":6},{"bone":"gun","shape":"cyl","size":[0.15,0.6,0.18],"at":[0,0.02,0.28],"color":"chitinLight","rot":[90,0,0],"seg":10},{"bone":"gun","shape":"torus","size":[0.165,0.025],"at":[0,0.02,0.12],"color":"bone","seg":12},{"bone":"gun","shape":"torus","size":[0.165,0.025],"at":[0,0.02,0.26],"color":"bone","seg":12},{"bone":"gun","shape":"torus","size":[0.165,0.025],"at":[0,0.02,0.4],"color":"bone","seg":12},{"bone":"gun","shape":"torus","size":[0.13,0.05],"at":[0,0.02,0.58],"color":"flesh","seg":12},{"bone":"gun","shape":"cyl","size":[0.1,0.02,0.1],"at":[0,0.02,0.56],"color":"acid","rot":[90,0,0],"seg":10,"glow":true},{"bone":"gun","shape":"sphere","size":[0.3,0.3,0.3],"at":[0,0,-0.06],"color":"teamDark"},{"bone":"muzzle","shape":"sphere","size":[0.26,0.26,0.364],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":2.4,"tracks":{"body.pos.y":[[0,0],[1.2,-0.02],[2.4,0]],"gun.rot.y":[[0,-6],[1.2,6],[2.4,-6]]}},"walk":{"length":1,"tracks":{"body.pos.y":[[0,0],[0.25,0.015],[0.5,0],[0.75,0.015],[1,0]],"l1.rot.y":[[0,14],[0.5,-14],[1,14]],"l1.pos.y":[[0,0],[0.25,0.05],[0.5,0],[1,0]],"r1.rot.y":[[0,14],[0.5,-14],[1,14]],"r1.pos.y":[[0,0],[0.5,0],[0.75,0.05],[1,0]],"l2.rot.y":[[0,-14],[0.5,14],[1,-14]],"l2.pos.y":[[0,0],[0.5,0],[0.75,0.05],[1,0]],"r2.rot.y":[[0,-14],[0.5,14],[1,-14]],"r2.pos.y":[[0,0],[0.25,0.05],[0.5,0],[1,0]]}},"attack":{"length":1.1,"loop":false,"tracks":{"gun.pos.z":[[0,0],[0.05,-0.16,"out"],[0.6,0]],"gun.rot.x":[[0,0],[0.05,-10,"out"],[0.6,0]],"body.pos.y":[[0,0],[0.06,-0.05,"out"],[0.5,0]],"muzzle.scale.all":[[0,0,"linear"],[0.02,0,"linear"],[0.04,1.3,"linear"],[0.11,0.78,"linear"],[0.15,0,"linear"]]}},"death":{"length":0.9,"loop":false,"tracks":{"body.pos.y":[[0,0],[0.135,0.05,"out"],[0.63,-0.45999999999999996,"in"],[0.9,-0.43999999999999995]],"body.rot.z":[[0,0],[0.63,16,"in"],[0.9,14]],"l1.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r1.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l2.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r2.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]]}}}}
```

### 指揮官（commander）：母巢意識體

- 角色：英雄：集結（範圍增益）與砲擊（指定區域）。技能：集結號令、砲擊。
- 數值：hp 450、damage 18、range 6、speed 2.6、radius 0.45、cost 0
- 零件 24 個；動作：idle、walk、attack、death

```json
{"name":"母巢意識體","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"body","at":[0,0.5,0]},{"id":"neck","parent":"body","at":[0,0.14,0.1],"rot":[-14,0,0]},{"id":"head","parent":"neck","at":[0,0.6,0.04]},{"id":"muzzle","parent":"head","at":[0,0.02,0.3],"scale":0},{"id":"sail","parent":"neck","at":[0,0.3,-0.2],"rot":[20,0,0]},{"id":"l1","parent":"body","at":[0.16,0,0.16],"rot":[0,-25,0]},{"id":"r1","parent":"body","at":[-0.16,0,0.16],"rot":[0,25,0]},{"id":"l2","parent":"body","at":[0.16,0,-0.16],"rot":[0,25,0]},{"id":"r2","parent":"body","at":[-0.16,0,-0.16],"rot":[0,-25,0]}],"parts":[{"bone":"l1","shape":"capsule","size":[0.039,0.377],"at":[0.178,0.06,0],"color":"chitin","rot":[0,0,-71.421],"mirror":"r1"},{"bone":"l1","shape":"capsule","size":[0.03,0.648],"at":[0.452,-0.19,0],"color":"chitin","rot":[0,0,16.953],"mirror":"r1"},{"bone":"l1","shape":"cone","size":[0.033,0.08],"at":[0.546,-0.46,0],"color":"boneDark","rot":[180,0,0],"mirror":"r1","seg":6},{"bone":"l2","shape":"capsule","size":[0.039,0.377],"at":[0.178,0.06,0],"color":"chitin","rot":[0,0,-71.421],"mirror":"r2"},{"bone":"l2","shape":"capsule","size":[0.03,0.648],"at":[0.452,-0.19,0],"color":"chitin","rot":[0,0,16.953],"mirror":"r2"},{"bone":"l2","shape":"cone","size":[0.033,0.08],"at":[0.546,-0.46,0],"color":"boneDark","rot":[180,0,0],"mirror":"r2","seg":6},{"bone":"body","shape":"sphere","size":[0.46,0.32,0.5],"at":[0,0.02,-0.06],"color":"chitinLight"},{"bone":"body","shape":"sphere","size":[0.44,0.2,0.48],"at":[0,0.1,-0.06],"color":"teamDark","cut":0.5},{"bone":"neck","shape":"capsule","size":[0.12,0.44],"at":[0,0.3,0],"color":"chitin"},{"bone":"neck","shape":"torus","size":[0.13,0.025],"at":[0,0.15,0],"color":"bone","rot":[90,0,0],"seg":10},{"bone":"neck","shape":"torus","size":[0.13,0.025],"at":[0,0.27,0],"color":"bone","rot":[90,0,0],"seg":10},{"bone":"neck","shape":"torus","size":[0.13,0.025],"at":[0,0.39,0],"color":"bone","rot":[90,0,0],"seg":10},{"bone":"head","shape":"sphere","size":[0.3,0.24,0.3],"at":[0,0,0.04],"color":"chitinLight"},{"bone":"head","shape":"sphere","size":[0.12,0.1,0.06],"at":[0,0,0.18],"color":"acid","glow":true,"seg":8},{"bone":"head","shape":"cone","size":[0.035,0.3],"at":[-0.112,0.18,0.009],"color":"bone","rot":[-7.247,0,23.301],"seg":6},{"bone":"head","shape":"cone","size":[0.035,0.3],"at":[-0.068,0.18,0.046],"color":"bone","rot":[-16.507,0,14.116],"seg":6},{"bone":"head","shape":"cone","size":[0.035,0.3],"at":[0,0.18,0.06],"color":"bone","rot":[-20,0,0],"seg":6},{"bone":"head","shape":"cone","size":[0.035,0.3],"at":[0.068,0.18,0.046],"color":"bone","rot":[-16.507,0,-14.116],"seg":6},{"bone":"head","shape":"cone","size":[0.035,0.3],"at":[0.112,0.18,0.009],"color":"bone","rot":[-7.247,0,-23.301],"seg":6},{"bone":"sail","shape":"capsule","size":[0.03,0.7],"at":[0.24,0.32,0],"color":"chitin","rot":[0,0,-18],"mirror":true},{"bone":"sail","shape":"cone","size":[0.04,0.14],"at":[0.36,0.72,0],"color":"bone","rot":[0,0,-18],"mirror":true,"seg":6},{"bone":"sail","shape":"extrude","at":[0,0,-0.01],"color":"team","points":[[-0.12,0.05],[0.12,0.05],[0.34,0.62],[0.16,0.5],[0,0.66],[-0.16,0.5],[-0.34,0.62]],"depth":0.02},{"bone":"sail","shape":"box","size":[0.02,0.5,0.025],"at":[0,0.34,-0.01],"color":"acid","glow":true},{"bone":"muzzle","shape":"sphere","size":[0.2,0.2,0.28],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":2.2,"tracks":{"sail.rot.x":[[0,0],[1.1,10],[2.2,0]],"sail.rot.y":[[0,-6],[1.1,6],[2.2,-6]],"neck.rot.x":[[0,0],[1.1,4],[2.2,0]]}},"walk":{"length":0.8,"tracks":{"body.pos.y":[[0,0],[0.2,0.02],[0.4,0],[0.6000000000000001,0.02],[0.8,0]],"l1.rot.y":[[0,20],[0.4,-20],[0.8,20]],"l1.pos.y":[[0,0],[0.2,0.05],[0.4,0],[0.8,0]],"r1.rot.y":[[0,20],[0.4,-20],[0.8,20]],"r1.pos.y":[[0,0],[0.4,0],[0.6000000000000001,0.05],[0.8,0]],"l2.rot.y":[[0,-20],[0.4,20],[0.8,-20]],"l2.pos.y":[[0,0],[0.4,0],[0.6000000000000001,0.05],[0.8,0]],"r2.rot.y":[[0,-20],[0.4,20],[0.8,-20]],"r2.pos.y":[[0,0],[0.2,0.05],[0.4,0],[0.8,0]],"sail.rot.x":[[0,6],[0.4,14],[0.8,6]]}},"attack":{"length":0.8,"loop":false,"tracks":{"neck.rot.x":[[0,0],[0.2,-12,"out"],[0.32,18,"in"],[0.8,0]],"sail.rot.x":[[0,0],[0.2,20],[0.32,-10,"in"],[0.8,0]],"muzzle.scale.all":[[0,0,"linear"],[0.3,0,"linear"],[0.32,1.3,"linear"],[0.39,0.78,"linear"],[0.43,0,"linear"]]}},"death":{"length":0.9,"loop":false,"tracks":{"body.pos.y":[[0,0],[0.135,0.05,"out"],[0.63,-0.36,"in"],[0.9,-0.33999999999999997]],"body.rot.z":[[0,0],[0.63,16,"in"],[0.9,14]],"l1.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r1.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l2.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r2.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]]}}}}
```

### 先鋒（vanguard）：巨顎守衛

- 角色：英雄：衝鋒與防護，近戰坦克。技能：衝鋒、堅守。
- 數值：hp 650、damage 30、range 0.6、speed 3.2、radius 0.45、cost 0
- 零件 20 個；動作：idle、walk、attack、death

```json
{"name":"巨顎守衛","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"body","at":[0,0.55,0]},{"id":"head","parent":"body","at":[0,0.06,0.46]},{"id":"jawL","parent":"head","at":[0.16,-0.12,0.2]},{"id":"jawR","parent":"head","at":[-0.16,-0.12,0.2]},{"id":"l1","parent":"body","at":[0.36,0,0.3],"rot":[0,-25,0]},{"id":"r1","parent":"body","at":[-0.36,0,0.3],"rot":[0,25,0]},{"id":"l2","parent":"body","at":[0.36,0,-0.3],"rot":[0,25,0]},{"id":"r2","parent":"body","at":[-0.36,0,-0.3],"rot":[0,-25,0]}],"parts":[{"bone":"l1","shape":"capsule","size":[0.098,0.345],"at":[0.17,0.03,0],"color":"chitin","rot":[0,0,-79.992],"mirror":"r1"},{"bone":"l1","shape":"capsule","size":[0.075,0.636],"at":[0.43,-0.245,0],"color":"chitin","rot":[0,0,16.44],"mirror":"r1"},{"bone":"l1","shape":"cone","size":[0.083,0.08],"at":[0.52,-0.51,0],"color":"boneDark","rot":[180,0,0],"mirror":"r1","seg":6},{"bone":"l2","shape":"capsule","size":[0.098,0.345],"at":[0.17,0.03,0],"color":"chitin","rot":[0,0,-79.992],"mirror":"r2"},{"bone":"l2","shape":"capsule","size":[0.075,0.636],"at":[0.43,-0.245,0],"color":"chitin","rot":[0,0,16.44],"mirror":"r2"},{"bone":"l2","shape":"cone","size":[0.083,0.08],"at":[0.52,-0.51,0],"color":"boneDark","rot":[180,0,0],"mirror":"r2","seg":6},{"bone":"body","shape":"sphere","size":[1.1,0.7,1],"at":[0,0.04,-0.12],"color":"chitinLight","cut":0.62},{"bone":"body","shape":"sphere","size":[1,0.4,0.92],"at":[0,-0.06,-0.12],"color":"fleshDark"},{"bone":"body","shape":"sphere","size":[0.9,0.5,0.8],"at":[0,0.12,-0.18],"color":"teamDark","cut":0.5},{"bone":"head","shape":"extrude","at":[0,0.32,-0.04],"color":"team","points":[[0.55,0],[0.531,0.142],[0.476,0.275],[0.389,0.389],[0.275,0.476],[0.142,0.531],[0,0.55],[-0.142,0.531],[-0.275,0.476],[-0.389,0.389],[-0.476,0.275],[-0.531,0.142],[-0.55,0],[-0.3,-0.18],[0.3,-0.18]],"depth":0.07,"rot":[-12,0,0]},{"bone":"head","shape":"torus","size":[0.55,0.045],"at":[0,0.32,-0.04],"color":"bone","rot":[-12,0,0],"arc":180,"seg":14},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[0.47,0.491,-0.04],"color":"bone","rot":[0,0,-69.946],"seg":6},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[0.291,0.727,-0.04],"color":"bone","rot":[0,0,-35.569],"seg":6},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[0,0.82,-0.04],"color":"bone","rot":[0,0,-0.046],"seg":6},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[-0.29,0.727,-0.04],"color":"bone","rot":[0,0,35.478],"seg":6},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[-0.469,0.492,-0.04],"color":"bone","rot":[0,0,69.855],"seg":6},{"bone":"head","shape":"sphere","size":[0.44,0.3,0.36],"at":[0,0,0.08],"color":"chitin"},{"bone":"head","shape":"sphere","size":[0.06,0.05,0.05],"at":[0.12,0.06,0.24],"color":"acid","glow":true,"mirror":true,"seg":6},{"bone":"jawL","shape":"extrude","color":"bone","points":[[0,0],[0.05,0.16],[0.02,0.34],[-0.08,0.46],[-0.06,0.32],[-0.06,0.12],[-0.03,0]],"depth":0.06,"rot":[90,0,0]},{"bone":"jawR","shape":"extrude","color":"bone","points":[[0,0],[-0.05,0.16],[-0.02,0.34],[0.08,0.46],[0.06,0.32],[0.06,0.12],[0.03,0]],"depth":0.06,"rot":[90,0,0]}],"anims":{"idle":{"length":2.4,"tracks":{"body.pos.y":[[0,0],[1.2,-0.02],[2.4,0]],"jawL.rot.y":[[0,0],[1.2,-8],[2.4,0]],"jawR.rot.y":[[0,0],[1.2,8],[2.4,0]]}},"walk":{"length":1,"tracks":{"body.pos.y":[[0,0],[0.25,0.02],[0.5,0],[0.75,0.02],[1,0]],"l1.rot.y":[[0,12],[0.5,-12],[1,12]],"l1.pos.y":[[0,0],[0.25,0.05],[0.5,0],[1,0]],"r1.rot.y":[[0,12],[0.5,-12],[1,12]],"r1.pos.y":[[0,0],[0.5,0],[0.75,0.05],[1,0]],"l2.rot.y":[[0,-12],[0.5,12],[1,-12]],"l2.pos.y":[[0,0],[0.5,0],[0.75,0.05],[1,0]],"r2.rot.y":[[0,-12],[0.5,12],[1,-12]],"r2.pos.y":[[0,0],[0.25,0.05],[0.5,0],[1,0]]}},"attack":{"length":0.9,"loop":false,"tracks":{"body.pos.z":[[0,0],[0.3,-0.08,"out"],[0.42,0.22,"in"],[0.9,0]],"head.rot.x":[[0,0],[0.3,-14,"out"],[0.42,14,"in"],[0.9,0]],"jawL.rot.y":[[0,0],[0.3,-30,"out"],[0.44,22,"in"],[0.9,0]],"jawR.rot.y":[[0,0],[0.3,30,"out"],[0.44,-22,"in"],[0.9,0]]}},"death":{"length":0.9,"loop":false,"tracks":{"body.pos.y":[[0,0],[0.135,0.05,"out"],[0.63,-0.41000000000000003,"in"],[0.9,-0.39]],"body.rot.z":[[0,0],[0.63,16,"in"],[0.9,14]],"l1.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r1.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]],"l2.rot.z":[[0,0],[0.225,-15],[0.63,62,"in"],[0.9,58]],"r2.rot.z":[[0,0],[0.225,15],[0.63,-62,"in"],[0.9,-58]]}}}}
```

### 主堡（hq）：主母巢

- 角色：主堡，3×3 格，被摧毀就輸。生產步兵。
- 數值：hp 2500、w 3、h 3、cost 0
- 零件 27 個；動作：idle

```json
{"name":"主母巢","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"heart","at":[0,1.45,0.1]},{"id":"tip","at":[0,3.15,-0.3]}],"parts":[{"shape":"sphere","size":[2.9,0.9,2.9],"color":"ground","cut":0.5},{"shape":"sphere","size":[2.5,1.4,2.5],"at":[0,0.06,0],"color":"chitinLight","cut":0.5},{"shape":"sphere","size":[1.7,1.6,1.7],"at":[0,0.6,-0.05],"color":"chitin","cut":0.55},{"shape":"cone","size":[0.09,0.9],"at":[1.051,0.6,0.325],"color":"bone","rot":[7.619,0,-24.632],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[0.513,0.6,0.973],"color":"bone","rot":[22.805,0,-12.029],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[-0.325,0.6,1.051],"color":"bone","rot":[24.632,0,7.619],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[-0.973,0.6,0.513],"color":"bone","rot":[12.029,0,22.805],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[-1.051,0.6,-0.325],"color":"bone","rot":[-7.619,0,24.632],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[-0.513,0.6,-0.973],"color":"bone","rot":[-22.805,0,12.029],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[0.325,0.6,-1.051],"color":"bone","rot":[-24.632,0,-7.619],"seg":6},{"shape":"cone","size":[0.09,0.9],"at":[0.973,0.6,-0.513],"color":"bone","rot":[-12.029,0,-22.805],"seg":6},{"bone":"heart","shape":"sphere","size":[0.9,0.8,0.9],"color":"team","seg":14},{"bone":"heart","shape":"box","size":[0.05,0.6,0.9],"color":"teamDark","rot":[0,0,0]},{"bone":"heart","shape":"box","size":[0.05,0.6,0.9],"color":"teamDark","rot":[0,60,0]},{"bone":"heart","shape":"box","size":[0.05,0.6,0.9],"color":"teamDark","rot":[0,120,0]},{"bone":"heart","shape":"sphere","size":[0.4,0.4,0.4],"at":[0,0.04,0.34],"color":"acid","glow":true,"seg":10},{"shape":"cone","size":[0.22,2],"at":[0,2.2,-0.3],"color":"bone","seg":8},{"shape":"cone","size":[0.07,0.5],"at":[-0.18,1.9,-0.3],"color":"boneDark","rot":[0,0,40],"seg":6},{"shape":"cone","size":[0.07,0.5],"at":[0.18,1.9,-0.3],"color":"boneDark","rot":[0,0,-40],"seg":6},{"shape":"cone","size":[0.07,0.5],"at":[-0.18,2.2,-0.3],"color":"boneDark","rot":[0,0,40],"seg":6},{"shape":"cone","size":[0.07,0.5],"at":[0.18,2.2,-0.3],"color":"boneDark","rot":[0,0,-40],"seg":6},{"shape":"cone","size":[0.07,0.5],"at":[-0.18,2.5,-0.3],"color":"boneDark","rot":[0,0,40],"seg":6},{"shape":"cone","size":[0.07,0.5],"at":[0.18,2.5,-0.3],"color":"boneDark","rot":[0,0,-40],"seg":6},{"bone":"tip","shape":"sphere","size":[0.12,0.12,0.12],"color":"acid","glow":true,"seg":8},{"shape":"sphere","size":[0.7,0.7,0.3],"at":[0,0.1,1.15],"color":"fleshDark","cut":0.5},{"shape":"sphere","size":[0.5,0.5,0.2],"at":[0,0.1,1.22],"color":"chitin","cut":0.5},{"shape":"torus","size":[0.36,0.05],"at":[0,0.1,1.2],"color":"bone","arc":180,"seg":12}],"anims":{"idle":{"length":2,"tracks":{"heart.scale.all":[[0,1],[0.3,1.08],[0.6,1],[0.9,1.06],[2,1]],"tip.scale.all":[[0,1],[1,1.6],[2,1]]}}}}
```

### 兵營（barracks）：孵化巢

- 角色：兵營，3×2 格，生產部隊。
- 數值：hp 900、w 3、h 2、cost 150
- 零件 17 個；動作：idle

```json
{"name":"孵化巢","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"egg0","at":[-1,0.26,0.72]},{"id":"egg1","at":[-0.5,0.26,0.72]},{"id":"egg2","at":[0,0.26,0.72]},{"id":"egg3","at":[0.5,0.26,0.72]},{"id":"egg4","at":[1,0.26,0.72]}],"parts":[{"shape":"sphere","size":[2.95,0.5,1.95],"color":"ground","cut":0.5},{"shape":"capsule","size":[0.62,1.5],"at":[0,0.5,-0.2],"color":"chitinLight","rot":[0,0,90]},{"shape":"capsule","size":[0.5,1.6],"at":[0,0.72,-0.24],"color":"team","rot":[0,0,90],"scale":[1,1,0.9]},{"shape":"torus","size":[0.66,0.05],"at":[-0.9,0.5,-0.2],"color":"bone","rot":[0,90,0],"arc":200,"seg":12},{"shape":"torus","size":[0.66,0.05],"at":[-0.3,0.5,-0.2],"color":"bone","rot":[0,90,0],"arc":200,"seg":12},{"shape":"torus","size":[0.66,0.05],"at":[0.3,0.5,-0.2],"color":"bone","rot":[0,90,0],"arc":200,"seg":12},{"shape":"torus","size":[0.66,0.05],"at":[0.9,0.5,-0.2],"color":"bone","rot":[0,90,0],"arc":200,"seg":12},{"shape":"sphere","size":[0.8,0.7,0.3],"at":[0,0.18,0.4],"color":"fleshDark","cut":0.5},{"shape":"sphere","size":[0.6,0.56,0.2],"at":[0,0.18,0.47],"color":"chitin","cut":0.5},{"bone":"egg0","shape":"sphere","size":[0.24,0.32,0.24],"color":"flesh","seg":10},{"bone":"egg1","shape":"sphere","size":[0.24,0.32,0.24],"color":"flesh","seg":10},{"bone":"egg3","shape":"sphere","size":[0.24,0.32,0.24],"color":"flesh","seg":10},{"bone":"egg4","shape":"sphere","size":[0.24,0.32,0.24],"color":"flesh","seg":10},{"bone":"egg0","shape":"sphere","size":[0.12,0.16,0.12],"at":[0,0.04,0.06],"color":"acid","glow":true,"seg":8},{"bone":"egg1","shape":"sphere","size":[0.12,0.16,0.12],"at":[0,0.04,0.06],"color":"acid","glow":true,"seg":8},{"bone":"egg3","shape":"sphere","size":[0.12,0.16,0.12],"at":[0,0.04,0.06],"color":"acid","glow":true,"seg":8},{"bone":"egg4","shape":"sphere","size":[0.12,0.16,0.12],"at":[0,0.04,0.06],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":2,"tracks":{"egg0.scale.all":[[0,1],[0.5,1.12],[2,1]],"egg1.scale.all":[[0,1],[0.8,1.12],[2,1]],"egg3.scale.all":[[0,1],[1.4,1.12],[2,1]],"egg4.scale.all":[[0,1],[1.7,1.12],[2,1]]}}}}
```

### 採集點（collector）：晶礦寄生體

- 角色：採集點，2×2 格，蓋在資源上提高收入。
- 數值：hp 400、w 2、h 2、cost 100
- 零件 16 個；動作：idle

```json
{"name":"晶礦寄生體","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"bulb","at":[0,1.1,0]}],"parts":[{"shape":"sphere","size":[1.95,0.4,1.95],"color":"ground","cut":0.5},{"shape":"gem","size":[0.24,0.5,0.24],"at":[0.571,0.22,0.241],"color":"ore","rot":[0,0,18.421],"glow":true},{"shape":"gem","size":[0.24,0.6,0.24],"at":[-0.2,0.22,0.587],"color":"ore","rot":[0,0,-6.466],"glow":true},{"shape":"gem","size":[0.24,0.7,0.24],"at":[-0.599,0.22,-0.158],"color":"ore","rot":[0,0,-19.336],"glow":true},{"shape":"gem","size":[0.24,0.8,0.24],"at":[0.054,0.22,-0.618],"color":"ore","rot":[0,0,1.75],"glow":true},{"shape":"cone","size":[0.3,1.2],"at":[0,0.6,0],"color":"fleshDark","seg":8},{"shape":"torus","size":[0.4,0.05],"at":[0.276,0.2,0.117],"color":"flesh","rot":[0,-22.918,0],"arc":150,"seg":10},{"shape":"torus","size":[0.4,0.05],"at":[-0.097,0.2,0.284],"color":"flesh","rot":[0,-108.862,0],"arc":150,"seg":10},{"shape":"torus","size":[0.4,0.05],"at":[-0.29,0.2,-0.077],"color":"flesh","rot":[0,-194.806,0],"arc":150,"seg":10},{"shape":"torus","size":[0.4,0.05],"at":[0.026,0.2,-0.299],"color":"flesh","rot":[0,-275.02,0],"arc":150,"seg":10},{"bone":"bulb","shape":"sphere","size":[0.6,0.56,0.6],"color":"team","seg":12},{"bone":"bulb","shape":"sphere","size":[0.62,0.2,0.62],"at":[0,-0.1,0],"color":"teamDark","seg":12},{"bone":"bulb","shape":"cone","size":[0.05,0.3],"at":[0.211,0.22,0.115],"color":"bone","rot":[16.481,0,-30.169],"seg":6},{"bone":"bulb","shape":"cone","size":[0.05,0.3],"at":[-0.206,0.22,0.124],"color":"bone","rot":[17.722,0,29.458],"seg":6},{"bone":"bulb","shape":"cone","size":[0.05,0.3],"at":[-0.003,0.22,-0.24],"color":"bone","rot":[-34.375,0,0.426],"seg":6},{"bone":"bulb","shape":"sphere","size":[0.16,0.16,0.16],"at":[0,0.24,0.12],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":1.6,"tracks":{"bulb.scale.all":[[0,1],[0.8,1.1],[1.6,1]],"bulb.rot.y":[[0,0],[1.6,40]]}}}}
```

### 防禦塔（tower）：骨刺防禦蟲

- 角色：防禦塔，2×2 格，會自動攻擊範圍內的敵人。
- 數值：hp 1200、w 2、h 2、cost 150
- 零件 18 個；動作：idle、attack

```json
{"name":"骨刺防禦蟲","palette":{"chitin":"#2a2530","chitinLight":"#4a4152","bone":"#d8cfbd","boneDark":"#a89f8c","flesh":"#5a3a4a","fleshDark":"#3d2734","acid":"#8affe0","ore":"#c7b8ff","ground":"#5b5249"},"bones":[{"id":"turret","at":[0,1.2,0]},{"id":"tube","parent":"turret","at":[0,0.1,0.1]},{"id":"muzzle","parent":"tube","at":[0,0,0.72],"scale":0}],"parts":[{"shape":"sphere","size":[1.95,0.5,1.95],"color":"ground","cut":0.5},{"shape":"cyl","size":[0.48,1,0.8],"at":[0,0.6,0],"color":"chitinLight","seg":8},{"shape":"cone","size":[0.12,0.8],"at":[0.614,0.4,0.336],"color":"bone","rot":[9.614,0,-17.599],"seg":6},{"shape":"cone","size":[0.12,0.8],"at":[0.017,0.4,0.7],"color":"bone","rot":[20.048,0,-0.473],"seg":6},{"shape":"cone","size":[0.12,0.8],"at":[-0.598,0.4,0.364],"color":"bone","rot":[10.434,0,17.125],"seg":6},{"shape":"cone","size":[0.12,0.8],"at":[-0.614,0.4,-0.336],"color":"bone","rot":[-9.614,0,17.599],"seg":6},{"shape":"cone","size":[0.12,0.8],"at":[-0.017,0.4,-0.7],"color":"bone","rot":[-20.048,0,0.473],"seg":6},{"shape":"cone","size":[0.12,0.8],"at":[0.598,0.4,-0.364],"color":"bone","rot":[-10.434,0,-17.125],"seg":6},{"shape":"cyl","size":[0.52,0.1,0.52],"at":[0,1.1,0],"color":"team","seg":10},{"bone":"turret","shape":"sphere","size":[0.6,0.44,0.6],"at":[0,0.06,-0.05],"color":"team","seg":12},{"bone":"turret","shape":"sphere","size":[0.62,0.2,0.62],"at":[0,-0.04,-0.05],"color":"teamDark","seg":12},{"bone":"turret","shape":"sphere","size":[0.12,0.12,0.12],"at":[0,0.24,0.1],"color":"acid","glow":true,"seg":8},{"bone":"tube","shape":"cyl","size":[0.09,0.62,0.12],"at":[0,0,0.36],"color":"bone","rot":[90,0,0],"seg":8},{"bone":"tube","shape":"cone","size":[0.03,0.22],"at":[0.08,0,0.66],"color":"boneDark","rot":[90,0,0],"seg":5},{"bone":"tube","shape":"cone","size":[0.03,0.22],"at":[-0.04,0.069,0.66],"color":"boneDark","rot":[90,0,0],"seg":5},{"bone":"tube","shape":"cone","size":[0.03,0.22],"at":[-0.039,-0.07,0.66],"color":"boneDark","rot":[90,0,0],"seg":5},{"bone":"tube","shape":"torus","size":[0.11,0.03],"at":[0,0,0.6],"color":"flesh","seg":10},{"bone":"muzzle","shape":"sphere","size":[0.2,0.2,0.28],"color":"acid","glow":true,"seg":8}],"anims":{"idle":{"length":5,"tracks":{"turret.rot.y":[[0,-35],[2.5,35],[5,-35]]}},"attack":{"length":0.6,"loop":false,"tracks":{"tube.pos.z":[[0,0],[0.05,-0.14,"out"],[0.45,0]],"muzzle.scale.all":[[0,0,"linear"],[0.02,0,"linear"],[0.04,1.2,"linear"],[0.11,0.72,"linear"],[0.15,0,"linear"]]}}}}
```

## 套組：混搭（第一版）

「混搭」套組：第一版，各角色照不同參考圖做（紙紮、哥布林、低多邊形、只有文字），用來測試能做到什麼程度，風格沒有統一。

### 步槍兵（rifleman）：狐面弓手

- 角色：基本遠程步兵，數量最多。
- 數值：hp 100、damage 10、range 5、speed 2.5、radius 0.3、cost 60
- 零件 26 個；動作：idle、walk、attack

```json
{"name":"狐面弓手","palette":{"fox":"#f3eee4","foxDark":"#cfc4b0","gold":"#d4a640","paper":"#efe6d2","bamboo":"#c9a86a","skin":"#f1d7bd","sock":"#f4f1ea","ink":"#2a2420"},"bones":[{"id":"hip","at":[0,0.78,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.62,0]},{"id":"legR","parent":"hip","at":[-0.1,0,0]},{"id":"legL","parent":"hip","at":[0.1,0,0]},{"id":"armR","parent":"torso","at":[-0.22,0.52,0]},{"id":"foreR","parent":"armR","at":[0,-0.24,0]},{"id":"armL","parent":"torso","at":[0.22,0.52,0]},{"id":"foreL","parent":"armL","at":[0,-0.24,0]}],"parts":[{"bone":"torso","shape":"cyl","size":[0.19,0.62,0.24],"at":[0,0.28,0],"color":"team"},{"bone":"hip","shape":"cyl","size":[0.25,0.1,0.25],"at":[0,0.02,0],"color":"teamDark"},{"bone":"hip","shape":"extrude","points":[[-0.03,0],[0.03,0],[0.06,-0.34],[0,-0.36]],"depth":0.02,"at":[-0.06,0,0.25],"color":"teamDark"},{"bone":"hip","shape":"cyl","size":[0.25,0.72,0.36],"at":[0,-0.38,0],"color":"team"},{"bone":"head","shape":"sphere","size":[0.26,0.28,0.26],"at":[0,0.08,0],"color":"skin"},{"bone":"head","shape":"extrude","points":[[-0.2,0.12],[-0.12,0.34],[-0.04,0.16],[0.04,0.16],[0.12,0.34],[0.2,0.12],[0.16,-0.06],[0,-0.2],[-0.16,-0.06]],"depth":0.14,"bevel":0.02,"at":[0,0.06,0.12],"color":"fox"},{"bone":"head","shape":"cone","size":[0.06,0.16],"at":[0,-0.06,0.24],"rot":[90,0,0],"color":"foxDark","seg":4},{"bone":"head","shape":"box","size":[0.07,0.025,0.02],"at":[-0.07,0.1,0.2],"rot":[0,0,12],"color":"ink"},{"bone":"head","shape":"box","size":[0.07,0.025,0.02],"at":[0.07,0.1,0.2],"rot":[0,0,-12],"color":"ink"},{"bone":"head","shape":"box","size":[0.18,0.015,0.02],"at":[0,0.24,0.2],"color":"gold"},{"bone":"legR","shape":"box","size":[0.12,0.08,0.22],"at":[0,-0.74,0.04],"color":"sock","round":0.03},{"bone":"legL","shape":"box","size":[0.12,0.08,0.22],"at":[0,-0.74,0.04],"color":"sock","round":0.03},{"bone":"torso","shape":"extrude","points":[[0,-0.55],[0.42,0],[0,0.6],[-0.42,0]],"depth":0.02,"at":[0.12,0.42,-0.3],"rot":[0,0,8],"color":"paper"},{"bone":"torso","shape":"box","size":[0.025,1.12,0.025],"at":[0.12,0.44,-0.28],"rot":[0,0,8],"color":"bamboo"},{"bone":"torso","shape":"box","size":[0.8,0.025,0.025],"at":[0.12,0.42,-0.28],"rot":[0,0,8],"color":"bamboo"},{"bone":"torso","shape":"torus","size":[0.18,0.012],"at":[0.12,0.42,-0.31],"color":"gold"},{"bone":"armR","shape":"capsule","size":[0.08,0.16],"at":[0,-0.12,0],"color":"team"},{"bone":"foreR","shape":"capsule","size":[0.07,0.14],"at":[0,-0.11,0],"color":"team"},{"bone":"foreR","shape":"sphere","size":[0.09,0.09,0.09],"at":[0,-0.24,0],"color":"skin"},{"bone":"armL","shape":"capsule","size":[0.08,0.16],"at":[0,-0.12,0],"color":"team"},{"bone":"foreL","shape":"capsule","size":[0.07,0.14],"at":[0,-0.11,0],"color":"team"},{"bone":"foreL","shape":"sphere","size":[0.09,0.09,0.09],"at":[0,-0.24,0],"color":"skin"},{"bone":"foreL","shape":"torus","size":[0.42,0.017],"arc":150,"at":[0,0.18,0],"rot":[0,0,-165],"color":"bamboo","seg":12},{"bone":"foreL","shape":"cyl","size":[0.005,0.81,0.005],"at":[0,0.071,0],"rot":[0,0,90],"color":"paper"},{"bone":"foreL","shape":"cyl","size":[0.012,0.7,0.012],"at":[0,-0.05,0],"rot":[0,0,0],"color":"bamboo"},{"bone":"foreL","shape":"cone","size":[0.03,0.07],"at":[0,-0.43,0],"rot":[180,0,0],"color":"ink","seg":4}],"anims":{"idle":{"length":2,"tracks":{"armL.rot.z":[[0,88]],"foreL.rot.z":[[0,0]],"armR.rot.z":[[0,80]],"armR.rot.y":[[0,0]],"foreR.rot.z":[[0,95]],"hip.rot.y":[[0,-35]],"head.rot.y":[[0,35]],"hip.pos.y":[[0,0],[1,-0.01],[2,0]]}},"walk":{"length":0.9,"tracks":{"legR.rot.x":[[0,22],[0.45,-22],[0.9,22]],"legL.rot.x":[[0,-22],[0.45,22],[0.9,-22]],"armR.rot.x":[[0,-18],[0.45,18],[0.9,-18]],"armL.rot.x":[[0,18],[0.45,-18],[0.9,18]],"hip.pos.y":[[0,0],[0.225,0.03],[0.45,0],[0.675,0.03],[0.9,0]]}},"attack":{"length":1.1,"loop":false,"tracks":{"armL.rot.z":[[0,88]],"foreL.rot.z":[[0,0]],"armR.rot.z":[[0,80],[0.5,80],[0.55,70,"out"],[1.1,80]],"armR.rot.y":[[0,0]],"foreR.rot.z":[[0,95],[0.5,110],[0.55,60,"out"],[1.1,95]],"hip.rot.y":[[0,-35]],"head.rot.y":[[0,35]]}}}}
```

### 突擊兵（assault）：哥布林劍盾兵

- 角色：快速近戰，打建築加成 1.5 倍。
- 數值：hp 140、damage 18、range 0.5、speed 3.5、radius 0.32、cost 70
- 零件 33 個；動作：idle、walk、attack

```json
{"name":"哥布林劍盾兵","palette":{"skin":"#8fae3e","skinDark":"#6b8a2c","iron":"#8d8f93","ironDark":"#5d5f63","leather":"#6b4a2e","boot":"#5a3d27","cloth":"#3a2f2c","emblem":"#efe3cf","blade":"#c9ccd0","gold":"#b8892e"},"bones":[{"id":"hip","at":[0,0.5,0]},{"id":"torso","parent":"hip","at":[0,0.06,0],"rot":[8,0,0]},{"id":"head","parent":"torso","at":[0,0.55,0.04]},{"id":"armR","parent":"torso","at":[-0.36,0.42,0]},{"id":"foreR","parent":"armR","at":[0,-0.24,0]},{"id":"armL","parent":"torso","at":[0.36,0.42,0]},{"id":"foreL","parent":"armL","at":[0,-0.24,0]},{"id":"legR","parent":"hip","at":[-0.16,0,0]},{"id":"shinR","parent":"legR","at":[0,-0.24,0]},{"id":"legL","parent":"hip","at":[0.16,0,0]},{"id":"shinL","parent":"legL","at":[0,-0.24,0]}],"parts":[{"bone":"torso","shape":"box","size":[0.52,0.5,0.34],"at":[0,0.24,0],"color":"cloth","round":0.1},{"bone":"torso","shape":"box","size":[0.3,0.42,0.04],"at":[0,0.2,0.18],"color":"team","round":0.01},{"bone":"torso","shape":"extrude","points":[[0,0.1],[0.07,0],[0,-0.1],[-0.07,0]],"depth":0.02,"at":[0,0.24,0.205],"color":"emblem"},{"bone":"torso","shape":"torus","size":[0.25,0.07],"at":[0,0.47,0],"rot":[90,0,0],"color":"team","seg":14},{"bone":"torso","shape":"sphere","size":[0.3,0.22,0.32],"at":[-0.3,0.44,0],"color":"iron","cut":0.55,"mirror":true},{"bone":"hip","shape":"cyl","size":[0.27,0.1,0.27],"at":[0,0.04,0],"color":"leather"},{"bone":"hip","shape":"box","size":[0.08,0.07,0.03],"at":[0,0.04,0.27],"color":"gold"},{"bone":"hip","shape":"extrude","points":[[-0.13,0],[0.13,0],[0.11,-0.36],[0,-0.3],[-0.11,-0.36]],"depth":0.02,"at":[0,0,0.2],"color":"team"},{"bone":"head","shape":"sphere","size":[0.4,0.38,0.38],"at":[0,0.08,0],"color":"skin"},{"bone":"head","shape":"extrude","points":[[0,0.04],[0.34,0.16],[0.03,-0.06]],"depth":0.03,"at":[0.16,0.08,-0.02],"rot":[0,-20,0],"color":"skin"},{"bone":"head","shape":"extrude","points":[[0,0.04],[-0.34,0.16],[-0.03,-0.06]],"depth":0.03,"at":[-0.16,0.08,-0.02],"rot":[0,20,0],"color":"skin"},{"bone":"head","shape":"sphere","size":[0.46,0.42,0.46],"at":[0,0.14,0],"color":"iron","cut":0.55},{"bone":"head","shape":"box","size":[0.05,0.18,0.04],"at":[0,0.08,0.22],"color":"ironDark"},{"bone":"head","shape":"cone","size":[0.05,0.2],"at":[0,0.42,0],"color":"ironDark","seg":6},{"bone":"head","shape":"box","size":[0.07,0.03,0.02],"at":[-0.08,0.06,0.18],"rot":[0,0,-15],"color":"cloth"},{"bone":"head","shape":"box","size":[0.07,0.03,0.02],"at":[0.08,0.06,0.18],"rot":[0,0,15],"color":"cloth"},{"bone":"armR","shape":"capsule","size":[0.09,0.16],"at":[0,-0.12,0],"color":"skin"},{"bone":"foreR","shape":"cyl","size":[0.1,0.2,0.09],"at":[0,-0.1,0],"color":"leather"},{"bone":"foreR","shape":"sphere","size":[0.13,0.13,0.13],"at":[0,-0.24,0],"color":"skin"},{"bone":"foreR","shape":"box","size":[0.05,0.14,0.05],"at":[0,-0.24,0.06],"rot":[90,0,0],"color":"leather"},{"bone":"foreR","shape":"box","size":[0.2,0.04,0.05],"at":[0,-0.24,0.14],"color":"gold"},{"bone":"foreR","shape":"extrude","points":[[-0.07,0],[0.07,0],[0.09,0.5],[0,0.66],[-0.08,0.52]],"depth":0.03,"at":[0,-0.24,0.16],"rot":[90,0,0],"color":"blade"},{"bone":"armL","shape":"capsule","size":[0.09,0.16],"at":[0,-0.12,0],"color":"skin"},{"bone":"foreL","shape":"cyl","size":[0.1,0.2,0.09],"at":[0,-0.1,0],"color":"leather"},{"bone":"foreL","shape":"sphere","size":[0.13,0.13,0.13],"at":[0,-0.24,0],"color":"skin"},{"bone":"foreL","shape":"extrude","points":[[-0.22,0.26],[0.22,0.26],[0.2,-0.08],[0,-0.34],[-0.2,-0.08]],"depth":0.05,"bevel":0.015,"at":[0.04,-0.2,0.12],"rot":[0,10,0],"color":"team"},{"bone":"foreL","shape":"extrude","points":[[0,0.12],[0.08,0],[0,-0.12],[-0.08,0]],"depth":0.02,"at":[0.04,-0.18,0.16],"rot":[0,10,0],"color":"emblem"},{"bone":"legR","shape":"capsule","size":[0.1,0.14],"at":[0,-0.1,0],"color":"cloth"},{"bone":"shinR","shape":"cyl","size":[0.12,0.2,0.11],"at":[0,-0.1,0],"color":"boot"},{"bone":"shinR","shape":"box","size":[0.18,0.1,0.3],"at":[0,-0.2,0.05],"color":"boot","round":0.04},{"bone":"legL","shape":"capsule","size":[0.1,0.14],"at":[0,-0.1,0],"color":"cloth"},{"bone":"shinL","shape":"cyl","size":[0.12,0.2,0.11],"at":[0,-0.1,0],"color":"boot"},{"bone":"shinL","shape":"box","size":[0.18,0.1,0.3],"at":[0,-0.2,0.05],"color":"boot","round":0.04}],"anims":{"idle":{"length":1.4,"tracks":{"legR.rot.z":[[0,-12]],"legL.rot.z":[[0,12]],"legR.rot.x":[[0,-20]],"legL.rot.x":[[0,-20]],"shinR.rot.x":[[0,30]],"shinL.rot.x":[[0,30]],"hip.pos.y":[[0,-0.04],[0.7,-0.06],[1.4,-0.04]],"armR.rot.z":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.z":[[0,15]],"foreL.rot.x":[[0,-70],[0.7,-65],[1.4,-70]]}},"walk":{"length":0.7,"tracks":{"legR.rot.x":[[0,15],[0.35,-35],[0.7,15]],"legL.rot.x":[[0,-35],[0.35,15],[0.7,-35]],"shinR.rot.x":[[0,10],[0.2,40],[0.35,10],[0.7,10]],"shinL.rot.x":[[0,10],[0.35,10],[0.55,40],[0.7,10]],"hip.pos.y":[[0,-0.02],[0.17,0.02],[0.35,-0.02],[0.52,0.02],[0.7,-0.02]],"armR.rot.z":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.z":[[0,15]],"foreL.rot.x":[[0,-70]],"torso.rot.y":[[0,-6],[0.35,6],[0.7,-6]]}},"attack":{"length":0.8,"loop":false,"tracks":{"legR.rot.x":[[0,-20]],"legL.rot.x":[[0,-20]],"shinR.rot.x":[[0,30]],"shinL.rot.x":[[0,30]],"hip.pos.y":[[0,-0.04]],"armL.rot.z":[[0,15]],"foreL.rot.x":[[0,-70]],"armR.rot.x":[[0,0],[0.3,-120,"out"],[0.45,-120],[0.55,30,"in"],[0.8,0]],"armR.rot.z":[[0,-20],[0.3,-40],[0.55,10,"in"],[0.8,-20]],"foreR.rot.x":[[0,-40],[0.3,-60],[0.55,-10,"in"],[0.8,-40]],"torso.rot.y":[[0,0],[0.3,-25,"out"],[0.55,20,"in"],[0.8,0]]}}}}
```

### 重裝兵（heavy）：投石甲蟲

- 角色：慢、耐打、遠程重火力。
- 數值：hp 280、damage 32、range 6.5、speed 1.8、radius 0.45、cost 140
- 零件 17 個；動作：idle、walk、attack

```json
{"name":"投石甲蟲","palette":{"chitin":"#2b2a33","belly":"#4a4553","leg":"#3a3640","wood":"#8a5a32","rope":"#c9b07a","stone":"#9a958c","eye":"#ffd23f"},"bones":[{"id":"body","at":[0,0.38,0]},{"id":"head","parent":"body","at":[0,0.02,0.48]},{"id":"turret","parent":"body","at":[0,0.26,-0.05]},{"id":"arm","parent":"turret","at":[0,0.12,0.05]},{"id":"l1","parent":"body","at":[0.26,-0.06,0.26]},{"id":"l2","parent":"body","at":[0.3,-0.06,0]},{"id":"l3","parent":"body","at":[0.26,-0.06,-0.26]},{"id":"r1","parent":"body","at":[-0.26,-0.06,0.26]},{"id":"r2","parent":"body","at":[-0.3,-0.06,0]},{"id":"r3","parent":"body","at":[-0.26,-0.06,-0.26]}],"parts":[{"bone":"body","shape":"sphere","size":[0.78,0.4,1],"at":[0,0.04,0],"color":"team","cut":0.5},{"bone":"body","shape":"sphere","size":[0.74,0.22,0.96],"at":[0,0.04,0],"rot":[180,0,0],"color":"belly","cut":0.5},{"bone":"body","shape":"box","size":[0.02,0.1,0.9],"at":[0,0.2,0],"color":"teamDark"},{"bone":"head","shape":"sphere","size":[0.4,0.26,0.3],"color":"chitin"},{"bone":"head","shape":"sphere","size":[0.08,0.08,0.08],"at":[-0.12,0.05,0.11],"color":"eye","glow":true},{"bone":"head","shape":"sphere","size":[0.08,0.08,0.08],"at":[0.12,0.05,0.11],"color":"eye","glow":true},{"bone":"head","shape":"extrude","points":[[0,0],[0.06,0.18],[0.12,0.2],[0.04,0]],"depth":0.03,"at":[0.06,-0.02,0.12],"rot":[-80,0,0],"color":"chitin"},{"bone":"head","shape":"extrude","points":[[0,0],[-0.06,0.18],[-0.12,0.2],[-0.04,0]],"depth":0.03,"at":[-0.06,-0.02,0.12],"rot":[-80,0,0],"color":"chitin"},{"bone":"turret","shape":"cyl","size":[0.2,0.1,0.24],"color":"wood","seg":8},{"bone":"turret","shape":"box","size":[0.06,0.2,0.06],"at":[-0.12,0.1,0],"color":"wood"},{"bone":"turret","shape":"box","size":[0.06,0.2,0.06],"at":[0.12,0.1,0],"color":"wood"},{"bone":"arm","shape":"box","size":[0.05,0.05,0.62],"at":[0,0,-0.14],"rot":[-25,0,0],"color":"wood"},{"bone":"arm","shape":"cyl","size":[0.08,0.05,0.06],"at":[0,-0.12,0.13],"color":"rope","seg":8},{"bone":"arm","shape":"sphere","size":[0.12,0.12,0.12],"at":[0,-0.08,0.13],"color":"stone","seg":8},{"bone":"l1","shape":"capsule","size":[0.035,0.34],"at":[0.16,-0.1,0],"rot":[0,0,55],"color":"leg","mirror":"r1"},{"bone":"l2","shape":"capsule","size":[0.035,0.34],"at":[0.16,-0.1,0],"rot":[0,0,55],"color":"leg","mirror":"r2"},{"bone":"l3","shape":"capsule","size":[0.035,0.34],"at":[0.16,-0.1,0],"rot":[0,0,55],"color":"leg","mirror":"r3"}],"anims":{"idle":{"length":2,"tracks":{"body.pos.y":[[0,0],[1,-0.015],[2,0]],"head.rot.y":[[0,-6],[1,6],[2,-6]]}},"walk":{"length":0.6,"tracks":{"l1.rot.y":[[0,20],[0.3,-20],[0.6,20]],"r2.rot.y":[[0,20],[0.3,-20],[0.6,20]],"l3.rot.y":[[0,20],[0.3,-20],[0.6,20]],"r1.rot.y":[[0,20],[0.3,-20],[0.6,20]],"l2.rot.y":[[0,20],[0.3,-20],[0.6,20]],"r3.rot.y":[[0,20],[0.3,-20],[0.6,20]],"l1.pos.y":[[0,0],[0.15,0.04],[0.3,0],[0.6,0]],"r2.pos.y":[[0,0],[0.15,0.04],[0.3,0],[0.6,0]],"l3.pos.y":[[0,0],[0.15,0.04],[0.3,0],[0.6,0]],"r1.pos.y":[[0,0],[0.3,0],[0.45,0.04],[0.6,0]],"l2.pos.y":[[0,0],[0.3,0],[0.45,0.04],[0.6,0]],"r3.pos.y":[[0,0],[0.3,0],[0.45,0.04],[0.6,0]],"body.rot.z":[[0,-3],[0.3,3],[0.6,-3]]}},"attack":{"length":1.2,"loop":false,"tracks":{"arm.rot.x":[[0,0],[0.5,35,"out"],[0.6,35],[0.72,-95,"in"],[1.2,0]],"body.pos.y":[[0,0],[0.5,-0.04],[0.72,0.02,"in"],[1.2,0]]}}}}
```

### 指揮官（commander）：紙紮鼓手

- 角色：英雄：集結（範圍增益）與砲擊（指定區域）。技能：集結號令、砲擊。
- 數值：hp 450、damage 18、range 6、speed 2.6、radius 0.45、cost 0
- 零件 27 個；動作：idle、walk、attack

```json
{"name":"紙紮鼓手","palette":{"paper":"#efe6d2","paperDark":"#d8ccb2","wood":"#8a5a32","woodDark":"#5c3a20","drumSkin":"#e8dcc0","brass":"#c9a23a","face":"#f4efe4","ink":"#2a2420","wrap":"#f2eee6"},"bones":[{"id":"hip","at":[0,0.42,0]},{"id":"torso","parent":"hip","at":[0,0.08,0]},{"id":"head","parent":"torso","at":[0,0.62,0]},{"id":"armR","parent":"torso","at":[-0.4,0.42,0]},{"id":"armL","parent":"torso","at":[0.4,0.42,0]},{"id":"legR","parent":"hip","at":[-0.16,0,0]},{"id":"legL","parent":"hip","at":[0.16,0,0]}],"parts":[{"bone":"torso","shape":"cyl","size":[0.4,0.62,0.48],"at":[0,0.24,0],"color":"team"},{"bone":"hip","shape":"cyl","size":[0.47,0.16,0.47],"at":[0,0.08,0],"color":"teamDark"},{"bone":"hip","shape":"cyl","size":[0.44,0.22,0.4],"at":[0,-0.1,0],"color":"team"},{"bone":"torso","shape":"cyl","size":[0.27,0.12,0.27],"at":[0,0.2,0.47],"rot":[90,0,0],"color":"drumSkin","seg":20},{"bone":"torso","shape":"cyl","size":[0.285,0.08,0.285],"at":[0,0.2,0.43],"rot":[90,0,0],"color":"wood","seg":20},{"bone":"torso","shape":"box","size":[0.08,0.9,0.06],"at":[0.05,0.25,0.28],"rot":[0,0,38],"color":"woodDark"},{"bone":"head","shape":"box","size":[0.4,0.42,0.36],"at":[0,0.08,0.02],"color":"face","round":0.04},{"bone":"head","shape":"box","size":[0.05,0.05,0.02],"at":[-0.08,0.1,0.205],"color":"ink"},{"bone":"head","shape":"box","size":[0.05,0.05,0.02],"at":[0.08,0.1,0.205],"color":"ink"},{"bone":"head","shape":"sphere","size":[0.98,0.78,0.98],"at":[0,0.3,0],"color":"paper","seg":12,"cut":0.55},{"bone":"head","shape":"torus","size":[0.44,0.025],"at":[0,0.42,0],"rot":[90,0,0],"color":"paperDark","seg":12},{"bone":"head","shape":"torus","size":[0.36,0.022],"at":[0,0.56,0],"rot":[90,0,0],"color":"paperDark","seg":12},{"bone":"head","shape":"extrude","points":[[0,0],[0.12,0.05],[0.04,0.14]],"depth":0.04,"at":[-0.2,0.62,0],"rot":[0,0,20],"color":"paper"},{"bone":"head","shape":"extrude","points":[[0,0],[-0.12,0.05],[-0.04,0.14]],"depth":0.04,"at":[0.2,0.62,0],"rot":[0,0,-20],"color":"paper"},{"bone":"armR","shape":"capsule","size":[0.11,0.3],"at":[0,-0.18,0],"color":"team"},{"bone":"armR","shape":"sphere","size":[0.16,0.16,0.16],"at":[0,-0.42,0.04],"color":"face"},{"bone":"armL","shape":"capsule","size":[0.11,0.3],"at":[0,-0.18,0],"color":"team"},{"bone":"armL","shape":"sphere","size":[0.16,0.16,0.16],"at":[0,-0.42,0.04],"color":"face"},{"bone":"legR","shape":"cyl","size":[0.13,0.3,0.15],"at":[0,-0.2,0],"color":"team"},{"bone":"legR","shape":"box","size":[0.2,0.12,0.28],"at":[0,-0.37,0.04],"color":"wrap","round":0.05},{"bone":"legL","shape":"cyl","size":[0.13,0.3,0.15],"at":[0,-0.2,0],"color":"team"},{"bone":"legL","shape":"box","size":[0.2,0.12,0.28],"at":[0,-0.37,0.04],"color":"wrap","round":0.05},{"bone":"torso","shape":"extrude","points":[[0,0],[0.5,0.15],[0.42,0.42],[0.08,0.22]],"depth":0.03,"at":[0.12,0.3,-0.36],"rot":[10,20,0],"color":"paper"},{"bone":"torso","shape":"extrude","points":[[0,0],[-0.5,0.15],[-0.42,0.42],[-0.08,0.22]],"depth":0.03,"at":[-0.12,0.3,-0.36],"rot":[10,-20,0],"color":"paper"},{"bone":"armR","shape":"cyl","size":[0.035,0.62,0.035],"at":[0,-0.16,0.06],"rot":[-15,0,0],"color":"wood"},{"bone":"armR","shape":"cyl","size":[0.12,0.32,0.12],"at":[0,0.15,0.14],"rot":[0,0,90],"color":"wood","seg":10},{"bone":"armR","shape":"cyl","size":[0.125,0.1,0.125],"at":[0,0.15,0.14],"rot":[0,0,90],"color":"teamDark","seg":10}],"anims":{"idle":{"length":1.6,"tracks":{"hip.pos.y":[[0,0],[0.8,-0.02],[1.6,0]],"head.rot.z":[[0,0],[0.8,2],[1.6,0]],"armR.rot.x":[[0,-10],[0.8,-14],[1.6,-10]]}},"walk":{"length":0.8,"tracks":{"legR.rot.x":[[0,25],[0.4,-25],[0.8,25]],"legL.rot.x":[[0,-25],[0.4,25],[0.8,-25]],"armL.rot.x":[[0,20],[0.4,-20],[0.8,20]],"armR.rot.x":[[0,-30],[0.4,-10],[0.8,-30]],"hip.pos.y":[[0,0],[0.2,0.05],[0.4,0],[0.6,0.05],[0.8,0]],"torso.rot.z":[[0,-3],[0.4,3],[0.8,-3]]}},"attack":{"length":0.9,"loop":false,"tracks":{"armR.rot.x":[[0,-10],[0.35,-150,"out"],[0.5,-150],[0.62,20,"in"],[0.9,-10,"sine"]],"torso.rot.x":[[0,0],[0.35,-10],[0.5,-10],[0.62,18,"in"],[0.9,0]],"hip.pos.y":[[0,0],[0.35,0.04],[0.62,-0.06,"in"],[0.9,0]]}}}}
```

### 先鋒（vanguard）：骨甲重錘兵

- 角色：英雄：衝鋒與防護，近戰坦克。技能：衝鋒、堅守。
- 數值：hp 650、damage 30、range 0.6、speed 3.2、radius 0.45、cost 0
- 零件 37 個；動作：idle、walk、attack

```json
{"name":"骨甲重錘兵","palette":{"suit":"#4b4d55","suitDark":"#35363c","bone":"#e6e0d2","bronze":"#4f8f84","copper":"#b8673a","crystal":"#e3a23e","eye":"#3fb8a6","glove":"#6b6a66"},"bones":[{"id":"hip","at":[0,0.42,0]},{"id":"torso","parent":"hip","at":[0,0.04,0],"rot":[6,0,0]},{"id":"head","parent":"torso","at":[0,0.56,0.12]},{"id":"armR","parent":"torso","at":[-0.46,0.36,0]},{"id":"foreR","parent":"armR","at":[0,-0.22,0]},{"id":"hammer","parent":"foreR","at":[0,-0.22,0],"rot":[65,0,0]},{"id":"armL","parent":"torso","at":[0.46,0.36,0]},{"id":"foreL","parent":"armL","at":[0,-0.22,0]},{"id":"legR","parent":"hip","at":[-0.2,0,0]},{"id":"shinR","parent":"legR","at":[0,-0.2,0]},{"id":"legL","parent":"hip","at":[0.2,0,0]},{"id":"shinL","parent":"legL","at":[0,-0.2,0]}],"parts":[{"bone":"torso","shape":"sphere","size":[0.9,0.78,0.72],"at":[0,0.28,0],"color":"suit"},{"bone":"torso","shape":"rock","size":[0.62,0.46,0.24],"at":[0,0.2,0.3],"color":"bone"},{"bone":"torso","shape":"box","size":[0.74,0.07,0.62],"at":[0,0,0.02],"color":"copper","round":0.02},{"bone":"torso","shape":"box","size":[0.08,0.7,0.05],"at":[-0.18,0.34,0.33],"rot":[0,0,-30],"color":"copper"},{"bone":"torso","shape":"box","size":[0.3,0.12,0.42],"at":[0.36,0.56,0],"rot":[0,0,-28],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.32,0.04,0.44],"at":[0.36,0.5,0],"rot":[0,0,-28],"color":"copper"},{"bone":"head","shape":"rock","size":[0.56,0.5,0.54],"at":[0,0.08,0],"color":"bone","detail":1},{"bone":"head","shape":"box","size":[0.38,0.12,0.16],"at":[0,-0.08,0.2],"color":"bone"},{"bone":"head","shape":"box","size":[0.34,0.1,0.06],"at":[0,-0.02,0.25],"color":"suitDark"},{"bone":"head","shape":"gem","size":[0.08,0.05,0.04],"at":[-0.1,0.06,0.26],"color":"eye","glow":true},{"bone":"head","shape":"gem","size":[0.08,0.05,0.04],"at":[0.1,0.06,0.26],"color":"eye","glow":true},{"bone":"head","shape":"cyl","size":[0.04,0.06,0.05],"at":[0.14,0.3,0.06],"color":"bone","mirror":true},{"bone":"head","shape":"cyl","size":[0.04,0.06,0.05],"at":[0,0.33,-0.04],"color":"bone"},{"bone":"armR","shape":"capsule","size":[0.1,0.12],"at":[0,-0.1,0],"color":"suit"},{"bone":"foreR","shape":"cyl","size":[0.11,0.18,0.1],"at":[0,-0.08,0],"color":"suitDark"},{"bone":"foreR","shape":"cyl","size":[0.115,0.05,0.115],"at":[0,-0.04,0],"color":"copper"},{"bone":"foreR","shape":"rock","size":[0.15,0.13,0.15],"at":[0,-0.22,0],"color":"glove"},{"bone":"hammer","shape":"cyl","size":[0.035,0.6,0.035],"at":[0,0,0.13799999999999998],"rot":[90,0,0],"color":"suitDark"},{"bone":"hammer","shape":"box","size":[0.32,0.32,0.18],"at":[0,0,0.506],"color":"bronze","round":0.02},{"bone":"hammer","shape":"cyl","size":[0.03,0.02,0.03],"at":[-0.1,0.1,0.506],"rot":[90,0,0],"color":"copper","mirror":true},{"bone":"hammer","shape":"rock","size":[0.54,0.4590000000000001,0.27],"at":[0,0,0.69],"color":"crystal","detail":0},{"bone":"hammer","shape":"rock","size":[0.486,0.405,0.21600000000000003],"at":[0,0,0.368],"color":"crystal","detail":0},{"bone":"hammer","shape":"gem","size":[0.07,0.16,0.07],"at":[0.06,0.18,0.6669999999999999],"rot":[0,0,-20],"color":"bone"},{"bone":"armL","shape":"capsule","size":[0.1,0.12],"at":[0,-0.1,0],"color":"suit"},{"bone":"foreL","shape":"cyl","size":[0.11,0.18,0.1],"at":[0,-0.08,0],"color":"suitDark"},{"bone":"foreL","shape":"rock","size":[0.15,0.13,0.15],"at":[0,-0.22,0],"color":"glove"},{"bone":"foreL","shape":"cyl","size":[0.34,0.06,0.34],"at":[0.06,-0.2,0.18],"rot":[90,0,0],"color":"team","seg":10},{"bone":"foreL","shape":"torus","size":[0.34,0.035],"at":[0.06,-0.2,0.21],"color":"copper","seg":10},{"bone":"foreL","shape":"rock","size":[0.4,0.44,0.12],"at":[0.06,-0.2,0.25],"color":"bone"},{"bone":"legR","shape":"capsule","size":[0.13,0.08],"at":[0,-0.08,0],"color":"suit","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.11,0.16,0.12],"at":[0,-0.08,0],"color":"suitDark","mirror":"shinL"},{"bone":"shinR","shape":"rock","size":[0.2,0.16,0.16],"at":[0,-0.02,0.06],"color":"bone","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.2,0.08,0.3],"at":[0,-0.18,0.05],"color":"glove","round":0.03,"mirror":"shinL"},{"bone":"hammer","shape":"gem","size":[0.09,0.2,0.09],"at":[0.12,0.2,0.72],"rot":[0,0,36],"color":"bone"},{"bone":"hammer","shape":"gem","size":[0.09,0.2,0.09],"at":[-0.1,0.06,0.72],"rot":[0,0,-30],"color":"bone"},{"bone":"hammer","shape":"gem","size":[0.09,0.2,0.09],"at":[0,-0.12,0.72],"rot":[0,0,0],"color":"bone"},{"bone":"torso","shape":"rock","size":[0.16,0.14,0.1],"at":[0.36,0.6,0.06],"color":"bone"}],"anims":{"idle":{"length":1.6,"tracks":{"hip.pos.y":[[0,0],[0.8,-0.02],[1.6,0]],"torso.rot.x":[[0,6],[0.8,9],[1.6,6]],"armR.rot.z":[[0,-15]],"foreR.rot.x":[[0,-25]],"armL.rot.z":[[0,12]],"foreL.rot.x":[[0,-70]]}},"walk":{"length":0.9,"tracks":{"legR.rot.x":[[0,20],[0.45,-25],[0.9,20]],"legL.rot.x":[[0,-25],[0.45,20],[0.9,-25]],"shinR.rot.x":[[0,5],[0.25,30],[0.45,5],[0.9,5]],"shinL.rot.x":[[0,5],[0.45,5],[0.7,30],[0.9,5]],"hip.rot.z":[[0,-5],[0.45,5],[0.9,-5]],"hip.pos.y":[[0,-0.02],[0.22,0.02],[0.45,-0.02],[0.67,0.02],[0.9,-0.02]],"armR.rot.z":[[0,-15]],"foreR.rot.x":[[0,-25]],"armL.rot.z":[[0,12]],"foreL.rot.x":[[0,-70]]}},"attack":{"length":1.1,"loop":false,"tracks":{"armL.rot.z":[[0,12]],"foreL.rot.x":[[0,-70]],"armR.rot.x":[[0,0],[0.45,-150,"out"],[0.6,-150],[0.72,20,"in"],[1.1,0]],"foreR.rot.x":[[0,-45],[0.45,-20],[0.72,-10,"in"],[1.1,-45]],"torso.rot.x":[[0,6],[0.45,-6,"out"],[0.72,22,"in"],[1.1,6]],"hip.pos.y":[[0,0],[0.45,0.02],[0.72,-0.06,"in"],[1.1,0]]}}}}
```

### 主堡（hq）：城堡

- 角色：主堡，3×3 格，被摧毀就輸。生產步兵。
- 數值：hp 2500、w 3、h 3、cost 0
- 零件 16 個；動作：idle

```json
{"name":"城堡","palette":{"stone":"#b9b2a4","stoneDark":"#8d8679","wall":"#e8dcc4","wood":"#7a5232","door":"#3b2a1e","gold":"#f2c14e"},"bones":[{"id":"flag","at":[0,2.55,0]}],"parts":[{"shape":"box","size":[2.9,0.22,2.9],"at":[0,0.11,0],"color":"stoneDark","round":0.05},{"shape":"box","size":[2.6,0.16,2.6],"at":[0,0.28,0],"color":"stone","round":0.04},{"shape":"box","size":[1.7,1.15,1.7],"at":[0,0.92,0],"color":"wall","round":0.04},{"shape":"box","size":[1.8,0.12,1.8],"at":[0,1.52,0],"color":"stoneDark","round":0.03},{"shape":"cone","size":[1.45,0.95],"at":[0,2.05,0],"rot":[0,45,0],"color":"team","seg":4},{"shape":"box","size":[0.5,0.7,0.08],"at":[0,0.7,0.86],"color":"door","round":0.05},{"shape":"box","size":[0.62,0.12,0.1],"at":[0,1.08,0.87],"color":"wood"},{"shape":"box","size":[0.5,0.4,0.06],"at":[0,1.3,0.87],"color":"teamDark"},{"shape":"gem","size":[0.18,0.24,0.05],"at":[0,1.3,0.91],"color":"gold"},{"shape":"cyl","size":[0.3,1.35,0.34],"at":[1.05,0.98,1.05],"color":"stone","seg":10,"mirror":true},{"shape":"cyl","size":[0.3,1.35,0.34],"at":[1.05,0.98,-1.05],"color":"stone","seg":10,"mirror":true},{"shape":"cone","size":[0.4,0.55],"at":[1.05,1.93,1.05],"color":"team","seg":10,"mirror":true},{"shape":"cone","size":[0.4,0.55],"at":[1.05,1.93,-1.05],"color":"team","seg":10,"mirror":true},{"shape":"box","size":[0.08,0.18,0.04],"at":[1.05,1.1,1.38],"color":"door","mirror":true},{"shape":"cyl","size":[0.025,0.7,0.025],"at":[0,2.55,0],"color":"wood","seg":6},{"bone":"flag","shape":"extrude","points":[[0,0],[0.55,-0.06],[0.5,-0.18],[0.58,-0.32],[0,-0.3]],"depth":0.02,"at":[0.02,0.32,0],"color":"team"}],"anims":{"idle":{"length":2,"tracks":{"flag.rot.y":[[0,-12],[1,12],[2,-12]]}}}}
```

### 兵營（barracks）：木造營房

- 角色：兵營，3×2 格，生產部隊。
- 數值：hp 900、w 3、h 2、cost 150
- 零件 16 個；動作：idle

```json
{"name":"木造營房","palette":{"wall":"#d9c7a5","beam":"#6e4a2c","stone":"#a39c8f","door":"#3b2a1e","straw":"#d6b25a","metal":"#c9ced6"},"bones":[{"id":"banner","at":[1.05,1.45,0.75]}],"parts":[{"shape":"box","size":[2.9,0.16,1.9],"at":[0,0.08,0],"color":"stone","round":0.04},{"shape":"box","size":[2.5,0.82,1.3],"at":[0,0.57,-0.15],"color":"wall","round":0.03},{"shape":"extrude","points":[[-0.82,0],[0.82,0],[0,0.62]],"depth":2.7,"at":[0,0.98,-0.15],"rot":[0,90,0],"color":"team"},{"shape":"extrude","points":[[-0.86,-0.04],[0.86,-0.04],[0,0.6]],"depth":2.6,"at":[0,0.96,-0.15],"rot":[0,90,0],"color":"teamDark"},{"shape":"box","size":[0.08,0.82,0.08],"at":[1.22,0.57,0.5],"color":"beam","mirror":true},{"shape":"box","size":[0.08,0.82,0.08],"at":[0.4,0.57,0.5],"color":"beam","mirror":true},{"shape":"box","size":[2.5,0.08,0.08],"at":[0,0.94,0.5],"color":"beam"},{"shape":"box","size":[0.55,0.62,0.06],"at":[0,0.47,0.52],"color":"door","round":0.04},{"shape":"box","size":[0.3,0.22,0.05],"at":[0.82,0.62,0.52],"color":"beam","mirror":true},{"shape":"cyl","size":[0.03,0.62,0.03],"at":[-1.05,0.47,0.75],"color":"beam","seg":6},{"shape":"box","size":[0.5,0.05,0.05],"at":[-1.05,0.62,0.75],"color":"beam"},{"shape":"capsule","size":[0.11,0.18],"at":[-1.05,0.62,0.75],"color":"straw","seg":8},{"shape":"sphere","size":[0.18,0.18,0.18],"at":[-1.05,0.88,0.75],"color":"straw","seg":8},{"shape":"cyl","size":[0.025,0.9,0.025],"at":[1.05,0.95,0.75],"color":"beam","seg":6},{"bone":"banner","shape":"box","size":[0.32,0.46,0.02],"at":[0.17,-0.2,0],"color":"team","round":0.005},{"bone":"banner","shape":"gem","size":[0.12,0.16,0.03],"at":[0.17,-0.2,0.02],"color":"metal"}],"anims":{"idle":{"length":2.4,"tracks":{"banner.rot.y":[[0,-15],[1.2,15],[2.4,-15]]}}}}
```

### 採集點（collector）：晶礦井

- 角色：採集點，2×2 格，蓋在資源上提高收入。
- 數值：hp 400、w 2、h 2、cost 100
- 零件 15 個；動作：idle

```json
{"name":"晶礦井","palette":{"stone":"#a8a194","stoneDark":"#857e72","wood":"#7a5232","crystal":"#ffd25a","rope":"#c9b07a"},"bones":[{"id":"wheel","at":[0,1.15,-0.25]},{"id":"core","at":[0,0.78,0.2]}],"parts":[{"shape":"cyl","size":[0.92,0.18,0.96],"at":[0,0.09,0],"color":"stoneDark","seg":12},{"shape":"torus","size":[0.55,0.12],"at":[0,0.3,0.2],"rot":[90,0,0],"color":"stone","seg":12},{"shape":"cyl","size":[0.5,0.1,0.5],"at":[0,0.25,0.2],"color":"#3a3226","seg":12},{"bone":"core","shape":"gem","size":[0.36,0.66,0.36],"color":"crystal","glow":true},{"bone":"core","shape":"gem","size":[0.16,0.3,0.16],"at":[0.2,-0.12,0.05],"rot":[0,0,-25],"color":"crystal","glow":true},{"bone":"core","shape":"gem","size":[0.14,0.26,0.14],"at":[-0.18,-0.14,-0.06],"rot":[0,0,25],"color":"crystal","glow":true},{"shape":"box","size":[0.08,1.2,0.08],"at":[0.62,0.6,-0.25],"rot":[0,0,-6],"color":"wood","mirror":true},{"shape":"box","size":[1.4,0.08,0.08],"at":[0,1.15,-0.25],"color":"wood"},{"bone":"wheel","shape":"torus","size":[0.34,0.04],"color":"wood","seg":12},{"bone":"wheel","shape":"box","size":[0.66,0.05,0.05],"color":"wood"},{"bone":"wheel","shape":"box","size":[0.05,0.66,0.05],"color":"wood"},{"shape":"cyl","size":[0.012,0.5,0.012],"at":[0.3,0.85,-0.2],"color":"rope","seg":4},{"shape":"box","size":[0.2,0.16,0.16],"at":[0.3,0.55,-0.2],"color":"wood"},{"shape":"box","size":[0.5,0.36,0.04],"at":[0.55,0.42,0.78],"rot":[0,-30,0],"color":"team"},{"shape":"cyl","size":[0.025,0.7,0.025],"at":[0.82,0.35,0.68],"color":"wood","seg":6}],"anims":{"idle":{"length":2,"tracks":{"wheel.rot.z":[[0,0],[2,-360,"linear"]],"core.pos.y":[[0,0],[1,0.06],[2,0]],"core.rot.y":[[0,0],[2,180,"linear"]]}}}}
```

### 防禦塔（tower）：水晶塔

- 角色：防禦塔，2×2 格，會自動攻擊範圍內的敵人。
- 數值：hp 1200、w 2、h 2、cost 150
- 零件 14 個；動作：idle、attack

```json
{"name":"水晶塔","palette":{"stone":"#b3ac9e","stoneDark":"#8a8377","wood":"#7a5232","crystal":"#9fe8ff","metal":"#c9ced6"},"bones":[{"id":"orb","at":[0,2.5,0]}],"parts":[{"shape":"box","size":[1.7,0.2,1.7],"at":[0,0.1,0],"color":"stoneDark","round":0.05},{"shape":"cyl","size":[0.46,1.6,0.62],"at":[0,1,0],"color":"stone","seg":10},{"shape":"cyl","size":[0.66,0.16,0.6],"at":[0,1.86,0],"color":"stoneDark","seg":10},{"shape":"box","size":[0.18,0.18,0.18],"at":[0.55,2,0],"color":"stone","mirror":true},{"shape":"box","size":[0.18,0.18,0.18],"at":[0,2,0.55],"color":"stone"},{"shape":"box","size":[0.18,0.18,0.18],"at":[0,2,-0.55],"color":"stone"},{"shape":"box","size":[0.18,0.18,0.18],"at":[0.39,2,0.39],"rot":[0,45,0],"color":"stone","mirror":true},{"shape":"box","size":[0.18,0.18,0.18],"at":[0.39,2,-0.39],"rot":[0,45,0],"color":"stone","mirror":true},{"shape":"box","size":[0.22,0.4,0.06],"at":[0,0.35,0.6],"color":"#3b2a1e","round":0.04},{"shape":"box","size":[0.08,0.2,0.05],"at":[0,1.25,0.52],"color":"#3b2a1e"},{"shape":"box","size":[0.5,0.6,0.03],"at":[0,1.35,0.5],"rot":[-8,0,0],"color":"team"},{"shape":"cyl","size":[0.18,0.25,0.28],"at":[0,2.06,0],"color":"metal","seg":8},{"bone":"orb","shape":"gem","size":[0.32,0.46,0.32],"color":"team","glow":true},{"bone":"orb","shape":"torus","size":[0.3,0.025],"rot":[90,0,0],"color":"metal","seg":14}],"anims":{"idle":{"length":2.4,"tracks":{"orb.pos.y":[[0,0],[1.2,0.08],[2.4,0]],"orb.rot.y":[[0,0],[2.4,360,"linear"]]}},"attack":{"length":0.5,"loop":false,"tracks":{"orb.pos.y":[[0,0],[0.08,0.14,"out"],[0.5,0]],"orb.rot.y":[[0,0],[0.5,180,"out"]]}}}}
```

## 套組怎麼產生的

「未來戰爭」「廢土拾荒」「外星蟲族」各用一支 Python 程式組出來（共用骨架、身體與動作的函式在 gen_grim.py），想整套改風格時改程式最快：

### gen_grim.py

```python
"""Generate the 未來戰爭 (grim future war) test set: one palette, one skeleton, shared motions.

Every unit is built from the same pieces so the set reads as one army: chunky armour with the
team colour on helmet, shoulders and chest; gunmetal, brass trim, olive cloth, pale cyan lenses.
Original designs (no existing franchise's emblems or helmets).

    python3 prototypes/character-lab/gen_grim.py   # writes chars/grim-*.json
"""
import json, math, os, copy

OUT = os.path.join(os.path.dirname(__file__), 'chars')

PALETTE = {
    'steel': '#5f646b', 'steelDark': '#34383d', 'gunmetal': '#474b51', 'brass': '#b8913f',
    'coat': '#5c5f4b', 'coatDark': '#424536', 'leather': '#5b4130', 'parchment': '#d8ccaa',
    'lens': '#c4f4ff', 'flash': '#ffe9a6', 'vent': '#ffb04a', 'skin': '#d8b39a',
    'concrete': '#8e8a80', 'concreteDark': '#6a675f', 'ore': '#9ef0d0',
}


def P(bone, shape, size, at=(0, 0, 0), color='steel', **kw):
    p = {'bone': bone, 'shape': shape, 'size': list(size), 'at': list(at), 'color': color}
    p.update(kw)
    return p


# ---------- shared humanoid ----------
def skeleton(bulk=1.0, height=1.0):
    """Hip, torso, head, two-segment arms and legs; bulk widens shoulders, height scales legs."""
    leg = 0.3 * height
    sh = 0.34 * bulk
    return [
        {'id': 'hip', 'at': [0, 2 * leg + 0.02, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.05, 0]},
        {'id': 'head', 'parent': 'torso', 'at': [0, 0.6 * height + 0.02 * bulk, 0.02]},
        {'id': 'armR', 'parent': 'torso', 'at': [-sh, 0.5 * height, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.26, 0]},
        {'id': 'armL', 'parent': 'torso', 'at': [sh, 0.5 * height, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.26, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.15 * bulk, -0.02, 0]},
        {'id': 'shinR', 'parent': 'legR', 'at': [0, -leg, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.15 * bulk, -0.02, 0]},
        {'id': 'shinL', 'parent': 'legL', 'at': [0, -leg, 0]},
    ]


def armoured_body(bulk=1.0, height=1.0, cloth='coat', plates='team', skirt=True):
    """Torso, legs, arms and boots in the army's shared cut."""
    b, h = bulk, height
    leg = 0.3 * h
    parts = [
        # torso: cloth body, team chest plate, belt
        P('torso', 'box', (0.46 * b, 0.5 * h, 0.32 * b), (0, 0.27 * h, 0), cloth, round=0.06),
        P('torso', 'box', (0.4 * b, 0.26 * h, 0.08), (0, 0.34 * h, 0.15 * b), plates, round=0.03),
        P('torso', 'box', (0.12 * b, 0.04, 0.02), (0, 0.4 * h, 0.2 * b), 'brass'),
        P('torso', 'box', (0.48 * b, 0.07, 0.34 * b), (0, 0.03, 0), 'leather', round=0.02),
        P('torso', 'box', (0.07, 0.07, 0.04), (0, 0.03, 0.18 * b), 'brass'),
        P('torso', 'box', (0.08, 0.09, 0.06), (-0.14 * b, 0.02, 0.17 * b), 'leather', mirror=True),
        # shoulders: big team pauldrons with a brass rim
        P('armR', 'sphere', (0.24 * b, 0.17 * b, 0.26 * b), (-0.02 * b, 0.02, 0), plates, cut=0.55, mirror='armL'),
        P('armR', 'torus', (0.11 * b, 0.018), (-0.02 * b, 0.02, 0), 'brass', rot=[90, 0, 0], mirror='armL'),
        P('armR', 'capsule', (0.065 * b, 0.14), (0, -0.13, 0), cloth, mirror='armL'),
        P('foreR', 'cyl', (0.07 * b, 0.17, 0.065 * b), (0, -0.09, 0), 'steel', mirror='foreL'),
        P('foreR', 'sphere', (0.11 * b, 0.1 * b, 0.11 * b), (0, -0.21, 0), 'steelDark', mirror='foreL'),
        # legs: cloth thighs, steel shins with knee caps, heavy boots
        P('legR', 'capsule', (0.08 * b, 0.16 * h), (0, -leg / 2, 0), cloth, mirror='legL'),
        P('shinR', 'cyl', (0.08 * b, leg * 0.8, 0.09 * b), (0, -leg * 0.45, 0), 'steel', mirror='shinL'),
        P('shinR', 'sphere', (0.1 * b, 0.09, 0.08), (0, -0.02, 0.05), plates, mirror='shinL'),
        P('shinR', 'box', (0.14 * b, 0.08, 0.22 * b), (0, -leg + 0.04, 0.04), 'steelDark', round=0.03, mirror='shinL'),
    ]
    if skirt:
        parts.append(P('hip', 'cyl', (0.2 * b, 0.26 * h, 0.27 * b), (0, -0.08, 0), cloth, seg=10))
    return parts


def helmet(kind='trooper', b=1.0):
    """The army's helmet family: same shell, different face."""
    parts = [P('head', 'sphere', (0.27 * b, 0.25 * b, 0.29 * b), (0, 0.07, 0), 'team', cut=0.58),
             P('head', 'box', (0.04, 0.03, 0.3 * b), (0, 0.15 * b, 0), 'brass')]
    if kind == 'trooper':  # gas mask with two round lenses and a rebreather
        parts += [P('head', 'box', (0.2 * b, 0.17 * b, 0.16), (0, -0.01, 0.06), 'steelDark', round=0.05),
                  P('head', 'cyl', (0.035, 0.02, 0.035), (-0.05, 0.03, 0.14), 'lens', rot=[90, 0, 0], glow=True, mirror=True),
                  P('head', 'cyl', (0.04, 0.08, 0.05), (0, -0.07, 0.15), 'steel', rot=[90, 0, 0], seg=8),
                  P('head', 'cyl', (0.13 * b, 0.08, 0.15 * b), (0, -0.12, 0), 'coatDark', seg=10)]
    elif kind == 'visor':  # closed armour helm with a slit visor
        parts += [P('head', 'box', (0.24 * b, 0.2 * b, 0.22 * b), (0, 0.0, 0.03), 'steel', round=0.06),
                  P('head', 'box', (0.18 * b, 0.03, 0.02), (0, 0.03, 0.145 * b), 'lens', glow=True),
                  P('head', 'extrude', (), (0, -0.06, 0.13 * b), 'steelDark',
                    points=[[-0.08 * b, 0], [0.08 * b, 0], [0.05 * b, -0.07], [-0.05 * b, -0.07]], depth=0.04)]
    elif kind == 'officer':  # bare face under a peaked cap
        parts = [P('head', 'sphere', (0.2, 0.22, 0.21), (0, 0.02, 0.02), 'skin'),
                 P('head', 'box', (0.12, 0.03, 0.02), (0, 0.05, 0.12), 'steelDark'),
                 P('head', 'cyl', (0.13, 0.08, 0.12), (0, 0.15, 0), 'team', seg=12),
                 P('head', 'cyl', (0.155, 0.02, 0.155), (0, 0.11, 0.02), 'steelDark', seg=12),
                 P('head', 'box', (0.16, 0.03, 0.08), (0, 0.11, 0.13), 'steelDark', round=0.01),
                 P('head', 'gem', (0.06, 0.06, 0.02), (0, 0.16, 0.13), 'brass'),
                 P('head', 'cyl', (0.12, 0.08, 0.14), (0, -0.12, 0), 'coatDark', seg=10)]
    return parts


def walk(length=0.8, stride=24, bob=0.025, arms=None):
    t = {
        'legR.rot.x': [[0, stride], [length / 2, -stride], [length, stride]],
        'legL.rot.x': [[0, -stride], [length / 2, stride], [length, -stride]],
        'shinR.rot.x': [[0, 5], [length * 0.3, 35], [length / 2, 5], [length, 5]],
        'shinL.rot.x': [[0, 5], [length / 2, 5], [length * 0.8, 35], [length, 5]],
        'hip.pos.y': [[0, -bob], [length / 4, bob], [length / 2, -bob], [length * 3 / 4, bob], [length, -bob]],
        'torso.rot.y': [[0, -5], [length / 2, 5], [length, -5]],
    }
    t.update(arms or {})
    return {'length': length, 'tracks': t}


def hold(**angles):
    """A fixed arm pose as one-key tracks, e.g. hold(armR_x=-30)."""
    return {k.replace('_', '.rot.'): [[0, v]] for k, v in angles.items()}


def breathe(length=1.8, extra=None):
    t = {'hip.pos.y': [[0, 0], [length / 2, -0.012], [length, 0]], 'torso.rot.x': [[0, 0], [length / 2, 2], [length, 0]]}
    t.update(extra or {})
    return {'length': length, 'tracks': t}


def death_fall(stance=None, hip_y=0.62, length=1.0):
    """Shot down: knees buckle, the body topples onto its back, arms fall open; ends lying still."""
    L = length
    t = {
        'hip.pos.y': [[0, 0], [0.3 * L, -0.1, 'in'], [0.75 * L, -(hip_y - 0.13), 'in'], [L, -(hip_y - 0.15)]],
        'hip.rot.x': [[0, 0], [0.3 * L, -8], [0.75 * L, -86, 'in'], [L, -82]],
        'shinR.rot.x': [[0, 0], [0.3 * L, 45], [0.75 * L, 12], [L, 8]],
        'shinL.rot.x': [[0, 0], [0.3 * L, 35], [0.75 * L, 6], [L, 4]],
        'head.rot.x': [[0, 0], [0.75 * L, 10], [L, 20]],
    }
    for k, keys in (stance or {}).items():  # let go of the weapon pose
        if '.rot.' in k and k.split('.')[0] in ('armR', 'armL', 'foreR', 'foreL'):
            t[k] = [[0, keys[0][1]], [0.6 * L, keys[0][1] * 0.3]]
    t['armR.rot.z'] = [[0, (stance or {}).get('armR.rot.z', [[0, 0]])[0][1]], [0.75 * L, -55]]
    t['armL.rot.z'] = [[0, (stance or {}).get('armL.rot.z', [[0, 0]])[0][1]], [0.75 * L, 55]]
    return {'length': L, 'loop': False, 'tracks': t}


def muzzle(bone, at, size=0.16):
    """A flash that is hidden until the attack clip scales it up."""
    return [P(bone, 'gem', (size, size, size * 1.8), at, 'flash', glow=True),
            P(bone, 'gem', (size * 1.6, size * 0.5, size * 0.5), at, 'flash', glow=True, rot=[0, 0, 45])]


def flash_track(t0=0.0, peak=1.0):
    return [[0, 0, 'linear'], [t0, 0, 'linear'], [t0 + 0.02, peak, 'linear'], [t0 + 0.09, peak * 0.6, 'linear'], [t0 + 0.13, 0, 'linear']]


def with_death(bones, anims, stance_clip='idle'):
    """Add the shared death to a humanoid that has none yet (its hip height comes from the skeleton)."""
    if 'death' in anims or not any(b['id'] == 'hip' for b in bones):
        return anims
    hip_y = next(b for b in bones if b['id'] == 'hip')['at'][1]
    stance = {k: v for k, v in anims[stance_clip]['tracks'].items() if len(v) == 1}
    return anims | {'death': death_fall(stance, hip_y)}


def model(name, bones, parts, anims):
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': with_death(bones, anims)}


# ---------- units ----------
def rifleman():
    """步槍兵: gas-masked line trooper in a greatcoat, long rifle held at the ready."""
    bones = skeleton(1.0, 1.0) + [
        {'id': 'gun', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.04, 0.62], 'scale': 0},
    ]
    parts = armoured_body(1.0, 1.0, cloth='coat') + helmet('trooper') + [
        # long greatcoat tails, backpack with bedroll
        P('hip', 'cyl', (0.24, 0.34, 0.32), (0, -0.14, -0.02), 'coat', seg=10, cut=1),
        P('torso', 'box', (0.32, 0.3, 0.14), (0, 0.3, -0.21), 'steelDark', round=0.03),
        P('torso', 'cyl', (0.06, 0.38, 0.06), (0, 0.5, -0.21), 'parchment', rot=[0, 0, 90], seg=8),
        # rifle along gun +z
        P('gun', 'box', (0.06, 0.1, 0.2), (0, -0.02, -0.14), 'leather', round=0.02),
        P('gun', 'box', (0.075, 0.1, 0.3), (0, 0.02, 0.1), 'gunmetal', round=0.02),
        P('gun', 'box', (0.05, 0.13, 0.06), (0, -0.07, 0.12), 'steelDark'),
        P('gun', 'cyl', (0.024, 0.34, 0.024), (0, 0.04, 0.42), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.034, 0.06, 0.034), (0, 0.04, 0.58), 'brass', rot=[90, 0, 0], seg=8),
        P('gun', 'box', (0.03, 0.05, 0.12), (0, 0.09, 0.1), 'steel'),
    ] + muzzle('muzzle', (0, 0, 0.05), 0.12)
    aim = hold(armR_x=-32, foreR_x=-58, armL_x=-58, foreL_x=-42) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -38]]}
    anims = {
        'idle': breathe(1.8, aim),
        'walk': walk(0.8, 22, 0.022, aim),
        'attack': {'length': 0.6, 'loop': False, 'tracks': aim | {
            'armR.rot.x': [[0, -32], [0.05, -42, 'out'], [0.3, -32]],
            'armL.rot.x': [[0, -62], [0.05, -70, 'out'], [0.3, -62]],
            'torso.rot.x': [[0, 0], [0.05, -5, 'out'], [0.35, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.0),
        }},
    }
    return model('鐵衛步槍兵', bones, parts, anims)


def assault():
    """突擊兵: power-armoured breacher with a jump pack and a chain cleaver."""
    b = 1.12
    bones = skeleton(b, 1.0) + [
        {'id': 'blade', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'pack', 'parent': 'torso', 'at': [0, 0.36, -0.24]},
        {'id': 'fire', 'parent': 'pack', 'at': [0, -0.26, 0], 'scale': 0.6},
    ]
    teeth = [[0, 0]] + [[(i % 2) * 0.03 + 0.06, 0.07 * i / 2] for i in range(1, 15)] + [[0, 0.5]]
    parts = armoured_body(b, 1.0, cloth='steelDark', skirt=False) + helmet('visor', b) + [
        P('hip', 'box', (0.4, 0.16, 0.3), (0, -0.04, 0), 'steelDark', round=0.04),
        P('hip', 'box', (0.16, 0.2, 0.04), (0, -0.12, 0.17), 'team', round=0.02),
        # jump pack: twin thrusters with glowing vents
        P('pack', 'box', (0.42, 0.34, 0.16), (0, 0, 0), 'gunmetal', round=0.05),
        P('pack', 'cyl', (0.07, 0.36, 0.09), (0.15, -0.08, -0.04), 'steel', seg=10, mirror=True),
        P('pack', 'cyl', (0.06, 0.03, 0.06), (0.15, -0.27, -0.04), 'vent', seg=10, glow=True, mirror=True),
        P('pack', 'box', (0.06, 0.12, 0.04), (0, 0.05, -0.09), 'brass'),
        P('fire', 'cone', (0.07, 0.3), (0.15, -0.1, -0.04), 'vent', rot=[180, 0, 0], glow=True, seg=8, mirror=True),
        # chain cleaver: grip, guard, long toothed blade along +z
        P('blade', 'cyl', (0.03, 0.16, 0.03), (0, 0, -0.02), 'leather', rot=[90, 0, 0], seg=8),
        P('blade', 'box', (0.1, 0.12, 0.05), (0, 0, 0.08), 'brass', round=0.02),
        P('blade', 'box', (0.05, 0.13, 0.52), (0, 0.02, 0.36), 'gunmetal', round=0.02),
        P('blade', 'extrude', (), (0, 0.08, 0.1), 'steel', points=[[p[1], p[0]] for p in teeth], depth=0.03, rot=[0, -90, 0]),
        P('blade', 'box', (0.04, 0.06, 0.08), (0, -0.07, 0.1), 'steelDark'),
        # pistol in the left hand
        P('foreL', 'box', (0.05, 0.1, 0.16), (0, -0.24, 0.06), 'gunmetal', round=0.02),
    ]
    guard = hold(armR_x=-18, foreR_x=-55, armL_x=-25, foreL_x=-45) | {'armR.rot.z': [[0, 8]], 'armL.rot.z': [[0, -10]]}
    anims = {
        'idle': breathe(1.6, guard | {'fire.scale.all': [[0, 0.5], [0.8, 0.7], [1.6, 0.5]]}),
        'walk': walk(0.62, 30, 0.035, guard | {'torso.rot.x': [[0, 8]], 'fire.scale.all': [[0, 0.8], [0.31, 1.1], [0.62, 0.8]]}),
        'attack': {'length': 0.75, 'loop': False, 'tracks': guard | {
            'armR.rot.x': [[0, -18], [0.25, -165, 'out'], [0.33, -165], [0.43, 15, 'in'], [0.75, -18]],
            'foreR.rot.x': [[0, -55], [0.25, -20], [0.43, -5, 'in'], [0.75, -55]],
            'torso.rot.x': [[0, 0], [0.25, -10, 'out'], [0.43, 18, 'in'], [0.75, 0]],
            'torso.rot.y': [[0, 0], [0.25, 20], [0.43, -20, 'in'], [0.75, 0]],
            'hip.pos.y': [[0, 0], [0.25, 0.04], [0.43, -0.05, 'in'], [0.75, 0]],
            'fire.scale.all': [[0, 0.5], [0.2, 1.4], [0.43, 0.6], [0.75, 0.5]],
        }},
    }
    return model('鐵衛突擊兵', bones, parts, anims)


def heavy():
    """重裝兵: exo-suited gunner with a shoulder cannon and an ammo drum on the back."""
    b = 1.35
    bones = skeleton(b, 0.95) + [
        {'id': 'cannon', 'parent': 'torso', 'at': [-0.2, 0.66, 0.0]},
        {'id': 'muzzle', 'parent': 'cannon', 'at': [0, 0.0, 0.78], 'scale': 0},
    ]
    parts = armoured_body(b, 0.95, cloth='gunmetal', skirt=False) + helmet('visor', 1.05) + [
        P('hip', 'box', (0.52, 0.18, 0.36), (0, -0.04, 0), 'steelDark', round=0.04),
        P('torso', 'box', (0.62, 0.36, 0.4), (0, 0.36, -0.02), 'steel', round=0.08),
        P('torso', 'box', (0.5, 0.22, 0.06), (0, 0.4, 0.2), 'team', round=0.03),
        P('torso', 'cyl', (0.2, 0.34, 0.2), (0.06, 0.38, -0.3), 'gunmetal', rot=[0, 0, 90], seg=12),
        P('torso', 'cyl', (0.21, 0.04, 0.21), (0.06, 0.38, -0.3), 'brass', rot=[0, 0, 90], seg=12),
        P('torso', 'torus', (0.18, 0.03), (-0.14, 0.58, -0.12), 'steelDark', rot=[0, 90, 0], arc=180, seg=10),
        # shoulder cannon: housing, long barrel, brass muzzle brake
        P('cannon', 'box', (0.2, 0.2, 0.42), (0, 0, 0.12), 'gunmetal', round=0.04),
        P('cannon', 'box', (0.21, 0.06, 0.3), (0, 0.1, 0.1), 'team', round=0.02),
        P('cannon', 'cyl', (0.05, 0.5, 0.06), (0, 0, 0.5), 'steelDark', rot=[90, 0, 0], seg=10),
        P('cannon', 'cyl', (0.08, 0.1, 0.08), (0, 0, 0.74), 'brass', rot=[90, 0, 0], seg=8),
        P('cannon', 'box', (0.06, 0.06, 0.1), (0.1, 0.06, 0.2), 'lens', glow=True),
    ] + muzzle('muzzle', (0, 0, 0.05), 0.2)
    braced = hold(armR_x=-35, foreR_x=-50, armL_x=-30, foreL_x=-50) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -12]]}
    anims = {
        'idle': breathe(2.2, braced | {'cannon.rot.y': [[0, -6], [1.1, 6], [2.2, -6]]}),
        'walk': walk(1.0, 18, 0.03, braced | {'torso.rot.z': [[0, -4], [0.5, 4], [1.0, -4]]}),
        'attack': {'length': 1.2, 'loop': False, 'tracks': braced | {
            'cannon.pos.z': [[0, 0], [0.05, -0.14, 'out'], [0.6, 0]],
            'cannon.rot.x': [[0, 0], [0.05, -8, 'out'], [0.6, 0]],
            'torso.rot.x': [[0, 0], [0.06, -6, 'out'], [0.7, 0]],
            'hip.pos.z': [[0, 0], [0.06, -0.04, 'out'], [0.8, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.3),
        }},
    }
    return model('鐵衛重砲兵', bones, parts, anims)


def commander():
    """指揮官: officer in a long coat and cape, banner on the back, sword and pistol, vox antenna."""
    bones = skeleton(1.08, 1.05) + [
        {'id': 'sword', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'foreL', 'at': [0, -0.24, 0.22], 'scale': 0},
        {'id': 'banner', 'parent': 'torso', 'at': [0.12, 0.9, -0.26]},
        {'id': 'cape', 'parent': 'torso', 'at': [0, 0.52, -0.18]},
    ]
    parts = armoured_body(1.08, 1.05, cloth='teamDark', plates='steel', skirt=False) + helmet('officer') + [
        # long coat tails, brass buttons, sash
        P('hip', 'cyl', (0.25, 0.5, 0.36), (0, -0.2, -0.02), 'teamDark', seg=12),
        P('torso', 'box', (0.03, 0.4, 0.02), (0, 0.27, 0.19), 'brass'),
        P('torso', 'box', (0.5, 0.07, 0.36), (0, 0.18, 0), 'brass', rot=[0, 0, 25]),
        P('torso', 'sphere', (0.36, 0.12, 0.3), (0, 0.52, 0), 'parchment', cut=0.5),
        P('cape', 'extrude', (), (0, 0, 0), 'team', points=[[-0.24, 0], [0.24, 0], [0.32, -0.86], [0, -0.8], [-0.32, -0.86]], depth=0.03, rot=[8, 0, 0]),
        # banner pole on the back: rally point of the army
        P('torso', 'cyl', (0.018, 1.0, 0.018), (0.12, 0.55, -0.26), 'brass', seg=6),
        P('banner', 'box', (0.34, 0.02, 0.02), (-0.14, 0.02, 0), 'brass'),
        P('banner', 'box', (0.3, 0.42, 0.015), (-0.14, -0.22, 0), 'team', round=0.005),
        P('banner', 'gem', (0.14, 0.18, 0.02), (-0.14, -0.2, 0.012), 'parchment'),
        P('banner', 'extrude', (), (-0.14, -0.43, 0), 'team', points=[[-0.15, 0], [0.15, 0], [0, -0.1]], depth=0.015),
        # vox antenna
        P('torso', 'box', (0.18, 0.2, 0.1), (-0.1, 0.32, -0.22), 'gunmetal', round=0.03),
        P('torso', 'cyl', (0.008, 0.5, 0.008), (-0.15, 0.62, -0.24), 'steelDark', seg=4),
        P('torso', 'sphere', (0.03, 0.03, 0.03), (-0.15, 0.88, -0.24), 'lens', glow=True, seg=6),
        # power sword (glowing edge) and pistol
        P('sword', 'cyl', (0.025, 0.14, 0.025), (0, 0, -0.03), 'leather', rot=[90, 0, 0], seg=8),
        P('sword', 'box', (0.16, 0.04, 0.04), (0, 0, 0.05), 'brass'),
        P('sword', 'box', (0.02, 0.07, 0.6), (0, 0, 0.36), 'steel'),
        P('sword', 'box', (0.024, 0.02, 0.58), (0, 0.04, 0.36), 'lens', glow=True),
        P('foreL', 'box', (0.05, 0.1, 0.18), (0, -0.24, 0.07), 'gunmetal', round=0.02),
        P('foreL', 'cyl', (0.02, 0.1, 0.02), (0, -0.22, 0.18), 'brass', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.03), 0.09)
    stance = hold(armR_x=-10, foreR_x=-70, armL_x=-15, foreL_x=-20) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -8]]}
    anims = {
        'idle': breathe(2.0, stance | {'banner.rot.y': [[0, -12], [1.0, 12], [2.0, -12]], 'cape.rot.x': [[0, 8], [1.0, 12], [2.0, 8]]}),
        'walk': walk(0.82, 22, 0.022, stance | {'banner.rot.y': [[0, -20], [0.41, 20], [0.82, -20]], 'cape.rot.x': [[0, 18], [0.41, 26], [0.82, 18]]}),
        'attack': {'length': 0.7, 'loop': False, 'tracks': stance | {
            'armL.rot.x': [[0, -15], [0.12, -85, 'out'], [0.45, -85], [0.7, -15]],
            'foreL.rot.x': [[0, -20], [0.12, -5, 'out'], [0.45, -5], [0.7, -20]],
            'armR.rot.x': [[0, -10], [0.12, -60, 'out'], [0.5, -60], [0.7, -10]],
            'muzzle.scale.all': flash_track(0.14, 1.0),
        }},
    }
    return model('鐵衛指揮官', bones, parts, anims)


def vanguard():
    """先鋒: towering champion in heavy plate with a tower shield and a power hammer."""
    b = 1.45
    bones = skeleton(b, 1.08) + [
        {'id': 'hammer', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [70, 0, 0]},
        {'id': 'shield', 'parent': 'foreL', 'at': [0.06, -0.16, 0.1]},
    ]
    parts = armoured_body(b, 1.08, cloth='steel', skirt=False) + helmet('visor', 1.15) + [
        P('hip', 'box', (0.56, 0.2, 0.4), (0, -0.05, 0), 'steelDark', round=0.05),
        P('hip', 'box', (0.22, 0.28, 0.04), (0, -0.16, 0.21), 'team', round=0.02),
        P('torso', 'box', (0.72, 0.42, 0.46), (0, 0.38, -0.02), 'steel', round=0.1),
        P('torso', 'box', (0.56, 0.28, 0.06), (0, 0.42, 0.22), 'team', round=0.04),
        P('torso', 'extrude', (), (0, 0.42, 0.25), 'brass', points=[[-0.12, 0.06], [0.12, 0.06], [0, -0.12]], depth=0.03),
        P('head', 'box', (0.04, 0.14, 0.3), (0, 0.27, -0.02), 'team', round=0.02),
        P('torso', 'cyl', (0.07, 0.3, 0.08), (0.18, 0.7, -0.24), 'gunmetal', seg=8, mirror=True),
        P('torso', 'cyl', (0.04, 0.03, 0.04), (0.18, 0.86, -0.24), 'vent', glow=True, seg=8, mirror=True),
        # power hammer: haft, head with glowing core
        P('hammer', 'cyl', (0.035, 0.8, 0.035), (0, 0, 0.18), 'leather', rot=[90, 0, 0], seg=8),
        P('hammer', 'box', (0.34, 0.24, 0.24), (0, 0, 0.6), 'gunmetal', round=0.04),
        P('hammer', 'box', (0.36, 0.08, 0.26), (0, 0, 0.6), 'brass', round=0.02),
        P('hammer', 'box', (0.1, 0.1, 0.27), (0, 0, 0.6), 'lens', glow=True),
        # tower shield with an original emblem (a chevron and a star)
        P('shield', 'box', (0.07, 0.86, 0.52), (0.04, 0, 0.08), 'team', round=0.04, rot=[0, -10, 0]),
        P('shield', 'box', (0.08, 0.88, 0.04), (0.04, 0, -0.18), 'brass', rot=[0, -10, 0]),
        P('shield', 'box', (0.08, 0.04, 0.54), (0.04, 0.42, 0.08), 'brass', rot=[0, -10, 0]),
        P('shield', 'extrude', (), (0.085, 0.05, 0.08), 'parchment', points=[[-0.16, 0.08], [0, -0.06], [0.16, 0.08], [0.16, -0.02], [0, -0.16], [-0.16, -0.02]], depth=0.02, rot=[0, 80, 0]),
        P('shield', 'gem', (0.04, 0.12, 0.12), (0.085, 0.24, 0.08), 'brass', rot=[0, -10, 0]),
    ]
    stance = hold(armR_x=-20, foreR_x=-40, armL_x=-30, foreL_x=-60) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -6]]}
    anims = {
        'idle': breathe(2.2, stance),
        'walk': walk(0.9, 20, 0.035, stance | {'torso.rot.z': [[0, -4], [0.45, 4], [0.9, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': stance | {
            'armR.rot.x': [[0, -20], [0.4, -170, 'out'], [0.5, -170], [0.62, 10, 'in'], [1.0, -20]],
            'foreR.rot.x': [[0, -40], [0.4, -10], [0.62, -5, 'in'], [1.0, -40]],
            'torso.rot.x': [[0, 0], [0.4, -10, 'out'], [0.62, 20, 'in'], [1.0, 0]],
            'hip.pos.y': [[0, 0], [0.4, 0.03], [0.62, -0.08, 'in'], [1.0, 0]],
            'shinR.rot.x': [[0, 0], [0.62, 25, 'in'], [1.0, 0]], 'shinL.rot.x': [[0, 0], [0.62, 25, 'in'], [1.0, 0]],
        }},
    }
    return model('鐵衛先鋒', bones, parts, anims)


# ---------- buildings (1 unit = 1 tile, footprint centred) ----------
def stripes(at, w, color='team'):
    return [P(None, 'box', (w, 0.05, 0.02), at, color)]


def hq():
    """主堡: stepped command bastion with buttresses, a spire mast, blast doors and searchlights."""
    bones = [{'id': 'light', 'at': [0, 2.1, 0]}, {'id': 'beacon', 'at': [0, 3.05, 0]}]
    parts = [
        P(None, 'box', (2.92, 0.18, 2.92), (0, 0.09, 0), 'concreteDark', round=0.05),
        P(None, 'box', (2.5, 0.75, 2.5), (0, 0.55, 0), 'concrete', round=0.08),
        P(None, 'box', (2.56, 0.08, 2.56), (0, 0.92, 0), 'steelDark', round=0.02),
        P(None, 'box', (1.7, 0.6, 1.7), (0, 1.26, 0), 'steel', round=0.06),
        P(None, 'box', (1.76, 0.08, 1.76), (0, 1.56, 0), 'team', round=0.02),
        P(None, 'box', (1.0, 0.45, 1.0), (0, 1.82, 0), 'gunmetal', round=0.05),
        P(None, 'cone', (0.42, 0.9), (0, 2.5, 0), 'team', seg=4, rot=[0, 45, 0]),
        P(None, 'cyl', (0.02, 0.5, 0.02), (0, 2.85, 0), 'steelDark', seg=4),
        # corner buttresses
        *[P(None, 'extrude', (), (sx * 1.2, 0.18, sz * 1.2), 'concreteDark', points=[[-0.2, 0], [0.2, 0], [0.05, 0.9], [-0.05, 0.9]], depth=0.36, rot=[0, 45 if sx * sz > 0 else -45, 0])
          for sx in (-1, 1) for sz in (-1, 1)],
        # blast door, hazard frame, team banners
        P(None, 'box', (0.7, 0.62, 0.06), (0, 0.5, 1.26), 'steelDark', round=0.03),
        P(None, 'box', (0.04, 0.62, 0.02), (0, 0.5, 1.3), 'gunmetal'),
        P(None, 'box', (0.82, 0.08, 0.08), (0, 0.84, 1.26), 'brass'),
        P(None, 'box', (0.34, 0.6, 0.02), (0.72, 0.6, 1.27), 'team', round=0.01, mirror=True),
        P(None, 'gem', (0.14, 0.18, 0.02), (0.72, 0.66, 1.29), 'parchment', mirror=True),
        P(None, 'box', (0.12, 0.08, 0.04), (0.6, 1.24, 0.86), 'lens', glow=True, mirror=True),
        # exhaust stacks at the back
        P(None, 'cyl', (0.12, 0.7, 0.14), (0.55, 1.45, -0.95), 'gunmetal', seg=10, mirror=True),
        P(None, 'cyl', (0.13, 0.05, 0.13), (0.55, 1.82, -0.95), 'brass', seg=10, mirror=True),
        # searchlight and beacon
        P('light', 'cyl', (0.1, 0.12, 0.12), (0, 0, 0.5), 'steelDark', rot=[90, 0, 0], seg=10),
        P('light', 'cyl', (0.09, 0.02, 0.09), (0, 0, 0.57), 'lens', rot=[90, 0, 0], seg=10, glow=True),
        P('beacon', 'sphere', (0.08, 0.08, 0.08), (0, 0, 0), 'vent', glow=True, seg=8),
    ]
    anims = {'idle': {'length': 4.0, 'tracks': {'light.rot.y': [[0, -50], [2.0, 50], [4.0, -50]], 'beacon.scale.all': [[0, 1], [0.3, 1.6], [0.6, 1], [4.0, 1]]}}}
    return model('鐵衛主堡', bones, parts, anims)


def barracks():
    """兵營: prefab arched barracks with sandbags, crates and a flag."""
    arch = [[math.cos(math.pi * i / 10) * 0.82, math.sin(math.pi * i / 10) * 0.82] for i in range(11)]
    bones = [{'id': 'flag', 'at': [1.2, 1.35, 0.7]}]
    parts = [
        P(None, 'box', (2.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.04),
        P(None, 'extrude', (), (0, 0.14, -0.15), 'steel', points=arch, depth=2.5, rot=[0, 90, 0]),
        P(None, 'extrude', (), (0, 0.15, -0.15), 'team', points=[[x * 1.03, y * 1.03] for x, y in arch], depth=0.16, rot=[0, 90, 0]),
        *[P(None, 'extrude', (), (x, 0.15, -0.15), 'steelDark', points=[[px * 1.02, py * 1.02] for px, py in arch], depth=0.05, rot=[0, 90, 0]) for x in (-0.8, -0.4, 0.4, 0.8)],
        # front wall with door
        P(None, 'extrude', (), (0, 0.14, 0.66), 'gunmetal', points=arch, depth=0.06),
        P(None, 'box', (0.46, 0.52, 0.04), (0, 0.4, 0.7), 'steelDark', round=0.02),
        P(None, 'box', (0.56, 0.06, 0.05), (0, 0.68, 0.7), 'team'),
        P(None, 'box', (0.1, 0.08, 0.03), (0.4, 0.55, 0.7), 'lens', glow=True, mirror=True),
        # sandbag wall, crates
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.21, 0.85), 'parchment', rot=[0, 0, 90]) for x in (-1.3, -1.05, -0.8)],
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.33, 0.85), 'parchment', rot=[0, 0, 90]) for x in (-1.17, -0.92)],
        P(None, 'box', (0.28, 0.24, 0.24), (1.15, 0.26, 0.7), 'coat', round=0.02),
        P(None, 'box', (0.22, 0.2, 0.2), (0.9, 0.24, 0.75), 'coatDark', round=0.02),
        P(None, 'cyl', (0.02, 1.25, 0.02), (1.2, 0.76, 0.7), 'steelDark', seg=6),
        P('flag', 'box', (0.34, 0.24, 0.015), (-0.18, -0.12, 0), 'team', round=0.005),
    ]
    anims = {'idle': {'length': 2.4, 'tracks': {'flag.rot.y': [[0, -14], [1.2, 14], [2.4, -14]]}}}
    return model('鐵衛兵營', bones, parts, anims)


def collector():
    """採集點: drilling extractor over a glowing seam, with tanks and pipes."""
    bones = [{'id': 'drill', 'at': [0, 0.9, 0.1]}]
    parts = [
        P(None, 'box', (1.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.04),
        P(None, 'cyl', (0.42, 0.04, 0.42), (0, 0.15, 0.1), 'ore', seg=10, glow=True),
        P(None, 'torus', (0.44, 0.05), (0, 0.17, 0.1), 'steelDark', rot=[90, 0, 0], seg=12),
        # derrick: four slanted legs and a top frame
        *[P(None, 'box', (0.06, 1.5, 0.06), (sx * 0.42, 0.8, 0.1 + sz * 0.42), 'gunmetal', rot=[-sz * 12, 0, sx * 12]) for sx in (-1, 1) for sz in (-1, 1)],
        P(None, 'box', (0.62, 0.08, 0.62), (0, 1.52, 0.1), 'team', round=0.02),
        P(None, 'box', (0.66, 0.04, 0.04), (0, 1.0, 0.42), 'brass'),
        P(None, 'box', (0.04, 0.04, 0.66), (0.33, 1.0, 0.1), 'brass', mirror=True),
        P('drill', 'cyl', (0.06, 0.9, 0.06), (0, 0.2, 0), 'steel', seg=8),
        P('drill', 'cone', (0.14, 0.34), (0, -0.4, 0), 'steelDark', rot=[180, 0, 0], seg=8),
        P('drill', 'box', (0.24, 0.16, 0.24), (0, 0.5, 0), 'gunmetal', round=0.03),
        # storage tanks with team bands, pipe to the seam
        P(None, 'cyl', (0.22, 0.6, 0.22), (-0.62, 0.44, -0.6), 'steel', seg=12),
        P(None, 'cyl', (0.23, 0.08, 0.23), (-0.62, 0.52, -0.6), 'team', seg=12),
        P(None, 'sphere', (0.44, 0.2, 0.44), (-0.62, 0.74, -0.6), 'steel', cut=0.5, seg=12),
        P(None, 'cyl', (0.17, 0.46, 0.17), (0.66, 0.37, -0.62), 'steel', seg=12),
        P(None, 'cyl', (0.18, 0.07, 0.18), (0.66, 0.42, -0.62), 'team', seg=12),
        P(None, 'torus', (0.32, 0.04), (-0.32, 0.2, -0.25), 'brass', rot=[0, 45, 0], arc=180, seg=10),
        P(None, 'box', (0.24, 0.2, 0.2), (0.68, 0.24, 0.66), 'ore', glow=True, round=0.02),
        P(None, 'box', (0.28, 0.22, 0.24), (0.68, 0.22, 0.66), 'coatDark', round=0.02),
    ]
    anims = {'idle': {'length': 1.6, 'tracks': {'drill.pos.y': [[0, 0], [0.8, -0.18], [1.6, 0]], 'drill.rot.y': [[0, 0], [1.6, 360, 'linear']]}}}
    return model('鐵衛採礦井', bones, parts, anims)


def tower():
    """防禦塔: armoured bunker with a twin-barrel turret on top."""
    bones = [{'id': 'turret', 'at': [0, 1.3, 0]}, {'id': 'barrels', 'parent': 'turret', 'at': [0, 0.08, 0.2]},
             {'id': 'muzzle', 'parent': 'barrels', 'at': [0, 0, 0.72], 'scale': 0}]
    parts = [
        P(None, 'box', (1.9, 0.16, 1.9), (0, 0.08, 0), 'concreteDark', round=0.04),
        P(None, 'extrude', (), (0, 0.16, 0), 'concrete', points=[[-0.8, 0], [0.8, 0], [0.62, 0.95], [-0.62, 0.95]], depth=1.4),
        P(None, 'box', (1.28, 0.1, 1.28), (0, 1.12, 0), 'team', round=0.02),
        P(None, 'box', (0.9, 0.08, 0.04), (0, 0.6, 0.71), 'steelDark'),
        P(None, 'box', (0.7, 0.05, 0.02), (0, 0.6, 0.73), 'lens', glow=True),
        P(None, 'box', (0.3, 0.5, 0.05), (0, 0.4, 0.72), 'steelDark', round=0.02),
        P('turret', 'cyl', (0.38, 0.22, 0.44), (0, 0, 0), 'gunmetal', seg=8),
        P('turret', 'box', (0.5, 0.2, 0.46), (0, 0.16, 0.02), 'steel', round=0.05),
        P('turret', 'box', (0.52, 0.05, 0.3), (0, 0.27, -0.04), 'team', round=0.02),
        P('turret', 'box', (0.1, 0.06, 0.04), (0.12, 0.2, 0.25), 'lens', glow=True),
        P('barrels', 'cyl', (0.045, 0.66, 0.05), (0.09, 0, 0.34), 'steelDark', rot=[90, 0, 0], seg=8, mirror=True),
        P('barrels', 'cyl', (0.065, 0.08, 0.065), (0.09, 0, 0.66), 'brass', rot=[90, 0, 0], seg=8, mirror=True),
    ] + muzzle('muzzle', (0.09, 0, 0.05), 0.14) + muzzle('muzzle', (-0.09, 0, 0.05), 0.14)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.5, 'loop': False, 'tracks': {
            'barrels.pos.z': [[0, 0], [0.04, -0.12, 'out'], [0.4, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.2),
        }},
    }
    return model('鐵衛防禦砲塔', bones, parts, anims)


def clean(m):
    for p in m['parts']:
        if p.get('bone') is None:
            p.pop('bone', None)
        if p['shape'] in ('extrude', 'lathe'):
            p.pop('size', None)
        if p.get('at') == [0, 0, 0]:
            p.pop('at')
        for k in ('size', 'at', 'rot', 'points'):
            if k in p:
                p[k] = json.loads(json.dumps(p[k]), parse_float=lambda s: round(float(s), 3))
    return m


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'grim-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
```

### gen_waste.py

```python
"""設定稿「同世界觀 A｜廢土拾荒軍團」→ 九個模型（.cache/spec.md 的對應段落）。

Same skeleton and motions as the 未來戰爭 set (the spec keeps the same world); only the
material language changes: rusted plates, rivets, cloth strips, salvaged parts.

    python3 prototypes/character-lab/gen_waste.py   # writes chars/waste-*.json
"""
import json, math, os, copy
from gen_grim import P, skeleton, walk, hold, breathe, muzzle, flash_track, clean, OUT, with_death

PALETTE = {
    'rust': '#8a5a3c', 'rustDark': '#5e3d2a', 'scrap': '#6e6a62', 'scrapDark': '#45423d', 'coal': '#2b2927',
    'leather': '#4f3a2a', 'dust': '#9a8f7b', 'dustDark': '#6f6656', 'bone': '#d9d0bb', 'lens': '#d9e6e0',
    'flash': '#ffe9a6', 'vent': '#ffb04a', 'concrete': '#8b877d', 'concreteDark': '#67645c', 'oil': '#2e2a24', 'ore': '#c9a46a',
}


def model(name, bones, parts, anims):
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': with_death(bones, anims)}


def body(b=1.0, h=1.0, cloth='dust', plate='rust', team_pad='R', skirt=True):
    """Patched, mismatched kit: one team pauldron (the other side bare cloth), rusted plates, strips."""
    leg = 0.3 * h
    side = {'R': ('armR', -1), 'L': ('armL', 1)}
    parts = [
        P('torso', 'box', (0.44 * b, 0.5 * h, 0.3 * b), (0, 0.27 * h, 0), cloth, round=0.05),
        P('torso', 'box', (0.3 * b, 0.22 * h, 0.07), (0.04, 0.34 * h, 0.15 * b), plate, round=0.02, rot=[0, 0, 6]),
        P('torso', 'box', (0.04, 0.04, 0.02), (-0.06, 0.42 * h, 0.19 * b), 'scrap'),
        P('torso', 'box', (0.04, 0.04, 0.02), (0.13, 0.26 * h, 0.19 * b), 'scrap'),
        P('torso', 'box', (0.46 * b, 0.06, 0.32 * b), (0, 0.03, 0), 'leather', round=0.02),
        P('torso', 'box', (0.5 * b, 0.07, 0.04), (0, 0.32 * h, 0.17 * b), 'team', rot=[0, 0, -32]),  # team sash
        P('armR', 'capsule', (0.065 * b, 0.14), (0, -0.13, 0), cloth, mirror='armL'),
        P('foreR', 'cyl', (0.068 * b, 0.17, 0.062 * b), (0, -0.09, 0), 'dustDark', mirror='foreL'),
        P('foreR', 'box', (0.05, 0.06, 0.14), (0, -0.05, 0.03), 'bone', rot=[0, 0, 40], mirror='foreL'),  # cloth wraps
        P('foreR', 'sphere', (0.1 * b, 0.1 * b, 0.1 * b), (0, -0.21, 0), 'leather', mirror='foreL'),
        P('legR', 'capsule', (0.078 * b, 0.16 * h), (0, -leg / 2, 0), 'dustDark', mirror='legL'),
        P('shinR', 'cyl', (0.076 * b, leg * 0.8, 0.086 * b), (0, -leg * 0.45, 0), 'leather', mirror='shinL'),
        P('shinR', 'box', (0.1 * b, 0.12, 0.05), (0, -0.04, 0.06), plate, rot=[-8, 0, 0], mirror='shinL'),
        P('shinR', 'box', (0.14 * b, 0.08, 0.22 * b), (0, -leg + 0.04, 0.04), 'coal', round=0.03, mirror='shinL'),
    ]
    arm, s = side[team_pad]
    parts += [
        P(arm, 'box', (0.24 * b, 0.12, 0.26 * b), (s * 0.03 * b, 0.04, 0), 'team', round=0.03, rot=[0, 0, -s * 18]),
        P(arm, 'box', (0.06, 0.05, 0.27 * b), (s * 0.1 * b, 0.0, 0), 'scrap', rot=[0, 0, -s * 18]),
    ]
    if skirt:
        parts.append(P('hip', 'cyl', (0.2 * b, 0.24 * h, 0.26 * b), (0, -0.08, 0), cloth, seg=8))
    return parts


def mask_head(b=1.0):
    """Hood and a cracked gas mask with one round lens and one patched plate."""
    return [
        P('head', 'sphere', (0.29 * b, 0.27 * b, 0.3 * b), (0, 0.06, -0.01), 'dust', cut=0.62),
        P('head', 'box', (0.2 * b, 0.17 * b, 0.15), (0, -0.01, 0.07), 'scrapDark', round=0.05),
        P('head', 'cyl', (0.04, 0.02, 0.04), (-0.05, 0.03, 0.145), 'lens', rot=[90, 0, 0], glow=True),
        P('head', 'box', (0.07, 0.05, 0.02), (0.055, 0.03, 0.145), 'rust', rot=[0, 0, 15]),
        P('head', 'cyl', (0.05, 0.09, 0.06), (0, -0.08, 0.15), 'scrap', rot=[90, 0, 0], seg=6),
        P('head', 'box', (0.34 * b, 0.05, 0.05), (0.02, 0.1, -0.12), 'team', rot=[0, 0, 10]),  # headband tail
    ]


def welder_head(b=1.0):
    """Closed scrap helm: welded plates and a single slit."""
    return [
        P('head', 'box', (0.27 * b, 0.25 * b, 0.27 * b), (0, 0.05, 0.01), 'rust', round=0.04),
        P('head', 'box', (0.29 * b, 0.05, 0.29 * b), (0, 0.17 * b, 0.01), 'scrapDark', round=0.01),
        P('head', 'box', (0.2 * b, 0.03, 0.02), (0, 0.06, 0.145 * b), 'vent', glow=True),
        P('head', 'box', (0.03, 0.22 * b, 0.02), (0.06, 0.03, 0.145 * b), 'scrap'),
        P('head', 'box', (0.04, 0.12, 0.25 * b), (0, 0.24 * b, 0), 'team', round=0.01),
    ]


def rifleman():
    """拾荒步槍手: cracked gas mask, makeshift short rifle, one team pauldron, cloth strips, salvaged mags."""
    bones = skeleton(1.0, 1.0) + [
        {'id': 'gun', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.04, 0.56], 'scale': 0},
    ]
    parts = body(1.0, 1.0, team_pad='L') + mask_head() + [
        P('torso', 'box', (0.07, 0.11, 0.05), (-0.1, 0.36, -0.17), 'scrap', rot=[0, 0, 10]),
        P('torso', 'box', (0.07, 0.11, 0.05), (0.0, 0.33, -0.17), 'scrap', rot=[0, 0, 10]),
        P('torso', 'box', (0.04, 0.5, 0.02), (0.0, 0.3, -0.16), 'leather', rot=[0, 0, 35]),
        P('hip', 'box', (0.06, 0.3, 0.02), (0.16, -0.15, 0.12), 'bone', rot=[0, 0, 8]),
        P('hip', 'box', (0.06, 0.24, 0.02), (-0.12, -0.15, 0.13), 'dustDark', rot=[0, 0, -10]),
        # makeshift rifle: pipe barrel, box receiver, wire stock, taped magazine
        P('gun', 'box', (0.04, 0.12, 0.16), (0, -0.03, -0.13), 'scrap'),
        P('gun', 'box', (0.08, 0.11, 0.24), (0, 0.02, 0.08), 'rustDark', round=0.02),
        P('gun', 'box', (0.05, 0.14, 0.06), (0, -0.08, 0.1), 'scrap', rot=[12, 0, 0]),
        P('gun', 'box', (0.055, 0.03, 0.065), (0, -0.07, 0.1), 'bone'),
        P('gun', 'cyl', (0.03, 0.3, 0.03), (0, 0.04, 0.35), 'coal', rot=[90, 0, 0], seg=6),
        P('gun', 'cyl', (0.045, 0.05, 0.045), (0, 0.04, 0.5), 'scrap', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.04), 0.12)
    aim = hold(armR_x=-32, foreR_x=-58, armL_x=-58, foreL_x=-42) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -38]]}
    anims = {
        'idle': breathe(1.8, aim),
        'walk': walk(0.8, 22, 0.022, aim),
        'attack': {'length': 0.6, 'loop': False, 'tracks': aim | {
            'armR.rot.x': [[0, -32], [0.05, -42, 'out'], [0.3, -32]],
            'armL.rot.x': [[0, -58], [0.05, -66, 'out'], [0.3, -58]],
            'torso.rot.x': [[0, 0], [0.05, -5, 'out'], [0.35, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.0),
        }},
    }
    return model('拾荒步槍手', bones, parts, anims)


def assault():
    """破門突擊手: forearm breaching blade, two fuel tanks on the back, leaning forward, low centre."""
    b = 1.12
    bones = skeleton(b, 0.95) + [
        {'id': 'blade', 'parent': 'foreR', 'at': [0, -0.2, 0.02]},
        {'id': 'burn', 'parent': 'torso', 'at': [0, 0.18, -0.36], 'scale': 0.5},
    ]
    parts = body(b, 0.95, cloth='dustDark', plate='rust', team_pad='R', skirt=False) + welder_head(1.05) + [
        P('hip', 'box', (0.4, 0.14, 0.28), (0, -0.04, 0), 'leather', round=0.03),
        P('hip', 'box', (0.18, 0.2, 0.03), (0, -0.12, 0.16), 'team', round=0.02),
        # two exposed fuel tanks, a pipe to the blade arm
        P('torso', 'capsule', (0.09, 0.26), (0.11, 0.36, -0.24), 'rust', mirror=True),
        P('torso', 'cyl', (0.095, 0.04, 0.095), (0.11, 0.42, -0.24), 'team', mirror=True),
        P('torso', 'cyl', (0.03, 0.06, 0.03), (0.11, 0.6, -0.24), 'scrapDark', mirror=True),
        P('torso', 'torus', (0.2, 0.02), (-0.18, 0.4, -0.1), 'coal', rot=[0, 90, 0], arc=150, seg=8),
        P('burn', 'cone', (0.08, 0.24), (0.11, -0.02, 0), 'vent', rot=[180, 0, 0], glow=True, seg=6, mirror=True),
        # forearm breaching blade: a big wedge of scrap strapped along the forearm, edge forward
        P('foreR', 'box', (0.14, 0.2, 0.14), (0, -0.12, 0), 'scrap', round=0.03),
        P('blade', 'extrude', (), (0, 0, 0), 'scrap', points=[[0.0, 0.08], [0.62, 0.02], [0.66, -0.1], [0.0, -0.16]], depth=0.05, rot=[0, -90, 0]),
        P('blade', 'extrude', (), (0, 0, 0.004), 'bone', points=[[0.1, -0.12], [0.62, -0.06], [0.66, -0.1], [0.05, -0.17]], depth=0.055, rot=[0, -90, 0]),
        P('blade', 'box', (0.07, 0.06, 0.06), (0, -0.02, 0.18), 'rustDark'),
    ]
    lean = hold(armR_x=-25, foreR_x=-60, armL_x=-10, foreL_x=-35) | {'armR.rot.z': [[0, 8]], 'armL.rot.z': [[0, -8]], 'torso.rot.x': [[0, 14]]}
    anims = {
        'idle': breathe(1.5, lean | {'burn.scale.all': [[0, 0.4], [0.75, 0.6], [1.5, 0.4]]}),
        'walk': walk(0.58, 32, 0.04, lean | {'torso.rot.x': [[0, 18]], 'burn.scale.all': [[0, 0.9], [0.29, 1.2], [0.58, 0.9]]}),
        'attack': {'length': 0.75, 'loop': False, 'tracks': lean | {
            'armR.rot.x': [[0, -25], [0.28, -150, 'out'], [0.36, -150], [0.46, 10, 'in'], [0.75, -25]],
            'foreR.rot.x': [[0, -60], [0.28, -30], [0.46, -5, 'in'], [0.75, -60]],
            'torso.rot.x': [[0, 14], [0.28, -2, 'out'], [0.46, 30, 'in'], [0.75, 14]],
            'hip.pos.y': [[0, 0], [0.28, 0.04], [0.46, -0.06, 'in'], [0.75, 0]],
            'burn.scale.all': [[0, 0.4], [0.25, 1.4], [0.46, 0.5], [0.75, 0.4]],
        }},
    }
    return model('破門突擊手', bones, parts, anims)


def heavy():
    """廢鐵重火力手: shoulder-carried scrap heavy MG, hanging ammo belt, thick scrap chest plate."""
    b = 1.4
    bones = skeleton(b, 0.95) + [
        {'id': 'cannon', 'parent': 'torso', 'at': [-0.22, 0.64, 0.0]},
        {'id': 'muzzle', 'parent': 'cannon', 'at': [0, 0.0, 0.66], 'scale': 0},
    ]
    parts = body(b, 0.95, cloth='leather', plate='scrap', team_pad='L', skirt=False) + welder_head(1.1) + [
        P('hip', 'box', (0.54, 0.18, 0.36), (0, -0.04, 0), 'leather', round=0.04),
        P('torso', 'box', (0.62, 0.38, 0.4), (0, 0.36, -0.02), 'rustDark', round=0.06),
        P('torso', 'box', (0.52, 0.3, 0.07), (0.02, 0.38, 0.21), 'scrap', round=0.02, rot=[0, 0, -4]),
        P('torso', 'box', (0.28, 0.16, 0.03), (-0.08, 0.44, 0.25), 'team', round=0.01, rot=[0, 0, -4]),
        P('torso', 'box', (0.3, 0.26, 0.2), (0.04, 0.36, -0.3), 'scrapDark', round=0.03),
        P('torso', 'box', (0.31, 0.04, 0.21), (0.04, 0.4, -0.3), 'team'),
        # scrap heavy MG: short fat receiver, cooling jacket barrel, drooping ammo belt
        P('cannon', 'box', (0.22, 0.22, 0.4), (0, 0, 0.1), 'rustDark', round=0.03),
        P('cannon', 'cyl', (0.09, 0.36, 0.09), (0, 0, 0.44), 'scrap', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.1, 0.03, 0.1), (0, 0, 0.36), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.1, 0.03, 0.1), (0, 0, 0.5), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.06, 0.06, 0.06), (0, 0, 0.64), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'torus', (0.16, 0.03), (0.12, -0.12, 0.05), 'bone', rot=[0, 90, 0], arc=200, seg=10),
        P('cannon', 'box', (0.06, 0.08, 0.1), (0, 0.15, 0.06), 'scrap'),
    ] + muzzle('muzzle', (0, 0, 0.03), 0.2)
    braced = hold(armR_x=-60, foreR_x=-70, armL_x=-30, foreL_x=-50) | {'armR.rot.z': [[0, 24]], 'armL.rot.z': [[0, -12]]}
    anims = {
        'idle': breathe(2.2, braced | {'cannon.rot.y': [[0, -5], [1.1, 5], [2.2, -5]]}),
        'walk': walk(1.0, 16, 0.025, braced | {'torso.rot.z': [[0, -4], [0.5, 4], [1.0, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': braced | {
            'cannon.pos.z': [[0, 0], [0.04, -0.08, 'out'], [0.12, 0], [0.16, -0.08, 'out'], [0.24, 0], [0.28, -0.08, 'out'], [0.5, 0]],
            'torso.rot.x': [[0, 0], [0.06, -5, 'out'], [0.6, 0]],
            'muzzle.scale.all': [[0, 0, 'linear'], [0.02, 1.2, 'linear'], [0.08, 0, 'linear'], [0.14, 1.2, 'linear'], [0.2, 0, 'linear'], [0.26, 1.2, 'linear'], [0.32, 0, 'linear']],
        }},
    }
    return model('廢鐵重火力手', bones, parts, anims)


def commander():
    """戰團旗官: long tattered coat, scrap epaulettes, irregular war banner on the back, short blade, flare pistol."""
    bones = skeleton(1.05, 1.05) + [
        {'id': 'sword', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'foreL', 'at': [0, -0.24, 0.24], 'scale': 0},
        {'id': 'banner', 'parent': 'torso', 'at': [-0.1, 1.0, -0.24]},
    ]
    parts = body(1.05, 1.05, cloth='teamDark', plate='scrap', team_pad='R', skirt=False) + mask_head(1.02) + [
        P('hip', 'cyl', (0.24, 0.52, 0.36), (0, -0.21, -0.02), 'teamDark', seg=8),
        P('hip', 'box', (0.1, 0.16, 0.02), (0.2, -0.44, 0.2), 'teamDark', rot=[0, 0, 20]),
        P('hip', 'box', (0.12, 0.14, 0.02), (-0.18, -0.45, 0.22), 'teamDark', rot=[0, 0, -15]),
        P('armL', 'box', (0.2, 0.06, 0.22), (0.04, 0.05, 0), 'scrap', rot=[0, 0, 15]),
        P('armL', 'box', (0.22, 0.02, 0.02), (0.04, 0.02, 0.12), 'bone', rot=[0, 0, 15]),
        # irregular war banner on a bent pole
        P('torso', 'cyl', (0.02, 1.1, 0.02), (-0.1, 0.55, -0.24), 'scrapDark', seg=6),
        P('banner', 'extrude', (), (0, 0, 0), 'team', points=[[0, 0], [0.44, 0.02], [0.38, -0.16], [0.46, -0.3], [0.3, -0.36], [0.34, -0.5], [0, -0.46]], depth=0.015),
        P('banner', 'extrude', (), (0.1, -0.2, 0.012), 'bone', points=[[0, 0.06], [0.12, 0.06], [0.06, -0.08]], depth=0.01),
        # short blade and fat-barrelled flare pistol
        P('sword', 'cyl', (0.025, 0.12, 0.025), (0, 0, -0.03), 'leather', rot=[90, 0, 0], seg=6),
        P('sword', 'box', (0.12, 0.03, 0.03), (0, 0, 0.04), 'scrap'),
        P('sword', 'extrude', (), (0, 0, 0.05), 'bone', points=[[0, 0.03], [0.4, 0.02], [0.46, -0.02], [0, -0.03]], depth=0.02, rot=[0, -90, 0]),
        P('foreL', 'box', (0.05, 0.1, 0.1), (0, -0.25, 0.04), 'rustDark', round=0.02),
        P('foreL', 'cyl', (0.04, 0.16, 0.04), (0, -0.23, 0.14), 'vent', rot=[90, 0, 0], seg=8),
    ] + muzzle('muzzle', (0, 0, 0.02), 0.12)
    stance = hold(armR_x=-10, foreR_x=-60, armL_x=-15, foreL_x=-20) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -8]]}
    anims = {
        'idle': breathe(2.0, stance | {'banner.rot.y': [[0, -14], [1.0, 14], [2.0, -14]]}),
        'walk': walk(0.82, 22, 0.022, stance | {'banner.rot.y': [[0, -24], [0.41, 20], [0.82, -24]]}),
        'attack': {'length': 0.7, 'loop': False, 'tracks': stance | {
            'armL.rot.x': [[0, -15], [0.12, -120, 'out'], [0.45, -120], [0.7, -15]],
            'foreL.rot.x': [[0, -20], [0.12, -10, 'out'], [0.45, -10], [0.7, -20]],
            'muzzle.scale.all': flash_track(0.14, 1.2),
        }},
    }
    return model('戰團旗官', bones, parts, anims)


def vanguard():
    """鐵壁破陣者: patched thick plate, a huge rectangular shield painted in team colour, short heavy hammer."""
    b = 1.45
    bones = skeleton(b, 1.08) + [
        {'id': 'hammer', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [70, 0, 0]},
        {'id': 'shield', 'parent': 'foreL', 'at': [0.02, -0.12, 0.12]},
    ]
    parts = body(b, 1.08, cloth='scrapDark', plate='rust', team_pad='R', skirt=False) + welder_head(1.2) + [
        P('hip', 'box', (0.56, 0.2, 0.4), (0, -0.05, 0), 'leather', round=0.04),
        P('torso', 'box', (0.72, 0.44, 0.46), (0, 0.38, -0.02), 'rust', round=0.06),
        P('torso', 'box', (0.4, 0.24, 0.06), (-0.08, 0.46, 0.22), 'scrap', rot=[0, 0, 8]),
        P('torso', 'box', (0.3, 0.2, 0.06), (0.14, 0.28, 0.22), 'rustDark', rot=[0, 0, -6]),
        # short heavy hammer
        P('hammer', 'cyl', (0.035, 0.46, 0.035), (0, 0, 0.12), 'leather', rot=[90, 0, 0], seg=6),
        P('hammer', 'box', (0.28, 0.22, 0.24), (0, 0, 0.38), 'scrapDark', round=0.03),
        P('hammer', 'box', (0.3, 0.06, 0.26), (0, 0.06, 0.38), 'rust'),
        # huge rectangular shield: team paint over riveted plates
        P('shield', 'box', (0.07, 1.0, 0.66), (0.06, 0.02, 0.1), 'team', round=0.02, rot=[0, -12, 0]),
        P('shield', 'box', (0.08, 0.06, 0.68), (0.06, 0.3, 0.1), 'scrap', rot=[0, -12, 0]),
        P('shield', 'box', (0.08, 0.06, 0.68), (0.06, -0.26, 0.1), 'scrap', rot=[0, -12, 0]),
        P('shield', 'box', (0.085, 0.3, 0.05), (0.06, 0.02, 0.17), 'bone', rot=[28, -12, 0]),
        P('shield', 'box', (0.085, 0.3, 0.05), (0.06, 0.02, 0.03), 'bone', rot=[-28, -12, 0]),
    ]
    stance = hold(armR_x=-20, foreR_x=-40, armL_x=-35, foreL_x=-55) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -10]]}
    anims = {
        'idle': breathe(2.2, stance),
        'walk': walk(0.95, 18, 0.03, stance | {'torso.rot.z': [[0, -4], [0.47, 4], [0.95, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': stance | {
            'armR.rot.x': [[0, -20], [0.4, -165, 'out'], [0.5, -165], [0.62, 10, 'in'], [1.0, -20]],
            'foreR.rot.x': [[0, -40], [0.4, -10], [0.62, -5, 'in'], [1.0, -40]],
            'torso.rot.x': [[0, 0], [0.4, -10, 'out'], [0.62, 20, 'in'], [1.0, 0]],
            'hip.pos.y': [[0, 0], [0.4, 0.03], [0.62, -0.07, 'in'], [1.0, 0]],
        }},
    }
    return model('鐵壁破陣者', bones, parts, anims)


def container(at, size, color, rot=0, rib='scrapDark'):
    x, y, z = at
    w, h, d = size
    out = [P(None, 'box', size, at, color, round=0.02, rot=[0, rot, 0])]
    for i in range(1, 4):
        out.append(P(None, 'box', (0.03, h * 1.01, d * 1.02), (x - w / 2 + w * i / 4 if rot == 0 else x, y, z if rot == 0 else z - w / 2 + w * i / 4), rib, rot=[0, rot, 0]))
    return out


def hq():
    """拾荒軍團堡壘: stepped fortress of shipping containers and concrete blocks, tall comm mast and searchlight."""
    bones = [{'id': 'light', 'at': [0.2, 2.35, 0.2]}, {'id': 'beacon', 'at': [-0.35, 3.25, -0.2]}]
    parts = [
        P(None, 'box', (2.92, 0.16, 2.92), (0, 0.08, 0), 'concreteDark', round=0.04),
        *container((-0.7, 0.5, 0.2), (1.2, 0.68, 0.6), 'rust'),
        *container((0.7, 0.5, 0.2), (1.2, 0.68, 0.6), 'team'),
        *container((0, 0.5, -0.75), (2.4, 0.68, 0.7), 'rustDark'),
        P(None, 'box', (0.62, 0.62, 0.6), (0, 0.47, 0.95), 'concrete', round=0.03),
        P(None, 'box', (0.4, 0.44, 0.04), (0, 0.4, 1.26), 'coal', round=0.02),
        P(None, 'box', (0.5, 0.06, 0.05), (0, 0.66, 1.26), 'team'),
        *container((0.1, 1.18, -0.35), (1.5, 0.66, 0.6), 'scrap', rot=90),
        P(None, 'box', (0.9, 0.5, 0.9), (0.1, 1.76, -0.2), 'concrete', round=0.04),
        P(None, 'box', (0.94, 0.06, 0.94), (0.1, 2.03, -0.2), 'team'),
        # comm mast: lattice of two thin poles and cross bars
        P(None, 'cyl', (0.025, 1.3, 0.03), (-0.35, 2.6, -0.2), 'scrapDark', seg=4),
        P(None, 'cyl', (0.02, 1.0, 0.025), (-0.22, 2.48, -0.2), 'scrapDark', seg=4),
        *[P(None, 'box', (0.16, 0.02, 0.02), (-0.28, 2.1 + 0.25 * i, -0.2), 'scrap') for i in range(4)],
        P(None, 'extrude', (), (-0.2, 3.05, -0.2), 'team', points=[[0, 0], [0.34, -0.04], [0.3, -0.14], [0.36, -0.22], [0, -0.2]], depth=0.01),
        # searchlight on a post
        P(None, 'cyl', (0.03, 0.32, 0.03), (0.2, 2.2, 0.2), 'scrapDark', seg=4),
        P('light', 'cyl', (0.12, 0.16, 0.14), (0, 0, 0.1), 'scrapDark', rot=[90, 0, 0], seg=8),
        P('light', 'cyl', (0.11, 0.02, 0.11), (0, 0, 0.19), 'lens', rot=[90, 0, 0], seg=8, glow=True),
        P('beacon', 'sphere', (0.08, 0.08, 0.08), (0, 0, 0), 'vent', glow=True, seg=6),
        # sandbags along the front
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.22, 1.25), 'dust', rot=[0, 0, 90]) for x in (-1.2, -0.95, 0.95, 1.2)],
    ]
    anims = {'idle': {'length': 4.0, 'tracks': {'light.rot.y': [[0, -60], [2.0, 50], [4.0, -60]], 'beacon.scale.all': [[0, 1], [0.3, 1.7], [0.6, 1], [4.0, 1]]}}}
    return model('拾荒軍團堡壘', bones, parts, anims)


def barracks():
    """拼裝兵站: half-round tin shed, sandbags and a weapon rack, a wide open entrance."""
    arch = [[math.cos(math.pi * i / 10) * 0.85, math.sin(math.pi * i / 10) * 0.85] for i in range(11)]
    bones = [{'id': 'flag', 'at': [-1.25, 1.3, 0.72]}]
    parts = [
        P(None, 'box', (2.92, 0.12, 1.92), (0, 0.06, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.12, -0.2), 'scrap', points=arch, depth=2.4, rot=[0, 90, 0]),
        *[P(None, 'extrude', (), (x, 0.13, -0.2), c, points=[[px * 1.02, py * 1.02] for px, py in arch], depth=0.4, rot=[0, 90, 0])
          for x, c in ((-0.8, 'rust'), (0.0, 'team'), (0.8, 'rustDark'))],
        P(None, 'extrude', (), (0, 0.12, 0.62), 'scrapDark', points=arch, depth=0.05),
        P(None, 'box', (0.9, 0.62, 0.08), (0, 0.43, 0.64), 'coal', round=0.02),
        P(None, 'box', (1.0, 0.07, 0.1), (0, 0.76, 0.64), 'team'),
        # weapon rack
        P(None, 'box', (0.5, 0.05, 0.05), (0.95, 0.56, 0.82), 'leather'),
        P(None, 'box', (0.05, 0.48, 0.05), (0.72, 0.36, 0.82), 'leather', mirror=False),
        P(None, 'box', (0.05, 0.48, 0.05), (1.18, 0.36, 0.82), 'leather'),
        *[P(None, 'box', (0.03, 0.42, 0.03), (0.8 + 0.1 * i, 0.38, 0.86), 'scrapDark', rot=[8, 0, 0]) for i in range(4)],
        # sandbags and the flag
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.19, 0.86), 'dust', rot=[0, 0, 90]) for x in (-0.95, -0.7)],
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.31, 0.86), 'dust', rot=[0, 0, 90]) for x in (-0.82,)],
        P(None, 'cyl', (0.02, 1.2, 0.02), (-1.25, 0.72, 0.72), 'scrapDark', seg=4),
        P('flag', 'extrude', (), (0, 0, 0), 'team', points=[[0, 0], [0.32, -0.02], [0.26, -0.12], [0.33, -0.22], [0, -0.22]], depth=0.01),
    ]
    anims = {'idle': {'length': 2.4, 'tracks': {'flag.rot.y': [[0, -14], [1.2, 14], [2.4, -14]]}}}
    return model('拼裝兵站', bones, parts, anims)


def collector():
    """廢脈抽取架: a drill rod into a crack in the ground, oil drums, pipes and salvaged tanks."""
    bones = [{'id': 'drill', 'at': [0, 1.0, 0.1]}]
    parts = [
        P(None, 'box', (1.92, 0.12, 1.92), (0, 0.06, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.13, 0.1), 'ore', points=[[-0.5, 0.05], [-0.1, 0.12], [0.2, 0.0], [0.55, 0.1], [0.5, -0.05], [0.15, -0.12], [-0.2, -0.02], [-0.5, -0.08]], depth=0.02, rot=[90, 0, 0], glow=True),
        # tripod frame of scrap girders, team cap
        *[P(None, 'box', (0.07, 1.6, 0.07), (0.42 * math.cos(a), 0.82, 0.1 + 0.42 * math.sin(a)), 'rust', rot=[-12 * math.sin(a), 0, 12 * math.cos(a)])
          for a in (0.3, 2.4, 4.4)],
        P(None, 'cyl', (0.24, 0.12, 0.26), (0, 1.6, 0.1), 'team', seg=6),
        P('drill', 'cyl', (0.06, 1.0, 0.06), (0, 0.1, 0), 'scrap', seg=6),
        P('drill', 'cone', (0.13, 0.3), (0, -0.52, 0), 'scrapDark', rot=[180, 0, 0], seg=6),
        P('drill', 'box', (0.22, 0.16, 0.22), (0, 0.4, 0), 'rustDark', round=0.02),
        # oil drums (team bands), a salvaged tank, pipes
        P(None, 'cyl', (0.15, 0.4, 0.15), (-0.66, 0.32, 0.62), 'rust', seg=10),
        P(None, 'cyl', (0.155, 0.05, 0.155), (-0.66, 0.38, 0.62), 'team', seg=10),
        P(None, 'cyl', (0.15, 0.4, 0.15), (-0.66, 0.32, 0.28), 'oil', seg=10),
        P(None, 'cyl', (0.15, 0.4, 0.15), (0.7, 0.32, 0.66), 'rustDark', seg=10, rot=[0, 0, 80]),
        P(None, 'capsule', (0.22, 0.6), (0.55, 0.36, -0.6), 'scrap', rot=[0, 0, 90]),
        P(None, 'cyl', (0.23, 0.08, 0.23), (0.55, 0.36, -0.6), 'team', rot=[0, 0, 90], seg=10),
        P(None, 'torus', (0.3, 0.035), (0.25, 0.18, -0.3), 'coal', rot=[0, 40, 0], arc=180, seg=10),
    ]
    anims = {'idle': {'length': 1.8, 'tracks': {'drill.pos.y': [[0, 0], [0.9, -0.2], [1.8, 0]], 'drill.rot.y': [[0, 0], [1.8, 360, 'linear']]}}}
    return model('廢脈抽取架', bones, parts, anims)


def tower():
    """回收砲台: thick concrete bunker with a rotating scrap gun mount, protruding barrel, ammo boxes."""
    bones = [{'id': 'turret', 'at': [0, 1.15, 0]}, {'id': 'barrel', 'parent': 'turret', 'at': [0, 0.1, 0.18]},
             {'id': 'muzzle', 'parent': 'barrel', 'at': [0, 0, 0.82], 'scale': 0}]
    parts = [
        P(None, 'box', (1.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.14, 0), 'concrete', points=[[-0.82, 0], [0.82, 0], [0.66, 0.9], [-0.66, 0.9]], depth=1.5),
        *[P(None, 'capsule', (0.08, 0.16), (x, 0.24, 0.84), 'dust', rot=[0, 0, 90]) for x in (-0.55, -0.27, 0.27, 0.55)],
        P(None, 'box', (1.36, 0.1, 1.36), (0, 1.07, 0), 'team', round=0.02),
        P(None, 'box', (0.6, 0.06, 0.04), (0, 0.66, 0.76), 'coal'),
        P('turret', 'cyl', (0.42, 0.2, 0.46), (0, 0, 0), 'scrapDark', seg=6),
        P('turret', 'box', (0.5, 0.26, 0.5), (0, 0.18, -0.02), 'rust', round=0.04, rot=[0, 6, 0]),
        P('turret', 'box', (0.14, 0.2, 0.3), (0.34, 0.12, -0.1), 'rustDark', round=0.02),
        P('turret', 'box', (0.15, 0.05, 0.31), (0.34, 0.2, -0.1), 'team'),
        P('turret', 'box', (0.1, 0.06, 0.06), (-0.14, 0.32, 0.2), 'lens', glow=True),
        P('barrel', 'cyl', (0.06, 0.76, 0.075), (0, 0, 0.42), 'scrap', rot=[90, 0, 0], seg=6),
        P('barrel', 'cyl', (0.085, 0.1, 0.085), (0, 0, 0.78), 'coal', rot=[90, 0, 0], seg=6),
        P('barrel', 'cyl', (0.09, 0.05, 0.09), (0, 0, 0.3), 'bone', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.04), 0.17)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.55, 'loop': False, 'tracks': {'barrel.pos.z': [[0, 0], [0.04, -0.16, 'out'], [0.45, 0]], 'muzzle.scale.all': flash_track(0.0, 1.3)}},
    }
    return model('回收砲台', bones, parts, anims)


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'waste-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
```

### gen_bugs.py

```python
"""設定稿「異世界 C｜外星蟲族」→ 九個模型（.cache/spec.md 的對應段落）。

A different body plan from every other set: no humanoid skeleton. Chitin, bone spines,
sacs and membranes; team colour on the big carapace plates; acid glow only where they shoot.

    python3 prototypes/character-lab/gen_bugs.py   # writes chars/bugs-*.json
"""
import json, math, os, copy
from gen_grim import P, clean, flash_track, OUT

PALETTE = {
    'chitin': '#2a2530', 'chitinLight': '#4a4152', 'bone': '#d8cfbd', 'boneDark': '#a89f8c',
    'flesh': '#5a3a4a', 'fleshDark': '#3d2734', 'acid': '#8affe0', 'ore': '#c7b8ff', 'ground': '#5b5249',
}


def death_curl(bones, length=0.9):
    """Dying bug: legs curl up under it, the body drops to the ground and rolls a little onto its side."""
    body = next(b for b in bones if b['id'] == 'body')
    h = body['at'][1]
    t = {'body.pos.y': [[0, 0], [0.15 * length, 0.05, 'out'], [0.7 * length, -(h - 0.14), 'in'], [length, -(h - 0.16)]],
         'body.rot.z': [[0, 0], [0.7 * length, 16, 'in'], [length, 14]]}
    for b in bones:
        if b['id'][:1] in 'lr' and b['id'][1:].isdigit():
            s = 1 if b['id'][0] == 'l' else -1
            t[f"{b['id']}.rot.z"] = [[0, 0], [0.25 * length, s * -15], [0.7 * length, s * 62, 'in'], [length, s * 58]]
    return {'length': length, 'loop': False, 'tracks': t}


def model(name, bones, parts, anims):
    if any(b['id'] == 'body' for b in bones) and 'death' not in anims and 'walk' in anims:
        anims = anims | {'death': death_curl(bones)}
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': anims}


def leg_parts(bone, mirror, hip_h, reach=0.3, rise=0.16, thick=0.035, color='chitin', tip='boneDark'):
    """A two-segment insect leg on `bone` (on the +x side): femur up and out, tibia down to the ground."""
    kx, ky = reach * 0.85, rise
    fl = math.hypot(kx, ky)
    fa = math.degrees(math.atan2(kx, ky))           # tilt of the femur from +y toward +x
    tx, ty = reach * 0.45, -hip_h - ky              # tibia from the knee to the foot
    tl = math.hypot(tx, ty)
    ta = math.degrees(math.atan2(tx, -ty))
    return [
        P(bone, 'capsule', (thick * 1.3, fl), (kx / 2, ky / 2, 0), color, rot=[0, 0, -fa], mirror=mirror),
        P(bone, 'capsule', (thick, tl), (kx + tx / 2, ky + ty / 2, 0), color, rot=[0, 0, ta], mirror=mirror),
        P(bone, 'cone', (thick * 1.1, 0.08), (kx + tx, ky + ty + 0.04, 0), tip, rot=[180, 0, 0], mirror=mirror, seg=6),
    ]


def legs(n, spread_z, side_x, hip_h, parent='body', **kw):
    """n legs per side, front to back; bones l1.., mirrored to r1.."""
    bones, parts = [], []
    for i in range(n):
        z = spread_z * (1 - 2 * i / max(1, n - 1)) if n > 1 else 0
        bones += [{'id': f'l{i + 1}', 'parent': parent, 'at': [side_x, 0, z], 'rot': [0, (1 - 2 * i / max(1, n - 1)) * -25, 0]},
                  {'id': f'r{i + 1}', 'parent': parent, 'at': [-side_x, 0, z], 'rot': [0, (1 - 2 * i / max(1, n - 1)) * 25, 0]}]
        parts += leg_parts(f'l{i + 1}', f'r{i + 1}', hip_h, **kw)
    return bones, parts


def gait(n, length, swing=18, lift=0.05, bob=0.02):
    """Alternating tripod-style gait: legs in the two groups move half a cycle apart."""
    t = {'body.pos.y': [[0, 0], [length / 4, bob], [length / 2, 0], [length * 3 / 4, bob], [length, 0]]}
    for i in range(n):
        for side, s in (('l', 1), ('r', -1)):
            g = (i + (0 if side == 'l' else 1)) % 2
            a, b = (swing, -swing) if g == 0 else (-swing, swing)
            t[f'{side}{i + 1}.rot.y'] = [[0, s * a], [length / 2, s * b], [length, s * a]]
            up = [[0, 0], [length / 4, lift], [length / 2, 0], [length, 0]] if g == 0 else [[0, 0], [length / 2, 0], [length * 3 / 4, lift], [length, 0]]
            t[f'{side}{i + 1}.pos.y'] = up
    return {'length': length, 'tracks': t}


def flash(bone, at, size, color='acid'):
    return [P(bone, 'sphere', (size, size, size * 1.4), at, color, glow=True, seg=8)]


# ---------- units ----------
def rifleman():
    """酸液噴射蟲: thin legs, acid sac on the back, two forward spray nozzles under a small head."""
    bones = [{'id': 'body', 'at': [0, 0.5, 0], 'rot': [-18, 0, 0]},
             {'id': 'abd', 'parent': 'body', 'at': [0, -0.04, -0.28]},
             {'id': 'sac', 'parent': 'body', 'at': [0, 0.2, -0.1]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.2, 0.22]},
             {'id': 'muzzle', 'parent': 'head', 'at': [0, -0.1, 0.36], 'scale': 0}]
    lb, lp = legs(2, 0.14, 0.12, 0.5, reach=0.5, rise=0.14, thick=0.025)
    bones += lb
    parts = lp + [
        P('abd', 'sphere', (0.4, 0.34, 0.56), (0, 0, -0.08), 'team', rot=[10, 0, 0]),
        P('abd', 'sphere', (0.36, 0.2, 0.5), (0, -0.07, -0.08), 'fleshDark', rot=[10, 0, 0]),
        P('abd', 'box', (0.42, 0.03, 0.06), (0, 0.1, -0.2), 'chitin'),
        P('abd', 'box', (0.4, 0.03, 0.06), (0, 0.07, 0.04), 'chitin'),
        P('body', 'sphere', (0.3, 0.34, 0.34), (0, 0.05, 0), 'chitinLight'),
        P('body', 'sphere', (0.28, 0.2, 0.3), (0, 0.14, 0.02), 'teamDark', cut=0.5),
        P('sac', 'sphere', (0.2, 0.24, 0.24), (0, 0.04, 0), 'acid', glow=True, seg=10),
        P('sac', 'torus', (0.1, 0.025), (0, 0.0, 0), 'bone', rot=[90, 0, 0], seg=10),
        P('head', 'sphere', (0.2, 0.17, 0.22), (0, 0, 0.04), 'chitin'),
        P('head', 'sphere', (0.05, 0.05, 0.05), (0.07, 0.04, 0.12), 'acid', glow=True, mirror=True, seg=6),
        P('head', 'cone', (0.045, 0.26), (0.06, -0.08, 0.22), 'bone', rot=[90, 0, 0], mirror=True, seg=6),
        P('head', 'cone', (0.06, 0.08), (0.06, -0.08, 0.1), 'boneDark', rot=[90, 0, 0], mirror=True, seg=6),
    ] + flash('muzzle', (0, 0, 0), 0.16)
    anims = {
        'idle': {'length': 1.6, 'tracks': {'body.pos.y': [[0, 0], [0.8, -0.015], [1.6, 0]], 'sac.scale.all': [[0, 1], [0.8, 1.12], [1.6, 1]], 'head.rot.y': [[0, -8], [0.8, 8], [1.6, -8]]}},
        'walk': gait(2, 0.6, 22, 0.06, 0.02) | {},
        'attack': {'length': 0.6, 'loop': False, 'tracks': {
            'body.rot.x': [[0, 0], [0.06, -10, 'out'], [0.35, 0]],
            'sac.scale.all': [[0, 1], [0.05, 0.8, 'out'], [0.4, 1]],
            'muzzle.scale.all': flash_track(0.03, 1.1),
        }},
    }
    return model('酸液噴射蟲', bones, parts, anims)


def scythe(bone, mirror):
    # a hooked blade in the bone's y/z plane: out along +y, curling forward (+z) at the tip
    blade = [[0.0, 0.0], [0.08, 0.06], [0.2, 0.12], [0.36, 0.16], [0.5, 0.12], [0.58, 0.02], [0.46, 0.06], [0.3, 0.04], [0.14, -0.02], [0.02, -0.06]]
    return [
        P(bone, 'capsule', (0.045, 0.24), (0, 0.14, 0), 'chitinLight', mirror=mirror),
        P(bone, 'extrude', (), (0, 0.26, 0), 'bone', points=[[z, y] for y, z in blade], depth=0.05, rot=[0, -90, 0], mirror=mirror),
    ]


def assault():
    """鐮刃突襲蟲: low six legs, two scythe forelimbs, a springy segmented abdomen."""
    bones = [{'id': 'body', 'at': [0, 0.34, 0]},
             {'id': 'abd', 'parent': 'body', 'at': [0, 0.02, -0.26]},
             {'id': 'abd2', 'parent': 'abd', 'at': [0, 0.02, -0.24]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.08, 0.24]},
             {'id': 'sL', 'parent': 'body', 'at': [0.14, 0.06, 0.2], 'rot': [-60, 0, -18]},
             {'id': 'sR', 'parent': 'body', 'at': [-0.14, 0.06, 0.2], 'rot': [-60, 0, 18]}]
    lb, lp = legs(3, 0.18, 0.14, 0.34, reach=0.5, rise=0.12, thick=0.024)
    bones += lb
    parts = lp + scythe('sL', 'sR') + [
        P('body', 'sphere', (0.36, 0.26, 0.44), (0, 0.02, 0), 'chitinLight'),
        P('body', 'sphere', (0.34, 0.16, 0.42), (0, 0.08, 0), 'team', cut=0.5),
        P('abd', 'sphere', (0.4, 0.26, 0.32), (0, 0, 0), 'team'),
        P('abd', 'box', (0.42, 0.03, 0.05), (0, 0.1, 0.08), 'chitin'),
        P('abd2', 'sphere', (0.3, 0.2, 0.3), (0, 0, -0.04), 'teamDark'),
        P('abd2', 'cone', (0.06, 0.16), (0, 0.0, -0.24), 'bone', rot=[-80, 0, 0], seg=6),
        P('head', 'sphere', (0.24, 0.18, 0.24), (0, 0, 0.06), 'chitin'),
        P('head', 'sphere', (0.06, 0.05, 0.06), (0.08, 0.04, 0.15), 'acid', glow=True, mirror=True, seg=6),
        P('head', 'cone', (0.03, 0.12), (0.05, -0.06, 0.2), 'bone', rot=[70, 0, 0], mirror=True, seg=6),
    ]
    raise_ = {'sL.rot.x': [[0, 0]], 'sR.rot.x': [[0, 0]]}
    anims = {
        'idle': {'length': 1.2, 'tracks': raise_ | {'body.pos.y': [[0, 0], [0.6, -0.02], [1.2, 0]], 'abd2.rot.x': [[0, 0], [0.6, 10], [1.2, 0]]}},
        'walk': gait(3, 0.45, 24, 0.06, 0.03) | {} ,
        'attack': {'length': 0.6, 'loop': False, 'tracks': {
            'sL.rot.x': [[0, 0], [0.22, -50, 'out'], [0.32, 60, 'in'], [0.6, 0]],
            'sR.rot.x': [[0, 0], [0.26, -50, 'out'], [0.36, 60, 'in'], [0.6, 0]],
            'body.pos.z': [[0, 0], [0.22, -0.06], [0.32, 0.12, 'in'], [0.6, 0]],
            'body.rot.x': [[0, 0], [0.22, -8], [0.32, 10, 'in'], [0.6, 0]],
        }},
    }
    anims['walk']['tracks'] |= raise_
    return model('鐮刃突襲蟲', bones, parts, anims)


def heavy():
    """甲殼重砲蟲: a huge carapace, a bio-cannon sac on the shoulder, spore sacs on the back."""
    bones = [{'id': 'body', 'at': [0, 0.6, 0]},
             {'id': 'gun', 'parent': 'body', 'at': [-0.12, 0.32, 0.18]},
             {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.02, 0.62], 'scale': 0},
             {'id': 'head', 'parent': 'body', 'at': [0, -0.06, 0.46]}]
    lb, lp = legs(2, 0.28, 0.3, 0.6, reach=0.4, rise=0.08, thick=0.055)
    bones += lb
    parts = lp + [
        P('body', 'sphere', (1.0, 0.7, 1.12), (0, 0.02, -0.06), 'team', cut=0.62),
        P('body', 'sphere', (0.92, 0.4, 1.02), (0, -0.08, -0.06), 'fleshDark'),
        *[P('body', 'box', (0.9 - abs(z) * 0.4, 0.04, 0.08), (0, 0.27 - abs(z) * 0.3, z), 'chitin', rot=[z * 60, 0, 0]) for z in (-0.3, -0.05, 0.2)],
        P('body', 'sphere', (0.18, 0.2, 0.18), (0.24, 0.32, -0.3), 'flesh'),
        P('body', 'sphere', (0.16, 0.18, 0.16), (0.08, 0.34, -0.42), 'flesh'),
        P('body', 'sphere', (0.12, 0.12, 0.12), (0.3, 0.28, -0.46), 'acid', glow=True, seg=8),
        P('head', 'sphere', (0.34, 0.24, 0.3), (0, 0, 0), 'chitinLight'),
        P('head', 'cone', (0.05, 0.22), (0.1, -0.08, 0.14), 'bone', rot=[80, 0, 0], mirror=True, seg=6),
        P('head', 'sphere', (0.06, 0.05, 0.06), (0.1, 0.05, 0.13), 'acid', glow=True, mirror=True, seg=6),
        # bio-cannon: a fat ribbed tube with a fleshy lip and a glowing throat
        P('gun', 'cyl', (0.15, 0.6, 0.18), (0, 0.02, 0.28), 'chitinLight', rot=[90, 0, 0], seg=10),
        *[P('gun', 'torus', (0.165, 0.025), (0, 0.02, 0.12 + 0.14 * i), 'bone', seg=12) for i in range(3)],
        P('gun', 'torus', (0.13, 0.05), (0, 0.02, 0.58), 'flesh', seg=12),
        P('gun', 'cyl', (0.1, 0.02, 0.1), (0, 0.02, 0.56), 'acid', rot=[90, 0, 0], seg=10, glow=True),
        P('gun', 'sphere', (0.3, 0.3, 0.3), (0, 0, -0.06), 'teamDark'),
    ] + flash('muzzle', (0, 0, 0), 0.26)
    anims = {
        'idle': {'length': 2.4, 'tracks': {'body.pos.y': [[0, 0], [1.2, -0.02], [2.4, 0]], 'gun.rot.y': [[0, -6], [1.2, 6], [2.4, -6]]}},
        'walk': gait(2, 1.0, 14, 0.05, 0.015),
        'attack': {'length': 1.1, 'loop': False, 'tracks': {
            'gun.pos.z': [[0, 0], [0.05, -0.16, 'out'], [0.6, 0]],
            'gun.rot.x': [[0, 0], [0.05, -10, 'out'], [0.6, 0]],
            'body.pos.y': [[0, 0], [0.06, -0.05, 'out'], [0.5, 0]],
            'muzzle.scale.all': flash_track(0.02, 1.3),
        }},
    }
    return model('甲殼重砲蟲', bones, parts, anims)


def commander():
    """母巢意識體: a tall node creature with a crown of sensors and two tentacle spines carrying a glowing membrane."""
    bones = [{'id': 'body', 'at': [0, 0.5, 0]},
             {'id': 'neck', 'parent': 'body', 'at': [0, 0.14, 0.1], 'rot': [-14, 0, 0]},
             {'id': 'head', 'parent': 'neck', 'at': [0, 0.6, 0.04]},
             {'id': 'muzzle', 'parent': 'head', 'at': [0, 0.02, 0.3], 'scale': 0},
             {'id': 'sail', 'parent': 'neck', 'at': [0, 0.3, -0.2], 'rot': [20, 0, 0]}]
    lb, lp = legs(2, 0.16, 0.16, 0.5, reach=0.42, rise=0.12, thick=0.03)
    bones += lb
    parts = lp + [
        P('body', 'sphere', (0.46, 0.32, 0.5), (0, 0.02, -0.06), 'chitinLight'),
        P('body', 'sphere', (0.44, 0.2, 0.48), (0, 0.1, -0.06), 'teamDark', cut=0.5),
        P('neck', 'capsule', (0.12, 0.44), (0, 0.3, 0), 'chitin'),
        *[P('neck', 'torus', (0.13, 0.025), (0, 0.15 + 0.12 * i, 0), 'bone', rot=[90, 0, 0], seg=10) for i in range(3)],
        P('head', 'sphere', (0.3, 0.24, 0.3), (0, 0, 0.04), 'chitinLight'),
        P('head', 'sphere', (0.12, 0.1, 0.06), (0, 0.0, 0.18), 'acid', glow=True, seg=8),
        # crown of sensor spines
        *[P('head', 'cone', (0.035, 0.3), (0.12 * math.sin(a), 0.18, -0.02 + 0.08 * math.cos(a)), 'bone', rot=[-20 * math.cos(a), 0, -25 * math.sin(a)], seg=6)
          for a in (-1.2, -0.6, 0, 0.6, 1.2)],
        # command tentacles: two spines carrying the team membrane (the banner)
        P('sail', 'capsule', (0.03, 0.7), (0.24, 0.32, 0), 'chitin', rot=[0, 0, -18], mirror=True),
        P('sail', 'cone', (0.04, 0.14), (0.36, 0.72, 0), 'bone', rot=[0, 0, -18], mirror=True, seg=6),
        P('sail', 'extrude', (), (0, 0, -0.01), 'team', points=[[-0.12, 0.05], [0.12, 0.05], [0.34, 0.62], [0.16, 0.5], [0, 0.66], [-0.16, 0.5], [-0.34, 0.62]], depth=0.02),
        P('sail', 'box', (0.02, 0.5, 0.025), (0, 0.34, -0.01), 'acid', glow=True),
    ] + flash('muzzle', (0, 0, 0), 0.2)
    anims = {
        'idle': {'length': 2.2, 'tracks': {'sail.rot.x': [[0, 0], [1.1, 10], [2.2, 0]], 'sail.rot.y': [[0, -6], [1.1, 6], [2.2, -6]], 'neck.rot.x': [[0, 0], [1.1, 4], [2.2, 0]]}},
        'walk': gait(2, 0.8, 20, 0.05, 0.02),
        'attack': {'length': 0.8, 'loop': False, 'tracks': {
            'neck.rot.x': [[0, 0], [0.2, -12, 'out'], [0.32, 18, 'in'], [0.8, 0]],
            'sail.rot.x': [[0, 0], [0.2, 20], [0.32, -10, 'in'], [0.8, 0]],
            'muzzle.scale.all': flash_track(0.3, 1.3),
        }},
    }
    anims['walk']['tracks'] |= {'sail.rot.x': [[0, 6], [0.4, 14], [0.8, 6]]}
    return model('母巢意識體', bones, parts, anims)


def vanguard():
    """巨顎守衛: the widest four-legged carapace guard, a huge bone frill-shield in front, giant mandibles."""
    bones = [{'id': 'body', 'at': [0, 0.55, 0]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.06, 0.46]},
             {'id': 'jawL', 'parent': 'head', 'at': [0.16, -0.12, 0.2]},
             {'id': 'jawR', 'parent': 'head', 'at': [-0.16, -0.12, 0.2]}]
    lb, lp = legs(2, 0.3, 0.36, 0.55, reach=0.4, rise=0.06, thick=0.075)
    bones += lb
    jaw = [[0, 0], [0.05, 0.16], [0.02, 0.34], [-0.08, 0.46], [-0.06, 0.32], [-0.06, 0.12], [-0.03, 0]]
    parts = lp + [
        P('body', 'sphere', (1.1, 0.7, 1.0), (0, 0.04, -0.12), 'chitinLight', cut=0.62),
        P('body', 'sphere', (1.0, 0.4, 0.92), (0, -0.06, -0.12), 'fleshDark'),
        P('body', 'sphere', (0.9, 0.5, 0.8), (0, 0.12, -0.18), 'teamDark', cut=0.5),
        # the frill-shield: a tall curved bone plate painted in team colour
        P('head', 'extrude', (), (0, 0.32, -0.04), 'team', points=[[0.55 * math.cos(math.pi * i / 12), 0.55 * math.sin(math.pi * i / 12)] for i in range(13)] + [[-0.3, -0.18], [0.3, -0.18]], depth=0.07, rot=[-12, 0, 0]),
        P('head', 'torus', (0.55, 0.045), (0, 0.32, -0.04), 'bone', rot=[-12, 0, 0], arc=180, seg=14),
        *[P('head', 'cone', (0.05, 0.2), (0.5 * math.cos(a), 0.32 + 0.5 * math.sin(a), -0.04), 'bone', rot=[0, 0, math.degrees(a) - 90], seg=6)
          for a in (0.35, 0.95, 1.57, 2.19, 2.79)],
        P('head', 'sphere', (0.44, 0.3, 0.36), (0, 0, 0.08), 'chitin'),
        P('head', 'sphere', (0.06, 0.05, 0.05), (0.12, 0.06, 0.24), 'acid', glow=True, mirror=True, seg=6),
        P('jawL', 'extrude', (), (0, 0, 0), 'bone', points=[[x, y] for x, y in jaw], depth=0.06, rot=[90, 0, 0]),
        P('jawR', 'extrude', (), (0, 0, 0), 'bone', points=[[-x, y] for x, y in jaw], depth=0.06, rot=[90, 0, 0]),
    ]
    anims = {
        'idle': {'length': 2.4, 'tracks': {'body.pos.y': [[0, 0], [1.2, -0.02], [2.4, 0]], 'jawL.rot.y': [[0, 0], [1.2, -8], [2.4, 0]], 'jawR.rot.y': [[0, 0], [1.2, 8], [2.4, 0]]}},
        'walk': gait(2, 1.0, 12, 0.05, 0.02),
        'attack': {'length': 0.9, 'loop': False, 'tracks': {
            'body.pos.z': [[0, 0], [0.3, -0.08, 'out'], [0.42, 0.22, 'in'], [0.9, 0]],
            'head.rot.x': [[0, 0], [0.3, -14, 'out'], [0.42, 14, 'in'], [0.9, 0]],
            'jawL.rot.y': [[0, 0], [0.3, -30, 'out'], [0.44, 22, 'in'], [0.9, 0]],
            'jawR.rot.y': [[0, 0], [0.3, 30, 'out'], [0.44, -22, 'in'], [0.9, 0]],
        }},
    }
    return model('巨顎守衛', bones, parts, anims)


# ---------- buildings ----------
def ribs(cx, cz, r, h, n, color='bone', phase=0.0):
    out = []
    for i in range(n):
        a = phase + 2 * math.pi * i / n
        out.append(P(None, 'torus', (r, 0.05), (cx, 0.1, cz), color, rot=[90, 0, math.degrees(a)], arc=180, seg=12, scale=[1, h / r, 1]))
    return out


def hq():
    """主母巢: a layered bone hive, a big hatching chamber in the middle and a tall nerve spine."""
    bones = [{'id': 'heart', 'at': [0, 1.45, 0.1]}, {'id': 'tip', 'at': [0, 3.15, -0.3]}]
    parts = [
        P(None, 'sphere', (2.9, 0.9, 2.9), (0, 0.0, 0), 'ground', cut=0.5),
        P(None, 'sphere', (2.5, 1.4, 2.5), (0, 0.06, 0), 'chitinLight', cut=0.5),
        P(None, 'sphere', (1.7, 1.6, 1.7), (0, 0.6, -0.05), 'chitin', cut=0.55),
        *[P(None, 'cone', (0.09, 0.9), (1.1 * math.cos(a), 0.6, 1.1 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.45, 0, -math.degrees(math.cos(a)) * 0.45], seg=6)
          for a in [i * math.pi / 4 + 0.3 for i in range(8)]],
        P('heart', 'sphere', (0.9, 0.8, 0.9), (0, 0, 0), 'team', seg=14),
        *[P('heart', 'box', (0.05, 0.6, 0.9), (0, 0, 0), 'teamDark', rot=[0, a, 0]) for a in (0, 60, 120)],
        P('heart', 'sphere', (0.4, 0.4, 0.4), (0, 0.04, 0.34), 'acid', glow=True, seg=10),
        # nerve spine
        P(None, 'cone', (0.22, 2.0), (0, 2.2, -0.3), 'bone', seg=8),
        *[P(None, 'cone', (0.07, 0.5), (0.18 * s, 1.9 + 0.3 * i, -0.3), 'boneDark', rot=[0, 0, -s * 40], seg=6) for i in range(3) for s in (-1, 1)],
        P('tip', 'sphere', (0.12, 0.12, 0.12), (0, 0, 0), 'acid', glow=True, seg=8),
        # entrance on the +z side
        P(None, 'sphere', (0.7, 0.7, 0.3), (0, 0.1, 1.15), 'fleshDark', cut=0.5),
        P(None, 'sphere', (0.5, 0.5, 0.2), (0, 0.1, 1.22), 'chitin', cut=0.5),
        P(None, 'torus', (0.36, 0.05), (0, 0.1, 1.2), 'bone', arc=180, seg=12),
    ]
    anims = {'idle': {'length': 2.0, 'tracks': {'heart.scale.all': [[0, 1], [0.3, 1.08], [0.6, 1], [0.9, 1.06], [2.0, 1]], 'tip.scale.all': [[0, 1], [1.0, 1.6], [2.0, 1]]}}}
    return model('主母巢', bones, parts, anims)


def barracks():
    """孵化巢: a long organic hatching gallery, a row of egg sacs and a wide entrance."""
    bones = [{'id': f'egg{i}', 'at': [-1.0 + 0.5 * i, 0.26, 0.72]} for i in range(5)]
    parts = [
        P(None, 'sphere', (2.95, 0.5, 1.95), (0, 0, 0), 'ground', cut=0.5),
        P(None, 'capsule', (0.62, 1.5), (0, 0.5, -0.2), 'chitinLight', rot=[0, 0, 90]),
        P(None, 'capsule', (0.5, 1.6), (0, 0.72, -0.24), 'team', rot=[0, 0, 90], scale=[1, 1, 0.9]),
        *[P(None, 'torus', (0.66, 0.05), (x, 0.5, -0.2), 'bone', rot=[0, 90, 0], arc=200, seg=12) for x in (-0.9, -0.3, 0.3, 0.9)],
        P(None, 'sphere', (0.8, 0.7, 0.3), (0, 0.18, 0.4), 'fleshDark', cut=0.5),
        P(None, 'sphere', (0.6, 0.56, 0.2), (0, 0.18, 0.47), 'chitin', cut=0.5),
        *[P(f'egg{i}', 'sphere', (0.24, 0.32, 0.24), (0, 0, 0), 'flesh', seg=10) for i in range(5) if i != 2],
        *[P(f'egg{i}', 'sphere', (0.12, 0.16, 0.12), (0, 0.04, 0.06), 'acid', glow=True, seg=8) for i in range(5) if i != 2],
    ]
    anims = {'idle': {'length': 2.0, 'tracks': {f'egg{i}.scale.all': [[0, 1], [0.5 + 0.3 * i % 1.4, 1.12], [2.0, 1]] for i in range(5) if i != 2}}}
    return model('孵化巢', bones, parts, anims)


def collector():
    """晶礦寄生體: a parasitic root driven into the vein, crystallised sacs and feeding tentacles around it."""
    bones = [{'id': 'bulb', 'at': [0, 1.1, 0]}]
    parts = [
        P(None, 'sphere', (1.95, 0.4, 1.95), (0, 0, 0), 'ground', cut=0.5),
        *[P(None, 'gem', (0.24, 0.5 + 0.1 * i, 0.24), (0.62 * math.cos(a), 0.22, 0.62 * math.sin(a)), 'ore', rot=[0, 0, 20 * math.cos(a)], glow=True)
          for i, a in enumerate([0.4, 1.9, 3.4, 4.8])],
        P(None, 'cone', (0.3, 1.2), (0, 0.6, 0), 'fleshDark', seg=8),
        *[P(None, 'torus', (0.4, 0.05), (0.3 * math.cos(a), 0.2, 0.3 * math.sin(a)), 'flesh', rot=[0, -math.degrees(a), 0], arc=150, seg=10)
          for a in (0.4, 1.9, 3.4, 4.8)],
        P('bulb', 'sphere', (0.6, 0.56, 0.6), (0, 0, 0), 'team', seg=12),
        P('bulb', 'sphere', (0.62, 0.2, 0.62), (0, -0.1, 0), 'teamDark', seg=12),
        *[P('bulb', 'cone', (0.05, 0.3), (0.24 * math.cos(a), 0.22, 0.24 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.6, 0, -math.degrees(math.cos(a)) * 0.6], seg=6) for a in (0.5, 2.6, 4.7)],
        P('bulb', 'sphere', (0.16, 0.16, 0.16), (0, 0.24, 0.12), 'acid', glow=True, seg=8),
    ]
    anims = {'idle': {'length': 1.6, 'tracks': {'bulb.scale.all': [[0, 1], [0.8, 1.1], [1.6, 1]], 'bulb.rot.y': [[0, 0], [1.6, 40]]}}}
    return model('晶礦寄生體', bones, parts, anims)


def tower():
    """骨刺防禦蟲: a bone mound with a turning spine launcher on top."""
    bones = [{'id': 'turret', 'at': [0, 1.2, 0]}, {'id': 'tube', 'parent': 'turret', 'at': [0, 0.1, 0.1]},
             {'id': 'muzzle', 'parent': 'tube', 'at': [0, 0, 0.72], 'scale': 0}]
    parts = [
        P(None, 'sphere', (1.95, 0.5, 1.95), (0, 0, 0), 'ground', cut=0.5),
        P(None, 'cyl', (0.48, 1.0, 0.8), (0, 0.6, 0), 'chitinLight', seg=8),
        *[P(None, 'cone', (0.12, 0.8), (0.7 * math.cos(a), 0.4, 0.7 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.35, 0, -math.degrees(math.cos(a)) * 0.35], seg=6)
          for a in [i * math.pi / 3 + 0.5 for i in range(6)]],
        P(None, 'cyl', (0.52, 0.1, 0.52), (0, 1.1, 0), 'team', seg=10),
        P('turret', 'sphere', (0.6, 0.44, 0.6), (0, 0.06, -0.05), 'team', seg=12),
        P('turret', 'sphere', (0.62, 0.2, 0.62), (0, -0.04, -0.05), 'teamDark', seg=12),
        P('turret', 'sphere', (0.12, 0.12, 0.12), (0, 0.24, 0.1), 'acid', glow=True, seg=8),
        P('tube', 'cyl', (0.09, 0.62, 0.12), (0, 0, 0.36), 'bone', rot=[90, 0, 0], seg=8),
        *[P('tube', 'cone', (0.03, 0.22), (0.08 * math.cos(a), 0.08 * math.sin(a), 0.66), 'boneDark', rot=[90, 0, 0], seg=5) for a in (0.0, 2.1, 4.2)],
        P('tube', 'torus', (0.11, 0.03), (0, 0, 0.6), 'flesh', seg=10),
    ] + flash('muzzle', (0, 0, 0), 0.2)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.6, 'loop': False, 'tracks': {'tube.pos.z': [[0, 0], [0.05, -0.14, 'out'], [0.45, 0]], 'muzzle.scale.all': flash_track(0.02, 1.2)}},
    }
    return model('骨刺防禦蟲', bones, parts, anims)


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'bugs-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
```
