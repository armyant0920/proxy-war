import { describe, expect, it } from 'vitest';
import { GESTURE, GestureRecognizer } from '../src/client/gestures';

function rec() {
  const log: string[] = [];
  const g = new GestureRecognizer({
    tap: (x, y) => log.push(`tap ${x},${y}`),
    pan: (dx, dy) => log.push(`pan ${Math.round(dx)},${Math.round(dy)}`),
    zoom: (_x, _y, f) => log.push(`zoom ${f.toFixed(2)}`),
    box: (p, x, y) => log.push(`box ${p} ${x},${y}`),
  });
  return { g, log };
}

describe('touch gestures on the map', () => {
  it('a quick touch that does not move is a tap', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.move(1, 104, 102, 50); // within the slop
    g.up(1, 104, 102, 120);
    expect(log).toEqual(['tap 100,100']);
  });

  it('dragging one finger moves the camera, by how far the finger moved', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.move(1, 130, 100, 60);
    g.move(1, 150, 90, 80);
    g.up(1, 150, 90, 120);
    expect(log).toEqual(['pan 30,0', 'pan 20,-10']);
  });

  it('holding still, then dragging, draws a selection box', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.tick(GESTURE.holdMs + 1);
    g.move(1, 200, 160, GESTURE.holdMs + 50);
    g.up(1, 200, 160, GESTURE.holdMs + 90);
    expect(log).toEqual(['box start 100,100', 'box move 100,100', 'box move 200,160', 'box end 200,160']);
  });

  it('a long still press that is released is not a tap (no accidental order)', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.up(1, 100, 100, GESTURE.tapMs + 10);
    expect(log).toEqual([]);
  });

  it('two fingers pinch to zoom and pan together; lifting one does not start a pan or a tap', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.down(2, 200, 100, 10);
    g.move(2, 300, 100, 30); // spread: twice as far apart, midpoint moves right by 50
    g.up(1, 100, 100, 60);
    g.move(2, 340, 100, 80);
    g.up(2, 340, 100, 100);
    expect(log).toEqual(['pan 50,0', 'zoom 2.00']);
    expect(g.state).toBe('idle');
  });

  it('a second finger during a selection box cancels the box', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0);
    g.tick(GESTURE.holdMs + 1);
    g.down(2, 300, 300, GESTURE.holdMs + 20);
    expect(log).toContain('box cancel 300,300');
    expect(g.state).toBe('pinch');
  });
});
