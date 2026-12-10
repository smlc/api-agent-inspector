import type {
  EgressRecord,
  EgressRecordsDrain,
} from "@api-agent-inspector/execution";
import {
  admitEgressRecord,
  egressRecordByteSize,
  type EgressRecordCounts,
  type EgressRecordOutcome,
} from "../../run/egress_recorder.js";

const EGRESS_RECORD_KEY_PREFIX = "egress-record:";
const EGRESS_RECORD_META_KEY = "egress-record-meta";
const DELETE_BATCH_SIZE = 128;

interface EgressRecordMeta extends EgressRecordCounts {
  seq: number;
  droppedTargetApi: number;
  droppedExternal: number;
}

const emptyMeta: EgressRecordMeta = {
  seq: 0,
  targetApi: 0,
  external: 0,
  totalBytes: 0,
  droppedTargetApi: 0,
  droppedExternal: 0,
};

function recordKey(seq: number): string {
  return `${EGRESS_RECORD_KEY_PREFIX}${String(seq).padStart(10, "0")}`;
}

export class SandboxEgressRecordStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  async append(record: EgressRecord): Promise<EgressRecordOutcome> {
    let outcome: EgressRecordOutcome = "capped";
    await this.storage.transaction(async (tx) => {
      const meta =
        (await tx.get<EgressRecordMeta>(EGRESS_RECORD_META_KEY)) ?? emptyMeta;
      outcome = admitEgressRecord(meta, record);
      if (outcome === "capped") {
        await tx.put<EgressRecordMeta>(EGRESS_RECORD_META_KEY, {
          ...meta,
          droppedTargetApi:
            meta.droppedTargetApi + (record.category === "target_api" ? 1 : 0),
          droppedExternal:
            meta.droppedExternal + (record.category === "external" ? 1 : 0),
        });
        return;
      }
      const seq = meta.seq + 1;
      await tx.put(recordKey(seq), record);
      await tx.put<EgressRecordMeta>(EGRESS_RECORD_META_KEY, {
        seq,
        targetApi: meta.targetApi + (record.category === "target_api" ? 1 : 0),
        external: meta.external + (record.category === "external" ? 1 : 0),
        totalBytes: meta.totalBytes + egressRecordByteSize(record.interaction),
        droppedTargetApi: meta.droppedTargetApi,
        droppedExternal: meta.droppedExternal,
      });
    });
    return outcome;
  }

  async drain(): Promise<EgressRecordsDrain> {
    const meta =
      (await this.storage.get<EgressRecordMeta>(EGRESS_RECORD_META_KEY)) ??
      emptyMeta;
    const records = await this.list();
    await this.clear();
    return {
      records,
      droppedTargetApi: meta.droppedTargetApi,
      droppedExternal: meta.droppedExternal,
    };
  }

  async list(): Promise<EgressRecord[]> {
    const stored = await this.storage.list<EgressRecord>({
      prefix: EGRESS_RECORD_KEY_PREFIX,
    });
    return [...stored.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, record]) => record);
  }

  async clear(): Promise<void> {
    const stored = await this.storage.list({
      prefix: EGRESS_RECORD_KEY_PREFIX,
    });
    const keys = [...stored.keys()];
    for (let index = 0; index < keys.length; index += DELETE_BATCH_SIZE) {
      await this.storage.delete(keys.slice(index, index + DELETE_BATCH_SIZE));
    }
    await this.storage.delete(EGRESS_RECORD_META_KEY);
  }
}

export type { EgressRecordOutcome };
