import { track } from "@vercel/analytics";

export type EntryMethod = "button" | "keyboard" | "wheel" | "touch" | "pinch";
// Only these action names may reach analytics. The controls also handle visitor-written
// text, drawing coordinates, and locations, none of which is part of a usage count.
type SceneControl =
  | "look_around"
  | "bounce_ball"
  | "handheld_play"
  | "guestbook_erase"
  | "guestbook_write"
  | "guestbook_turn_page"
  | "desktop_start_menu"
  | "desktop_external_link"
  | "desktop_open_file"
  | "desktop_command"
  | "notepad_edit"
  | "mines_play"
  | "telescope_sight"
  | "telescope_overlay"
  | "telescope_time"
  | "telescope_place"
  | "telescope_tour"
  | "telescope_explore";
let method: EntryMethod | null = null;
let opened = false;
let roomViewed = false;
const actions = new Set<SceneControl>();

export function sceneRequested(source: EntryMethod): void {
  if (method) {
    return;
  }
  method = source;
  track("scene_requested", { method });
}

// Called after a visible frame. A long gesture can render hundreds of frames in one visit.
export function sceneShown(pastMonitor: boolean): void {
  if (!opened) {
    opened = true;
    track("scene_opened", { method });
  }
  if (pastMonitor && !roomViewed) {
    roomViewed = true;
    track("scene_room_viewed", { method });
  }
}

export function sceneClosed(reason: string): void {
  if (opened) {
    track("scene_closed", { reason, roomViewed });
  }
  method = null;
  opened = roomViewed = false;
  actions.clear();
}

/** Count use of a control once per visit, regardless of how many inputs it receives. */
export function usedSceneControl(action: SceneControl): void {
  if (actions.has(action)) {
    return;
  }
  actions.add(action);
  track("scene_interaction", { action });
}
