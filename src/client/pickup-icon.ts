// Supplies on the ground, told apart at a glance (v0.60.2): a green crate with a white cross
// heals; an orange crate with a bolt is a weapon. (Both were the green cross: a weapon crate
// read as a first-aid kit that "did not work".)
export function drawPickup(g: CanvasRenderingContext2D, c: { x: number; y: number }, r: number, pulse: number, weapon: boolean, item = false): void {
  if (item) {
    // Something to keep and use (v0.61): a blue crate with rings.
    g.fillStyle = `rgba(70,140,235,${0.6 + 0.3 * pulse})`;
    g.strokeStyle = 'rgba(210,235,255,0.95)';
    g.lineWidth = 2;
    g.fillRect(c.x - r, c.y - r, r * 2, r * 2);
    g.strokeRect(c.x - r, c.y - r, r * 2, r * 2);
    g.beginPath(); g.arc(c.x, c.y, r * 0.62, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c.x, c.y, r * 0.25, 0, Math.PI * 2); g.stroke();
    return;
  }
  g.fillStyle = weapon ? `rgba(240,160,60,${0.6 + 0.3 * pulse})` : `rgba(120,230,140,${0.55 + 0.35 * pulse})`;
  g.strokeStyle = weapon ? 'rgba(255,236,200,0.95)' : 'rgba(230,255,230,0.95)';
  g.lineWidth = 2;
  g.fillRect(c.x - r, c.y - r, r * 2, r * 2);
  g.strokeRect(c.x - r, c.y - r, r * 2, r * 2);
  g.fillStyle = weapon ? 'rgba(40,24,6,0.95)' : 'rgba(255,255,255,0.95)';
  if (!weapon) {
    g.fillRect(c.x - r * 0.15, c.y - r * 0.6, r * 0.3, r * 1.2);
    g.fillRect(c.x - r * 0.6, c.y - r * 0.15, r * 1.2, r * 0.3);
    return;
  }
  // A bolt.
  g.beginPath();
  g.moveTo(c.x + r * 0.2, c.y - r * 0.7);
  g.lineTo(c.x - r * 0.45, c.y + r * 0.1);
  g.lineTo(c.x - r * 0.05, c.y + r * 0.1);
  g.lineTo(c.x - r * 0.2, c.y + r * 0.7);
  g.lineTo(c.x + r * 0.45, c.y - r * 0.1);
  g.lineTo(c.x + r * 0.05, c.y - r * 0.1);
  g.closePath();
  g.fill();
}
