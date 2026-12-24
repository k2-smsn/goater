// SPRINGS
// A value that is pulled towards a target like a weight on a spring. It starts late, swings past
// the target and settles, which is how arms and clothes move. It is worked out exactly, so it is
// the same at any frame rate and never flies away.

export class Spring {
  value = 0;
  speed = 0;

  // Stiff is how fast it swings, in radians per second. Damped is how soon it settles: 1 never
  // swings past the target.
  private readonly stiff: number;
  private readonly damped: number;

  constructor(stiff: number, damped: number) {
    this.stiff = stiff;
    this.damped = damped;
  }

  follow(target: number, dt: number, stiff = this.stiff): number {
    const damped = Math.min(this.damped, 0.999);
    const slows = damped * stiff;
    const swings = stiff * Math.sqrt(1 - damped ** 2);
    const away = this.value - target;
    const left = Math.exp(-slows * dt);
    const [cos, sin] = [Math.cos(swings * dt), Math.sin(swings * dt)];

    this.value = target + left * (away * cos + ((this.speed + slows * away) / swings) * sin);
    this.speed =
      left * (this.speed * cos - ((slows * this.speed + stiff ** 2 * away) / swings) * sin);

    return this.value;
  }

  rest(value = 0): void {
    this.value = value;
    this.speed = 0;
  }
}
