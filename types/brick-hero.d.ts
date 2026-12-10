/** <brick-hero>: plays a Brick Builder seed as an animated background. Importing this module registers the tag. */
export interface BrickHeroReadyDetail { bricks: number; size: number }
export interface BrickHeroErrorDetail { message: string }

export declare class BrickHero extends HTMLElement {
  /** Resume the animation (also removes the `paused` attribute). */
  play(): void;
  /** Freeze the animation where it is. */
  pause(): void;
  /** Start the build animation over from an empty plate. */
  restart(): void;
}

declare global {
  interface HTMLElementTagNameMap { 'brick-hero': BrickHero }
  interface HTMLElementEventMap {
    ready: CustomEvent<BrickHeroReadyDetail>;
    built: Event;
  }
}
