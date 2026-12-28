/**
 * The dragon bar, drawn in code. It sits above the reels in place of the bowl.
 *
 * Base game and free games: a gold-framed bar that fills with glowing gold
 * from the dragon's head. Coins and frames that land send sparks into it and
 * it may creep up at random, and it never goes down until a Hold & Spin
 * ends, when it resets to 25%: a tease only, it decides nothing. When the
 * engine's random trigger fires, the bar fills to the top.
 *
 * Hold & Spin: the bar becomes six jade pearl sockets that light one by one
 * with imperial coins, under a medallion counting the coins collected.
 */
import { Container, FillGradient, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { C, DESIGN_W, FONT_TITLE, FONT_UI } from '../art/theme.ts';
import { easeInOutSine, easeOutBack, easeOutCubic, type Anim } from './anim.ts';

export const BAR_Y = 712;
const BAR_W = 520;
const BAR_H = 40;
const HEAD_W = 96;
/** Left edge of the bar body (the dragon's head sits to its left). */
const BODY_X = -BAR_W / 2 + HEAD_W / 2;
const BODY_W = BAR_W - HEAD_W / 2;
const PEARLS = 6;
/** Where the gold starts, and where it resets to after Hold & Spin. */
const RESET_LEVEL = 0.25;
/** The gold never reaches the top on its own: only the random trigger fills it. */
const TEASE_MAX = 0.92;

const lin = (stops: [number, number][], horizontal = false) =>
  new FillGradient({
    type: 'linear', start: { x: 0, y: 0 }, end: horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 },
    colorStops: stops.map(([offset, color]) => ({ offset, color })), textureSpace: 'local',
  });

export class DragonBar extends Container {
  private readonly halo: Sprite;
  private readonly fill = new Graphics();
  private readonly shine = new Graphics();
  private readonly pearlLayer = new Container();
  private readonly pearls: Graphics[] = [];
  private readonly medallion = new Container();
  private readonly count: Text;
  private readonly fillLayer = new Container();
  private level = RESET_LEVEL;
  private glowLevel = 0;
  private lit = 0;
  private shimmer = 0;

  constructor(glow: Texture, private readonly anim: Anim) {
    super();
    this.position.set(DESIGN_W / 2, BAR_Y);

    this.halo = new Sprite(glow);
    this.halo.anchor.set(0.5);
    this.halo.tint = 0xffc94a;
    this.halo.scale.set(9, 1.6);
    this.halo.blendMode = 'add';
    this.halo.alpha = 0.2;

    this.fillLayer.addChild(this.fill, this.shine);
    this.drawPearls();
    this.count = new Text({ text: '0', style: { fontFamily: FONT_TITLE, fontSize: 30, fontWeight: '900', fill: C.goldLight, stroke: { color: C.ink, width: 5 } } });
    this.count.anchor.set(0.5);
    this.drawMedallion();
    this.pearlLayer.visible = false;
    this.medallion.visible = false;

    this.addChild(this.halo, this.drawTrough(), this.fillLayer, this.pearlLayer, this.drawFrame(), this.drawHead(), this.medallion);

    anim.loop((dt) => {
      this.shimmer += dt / 1000;
      this.glowLevel = Math.max(0, this.glowLevel - dt / 700);
      this.halo.alpha = 0.16 + 0.05 * Math.sin(this.shimmer * 2.2) + 0.45 * this.glowLevel + 0.25 * this.level;
      this.drawFill();
      this.pearls.forEach((p, i) => { if (i < this.lit) p.alpha = 0.85 + 0.15 * Math.sin(this.shimmer * 4 + i); });
    });
    this.drawFill();
  }

  /** Where sparks fly to (in the parent's coordinates): the leading edge of the gold. */
  get target() {
    return { x: this.x + BODY_X + Math.max(30, BODY_W * this.level), y: this.y };
  }

  /** Point on the bar under the dragon's mouth, where top-up items fly from. */
  get mouth() {
    return { x: this.x - BAR_W / 2 + HEAD_W * 0.7, y: this.y };
  }

  private drawTrough(): Graphics {
    return new Graphics()
      .roundRect(BODY_X, -BAR_H / 2, BODY_W, BAR_H, BAR_H / 2).fill(lin([[0, 0x1a0406], [1, 0x3a0a0e]]))
      .roundRect(BODY_X + 4, -BAR_H / 2 + 4, BODY_W - 8, BAR_H - 8, BAR_H / 2 - 4).stroke({ width: 1.5, color: 0x000000, alpha: 0.6 });
  }

  private drawFrame(): Graphics {
    const g = new Graphics()
      .roundRect(BODY_X - 4, -BAR_H / 2 - 4, BODY_W + 8, BAR_H + 8, BAR_H / 2 + 4).stroke({ width: 6, color: C.gold })
      .roundRect(BODY_X - 7, -BAR_H / 2 - 7, BODY_W + 14, BAR_H + 14, BAR_H / 2 + 7).stroke({ width: 1.5, color: 0x6b4510 })
      .roundRect(BODY_X - 1, -BAR_H / 2 - 1, BODY_W + 2, BAR_H + 2, BAR_H / 2 + 1).stroke({ width: 1.5, color: C.goldLight, alpha: 0.8 });
    // Scale ridges along the top, like the dragon's back running down the bar
    for (let i = 0; i < 9; i++) {
      const x = BODY_X + 50 + i * ((BODY_W - 90) / 8);
      g.moveTo(x - 9, -BAR_H / 2 - 5).lineTo(x, -BAR_H / 2 - 15).lineTo(x + 9, -BAR_H / 2 - 5).closePath()
        .fill(lin([[0, C.goldLight], [1, C.goldDark]])).stroke({ width: 1, color: 0x6b4510 });
    }
    // Tail flourish at the right end
    const tx = BODY_X + BODY_W + 4;
    g.moveTo(tx - 6, -14).bezierCurveTo(tx + 22, -30, tx + 30, 4, tx + 10, 10)
      .bezierCurveTo(tx + 22, -2, tx + 12, -16, tx - 4, -6).closePath().fill(lin([[0, C.goldLight], [1, C.goldDark]]))
      .stroke({ width: 1.5, color: 0x6b4510 });
    return g;
  }

  private drawHead(): Container {
    const c = new Container();
    const hx = -BAR_W / 2 + 6;
    const gold = lin([[0, C.goldLight], [0.45, C.gold], [1, C.goldDark]]);
    const g = new Graphics();
    // Mane behind the head
    g.moveTo(hx + 40, -38).bezierCurveTo(hx + 70, -44, hx + 92, -30, hx + 96, -10)
      .lineTo(hx + 96, 14).bezierCurveTo(hx + 88, 34, hx + 64, 42, hx + 44, 36).closePath().fill(lin([[0, 0xe0402a], [1, 0x7a0d12]]))
      .stroke({ width: 1.5, color: 0x4a0808 });
    // Head: long snout pointing right along the bar, open jaw
    g.moveTo(hx + 8, -6).bezierCurveTo(hx + 10, -30, hx + 40, -34, hx + 62, -24)
      .lineTo(hx + 98, -14).bezierCurveTo(hx + 104, -12, hx + 104, -4, hx + 98, -3)
      .lineTo(hx + 66, -2).lineTo(hx + 96, 8).bezierCurveTo(hx + 100, 12, hx + 96, 18, hx + 90, 16)
      .lineTo(hx + 56, 14).bezierCurveTo(hx + 36, 28, hx + 10, 22, hx + 8, -6).closePath()
      .fill(gold).stroke({ width: 2, color: 0x6b4510 });
    // Horns
    g.moveTo(hx + 30, -28).bezierCurveTo(hx + 18, -46, hx + 4, -50, hx - 6, -46)
      .bezierCurveTo(hx + 8, -42, hx + 18, -36, hx + 24, -24).closePath().fill(gold).stroke({ width: 1.5, color: 0x6b4510 });
    // Eye, brow and nostril
    g.ellipse(hx + 44, -16, 7, 5).fill(0xffffff).circle(hx + 45, -16, 3.2).fill(C.red).circle(hx + 46, -17, 1).fill(0xffffff);
    g.moveTo(hx + 34, -24).lineTo(hx + 56, -22).stroke({ width: 2.5, color: 0x6b4510 });
    g.circle(hx + 92, -10, 2).fill(0x6b4510);
    // Teeth
    for (let i = 0; i < 4; i++) g.moveTo(hx + 68 + i * 7, -3).lineTo(hx + 71 + i * 7, 2).lineTo(hx + 74 + i * 7, -2).fill(C.cream);
    // Whiskers trailing back
    g.moveTo(hx + 94, -14).bezierCurveTo(hx + 110, -40, hx + 70, -56, hx + 60, -46).stroke({ width: 2, color: C.goldLight });
    g.moveTo(hx + 90, 16).bezierCurveTo(hx + 106, 40, hx + 66, 50, hx + 54, 40).stroke({ width: 2, color: C.goldLight });
    // Pearl held in the jaw
    g.circle(hx + 84, 4, 7).fill(lin([[0, 0xffffff], [1, 0xffd36a]])).circle(hx + 84, 4, 7).stroke({ width: 1.2, color: 0x8a5a14 });
    c.addChild(g);
    return c;
  }

  private drawPearls() {
    // Sockets run from just past the dragon's jaw to the tail.
    const x0 = -BAR_W / 2 + HEAD_W + 14;
    const x1 = BODY_X + BODY_W - 14;
    const gap = (x1 - x0) / PEARLS;
    for (let i = 0; i < PEARLS; i++) {
      const x = x0 + gap * (i + 0.5);
      const socket = new Graphics()
        .circle(x, 0, 15).fill(0x0a1a12).circle(x, 0, 15).stroke({ width: 3, color: C.goldDark })
        .circle(x, 0, 17).stroke({ width: 1.5, color: C.gold });
      const pearl = new Graphics()
        .circle(x, 0, 17).fill({ color: 0x3fffc0, alpha: 0.25 })
        .circle(x, 0, 12.5).fill(lin([[0, 0xd8fff0], [0.5, 0x3fd0a0], [1, 0x0d5a42]]))
        .circle(x - 4, -4, 3.5).fill({ color: 0xffffff, alpha: 0.85 });
      pearl.pivot.set(x, 0);
      pearl.position.set(x, 0);
      pearl.visible = false;
      this.pearls.push(pearl);
      this.pearlLayer.addChild(socket, pearl);
    }
  }

  private drawMedallion() {
    const g = new Graphics()
      .circle(0, 0, 50).fill({ color: 0x000000, alpha: 0.4 })
      .circle(0, 0, 46).fill(lin([[0, C.redDark], [1, 0x2a0406]]))
      .circle(0, 0, 46).stroke({ width: 4, color: C.gold })
      .circle(0, 0, 40).stroke({ width: 1.5, color: C.goldLight, alpha: 0.7 });
    const label = new Text({ text: 'COLLECTED', style: { fontFamily: FONT_UI, fontSize: 10, fontWeight: '800', fill: C.gold, letterSpacing: 0.5 } });
    label.anchor.set(0.5);
    label.y = 18;
    this.count.y = -6;
    this.medallion.addChild(g, this.count, label);
    this.medallion.position.set(0, -82);
  }

  private drawFill() {
    const w = Math.max(0, (BODY_W - 8) * this.level);
    const g = this.fill.clear();
    const sh = this.shine.clear();
    if (w <= 1) return;
    const x = BODY_X + 4, y = -BAR_H / 2 + 4, h = BAR_H - 8;
    g.roundRect(x, y, w, h, h / 2).fill(lin([[0, 0xffe58a], [0.5, 0xf0a020], [1, 0x8a4a08]]));
    // a slow highlight sweeping along the gold
    const sx = x + ((this.shimmer * 120) % Math.max(w, 1));
    sh.roundRect(x, y + 3, w, 6, 3).fill({ color: 0xffffff, alpha: 0.35 });
    if (w > 30) sh.circle(Math.min(sx, x + w - 8), 0, 10).fill({ color: 0xffffff, alpha: 0.25 });
    sh.circle(x + w - 4, 0, h / 2 + 4).fill({ color: 0xfff1b8, alpha: 0.25 + 0.25 * this.glowLevel });
  }

  private tweenLevel(to: number, ms: number) {
    const from = this.level;
    return this.anim.tween(ms, (t) => { this.level = from + (to - from) * t; }, easeOutCubic);
  }

  /**
   * A spark reached the bar: the gold may creep up a random amount (a tease
   * only). It never goes down here; it resets only after Hold & Spin.
   */
  absorb() {
    this.glowLevel = Math.min(1, this.glowLevel + 0.6);
    if (Math.random() < 0.4) return;
    const to = Math.min(TEASE_MAX, this.level + 0.02 + Math.random() * 0.06);
    if (to > this.level) void this.tweenLevel(to, 380);
  }

  /** The random trigger fired: fill to the top and flash. */
  async fillUp(turbo: boolean) {
    await this.tweenLevel(1, turbo ? 250 : 700);
    this.glowLevel = 1;
    await this.anim.tween(turbo ? 200 : 500, (t) => this.scale.set(1 + 0.05 * Math.sin(t * Math.PI)), easeInOutSine);
  }

  /** Switch between the filling bar (base game, free games) and the pearl sockets (Hold & Spin). */
  setHoldMode(on: boolean) {
    this.fillLayer.visible = !on;
    this.pearlLayer.visible = on;
    this.medallion.visible = on;
    if (on) { this.setPearls(0, true); this.setCollected(0); }
    else { this.level = RESET_LEVEL; this.scale.set(1); }
  }

  setCollected(n: number) {
    this.count.text = String(n);
  }

  /** Lights the first `n` pearls (at most six); newly lit ones pop. */
  setPearls(n: number, instant = false) {
    const target = Math.min(PEARLS, n);
    this.pearls.forEach((p, i) => {
      const on = i < target;
      if (on && !p.visible && !instant) {
        p.visible = true;
        void this.anim.tween(380, (t) => p.scale.set(0.3 + 0.7 * t), easeOutBack);
      } else {
        p.visible = on;
        p.scale.set(1);
      }
    });
    this.lit = target;
  }

  /** All six lit: they flash together before Encore. */
  async flashPearls(turbo: boolean) {
    this.glowLevel = 1;
    await this.anim.tween(turbo ? 300 : 1000, (t) => {
      const s = 1 + 0.3 * Math.sin(t * Math.PI * 4) ** 2;
      for (const p of this.pearls) p.scale.set(s);
    }, easeInOutSine);
    for (const p of this.pearls) p.scale.set(1);
  }
}
