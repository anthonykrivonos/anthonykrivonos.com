import type { IconName } from "../icons.ts";
import type { Entry } from "./files.ts";
import type { Host, SiteFiles } from "./host.ts";
import type { Menus } from "./menus.ts";
import type { Windows } from "./windows.ts";

export interface Message {
  title: string;
  icon: IconName;
  /** Paragraphs are separated by blank lines. */
  text: string;
  /** The first is the default. Just "OK" if none are given. */
  buttons?: string[];
}

/** What every program is handed: the screen, the disks, and the rest of the system. */
export interface Os {
  host: Host;
  site: SiteFiles;
  /** My Computer: the root of the disks. */
  root: Entry;
  menus: Menus;
  windows: Windows;
  /** Starts a program by name. False if there is no such program. */
  run: (program: string, argument?: string) => boolean;
  /** Opens a file or folder the way a double-click would. */
  open: (entry: Entry, path: string[]) => void;
  /** Shows one of this site's pages in the browser. */
  browse: (path: string) => void;
  /** Offers to open, in a new tab, an address this computer cannot show. */
  leave: (url: string) => void;
  /** Shows a message and resolves with the label of the button that was pressed. */
  message: (message: Message) => Promise<string>;
}
