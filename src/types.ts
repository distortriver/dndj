export interface Monitor {
  name: string | null;
  position: { x: number; y: number };
  size: { width: number; height: number };
  scaleFactor: number;
}

export interface LinkButton {
  id: string;
  label: string;
  /** Web URL (used when imageMode is false / absent) */
  url: string;
  /** Absolute path to a locally stored image (used when imageMode is true) */
  imagePath?: string;
  /** Whether this button opens a local image instead of a URL */
  imageMode?: boolean;
  /** Rotation in degrees (0, 90, 180, 270). Only used when imageMode is true. */
  imageRotation?: number;
  monitorIndex: number;
  fullscreen: boolean;
}

export interface MusicButton {
  id: string;
  label: string;
  youtubeUrl: string;
}

export interface SceneGroup {
  id: string;
  name: string;
  collapsed: boolean;
  /** Ordered list of LinkButton ids belonging to this group (leaves) */
  buttonIds: string[];
  /** Ordered child sub-groups (arbitrarily deep) */
  children: SceneGroup[];
}

export interface Profile {
  id: string;
  name: string;
  buttons: LinkButton[];
  musicButtons: MusicButton[];
  /** Ordered list of scene groups. Every button must belong to a group. */
  sceneGroups: SceneGroup[];
}
