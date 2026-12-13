/// <reference types="vite/client" />
import type { KitApi } from '../../preload/api';

declare global {
  interface Window {
    api: KitApi;
  }
}
