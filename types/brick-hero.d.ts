/** <brick-hero>: plays a Brick Builder seed as an animated background. Importing this module registers the tag. */
export interface BrickHeroReadyDetail { bricks: number; size: number }
export interface BrickHeroErrorDetail { message: string }

export interface BrickHeroEventMap extends Omit<HTMLElementEventMap, 'error'> {
  ready: CustomEvent<BrickHeroReadyDetail>;
  built: Event;
  error: CustomEvent<BrickHeroErrorDetail>;
}

export declare class BrickHero extends HTMLElement {
  /** Resume the animation (also removes the `paused` attribute). */
  play(): void;
  /** Freeze the animation where it is. */
  pause(): void;
  /** Start the build animation over from an empty plate. */
  restart(): void;
  /** Number of bricks in the current build (0 before it loads). */
  readonly brickCount: number;
  /** How many bricks are on the plate right now. */
  readonly placedCount: number;
  addEventListener<K extends keyof BrickHeroEventMap>(type: K, listener: (this: BrickHero, ev: BrickHeroEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof BrickHeroEventMap>(type: K, listener: (this: BrickHero, ev: BrickHeroEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

declare global {
  interface HTMLElementTagNameMap { 'brick-hero': BrickHero }
}
