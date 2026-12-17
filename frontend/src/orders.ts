import { createPublicClient, decodeEventLog, http, type Address } from "viem";
import { publicClient } from "./chain";
import { LOG_RPC_URL, LOG_SCAN_BLOCKS, TRIGGER_ADDRESS } from "./config";
import { ghostlineAbi } from "./abi";

export interface OrderMeta {
  id: bigint;
  owner: Address;
  lastPublicPrice: bigint;
  checkCount: bigint;
  exists: boolean;
  firedRevealed: boolean;
  expiry: bigint;
}

export interface OrderHandles {
  trigger: string;
  size: string;
  direction: string;
  active: string;
  everFired: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const read = (functionName: string, args: unknown[] = []) =>
  (publicClient as any).readContract({
    address: TRIGGER_ADDRESS,
    abi: ghostlineAbi,
    functionName,
    args,
  });

export async function fetchNextOrderId(): Promise<bigint> {
  return (await read("nextOrderId")) as bigint;
}

export async function fetchOrderMeta(id: bigint): Promise<OrderMeta> {
  const r = (await read("orderMeta", [id])) as unknown[];
  // v2 exact: (owner, expiry, lastPublicPrice, lastCheckTimestamp,
  //             checkCount, exists, firedRevealed)
  return {
    id,
    owner: r[0] as Address,
    expiry: BigInt(r[1] as bigint),
    lastPublicPrice: BigInt(r[2] as bigint),
    checkCount: BigInt(r[4] as bigint),
    exists: Boolean(r[5]),
    firedRevealed: Boolean(r[6]),
  };
}

export async function fetchHandles(id: bigint): Promise<OrderHandles> {
  const [trigger, size, direction, active, everFired] = await Promise.all([
    read("triggerHandle", [id]),
    read("sizeHandle", [id]),
    read("directionHandle", [id]),
    read("activeHandle", [id]),
    read("everFiredHandle", [id]),
  ]);
  return { trigger, size, direction, active, everFired } as OrderHandles;
}

/** All existing orders via nextOrderId + orderMeta scan (small N on testnet). */
export async function fetchAllOrders(limit = 50): Promise<OrderMeta[]> {
  const next = await fetchNextOrderId();
  const ids: bigint[] = [];
  for (let i = next - 1n; i >= 1n && ids.length < limit; i--) ids.push(i);
  const metas = await Promise.all(ids.map((id) => fetchOrderMeta(id).catch(() => null)));
  return metas.filter((m): m is OrderMeta => !!m && m.exists);
}

export interface ChainEvent {
  kind: "created" | "checked" | "cancelled" | "revealed";
  orderId: bigint;
  actor?: string;
  publicPrice?: bigint;
  checkCount?: bigint;
  fired?: boolean;
  blockNumber: bigint;
  txHash: string;
}

const logClient = createPublicClient({ transport: http(LOG_RPC_URL) });

const KIND_BY_EVENT: Record<string, ChainEvent["kind"]> = {
  OrderCreated: "created",
  Checked: "checked",
  Cancelled: "cancelled",
  FiredRevealed: "revealed",
};

/** Recent public events straight from RPC logs — no wallet, no indexer.
 *  Chunked address-only scan (see LOG_RPC_URL note in config.ts). */
export async function fetchRecentEvents(): Promise<ChainEvent[]> {
  const head = await logClient.getBlockNumber();
  const start = head > LOG_SCAN_BLOCKS ? head - LOG_SCAN_BLOCKS : 0n;
  const CHUNK = 9_000n;
  const events: ChainEvent[] = [];
  for (let from = head; from >= start; from -= CHUNK) {
    const to = from;
    const lo = from > start + CHUNK ? from - CHUNK + 1n : start;
    const logs = await logClient.getLogs({
      address: TRIGGER_ADDRESS, fromBlock: lo, toBlock: to,
    }).catch(() => []);
    for (const log of logs) {
      try {
        const decoded = decodeEventLog({
          abi: ghostlineAbi, data: log.data, topics: log.topics,
        }) as { eventName: string; args: Record<string, unknown> };
        const kind = KIND_BY_EVENT[decoded.eventName];
        if (!kind) continue;
        const a = decoded.args;
        events.push({
          kind,
          orderId: BigInt(a.orderId as bigint),
          actor: (a.owner ?? a.keeper) as string | undefined,
          publicPrice: a.publicPrice != null ? BigInt(a.publicPrice as bigint) : undefined,
          checkCount: a.checkCount != null ? BigInt(a.checkCount as bigint) : undefined,
          fired: a.fired as boolean | undefined,
          blockNumber: BigInt(log.blockNumber ?? 0n),
          txHash: log.transactionHash ?? "",
        });
      } catch { /* foreign log shape — skip */ }
    }
    if (lo === start || events.length >= 40) break;
  }
  return events.sort((a, b) => Number(b.blockNumber - a.blockNumber)).slice(0, 40);
}
