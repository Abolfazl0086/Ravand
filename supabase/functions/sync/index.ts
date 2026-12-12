import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function isUuid(v: unknown): v is string {
  return typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}
function isCursor(v: unknown): v is string {
  return typeof v === "string" && /^(0|[1-9][0-9]{0,18})$/.test(v);
}
function decodeBase64(v: unknown, minBytes: number, maxBytes: number): Uint8Array {
  if (typeof v !== "string" || v.length > Math.ceil(maxBytes * 4 / 3) + 8) throw new Error("invalid_base64");
  let binary: string;
  try { binary = atob(v); } catch { throw new Error("invalid_base64"); }
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  if (bytes.length < minBytes || bytes.length > maxBytes ||
      btoa(String.fromCharCode(...bytes)) !== v) throw new Error("invalid_base64_length_or_encoding");
  return bytes;
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const raw = await req.text();
    if (raw.length > 1_500_000) return json({ error: "request_too_large" }, 413);
    const body = JSON.parse(raw);

    const token = req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json({ error: "authentication_required" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) {
      console.error("Sync function environment is incomplete");
      return json({ error: "server_configuration_error" }, 500);
    }

    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "invalid_session" }, 401);
    const userId = authData.user.id;

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (!isUuid(body?.deviceId)) return json({ error: "invalid_device_id" }, 400);

    if (body.action === "pull") {
      if (!isCursor(body.cursor ?? "0")) return json({ error: "invalid_cursor" }, 400);
      if (body.upperBound !== undefined && body.upperBound !== null && !isCursor(body.upperBound)) {
        return json({ error: "invalid_upper_bound" }, 400);
      }
      const { data, error } = await admin.rpc("pull_sync_changes", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_cursor: body.cursor ?? "0",
        p_upper_bound: body.upperBound ?? null,
        p_limit: Number.isInteger(body.limit) ? body.limit : 200,
      });
      if (error) {
        console.error("Sync pull rejected:", error.code ?? "database_error");
        return json({ error: error.message?.includes("sync_device_not_active") ? "device_not_active" : "sync_pull_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "ack") {
      if (!isCursor(body.cursor)) return json({ error: "invalid_cursor" }, 400);
      const { data, error } = await admin.rpc("ack_sync_cursor", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_cursor: body.cursor,
      });
      if (error) {
        console.error("Sync acknowledgement rejected:", error.code ?? "database_error");
        return json({ error: "sync_ack_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "envelopes_get") {
      if (body.afterId !== undefined && body.afterId !== null && !isUuid(body.afterId)) {
        return json({ error: "invalid_after_id" }, 400);
      }
      const { data, error } = await admin.rpc("get_attachment_key_envelopes", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_after_id: body.afterId ?? null,
        p_limit: Number.isInteger(body.limit) ? body.limit : 200,
      });
      if (error) {
        console.error("Envelope retrieval rejected:", error.code ?? "database_error");
        return json({ error: "envelope_retrieval_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "envelope_put") {
      if (!isUuid(body.targetDeviceId) || !isUuid(body.attachmentId) ||
          !Number.isInteger(body.keyEpoch) || !Number.isInteger(body.envelopeVersion) ||
          !Number.isInteger(body.algorithmSuiteVersion)) {
        return json({ error: "invalid_envelope_metadata" }, 400);
      }
      const envelope = decodeBase64(body.encryptedKeyEnvelopeBase64, 32, 16_384);
      const { data, error } = await admin.rpc("put_attachment_key_envelope", {
        p_user_id: userId,
        p_source_device_id: body.deviceId,
        p_target_device_id: body.targetDeviceId,
        p_attachment_id: body.attachmentId,
        p_key_epoch: body.keyEpoch,
        p_envelope_version: body.envelopeVersion,
        p_algorithm_suite_version: body.algorithmSuiteVersion,
        p_encrypted_key_envelope: "\\x" + toHex(envelope),
      });
      if (error) {
        console.error("Envelope write rejected:", error.code ?? "database_error");
        return json({ error: "envelope_write_rejected" }, 409);
      }
      return json(data);
    }


    if (body.action === "trusted_device_agreement_key_get") {
      if (!isUuid(body.targetDeviceId)) return json({ error: "invalid_target_device_id" }, 400);
      const { data, error } = await admin.rpc("get_trusted_device_agreement_key", {
        p_user_id: userId, p_device_id: body.targetDeviceId,
      });
      if (error) {
        console.error("Trusted device agreement-key lookup rejected:", error.code ?? "database_error");
        return json({ error: "trusted_device_key_lookup_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "account_epoch_get") {
      const { data, error } = await admin.rpc("get_account_key_epoch", {
        p_user_id: userId, p_device_id: body.deviceId,
      });
      if (error) {
        console.error("Account epoch read rejected:", error.code ?? "database_error");
        return json({ error: "account_epoch_read_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "account_epoch_set") {
      if (!Number.isInteger(body.epoch) || body.epoch < 1) return json({ error: "invalid_epoch" }, 400);
      const { data, error } = await admin.rpc("set_account_key_epoch", {
        p_user_id: userId, p_device_id: body.deviceId, p_epoch: body.epoch,
      });
      if (error) {
        console.error("Account epoch change rejected:", error.code ?? "database_error");
        return json({ error: "account_epoch_change_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "account_envelopes_get") {
      const epoch = body.epoch ?? null;
      if (epoch !== null && (!Number.isInteger(epoch) || epoch < 1)) return json({ error: "invalid_epoch" }, 400);
      const { data, error } = await admin.rpc("get_account_key_envelopes", {
        p_user_id: userId, p_device_id: body.deviceId, p_epoch: epoch,
      });
      if (error) {
        console.error("Account envelope retrieval rejected:", error.code ?? "database_error");
        return json({ error: "account_envelope_retrieval_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "account_envelope_put") {
      if (!isUuid(body.targetDeviceId) || !Number.isInteger(body.epoch) || body.epoch < 1 ||
          body.envelopeVersion !== 1 || body.algorithmSuiteVersion !== 1) {
        return json({ error: "invalid_account_envelope_metadata" }, 400);
      }
      const envelope = decodeBase64(body.encryptedDekEnvelopeBase64, 128, 4096);
      const { data, error } = await admin.rpc("put_account_key_envelope", {
        p_user_id: userId, p_source_device_id: body.deviceId, p_target_device_id: body.targetDeviceId,
        p_epoch: body.epoch, p_envelope_version: body.envelopeVersion,
        p_algorithm_suite_version: body.algorithmSuiteVersion, p_encrypted_dek_envelope: "\\x" + toHex(envelope),
      });
      if (error) {
        console.error("Account envelope write rejected:", error.code ?? "database_error");
        return json({ error: "account_envelope_write_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "push") {
      if (!isUuid(body.batchId) || !Number.isInteger(body.protocolVersion) ||
          body.protocolVersion < 1 || !Array.isArray(body.changes) ||
          body.changes.length < 1 || body.changes.length > 100) {
        return json({ error: "invalid_sync_batch" }, 400);
      }
      const changesBytes = new TextEncoder().encode(JSON.stringify(body.changes)).byteLength;
      if (changesBytes > 1_048_576) return json({ error: "sync_batch_too_large" }, 413);

      const strictBase64 = (value: unknown) =>
        typeof value === "string" && value.length <= 1_398_104 &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);

      const { data: epochInfo, error: epochReadError } = await admin.rpc("get_account_key_epoch", {
        p_user_id: userId, p_device_id: body.deviceId,
      });
      if (epochReadError) {
        console.error("Sync epoch gate rejected:", epochReadError.code ?? "database_error");
        return json({ error: "sync_epoch_gate_unavailable" }, 409);
      }
      const currentEpoch = epochInfo?.current_epoch ?? null;
      for (const item of body.changes) {
        if (item === null || typeof item !== "object" || Array.isArray(item)) {
          return json({ error: "invalid_mutation_shape" }, 400);
        }
        if (currentEpoch !== null) {
          const expected = item.expectedRevision;
          if (Object.hasOwn(item, "payload") || !Object.hasOwn(item, "encryptedPayloadBase64") ||
              item.encryptionVersion !== 1 || item.keyEpoch !== currentEpoch ||
              !Number.isInteger(expected) || expected < 0) {
            return json({ error: "account_e2ee_required_or_wrong_epoch" }, 409);
          }
          if (expected > 0) {
            if (!Object.hasOwn(item, "baseEncryptedPayloadBase64") ||
                item.baseEncryptionVersion !== 1 || item.baseKeyEpoch !== currentEpoch ||
                Object.hasOwn(item, "basePayload")) {
              return json({ error: "encrypted_base_snapshot_required" }, 409);
            }
          } else if (Object.hasOwn(item, "baseEncryptedPayloadBase64") ||
                     Object.hasOwn(item, "baseEncryptionVersion") || Object.hasOwn(item, "baseKeyEpoch")) {
            return json({ error: "unexpected_base_snapshot" }, 400);
          }
        }
        if (Object.hasOwn(item, "encryptedPayloadBase64") &&
            !strictBase64(item.encryptedPayloadBase64)) {
          return json({ error: "invalid_encrypted_payload_encoding" }, 400);
        }
        if (Object.hasOwn(item, "baseEncryptedPayloadBase64") &&
            !strictBase64(item.baseEncryptedPayloadBase64)) {
          return json({ error: "invalid_base_payload_encoding" }, 400);
        }
      }

      const { data, error } = await admin.rpc("apply_sync_batch", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_batch_id: body.batchId,
        p_protocol_version: body.protocolVersion,
        p_changes: body.changes,
      });
      if (error) {
        console.error("Sync push rejected:", error.code ?? "database_error");
        const inactive = error.message?.includes("sync_device_not_active");
        return json({ error: inactive ? "device_not_active" : "sync_push_rejected" }, 409);
      }
      return json(data);
    }


    if (body.action === "conflicts_list") {
      const limit = Number.isInteger(body.limit) ? body.limit : 50;
      if (limit < 1 || limit > 100) return json({ error: "invalid_conflict_limit" }, 400);
      if ((body.afterCreatedAt == null) !== (body.afterId == null) ||
          (body.afterId != null && !isUuid(body.afterId)) ||
          (body.afterCreatedAt != null &&
            (typeof body.afterCreatedAt !== "string" || Number.isNaN(Date.parse(body.afterCreatedAt))))) {
        return json({ error: "invalid_conflict_cursor" }, 400);
      }
      const { data, error } = await admin.rpc("list_sync_conflicts", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_limit: limit,
        p_after_created_at: body.afterCreatedAt ?? null,
        p_after_id: body.afterId ?? null,
      });
      if (error) {
        console.error("Conflict listing rejected:", error.code ?? "database_error");
        return json({ error: error.message?.includes("sync_device_not_active") ? "device_not_active" : "conflict_list_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "conflict_resolve") {
      const { data: epochInfo, error: epochReadError } = await admin.rpc("get_account_key_epoch", {
        p_user_id: userId, p_device_id: body.deviceId,
      });
      if (epochReadError) return json({ error: "conflict_epoch_gate_unavailable" }, 409);
      const currentEpoch = epochInfo?.current_epoch ?? null;
      if (currentEpoch !== null && body.strategy === "merged" &&
          (body.mergedPayload != null || typeof body.mergedEncryptedPayloadBase64 !== "string" ||
           body.mergedEncryptionVersion !== 1 || body.mergedKeyEpoch !== currentEpoch)) {
        return json({ error: "encrypted_merge_required_or_wrong_epoch" }, 409);
      }
      if (!isUuid(body.conflictId) || !isUuid(body.resolutionId) ||
          !["keep_server", "keep_client", "merged"].includes(body.strategy)) {
        return json({ error: "invalid_conflict_resolution" }, 400);
      }
      const mergedCipher = body.mergedEncryptedPayloadBase64;
      if (mergedCipher !== undefined && mergedCipher !== null &&
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(mergedCipher)) {
        return json({ error: "invalid_merged_ciphertext_encoding" }, 400);
      }
      if (typeof mergedCipher === "string" && mergedCipher.length > 1_398_104) {
        return json({ error: "merged_ciphertext_too_large" }, 413);
      }
      const { data, error } = await admin.rpc("resolve_sync_conflict", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_conflict_id: body.conflictId,
        p_resolution_id: body.resolutionId,
        p_strategy: body.strategy,
        p_merged_payload: body.mergedPayload ?? null,
        p_merged_encrypted_payload_base64: mergedCipher ?? null,
        p_merged_encryption_version: body.mergedEncryptionVersion ?? null,
        p_merged_key_epoch: body.mergedKeyEpoch ?? null,
        p_merged_operation: body.mergedOperation ?? null,
      });
      if (error) {
        console.error("Conflict resolution rejected:", error.code ?? "database_error");
        const inactive = error.message?.includes("sync_device_not_active");
        return json({ error: inactive ? "device_not_active" : "conflict_resolution_rejected" }, 409);
      }
      return json(data);
    }


    if (body.action === "snapshot_create") {
      if (!isUuid(body.snapshotId) || !Number.isInteger(body.protocolVersion) ||
          body.protocolVersion < 1) {
        return json({ error: "invalid_snapshot_request" }, 400);
      }
      const { data, error } = await admin.rpc("create_sync_snapshot", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_snapshot_id: body.snapshotId,
        p_protocol_version: body.protocolVersion,
      });
      if (error) {
        console.error("Snapshot creation rejected:", error.code ?? "database_error");
        const inactive = error.message?.includes("sync_device_not_active");
        const limited = error.message?.includes("snapshot_rate_limited");
        return json({ error: inactive ? "device_not_active" : limited ? "snapshot_rate_limited" : "snapshot_create_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "snapshot_page") {
      if (!isUuid(body.snapshotId) || !isCursor(body.afterIndex ?? "0")) {
        return json({ error: "invalid_snapshot_page_cursor" }, 400);
      }
      const limit = Number.isInteger(body.limit) ? body.limit : 5;
      if (limit < 1 || limit > 5) return json({ error: "invalid_snapshot_page_limit" }, 400);
      const { data, error } = await admin.rpc("get_sync_snapshot_page", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_snapshot_id: body.snapshotId,
        p_after_index: body.afterIndex ?? "0",
        p_limit: limit,
      });
      if (error) {
        console.error("Snapshot page rejected:", error.code ?? "database_error");
        const inactive = error.message?.includes("sync_device_not_active");
        return json({ error: inactive ? "device_not_active" : "snapshot_page_rejected" }, 409);
      }
      return json(data);
    }

    if (body.action === "snapshot_ack") {
      if (!isUuid(body.snapshotId) || typeof body.manifestHash !== "string" ||
          !/^[0-9a-f]{64}$/.test(body.manifestHash) || !isCursor(body.itemCount)) {
        return json({ error: "invalid_snapshot_acknowledgement" }, 400);
      }
      const { data, error } = await admin.rpc("ack_sync_snapshot", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_snapshot_id: body.snapshotId,
        p_manifest_hash_hex: body.manifestHash,
        p_item_count: body.itemCount,
      });
      if (error) {
        console.error("Snapshot acknowledgement rejected:", error.code ?? "database_error");
        const inactive = error.message?.includes("sync_device_not_active");
        return json({ error: inactive ? "device_not_active" : "snapshot_ack_rejected" }, 409);
      }
      return json(data);
    }

    return json({ error: "unsupported_action" }, 400);
  } catch (error) {
    console.error("Sync request failed:", error instanceof Error ? error.message : "unknown_error");
    return json({ error: "invalid_request" }, 400);
  }
});
