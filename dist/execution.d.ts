import { type Writer, type Header } from "./journal.js";
import { type Settings } from "./model.js";
import { type Venue } from "./types.js";
import { type Target } from "./venues/index.js";
export interface RunOptions {
    journal: string;
    resume?: boolean;
    live?: boolean;
    confirmLive?: boolean;
    settings?: Partial<Settings>;
}
export declare function drive(j: Writer, v: Venue, h: Header): Promise<import("./journal.js").JournalState>;
export declare function execute(t: Target, o: RunOptions): Promise<import("./journal.js").JournalState>;
export declare function cancel(o: RunOptions): Promise<import("./journal.js").JournalState>;
