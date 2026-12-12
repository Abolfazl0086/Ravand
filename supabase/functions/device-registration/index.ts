import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function decodeBase64(value: unknown, expectedBytes: number): Uint8Array {
  if (typeof value !== "string" || value.length > 512) throw new Error("invalid_base64");
  let binary: string;
  try { binary = atob(value); } catch { throw new Error("invalid_base64"); }
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  if (bytes.length !== expectedBytes || btoa(String.fromCharCode(...bytes)) !== value) {
    throw new Error("invalid_binary_length_or_encoding");
  }
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function registrationMessage(c: Record<string, unknown>): string {
  return [
    "RAVAND_DEVICE_REG_V1",
    c.challenge_id,
    c.user_id,
    c.device_id,
    c.signing_public_key_base64,
    c.agreement_public_key_base64,
    c.nonce_base64,
    String(c.expires_at_epoch),
  ].join("\n");
}

function approvalMessage(c: Record<string, unknown>, approverDeviceId: string): string {
  return [
    "RAVAND_DEVICE_APPROVAL_V1",
    c.challenge_id,
    c.user_id,
    c.device_id,
    c.signing_public_key_base64,
    c.agreement_public_key_base64,
    c.nonce_base64,
    String(c.expires_at_epoch),
    approverDeviceId,
  ].join("\n");
}

async function verifyEd25519(publicKeyBase64: string, signatureBase64: unknown, message: string) {
  const publicKey = decodeBase64(publicKeyBase64, 32);
  const signature = decodeBase64(signatureBase64, 64);
  const key = await crypto.subtle.importKey("raw", publicKey, { name: "Ed25519" }, false, ["verify"]);
  return await crypto.subtle.verify(
    { name: "Ed25519" }, key, signature, new TextEncoder().encode(message),
  );
}

async function fingerprint(publicKeyBase64: string) {
  const bytes = decodeBase64(publicKeyBase64, 32);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return toHex(digest);
}

function revocationMessage(c: Record<string, unknown>): string {
  return [
    "RAVAND_DEVICE_REVOKE_V1",
    c.challenge_id,
    c.user_id,
    c.approver_device_id,
    c.target_device_id,
    c.nonce_base64,
    String(c.expires_at_epoch),
  ].join("\n");
}

function isExpired(epoch: unknown) {
  const value = Number(epoch);
  return !Number.isSafeInteger(value) || value <= Math.floor(Date.now() / 1000);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const raw = await req.text();
    if (raw.length > 16_384) return json({ error: "request_too_large" }, 413);
    const body = JSON.parse(raw);

    const authorization = req.headers.get("Authorization");
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json({ error: "authentication_required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      console.error("Required Supabase environment configuration is missing");
      return json({ error: "server_configuration_error" }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "invalid_session" }, 401);
    const userId = userData.user.id;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (body?.action === "issue") {
      if (!isUuid(body.deviceId)) return json({ error: "invalid_device_id" }, 400);
      const signingKey = decodeBase64(body.signingPublicKey, 32);
      const agreementKey = decodeBase64(body.agreementPublicKey, 32);
      const label = typeof body.deviceLabel === "string" ? body.deviceLabel.trim().slice(0, 80) : null;
      const platform = typeof body.platform === "string" ? body.platform.trim().slice(0, 32) : null;
      const bootstrapFirstDevice = body.bootstrapFirstDevice === true;

      // First-device bootstrap is permitted for any authenticated identity, but the
      // database RPC atomically rejects it if any device/trust record already exists.

      let recoveryHash: string | null = null;
      if (bootstrapFirstDevice) {
        const secret = decodeBase64(body.recoverySecret, 32);
        recoveryHash = "\\x" + toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", secret)));
      }

      const { data, error } = await admin.rpc("issue_device_registration_challenge", {
        p_user_id: userId,
        p_device_id: body.deviceId,
        p_signing_public_key: "\\x" + toHex(signingKey),
        p_agreement_public_key: "\\x" + toHex(agreementKey),
        p_device_label: label,
        p_platform: platform,
        p_bootstrap_mode: bootstrapFirstDevice ? "anonymous_first_device" : null,
        p_recovery_secret_hash: recoveryHash,
      });
      if (error) {
        console.error("Challenge issuance rejected:", error.code ?? "database_error");
        return json({ error: "challenge_issue_rejected" }, 409);
      }

      const challenge = {
        challenge_id: data.challenge_id,
        user_id: userId,
        device_id: body.deviceId,
        signing_public_key_base64: body.signingPublicKey,
        agreement_public_key_base64: body.agreementPublicKey,
        nonce_base64: data.nonce_base64,
        expires_at_epoch: data.expires_at_epoch,
      };
      return json({
        challengeId: data.challenge_id,
        userId,
        deviceId: body.deviceId,
        nonce: data.nonce_base64,
        expiresAtEpoch: data.expires_at_epoch,
        deviceSigningMessage: registrationMessage(challenge),
        qrPayload: { version: 1, challengeId: data.challenge_id },
        bootstrapMode: bootstrapFirstDevice ? "anonymous_first_device" : "approval_required",
      });
    }

    if (body?.action === "inspect") {
      if (!isUuid(body.challengeId) || !isUuid(body.approverDeviceId)) {
        return json({ error: "invalid_inspection_request" }, 400);
      }
      const { data: challenge, error } = await admin.rpc("get_device_registration_challenge", {
        p_user_id: userId, p_challenge_id: body.challengeId,
      });
      if (error || !challenge) return json({ error: "challenge_unavailable" }, 404);
      const { data: approver, error: approverError } = await admin.rpc(
        "get_trusted_device_signing_key",
        { p_user_id: userId, p_device_id: body.approverDeviceId },
      );
      if (approverError || !approver) return json({ error: "approver_device_not_trusted" }, 403);
      if (isExpired(challenge.expires_at_epoch)) return json({ error: "challenge_expired" }, 409);

      return json({
        challengeId: challenge.challenge_id,
        deviceId: challenge.device_id,
        deviceLabel: challenge.device_label,
        platform: challenge.platform,
        signingKeyFingerprint: await fingerprint(challenge.signing_public_key_base64),
        agreementKeyFingerprint: await fingerprint(challenge.agreement_public_key_base64),
        expiresAtEpoch: challenge.expires_at_epoch,
        alreadyApproved: challenge.approved_at !== null,
        approvalSigningMessage: approvalMessage(challenge, body.approverDeviceId),
      });
    }

    if (body?.action === "approve") {
      if (!isUuid(body.challengeId) || !isUuid(body.approverDeviceId)) {
        return json({ error: "invalid_approval_request" }, 400);
      }
      const { data: challenge, error: challengeError } = await admin.rpc(
        "get_device_registration_challenge",
        { p_user_id: userId, p_challenge_id: body.challengeId },
      );
      if (challengeError || !challenge) return json({ error: "challenge_unavailable" }, 404);
      if (isExpired(challenge.expires_at_epoch)) return json({ error: "challenge_expired" }, 409);
      const { data: approver, error: approverError } = await admin.rpc(
        "get_trusted_device_signing_key",
        { p_user_id: userId, p_device_id: body.approverDeviceId },
      );
      if (approverError || !approver) return json({ error: "approver_device_not_trusted" }, 403);

      const valid = await verifyEd25519(
        approver.signing_public_key_base64,
        body.signature,
        approvalMessage(challenge, body.approverDeviceId),
      );
      if (!valid) return json({ error: "invalid_approver_signature" }, 401);

      const { data, error } = await admin.rpc("approve_device_registration", {
        p_user_id: userId,
        p_challenge_id: body.challengeId,
        p_approver_device_id: body.approverDeviceId,
        p_approval_signature: "\\x" + toHex(decodeBase64(body.signature, 64)),
      });
      if (error) {
        console.error("QR approval rejected:", error.code ?? "database_error");
        return json({ error: "approval_rejected" }, 409);
      }
      return json(data);
    }

    if (body?.action === "recover") {
      if (!isUuid(body.challengeId)) return json({ error: "invalid_challenge_id" }, 400);
      const secret = decodeBase64(body.recoverySecret, 32);
      const secretHash = new Uint8Array(await crypto.subtle.digest("SHA-256", secret));
      const { data, error } = await admin.rpc("approve_device_registration_with_recovery", {
        p_user_id: userId,
        p_challenge_id: body.challengeId,
        p_recovery_secret_hash: "\\x" + toHex(secretHash),
      });
      if (error) {
        console.error("Recovery approval rejected:", error.code ?? "database_error");
        return json({ error: "recovery_approval_rejected" }, 409);
      }
      if (data?.approved !== true) return json({ error: "recovery_not_approved", reason: data?.reason }, 403);
      return json(data);
    }

    if (body?.action === "complete") {
      if (!isUuid(body.challengeId)) return json({ error: "invalid_challenge_id" }, 400);
      const { data: challenge, error } = await admin.rpc("get_device_registration_challenge", {
        p_user_id: userId, p_challenge_id: body.challengeId,
      });
      if (error || !challenge) return json({ error: "challenge_unavailable" }, 404);
      if (challenge.approved_at === null) return json({ error: "device_approval_required" }, 403);
      if (isExpired(challenge.expires_at_epoch)) return json({ error: "challenge_expired" }, 409);

      const valid = await verifyEd25519(
        challenge.signing_public_key_base64,
        body.signature,
        registrationMessage(challenge),
      );
      if (!valid) return json({ error: "invalid_device_signature" }, 401);

      const { data, error: completeError } = await admin.rpc("complete_device_registration", {
        p_user_id: userId, p_challenge_id: body.challengeId,
      });
      if (completeError) {
        console.error("Device registration rejected:", completeError.code ?? "database_error");
        return json({ error: "device_registration_rejected" }, 409);
      }
      return json(data);
    }


    if (body?.action === "revoke_issue") {
      if (!isUuid(body.approverDeviceId) || !isUuid(body.targetDeviceId) ||
          body.approverDeviceId === body.targetDeviceId) {
        return json({ error: "invalid_revocation_request" }, 400);
      }
      const { data, error } = await admin.rpc("issue_device_revocation_challenge", {
        p_user_id: userId,
        p_approver_device_id: body.approverDeviceId,
        p_target_device_id: body.targetDeviceId,
      });
      if (error || !data) {
        console.error("Revocation challenge rejected:", error?.code ?? "database_error");
        return json({ error: "revocation_challenge_rejected" }, 409);
      }
      const challenge = {
        challenge_id: data.challenge_id,
        user_id: userId,
        approver_device_id: body.approverDeviceId,
        target_device_id: body.targetDeviceId,
        nonce_base64: data.nonce_base64,
        expires_at_epoch: data.expires_at_epoch,
      };
      return json({
        challengeId: data.challenge_id,
        targetDeviceId: body.targetDeviceId,
        expiresAtEpoch: data.expires_at_epoch,
        signingMessage: revocationMessage(challenge),
      });
    }

    if (body?.action === "revoke") {
      if (!isUuid(body.challengeId)) return json({ error: "invalid_challenge_id" }, 400);
      const { data: challenge, error: challengeError } = await admin.rpc(
        "get_device_revocation_challenge",
        { p_user_id: userId, p_challenge_id: body.challengeId },
      );
      if (challengeError || !challenge) return json({ error: "revocation_challenge_unavailable" }, 404);
      if (challenge.consumed_at !== null || isExpired(challenge.expires_at_epoch)) {
        return json({ error: "revocation_challenge_expired_or_consumed" }, 409);
      }
      const valid = await verifyEd25519(
        challenge.signing_public_key_base64,
        body.signature,
        revocationMessage(challenge),
      );
      if (!valid) return json({ error: "invalid_revocation_signature" }, 401);

      const { data, error } = await admin.rpc("revoke_trusted_device", {
        p_user_id: userId,
        p_challenge_id: body.challengeId,
        p_approval_signature: "\\x" + toHex(decodeBase64(body.signature, 64)),
      });
      if (error) {
        console.error("Device revocation rejected:", error.code ?? "database_error");
        return json({ error: "device_revocation_rejected" }, 409);
      }
      return json(data);
    }

    return json({ error: "unsupported_action" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_error";
    if (message.startsWith("invalid_")) return json({ error: message }, 400);
    console.error("Device registration handler failed:", message);
    return json({ error: "internal_error" }, 500);
  }
});