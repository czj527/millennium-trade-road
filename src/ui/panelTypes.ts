import type { ImportSaveResult } from '../core/save';
import type { Command, GameState } from '../core/types';
import type { AmbienceId } from '../render/lighting';

export type DrawerTab =
  | 'market'
  | 'factory'
  | 'rocket'
  | 'stocks'
  | 'room'
  | 'book'
  | 'options';

export type CameraMode = 'follow' | 'corridor';

export interface PanelCtx {
  state: GameState;
  act(cmd: Command): boolean;
  compact(): boolean;
  reducedMotion(): boolean;
  ambience(): AmbienceId;
  notify(msg: string): void;
  setCamera(c: CameraMode, temp?: boolean): void;
  requestImport(result: ImportSaveResult): void;
}

export interface PanelModule {
  mount(host: HTMLElement, ctx: PanelCtx): void;
  update(): void;
  unmount(): void;
}
