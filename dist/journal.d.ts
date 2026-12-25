import { Decimal } from "decimal.js";
import { type Settings } from "./model.js";
import { type Target } from "./venues/index.js";
export interface Header extends Target {
    type: "start";
    version: 1;
    live: boolean;
    account: string;
    settings: Settings;
    symbol: string;
    arrivalMid: number;
    quantity: number;
    contract: number;
}
export interface Intent {
    type: "intent";
    attempt: number;
    ioc: boolean;
    price: number;
    quantity: number;
}
export type Event = Header | Intent | {
    type: "accepted";
    id: string;
} | {
    type: "observed";
    id: string;
    filled: number;
    terminal: boolean;
} | {
    type: "cancel-request";
    id: string;
} | {
    type: "end";
    reason: string;
};
export interface Owned extends Intent {
    id?: string;
    filled: number;
    terminal: boolean;
}
export interface JournalState {
    header?: Header;
    orders: Owned[];
    reason?: string;
}
export declare function validId(id: unknown): string;
export declare function filled(s: JournalState): Decimal;
export declare function summary(s: JournalState): {
    filledQuantity: number;
    remainingQuantity: number | null;
    openOrderIds: string[];
    unacknowledgedIntent: boolean;
    header?: Header;
    orders: Owned[];
    reason?: string;
};
export declare function exposure(s: JournalState): Decimal;
export declare function status(path: string): {
    filledQuantity: number;
    remainingQuantity: number | null;
    openOrderIds: string[];
    unacknowledgedIntent: boolean;
    header?: Header;
    orders: Owned[];
    reason?: string;
};
export interface Writer {
    state: JournalState;
    append(e: Event): void;
}
export declare function locked<T>(path: string, resume: boolean, fn: (j: Writer) => Promise<T>): Promise<T>;
