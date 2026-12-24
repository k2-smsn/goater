// DEBUG OVERLAY
// Shows frame time, draw calls, the seed and what the monster is doing. F3 opens it and R reveals
// the whole map.

import type { FrameStats } from '../render/frameStats.ts';
import type { View } from '../render/view.ts';
import type { Simulation } from '../sim/simulation.ts';

export class DebugOverlay {
  open = false;

  private readonly box: HTMLPreElement;
  private wait = 0;

  constructor(parent: HTMLElement) {
    this.box = document.createElement('pre');
    this.box.className = 'debug';
    this.box.hidden = true;
    parent.append(this.box);
  }

  toggle(): void {
    this.open = !this.open;
    this.box.hidden = !this.open;
  }

  update(sim: Simulation, view: View, stats: FrameStats, dt: number): void {
    this.wait -= dt;
    if (!this.open || this.wait > 0) return;

    this.wait = 0.25;
    const { monster, player, herds, layout } = sim;
    const frame = stats.summary();
    const { calls, triangles } = view.renderer.info.render;
    const away = Math.hypot(monster.x - player.x, monster.z - player.z);
    const size = view.renderer.domElement;

    this.box.textContent = [
      `frame   ${frame.mean.toFixed(1)} ms (${frame.fps.toFixed(0)} fps), slowest 5% ${frame.p95.toFixed(1)} ms, script ${frame.work.toFixed(1)} ms`,
      `draw    ${calls} calls, ${(triangles / 1000).toFixed(0)}k triangles, ${size.width} x ${size.height}`,
      `seed    ${layout.seed}, night ${layout.rules.night}, layout try ${layout.attempts}`,
      `monster ${monster.state}, ${away.toFixed(1)} m away, alert ${monster.alert.toFixed(2)}`,
      `herds   ${herds.map((herd) => `${herd.goats.length} ${herd.state} ${herd.bar.toFixed(2)}`).join(' | ')}`,
      `player  ${player.gait}${player.hidden ? ', hidden' : ''}, battery ${player.battery.toFixed(2)}, time ${sim.time.toFixed(0)} s`,
      `F3 close, R reveal the map${view.eyesight.reveal ? ' (on)' : ''}`,
    ].join('\n');
  }
}
