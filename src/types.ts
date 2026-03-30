export interface Monitor {
  name: string | null;
  position: { x: number; y: number };
  size: { width: number; height: number };
  scaleFactor: number;
}

export interface LinkButton {
  id: string;
  label: string;
  url: string;
  monitorIndex: number;
  fullscreen: boolean;
}
