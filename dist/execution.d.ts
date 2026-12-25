import { type Writer, type Header, type Owned } from "./journal.js";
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
export declare function drive(j: Writer, v: Venue, h: Header): Promise<{
    filledQuantity: number;
    remainingQuantity: number | null;
    openOrderIds: string[];
    unacknowledgedIntent: boolean;
    header?: Header;
    orders: Owned[];
    reason?: string;
}>;
export declare function execute(t: Target, o: RunOptions): Promise<{
    filledQuantity: number;
    remainingQuantity: number | null;
    openOrderIds: string[];
    unacknowledgedIntent: boolean;
    header?: Header;
    orders: Owned[];
    reason?: string;
}>;
export declare function cancel(o: RunOptions): Promise<{
    filledQuantity: number;
    remainingQuantity: number | null;
    openOrderIds: string[];
    unacknowledgedIntent: boolean;
    header?: Header;
    orders: Owned[];
    reason?: string;
}>;
