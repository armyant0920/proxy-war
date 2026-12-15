# 美術方向範本（原型）

三個美術方向各一個範本，播放同一場腳本化的小戰鬥（`src/scene.js`），方便直接比較。不是遊戲本體的程式碼，也不受 `src/sim/` 的確定性規則約束。

- `src/vector.js`：向量幾何（Canvas 2D）
- `src/pixel.js` + `pixsrc.py`：像素（調色盤＋零件＋動畫軌；`python3 pixsrc.py --sheet` 重新產生 `src/pixeldata.js` 與預覽圖）
- `src/gpu.js`：3D（WebGPU、WGSL、陰影貼圖、實例化）
- `src/editor.*`：像素精靈編輯器（改零件、從圖片匯入、匯出 JSON）

`python3 build.py` 產生單檔 `out/index.html`。發布在 artifact「proxy-war 美術範本」。
