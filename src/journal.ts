import {
  constants as fs,
  closeSync,
  openSync,
  fstatSync,
  readFileSync,
  writeFileSync,
  fsyncSync,
  unlinkSync,
} from "node:fs";
import { dirname } from "node:path";
import { Decimal } from "decimal.js";
import { settings, type Settings } from "./model.js";
import { check, num, positive } from "./types.js";
import { validateTarget, type Target } from "./venues/index.js";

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
export type Event =
  | Header
  | Intent
  | { type: "accepted"; id: string }
  | { type: "observed"; id: string; filled: number; terminal: boolean }
  | { type: "cancel-request"; id: string }
  | { type: "end"; reason: string };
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
export function validId(id: unknown) {
  check(
    typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(id),
    "Invalid exchange order ID",
  );
  return id;
}
export function filled(s: JournalState) {
  return s.orders.reduce((v, o) => v.plus(o.filled), new Decimal(0));
}
export function summary(s: JournalState) {
  const total = filled(s);
  return {
    ...s,
    filledQuantity: total.toNumber(),
    remainingQuantity: s.header
      ? new Decimal(s.header.quantity).minus(total).toNumber()
      : null,
    openOrderIds: s.orders.filter((o) => o.id && !o.terminal).map((o) => o.id!),
    unacknowledgedIntent: s.orders.some((o) => !o.id),
  };
}
export function exposure(s: JournalState) {
  return s.orders.reduce(
    (v, o) => v.plus(new Decimal(o.filled).times(o.price)),
    new Decimal(0),
  );
}
function apply(s: JournalState, e: Event) {
  check(!s.reason, "Journal already complete");
  if (e.type === "start") {
    check(
      !s.header &&
        e.version === 1 &&
        typeof e.live === "boolean" &&
        typeof e.account === "string" &&
        typeof e.symbol === "string" &&
        e.symbol.length > 0 &&
        e.settings &&
        typeof e.settings === "object",
      "Invalid journal header",
    );
    validateTarget(e);
    positive(e.arrivalMid);
    positive(e.contract);
    positive(e.quantity);
    const cfg = settings(e.settings);
    check(cfg.notionalUsd <= cfg.maxNotionalUsd, "Journal exceeds cap");
    s.header = { ...e, settings: cfg };
    return;
  }
  const h = s.header;
  check(h, "Missing journal header");
  const last = s.orders.at(-1),
    active = last && !last.terminal ? last : undefined;
  switch (e.type) {
    case "intent":
      check(
        !active &&
          e.attempt === s.orders.length &&
          typeof e.ioc === "boolean" &&
          (e.ioc
            ? h.settings.fallbackIoc && !!last && !last.ioc
            : e.attempt <= h.settings.maxChases && !last?.ioc),
        "Unexpected intent",
      );
      positive(e.price);
      positive(e.quantity);
      check(
        filled(s).plus(e.quantity).lte(h.quantity) &&
          exposure(s)
            .plus(new Decimal(e.price).times(e.quantity))
            .lte(h.settings.maxNotionalUsd),
        "Journal size or notional cap exceeded",
      );
      s.orders.push({
        type: "intent",
        attempt: e.attempt,
        ioc: e.ioc,
        price: e.price,
        quantity: e.quantity,
        terminal: false,
        filled: 0,
      });
      break;
    case "accepted":
      check(
        active && !active.id && !s.orders.some((o) => o.id === e.id),
        "Unexpected acknowledgement",
      );
      active.id = validId(e.id);
      break;
    case "observed":
      check(
        active?.id &&
          active.id === e.id &&
          typeof e.terminal === "boolean" &&
          num(e.filled) >= active.filled &&
          e.filled <= active.quantity,
        "Invalid cumulative fill",
      );
      active.filled = e.filled;
      active.terminal = e.terminal;
      break;
    case "cancel-request":
      check(active?.id && active.id === e.id, "Unowned cancellation");
      break;
    case "end":
      check(
        !active && typeof e.reason === "string" && e.reason,
        "Cannot close journal",
      );
      s.reason = e.reason;
      break;
    default:
      throw new Error("Unrecognized journal event");
  }
}
function privateFile(fd: number) {
  const stat = fstatSync(fd);
  check(
    stat.isFile() &&
      stat.nlink === 1 &&
      (stat.mode & 0o077) === 0 &&
      (process.getuid === undefined || stat.uid === process.getuid()),
    "Journal must be a private regular file owned by the current user",
  );
}
function load(fd: number) {
  privateFile(fd);
  const data = readFileSync(fd, "utf8"),
    s: JournalState = { orders: [] };
  check(!data || data.endsWith("\n"), "Incomplete journal record");
  for (const line of data.split("\n").slice(0, -1)) {
    apply(s, JSON.parse(line));
  }
  return s;
}
export function status(path: string) {
  const fd = openSync(path, fs.O_RDONLY | fs.O_NOFOLLOW);
  try {
    return summary(load(fd));
  } finally {
    closeSync(fd);
  }
}
export interface Writer {
  state: JournalState;
  append(e: Event): void;
}
export async function locked<T>(
  path: string,
  resume: boolean,
  fn: (j: Writer) => Promise<T>,
) {
  const lock = path + ".lock",
    lf = openSync(lock, "wx", 0o600);
  try {
    writeFileSync(lf, String(process.pid) + "\n");
    fsyncSync(lf);
    const fd = openSync(
      path,
      fs.O_RDWR |
        fs.O_APPEND |
        fs.O_NOFOLLOW |
        (resume ? 0 : fs.O_CREAT | fs.O_EXCL),
      0o600,
    );
    try {
      const state = load(fd);
      if (resume) check(state.header, "Empty journal");
      if (!resume) {
        const dir = openSync(dirname(path), "r");
        try {
          fsyncSync(dir);
        } finally {
          closeSync(dir);
        }
      }
      const append = (e: Event) => {
        apply(state, e);
        writeFileSync(
          fd,
          JSON.stringify({
            ...e,
            ...(e.type === "observed"
              ? { cumulativeFilled: filled(state).toNumber() }
              : {}),
            ...(e.type === "intent"
              ? {
                  stage: e.ioc
                    ? "fallback-ioc"
                    : e.attempt
                      ? "chase"
                      : "initial",
                }
              : {}),
            time: new Date().toISOString(),
          }) + "\n",
        );
        fsyncSync(fd);
      };
      return await fn({ state, append });
    } catch (error) {
      // Only a new, empty file can predate the first durable event.
      if (!resume && fstatSync(fd).size === 0) unlinkSync(path);
      throw error;
    } finally {
      closeSync(fd);
    }
  } finally {
    closeSync(lf);
    unlinkSync(lock);
  }
}
