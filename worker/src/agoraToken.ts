import { RtcRole, RtcTokenBuilder, RtmTokenBuilder } from "agora-token";
import type { AgoraRTCTokenResponse, AgoraRTMTokenResponse, Env } from "./types";

export function generateChannelName(repId: string): string {
  const suffix = Math.random().toString(36).slice(2, 9);
  return `call-${repId}-${suffix}`;
}

function requireCredential(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`Missing ${name}.`);
  }

  return value;
}

export function createRTCStub(input: {
  appId: string;
  appCertificate: string;
  channelName: string;
  uid: number;
}): AgoraRTCTokenResponse {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    token: RtcTokenBuilder.buildTokenWithUid(
      input.appId,
      input.appCertificate,
      input.channelName,
      input.uid,
      RtcRole.PUBLISHER,
      expiresAt,
      expiresAt
    ),
    appId: input.appId,
    channelName: input.channelName,
    uid: input.uid,
    expiresAt
  };
}

export function createRTMStub(input: {
  appId: string;
  appCertificate: string;
  uid: string;
}): AgoraRTMTokenResponse {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    token: RtmTokenBuilder.buildToken(input.appId, input.appCertificate, input.uid, expiresAt),
    appId: input.appId,
    uid: input.uid,
    expiresAt
  };
}

export function createAgoraSessionTokens(
  env: Env,
  input: {
    repId?: string;
    uid?: number;
  } = {}
): {
  channelName: string;
  uid: number;
  rtc: AgoraRTCTokenResponse;
  rtm: AgoraRTMTokenResponse;
} {
  const appId = requireCredential(env.AGORA_APP_ID, "AGORA_APP_ID");
  const appCertificate = requireCredential(env.AGORA_APP_CERTIFICATE, "AGORA_APP_CERTIFICATE");
  const channelName = generateChannelName(input.repId ?? "rep");
  const uid = input.uid ?? Math.floor(100000 + Math.random() * 899999999);

  return {
    channelName,
    uid,
    rtc: createRTCStub({
      appId,
      appCertificate,
      channelName,
      uid
    }),
    rtm: createRTMStub({
      appId,
      appCertificate,
      uid: String(uid)
    })
  };
}
