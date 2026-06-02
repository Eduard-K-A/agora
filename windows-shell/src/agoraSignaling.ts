import AgoraRTM from "agora-rtm";
import type { AgoraSessionResponse, CallSuggestion } from "./types";

export type AgoraSignalingSession = {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  publishSuggestion: (suggestion: CallSuggestion) => Promise<void>;
};

export function createAgoraSignalingSession(config: AgoraSessionResponse): AgoraSignalingSession {
  const client = new AgoraRTM.RTM(config.rtm.appId, String(config.uid));
  let connected = false;

  async function connect() {
    if (connected) {
      return;
    }

    await client.login({ token: config.rtm.token });
    connected = true;
  }

  async function publishSuggestion(suggestion: CallSuggestion) {
    await connect();
    await client.publish(
      config.channelName,
      JSON.stringify({
        type: "call_suggestion",
        channelName: config.channelName,
        uid: config.uid,
        suggestion,
        createdAtISO: new Date().toISOString()
      })
    );
  }

  async function disconnect() {
    if (!connected) {
      return;
    }

    connected = false;
    await client.logout();
  }

  return {
    connect,
    disconnect,
    publishSuggestion
  };
}
