// DEBUG OVERLAY
// Shows frame time, draw calls, the seed and what the monster is doing. F3 opens it and R reveals the whole map.

import type { View } from '../render/view.ts';
import type { Simulation } from '../sim/simulation.ts';

const SAMPLES = 240;

export class FrameStats {
  private readonly gaps = new Float32Array(SAMPLES);
  private readonly work = new Float32Array(SAMPLES);
  private count = 0;

  add(gap: number, work: number): void {
    this.gaps[this.count % SAMPLES] = gap;
    this.work[this.count % SAMPLES] = work;
    this.count++;
  }

  summary(): { fps: number; mean: number; p95: number; work: number } {
    const used = Math.min(this.count, SAMPLES);
    if (used === 0) return { fps: 0, mean: 0, p95: 0, work: 0 };
    const sorted = this.gaps.slice(0, used).sort();
    const mean = sorted.reduce((sum, gap) => sum + gap, 0) / used;
    const work = this.work.slice(0, used).reduce((sum, value) => sum + value, 0) / used;
    return { fps: 1000 / mean, mean, p95: sorted[Math.floor(used * 0.95)]!, work };
  }
}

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
      `F3 close, R reveal the map${view.reveal ? ' (on)' : ''}`,
    ].join('\n');
  }
}
