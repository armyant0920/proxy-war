# proxy-war 模型資料包（給其他 AI 參考）

這份檔案由 `npm run art:pack` 產生，內容和遊戲裡角色編輯器「請 Claude 做」送出的說明相同。
用法：把「給 AI 的說明」整段貼給 AI，再加上要改的模型資料和你的要求；請它回傳完整的模型 JSON，貼回編輯器的「完整資料」→「套用」。

## 給 AI 的說明

```text
You design low-detail 3D models for a top-down strategy game. They are drawn small (about 40 pixels tall) from a tilted camera, so silhouette, proportions, colour areas and one or two signature features matter; fine detail does not.

A model is JSON: {"name", "palette": {slot: "#rrggbb"}, "bones": [{"id","parent"?,"at":[x,y,z],"rot"?:[deg,deg,deg],"scale"?: number (0 hides it until an animation grows it, e.g. a muzzle flash)}],
"parts": [{"bone"?, "shape", "size", "at"?:[x,y,z], "rot"?:[deg x,y,z], "color": palette slot | "team" | "teamDark", "mirror"?: true | boneId, "glow"?: bool, "seg"?, "cut"?, "round"?, "arc"?, "detail"?, "points"?, "depth"?, "bevel"?}],
"anims": {"idle"|"walk"|"attack": {"length": seconds, "loop"?: false, "tracks": {"<bone>.rot.<x|y|z>" (degrees) | "<bone>.pos.<x|y|z>" | "<bone>.scale.<all|x|y|z>": [[time, value, ease?], ...]}}}}
Shapes and size: box [w,h,d] (round = corner radius); sphere [w,h,d] (cut 0..1 keeps the top part); cyl [rTop,h,rBottom]; cone [r,h]; capsule [r,length]; torus [r,thickness] (arc degrees); rock [w,h,d] faceted lump (detail 0|1); gem [w,h,d] octahedron; lathe points [[r,y],...]; extrude points [[x,y],...] outline in the x/y plane, depth along z.
Space: y up, the model faces +z, its right hand is -x. Parts sit at "at" relative to their bone; bones are relative to their parent. "mirror": a copy at -x (on the same bone, or on the named bone, e.g. armR -> armL).
Units: about 1.2-1.8 tall, feet at y=0, centred on the origin. Buildings: 1 unit = 1 map tile, footprint centred on the origin, ground at y=0.
Team colour: use "team" and "teamDark" on parts that should show which side the model is on (the game recolours them per player); keep enough of it to read at 40 pixels. Keep every other colour away from team-like hues (blue, red, yellow, green), or a unit can read as the wrong side.
Ease: sine (default), linear, in, out, back. Units need idle, walk and attack; buildings need idle (attack if they shoot).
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
- 零件 33 個；動作：idle、walk、attack

```json
{"name":"鐵衛步槍兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.62,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.62,0.02]},{"id":"armR","parent":"torso","at":[-0.34,0.5,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.34,0.5,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.15,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.3,0]},{"id":"legL","parent":"hip","at":[0.15,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.3,0]},{"id":"gun","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"gun","at":[0,0.04,0.62],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.46,0.5,0.32],"at":[0,0.27,0],"color":"coat","round":0.06},{"bone":"torso","shape":"box","size":[0.4,0.26,0.08],"at":[0,0.34,0.15],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.12,0.04,0.02],"at":[0,0.4,0.2],"color":"brass"},{"bone":"torso","shape":"box","size":[0.48,0.07,0.34],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.18],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.14,0.02,0.17],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.24,0.17,0.26],"at":[-0.02,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.11,0.018],"at":[-0.02,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.065,0.14],"at":[0,-0.13,0],"color":"coat","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.07,0.17,0.065],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.11,0.1,0.11],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.08,0.16],"at":[0,-0.15,0],"color":"coat","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.08,0.24,0.09],"at":[0,-0.135,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.1,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.14,0.08,0.22],"at":[0,-0.26,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"hip","shape":"cyl","size":[0.2,0.26,0.27],"at":[0,-0.08,0],"color":"coat","seg":10},{"bone":"head","shape":"sphere","size":[0.27,0.25,0.29],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.3],"at":[0,0.15,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.2,0.17,0.16],"at":[0,-0.01,0.06],"color":"steelDark","round":0.05},{"bone":"head","shape":"cyl","size":[0.035,0.02,0.035],"at":[-0.05,0.03,0.14],"color":"lens","rot":[90,0,0],"glow":true,"mirror":true},{"bone":"head","shape":"cyl","size":[0.04,0.08,0.05],"at":[0,-0.07,0.15],"color":"steel","rot":[90,0,0],"seg":8},{"bone":"head","shape":"cyl","size":[0.13,0.08,0.15],"at":[0,-0.12,0],"color":"coatDark","seg":10},{"bone":"hip","shape":"cyl","size":[0.24,0.34,0.32],"at":[0,-0.14,-0.02],"color":"coat","seg":10,"cut":1},{"bone":"torso","shape":"box","size":[0.32,0.3,0.14],"at":[0,0.3,-0.21],"color":"steelDark","round":0.03},{"bone":"torso","shape":"cyl","size":[0.06,0.38,0.06],"at":[0,0.5,-0.21],"color":"parchment","rot":[0,0,90],"seg":8},{"bone":"gun","shape":"box","size":[0.06,0.1,0.2],"at":[0,-0.02,-0.14],"color":"leather","round":0.02},{"bone":"gun","shape":"box","size":[0.075,0.1,0.3],"at":[0,0.02,0.1],"color":"gunmetal","round":0.02},{"bone":"gun","shape":"box","size":[0.05,0.13,0.06],"at":[0,-0.07,0.12],"color":"steelDark"},{"bone":"gun","shape":"cyl","size":[0.024,0.34,0.024],"at":[0,0.04,0.42],"color":"steelDark","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"cyl","size":[0.034,0.06,0.034],"at":[0,0.04,0.58],"color":"brass","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"box","size":[0.03,0.05,0.12],"at":[0,0.09,0.1],"color":"steel"},{"bone":"muzzle","shape":"gem","size":[0.12,0.12,0.216],"at":[0,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.192,0.06,0.06],"at":[0,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":1.8,"tracks":{"hip.pos.y":[[0,0],[0.9,-0.012],[1.8,0]],"torso.rot.x":[[0,0],[0.9,2],[1.8,0]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"walk":{"length":0.8,"tracks":{"legR.rot.x":[[0,22],[0.4,-22],[0.8,22]],"legL.rot.x":[[0,-22],[0.4,22],[0.8,-22]],"shinR.rot.x":[[0,5],[0.24,35],[0.4,5],[0.8,5]],"shinL.rot.x":[[0,5],[0.4,5],[0.6400000000000001,35],[0.8,5]],"hip.pos.y":[[0,-0.022],[0.2,0.022],[0.4,-0.022],[0.6000000000000001,0.022],[0.8,-0.022]],"torso.rot.y":[[0,-5],[0.4,5],[0.8,-5]],"armR.rot.x":[[0,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-58]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]]}},"attack":{"length":0.6,"loop":false,"tracks":{"armR.rot.x":[[0,-32],[0.05,-42,"out"],[0.3,-32]],"foreR.rot.x":[[0,-58]],"armL.rot.x":[[0,-62],[0.05,-70,"out"],[0.3,-62]],"foreL.rot.x":[[0,-42]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-38]],"torso.rot.x":[[0,0],[0.05,-5,"out"],[0.35,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1,"linear"],[0.09,0.6,"linear"],[0.13,0,"linear"]]}}}}
```

### 突擊兵（assault）：鐵衛突擊兵

- 角色：快速近戰，打建築加成 1.5 倍。
- 數值：hp 140、damage 18、range 0.5、speed 3.5、radius 0.32、cost 70
- 零件 33 個；動作：idle、walk、attack

```json
{"name":"鐵衛突擊兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.62,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.6224,0.02]},{"id":"armR","parent":"torso","at":[-0.3808000000000001,0.5,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.3808000000000001,0.5,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.168,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.3,0]},{"id":"legL","parent":"hip","at":[0.168,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.3,0]},{"id":"blade","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"pack","parent":"torso","at":[0,0.36,-0.24]},{"id":"fire","parent":"pack","at":[0,-0.26,0],"scale":0.6}],"parts":[{"bone":"torso","shape":"box","size":[0.515,0.5,0.358],"at":[0,0.27,0],"color":"steelDark","round":0.06},{"bone":"torso","shape":"box","size":[0.448,0.26,0.08],"at":[0,0.34,0.168],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.134,0.04,0.02],"at":[0,0.4,0.224],"color":"brass"},{"bone":"torso","shape":"box","size":[0.538,0.07,0.381],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.202],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.157,0.02,0.19],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.269,0.19,0.291],"at":[-0.022,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.123,0.018],"at":[-0.022,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.073,0.14],"at":[0,-0.13,0],"color":"steelDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.078,0.17,0.073],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.123,0.112,0.123],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.09,0.16],"at":[0,-0.15,0],"color":"steelDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.09,0.24,0.101],"at":[0,-0.135,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.112,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.157,0.08,0.246],"at":[0,-0.26,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.302,0.28,0.325],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.336],"at":[0,0.168,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.269,0.224,0.246],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.202,0.03,0.02],"at":[0,0.03,0.162],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.146],"color":"steelDark","points":[[-0.09,0],[0.09,0],[0.056,-0.07],[-0.056,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.4,0.16,0.3],"at":[0,-0.04,0],"color":"steelDark","round":0.04},{"bone":"hip","shape":"box","size":[0.16,0.2,0.04],"at":[0,-0.12,0.17],"color":"team","round":0.02},{"bone":"pack","shape":"box","size":[0.42,0.34,0.16],"color":"gunmetal","round":0.05},{"bone":"pack","shape":"cyl","size":[0.07,0.36,0.09],"at":[0.15,-0.08,-0.04],"color":"steel","seg":10,"mirror":true},{"bone":"pack","shape":"cyl","size":[0.06,0.03,0.06],"at":[0.15,-0.27,-0.04],"color":"vent","seg":10,"glow":true,"mirror":true},{"bone":"pack","shape":"box","size":[0.06,0.12,0.04],"at":[0,0.05,-0.09],"color":"brass"},{"bone":"fire","shape":"cone","size":[0.07,0.3],"at":[0.15,-0.1,-0.04],"color":"vent","rot":[180,0,0],"glow":true,"seg":8,"mirror":true},{"bone":"blade","shape":"cyl","size":[0.03,0.16,0.03],"at":[0,0,-0.02],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"blade","shape":"box","size":[0.1,0.12,0.05],"at":[0,0,0.08],"color":"brass","round":0.02},{"bone":"blade","shape":"box","size":[0.05,0.13,0.52],"at":[0,0.02,0.36],"color":"gunmetal","round":0.02},{"bone":"blade","shape":"extrude","at":[0,0.08,0.1],"color":"steel","points":[[0,0],[0.035,0.09],[0.07,0.06],[0.105,0.09],[0.14,0.06],[0.175,0.09],[0.21,0.06],[0.245,0.09],[0.28,0.06],[0.315,0.09],[0.35,0.06],[0.385,0.09],[0.42,0.06],[0.455,0.09],[0.49,0.06],[0.5,0]],"depth":0.03,"rot":[0,-90,0]},{"bone":"blade","shape":"box","size":[0.04,0.06,0.08],"at":[0,-0.07,0.1],"color":"steelDark"},{"bone":"foreL","shape":"box","size":[0.05,0.1,0.16],"at":[0,-0.24,0.06],"color":"gunmetal","round":0.02}],"anims":{"idle":{"length":1.6,"tracks":{"hip.pos.y":[[0,0],[0.8,-0.012],[1.6,0]],"torso.rot.x":[[0,0],[0.8,2],[1.6,0]],"armR.rot.x":[[0,-18]],"foreR.rot.x":[[0,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"fire.scale.all":[[0,0.5],[0.8,0.7],[1.6,0.5]]}},"walk":{"length":0.62,"tracks":{"legR.rot.x":[[0,30],[0.31,-30],[0.62,30]],"legL.rot.x":[[0,-30],[0.31,30],[0.62,-30]],"shinR.rot.x":[[0,5],[0.186,35],[0.31,5],[0.62,5]],"shinL.rot.x":[[0,5],[0.31,5],[0.496,35],[0.62,5]],"hip.pos.y":[[0,-0.035],[0.155,0.035],[0.31,-0.035],[0.46499999999999997,0.035],[0.62,-0.035]],"torso.rot.y":[[0,-5],[0.31,5],[0.62,-5]],"armR.rot.x":[[0,-18]],"foreR.rot.x":[[0,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"torso.rot.x":[[0,8]],"fire.scale.all":[[0,0.8],[0.31,1.1],[0.62,0.8]]}},"attack":{"length":0.75,"loop":false,"tracks":{"armR.rot.x":[[0,-18],[0.25,-165,"out"],[0.33,-165],[0.43,15,"in"],[0.75,-18]],"foreR.rot.x":[[0,-55],[0.25,-20],[0.43,-5,"in"],[0.75,-55]],"armL.rot.x":[[0,-25]],"foreL.rot.x":[[0,-45]],"armR.rot.z":[[0,8]],"armL.rot.z":[[0,-10]],"torso.rot.x":[[0,0],[0.25,-10,"out"],[0.43,18,"in"],[0.75,0]],"torso.rot.y":[[0,0],[0.25,20],[0.43,-20,"in"],[0.75,0]],"hip.pos.y":[[0,0],[0.25,0.04],[0.43,-0.05,"in"],[0.75,0]],"fire.scale.all":[[0,0.5],[0.2,1.4],[0.43,0.6],[0.75,0.5]]}}}}
```

### 重裝兵（heavy）：鐵衛重砲兵

- 角色：慢、耐打、遠程重火力。
- 數值：hp 280、damage 32、range 6.5、speed 1.8、radius 0.45、cost 140
- 零件 33 個；動作：idle、walk、attack

```json
{"name":"鐵衛重砲兵","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.59,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.597,0.02]},{"id":"armR","parent":"torso","at":[-0.4590000000000001,0.475,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.4590000000000001,0.475,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.2025,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.285,0]},{"id":"legL","parent":"hip","at":[0.2025,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.285,0]},{"id":"cannon","parent":"torso","at":[-0.2,0.66,0]},{"id":"muzzle","parent":"cannon","at":[0,0,0.78],"scale":0}],"parts":[{"bone":"torso","shape":"box","size":[0.621,0.475,0.432],"at":[0,0.257,0],"color":"gunmetal","round":0.06},{"bone":"torso","shape":"box","size":[0.54,0.247,0.08],"at":[0,0.323,0.203],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.162,0.04,0.02],"at":[0,0.38,0.27],"color":"brass"},{"bone":"torso","shape":"box","size":[0.648,0.07,0.459],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.243],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.189,0.02,0.23],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.324,0.23,0.351],"at":[-0.027,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.149,0.018],"at":[-0.027,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.088,0.14],"at":[0,-0.13,0],"color":"gunmetal","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.095,0.17,0.088],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.149,0.135,0.149],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.108,0.152],"at":[0,-0.142,0],"color":"gunmetal","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.108,0.228,0.121],"at":[0,-0.128,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.135,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.189,0.08,0.297],"at":[0,-0.245,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.284,0.263,0.304],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.315],"at":[0,0.158,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.252,0.21,0.231],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.189,0.03,0.02],"at":[0,0.03,0.152],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.137],"color":"steelDark","points":[[-0.084,0],[0.084,0],[0.053,-0.07],[-0.053,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.52,0.18,0.36],"at":[0,-0.04,0],"color":"steelDark","round":0.04},{"bone":"torso","shape":"box","size":[0.62,0.36,0.4],"at":[0,0.36,-0.02],"color":"steel","round":0.08},{"bone":"torso","shape":"box","size":[0.5,0.22,0.06],"at":[0,0.4,0.2],"color":"team","round":0.03},{"bone":"torso","shape":"cyl","size":[0.2,0.34,0.2],"at":[0.06,0.38,-0.3],"color":"gunmetal","rot":[0,0,90],"seg":12},{"bone":"torso","shape":"cyl","size":[0.21,0.04,0.21],"at":[0.06,0.38,-0.3],"color":"brass","rot":[0,0,90],"seg":12},{"bone":"torso","shape":"torus","size":[0.18,0.03],"at":[-0.14,0.58,-0.12],"color":"steelDark","rot":[0,90,0],"arc":180,"seg":10},{"bone":"cannon","shape":"box","size":[0.2,0.2,0.42],"at":[0,0,0.12],"color":"gunmetal","round":0.04},{"bone":"cannon","shape":"box","size":[0.21,0.06,0.3],"at":[0,0.1,0.1],"color":"team","round":0.02},{"bone":"cannon","shape":"cyl","size":[0.05,0.5,0.06],"at":[0,0,0.5],"color":"steelDark","rot":[90,0,0],"seg":10},{"bone":"cannon","shape":"cyl","size":[0.08,0.1,0.08],"at":[0,0,0.74],"color":"brass","rot":[90,0,0],"seg":8},{"bone":"cannon","shape":"box","size":[0.06,0.06,0.1],"at":[0.1,0.06,0.2],"color":"lens","glow":true},{"bone":"muzzle","shape":"gem","size":[0.2,0.2,0.36],"at":[0,0,0.05],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.32,0.1,0.1],"at":[0,0,0.05],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"cannon.rot.y":[[0,-6],[1.1,6],[2.2,-6]]}},"walk":{"length":1,"tracks":{"legR.rot.x":[[0,18],[0.5,-18],[1,18]],"legL.rot.x":[[0,-18],[0.5,18],[1,-18]],"shinR.rot.x":[[0,5],[0.3,35],[0.5,5],[1,5]],"shinL.rot.x":[[0,5],[0.5,5],[0.8,35],[1,5]],"hip.pos.y":[[0,-0.03],[0.25,0.03],[0.5,-0.03],[0.75,0.03],[1,-0.03]],"torso.rot.y":[[0,-5],[0.5,5],[1,-5]],"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"torso.rot.z":[[0,-4],[0.5,4],[1,-4]]}},"attack":{"length":1.2,"loop":false,"tracks":{"armR.rot.x":[[0,-35]],"foreR.rot.x":[[0,-50]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-50]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-12]],"cannon.pos.z":[[0,0],[0.05,-0.14,"out"],[0.6,0]],"cannon.rot.x":[[0,0],[0.05,-8,"out"],[0.6,0]],"torso.rot.x":[[0,0],[0.06,-6,"out"],[0.7,0]],"hip.pos.z":[[0,0],[0.06,-0.04,"out"],[0.8,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1.3,"linear"],[0.09,0.78,"linear"],[0.13,0,"linear"]]}}}}
```

### 指揮官（commander）：鐵衛指揮官

- 角色：英雄：集結（範圍增益）與砲擊（指定區域）。技能：集結號令、砲擊。
- 數值：hp 450、damage 18、range 6、speed 2.6、radius 0.45、cost 0
- 零件 43 個；動作：idle、walk、attack

```json
{"name":"鐵衛指揮官","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.65,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.6516,0.02]},{"id":"armR","parent":"torso","at":[-0.3672,0.525,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.3672,0.525,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.162,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.315,0]},{"id":"legL","parent":"hip","at":[0.162,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.315,0]},{"id":"sword","parent":"foreR","at":[0,-0.22,0],"rot":[90,0,0]},{"id":"muzzle","parent":"foreL","at":[0,-0.24,0.22],"scale":0},{"id":"banner","parent":"torso","at":[0.12,0.9,-0.26]},{"id":"cape","parent":"torso","at":[0,0.52,-0.18]}],"parts":[{"bone":"torso","shape":"box","size":[0.497,0.525,0.346],"at":[0,0.284,0],"color":"teamDark","round":0.06},{"bone":"torso","shape":"box","size":[0.432,0.273,0.08],"at":[0,0.357,0.162],"color":"steel","round":0.03},{"bone":"torso","shape":"box","size":[0.13,0.04,0.02],"at":[0,0.42,0.216],"color":"brass"},{"bone":"torso","shape":"box","size":[0.518,0.07,0.367],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.194],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.151,0.02,0.184],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.259,0.184,0.281],"at":[-0.022,0.02,0],"color":"steel","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.119,0.018],"at":[-0.022,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.07,0.14],"at":[0,-0.13,0],"color":"teamDark","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.076,0.17,0.07],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.119,0.108,0.119],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.086,0.168],"at":[0,-0.158,0],"color":"teamDark","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.086,0.252,0.097],"at":[0,-0.142,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.108,0.09,0.08],"at":[0,-0.02,0.05],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.151,0.08,0.238],"at":[0,-0.275,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.2,0.22,0.21],"at":[0,0.02,0.02],"color":"skin"},{"bone":"head","shape":"box","size":[0.12,0.03,0.02],"at":[0,0.05,0.12],"color":"steelDark"},{"bone":"head","shape":"cyl","size":[0.13,0.08,0.12],"at":[0,0.15,0],"color":"team","seg":12},{"bone":"head","shape":"cyl","size":[0.155,0.02,0.155],"at":[0,0.11,0.02],"color":"steelDark","seg":12},{"bone":"head","shape":"box","size":[0.16,0.03,0.08],"at":[0,0.11,0.13],"color":"steelDark","round":0.01},{"bone":"head","shape":"gem","size":[0.06,0.06,0.02],"at":[0,0.16,0.13],"color":"brass"},{"bone":"head","shape":"cyl","size":[0.12,0.08,0.14],"at":[0,-0.12,0],"color":"coatDark","seg":10},{"bone":"hip","shape":"cyl","size":[0.25,0.5,0.36],"at":[0,-0.2,-0.02],"color":"teamDark","seg":12},{"bone":"torso","shape":"box","size":[0.03,0.4,0.02],"at":[0,0.27,0.19],"color":"brass"},{"bone":"torso","shape":"box","size":[0.5,0.07,0.36],"at":[0,0.18,0],"color":"brass","rot":[0,0,25]},{"bone":"torso","shape":"sphere","size":[0.36,0.12,0.3],"at":[0,0.52,0],"color":"parchment","cut":0.5},{"bone":"cape","shape":"extrude","color":"team","points":[[-0.24,0],[0.24,0],[0.32,-0.86],[0,-0.8],[-0.32,-0.86]],"depth":0.03,"rot":[8,0,0]},{"bone":"torso","shape":"cyl","size":[0.018,1,0.018],"at":[0.12,0.55,-0.26],"color":"brass","seg":6},{"bone":"banner","shape":"box","size":[0.34,0.02,0.02],"at":[-0.14,0.02,0],"color":"brass"},{"bone":"banner","shape":"box","size":[0.3,0.42,0.015],"at":[-0.14,-0.22,0],"color":"team","round":0.005},{"bone":"banner","shape":"gem","size":[0.14,0.18,0.02],"at":[-0.14,-0.2,0.012],"color":"parchment"},{"bone":"banner","shape":"extrude","at":[-0.14,-0.43,0],"color":"team","points":[[-0.15,0],[0.15,0],[0,-0.1]],"depth":0.015},{"bone":"torso","shape":"box","size":[0.18,0.2,0.1],"at":[-0.1,0.32,-0.22],"color":"gunmetal","round":0.03},{"bone":"torso","shape":"cyl","size":[0.008,0.5,0.008],"at":[-0.15,0.62,-0.24],"color":"steelDark","seg":4},{"bone":"torso","shape":"sphere","size":[0.03,0.03,0.03],"at":[-0.15,0.88,-0.24],"color":"lens","glow":true,"seg":6},{"bone":"sword","shape":"cyl","size":[0.025,0.14,0.025],"at":[0,0,-0.03],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"sword","shape":"box","size":[0.16,0.04,0.04],"at":[0,0,0.05],"color":"brass"},{"bone":"sword","shape":"box","size":[0.02,0.07,0.6],"at":[0,0,0.36],"color":"steel"},{"bone":"sword","shape":"box","size":[0.024,0.02,0.58],"at":[0,0.04,0.36],"color":"lens","glow":true},{"bone":"foreL","shape":"box","size":[0.05,0.1,0.18],"at":[0,-0.24,0.07],"color":"gunmetal","round":0.02},{"bone":"foreL","shape":"cyl","size":[0.02,0.1,0.02],"at":[0,-0.22,0.18],"color":"brass","rot":[90,0,0],"seg":6},{"bone":"muzzle","shape":"gem","size":[0.09,0.09,0.162],"at":[0,0,0.03],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.144,0.045,0.045],"at":[0,0,0.03],"color":"flash","glow":true,"rot":[0,0,45]}],"anims":{"idle":{"length":2,"tracks":{"hip.pos.y":[[0,0],[1,-0.012],[2,0]],"torso.rot.x":[[0,0],[1,2],[2,0]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-12],[1,12],[2,-12]],"cape.rot.x":[[0,8],[1,12],[2,8]]}},"walk":{"length":0.82,"tracks":{"legR.rot.x":[[0,22],[0.41,-22],[0.82,22]],"legL.rot.x":[[0,-22],[0.41,22],[0.82,-22]],"shinR.rot.x":[[0,5],[0.24599999999999997,35],[0.41,5],[0.82,5]],"shinL.rot.x":[[0,5],[0.41,5],[0.656,35],[0.82,5]],"hip.pos.y":[[0,-0.022],[0.205,0.022],[0.41,-0.022],[0.615,0.022],[0.82,-0.022]],"torso.rot.y":[[0,-5],[0.41,5],[0.82,-5]],"armR.rot.x":[[0,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15]],"foreL.rot.x":[[0,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"banner.rot.y":[[0,-20],[0.41,20],[0.82,-20]],"cape.rot.x":[[0,18],[0.41,26],[0.82,18]]}},"attack":{"length":0.7,"loop":false,"tracks":{"armR.rot.x":[[0,-10],[0.12,-60,"out"],[0.5,-60],[0.7,-10]],"foreR.rot.x":[[0,-70]],"armL.rot.x":[[0,-15],[0.12,-85,"out"],[0.45,-85],[0.7,-15]],"foreL.rot.x":[[0,-20],[0.12,-5,"out"],[0.45,-5],[0.7,-20]],"armR.rot.z":[[0,12]],"armL.rot.z":[[0,-8]],"muzzle.scale.all":[[0,0,"linear"],[0.14,0,"linear"],[0.16,1,"linear"],[0.23,0.6,"linear"],[0.27,0,"linear"]]}}}}
```

### 先鋒（vanguard）：鐵衛先鋒

- 角色：英雄：衝鋒與防護，近戰坦克。技能：衝鋒、堅守。
- 數值：hp 650、damage 30、range 0.6、speed 3.2、radius 0.45、cost 0
- 零件 37 個；動作：idle、walk、attack

```json
{"name":"鐵衛先鋒","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0"},"bones":[{"id":"hip","at":[0,0.668,0]},{"id":"torso","parent":"hip","at":[0,0.05,0]},{"id":"head","parent":"torso","at":[0,0.677,0.02]},{"id":"armR","parent":"torso","at":[-0.493,0.54,0]},{"id":"foreR","parent":"armR","at":[0,-0.26,0]},{"id":"armL","parent":"torso","at":[0.493,0.54,0]},{"id":"foreL","parent":"armL","at":[0,-0.26,0]},{"id":"legR","parent":"hip","at":[-0.2175,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.324,0]},{"id":"legL","parent":"hip","at":[0.2175,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.324,0]},{"id":"hammer","parent":"foreR","at":[0,-0.22,0],"rot":[70,0,0]},{"id":"shield","parent":"foreL","at":[0.06,-0.16,0.1]}],"parts":[{"bone":"torso","shape":"box","size":[0.667,0.54,0.464],"at":[0,0.292,0],"color":"steel","round":0.06},{"bone":"torso","shape":"box","size":[0.58,0.281,0.08],"at":[0,0.367,0.217],"color":"team","round":0.03},{"bone":"torso","shape":"box","size":[0.174,0.04,0.02],"at":[0,0.432,0.29],"color":"brass"},{"bone":"torso","shape":"box","size":[0.696,0.07,0.493],"at":[0,0.03,0],"color":"leather","round":0.02},{"bone":"torso","shape":"box","size":[0.07,0.07,0.04],"at":[0,0.03,0.261],"color":"brass"},{"bone":"torso","shape":"box","size":[0.08,0.09,0.06],"at":[-0.203,0.02,0.246],"color":"leather","mirror":true},{"bone":"armR","shape":"sphere","size":[0.348,0.246,0.377],"at":[-0.029,0.02,0],"color":"team","cut":0.55,"mirror":"armL"},{"bone":"armR","shape":"torus","size":[0.16,0.018],"at":[-0.029,0.02,0],"color":"brass","rot":[90,0,0],"mirror":"armL"},{"bone":"armR","shape":"capsule","size":[0.094,0.14],"at":[0,-0.13,0],"color":"steel","mirror":"armL"},{"bone":"foreR","shape":"cyl","size":[0.102,0.17,0.094],"at":[0,-0.09,0],"color":"steel","mirror":"foreL"},{"bone":"foreR","shape":"sphere","size":[0.16,0.145,0.16],"at":[0,-0.21,0],"color":"steelDark","mirror":"foreL"},{"bone":"legR","shape":"capsule","size":[0.116,0.173],"at":[0,-0.162,0],"color":"steel","mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.116,0.259,0.131],"at":[0,-0.146,0],"color":"steel","mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.145,0.09,0.08],"at":[0,-0.02,0.05],"color":"team","mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.203,0.08,0.319],"at":[0,-0.284,0.04],"color":"steelDark","round":0.03,"mirror":"shinL"},{"bone":"head","shape":"sphere","size":[0.31,0.287,0.333],"at":[0,0.07,0],"color":"team","cut":0.58},{"bone":"head","shape":"box","size":[0.04,0.03,0.345],"at":[0,0.172,0],"color":"brass"},{"bone":"head","shape":"box","size":[0.276,0.23,0.253],"at":[0,0,0.03],"color":"steel","round":0.06},{"bone":"head","shape":"box","size":[0.207,0.03,0.02],"at":[0,0.03,0.167],"color":"lens","glow":true},{"bone":"head","shape":"extrude","at":[0,-0.06,0.149],"color":"steelDark","points":[[-0.092,0],[0.092,0],[0.057,-0.07],[-0.057,-0.07]],"depth":0.04},{"bone":"hip","shape":"box","size":[0.56,0.2,0.4],"at":[0,-0.05,0],"color":"steelDark","round":0.05},{"bone":"hip","shape":"box","size":[0.22,0.28,0.04],"at":[0,-0.16,0.21],"color":"team","round":0.02},{"bone":"torso","shape":"box","size":[0.72,0.42,0.46],"at":[0,0.38,-0.02],"color":"steel","round":0.1},{"bone":"torso","shape":"box","size":[0.56,0.28,0.06],"at":[0,0.42,0.22],"color":"team","round":0.04},{"bone":"torso","shape":"extrude","at":[0,0.42,0.25],"color":"brass","points":[[-0.12,0.06],[0.12,0.06],[0,-0.12]],"depth":0.03},{"bone":"head","shape":"box","size":[0.04,0.14,0.3],"at":[0,0.27,-0.02],"color":"team","round":0.02},{"bone":"torso","shape":"cyl","size":[0.07,0.3,0.08],"at":[0.18,0.7,-0.24],"color":"gunmetal","seg":8,"mirror":true},{"bone":"torso","shape":"cyl","size":[0.04,0.03,0.04],"at":[0.18,0.86,-0.24],"color":"vent","glow":true,"seg":8,"mirror":true},{"bone":"hammer","shape":"cyl","size":[0.035,0.8,0.035],"at":[0,0,0.18],"color":"leather","rot":[90,0,0],"seg":8},{"bone":"hammer","shape":"box","size":[0.34,0.24,0.24],"at":[0,0,0.6],"color":"gunmetal","round":0.04},{"bone":"hammer","shape":"box","size":[0.36,0.08,0.26],"at":[0,0,0.6],"color":"brass","round":0.02},{"bone":"hammer","shape":"box","size":[0.1,0.1,0.27],"at":[0,0,0.6],"color":"lens","glow":true},{"bone":"shield","shape":"box","size":[0.07,0.86,0.52],"at":[0.04,0,0.08],"color":"team","round":0.04,"rot":[0,-10,0]},{"bone":"shield","shape":"box","size":[0.08,0.88,0.04],"at":[0.04,0,-0.18],"color":"brass","rot":[0,-10,0]},{"bone":"shield","shape":"box","size":[0.08,0.04,0.54],"at":[0.04,0.42,0.08],"color":"brass","rot":[0,-10,0]},{"bone":"shield","shape":"extrude","at":[0.085,0.05,0.08],"color":"parchment","points":[[-0.16,0.08],[0,-0.06],[0.16,0.08],[0.16,-0.02],[0,-0.16],[-0.16,-0.02]],"depth":0.02,"rot":[0,80,0]},{"bone":"shield","shape":"gem","size":[0.04,0.12,0.12],"at":[0.085,0.24,0.08],"color":"brass","rot":[0,-10,0]}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]]}},"walk":{"length":0.9,"tracks":{"legR.rot.x":[[0,20],[0.45,-20],[0.9,20]],"legL.rot.x":[[0,-20],[0.45,20],[0.9,-20]],"shinR.rot.x":[[0,5],[0.27,35],[0.45,5],[0.9,5]],"shinL.rot.x":[[0,5],[0.45,5],[0.7200000000000001,35],[0.9,5]],"hip.pos.y":[[0,-0.035],[0.225,0.035],[0.45,-0.035],[0.675,0.035],[0.9,-0.035]],"torso.rot.y":[[0,-5],[0.45,5],[0.9,-5]],"armR.rot.x":[[0,-20]],"foreR.rot.x":[[0,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]],"torso.rot.z":[[0,-4],[0.45,4],[0.9,-4]]}},"attack":{"length":1,"loop":false,"tracks":{"armR.rot.x":[[0,-20],[0.4,-170,"out"],[0.5,-170],[0.62,10,"in"],[1,-20]],"foreR.rot.x":[[0,-40],[0.4,-10],[0.62,-5,"in"],[1,-40]],"armL.rot.x":[[0,-30]],"foreL.rot.x":[[0,-60]],"armR.rot.z":[[0,10]],"armL.rot.z":[[0,-6]],"torso.rot.x":[[0,0],[0.4,-10,"out"],[0.62,20,"in"],[1,0]],"hip.pos.y":[[0,0],[0.4,0.03],[0.62,-0.08,"in"],[1,0]],"shinR.rot.x":[[0,0],[0.62,25,"in"],[1,0]],"shinL.rot.x":[[0,0],[0.62,25,"in"],[1,0]]}}}}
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

## 「未來戰爭」怎麼產生的

這套是用一支 Python 程式組出來的（共用骨架、身體、頭盔與動作），想整套改風格時改這支程式最快：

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


def muzzle(bone, at, size=0.16):
    """A flash that is hidden until the attack clip scales it up."""
    return [P(bone, 'gem', (size, size, size * 1.8), at, 'flash', glow=True),
            P(bone, 'gem', (size * 1.6, size * 0.5, size * 0.5), at, 'flash', glow=True, rot=[0, 0, 45])]


def flash_track(t0=0.0, peak=1.0):
    return [[0, 0, 'linear'], [t0, 0, 'linear'], [t0 + 0.02, peak, 'linear'], [t0 + 0.09, peak * 0.6, 'linear'], [t0 + 0.13, 0, 'linear']]


def model(name, bones, parts, anims):
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': anims}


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
