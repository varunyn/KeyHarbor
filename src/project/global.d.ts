import type { KeyHarborBridge } from "./bridge";

declare global {
  interface Window {
    keyharbor: KeyHarborBridge;
    platform: string;
    isDev: boolean;
  }
}
