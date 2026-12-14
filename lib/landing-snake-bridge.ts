/**
 * Zero-allocation shared coordinate bridge connecting the background snake canvas
 * (`FloatingPages`) to the Liquid Type hero text spring physics (`LiquidTypeController`).
 *
 * Avoids React re-renders, DOM attribute writes, or CustomEvent overhead at 120Hz.
 */
export interface LandingSnakeBridgeState {
  x: number;
  y: number;
  active: boolean;
  wake: (() => void) | null;
}

export const landingSnakeBridge: LandingSnakeBridgeState = {
  x: -9999,
  y: -9999,
  active: false,
  wake: null,
};
