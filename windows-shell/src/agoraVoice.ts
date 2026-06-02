import AgoraRTC, { type IAgoraRTCClient, type ILocalAudioTrack } from "agora-rtc-sdk-ng";
import type { AgoraSessionResponse, LiveCallAudioSource } from "./types";

export type AgoraVoiceSession = {
  join: () => Promise<void>;
  publishSource: (source: LiveCallAudioSource, stream: MediaStream) => Promise<void>;
  leave: () => Promise<void>;
};

function createSourceTrack(source: LiveCallAudioSource, stream: MediaStream): MediaStreamTrack | null {
  const audioTrack = stream.getAudioTracks()[0];
  if (!audioTrack) {
    return null;
  }

  return audioTrack;
}

export function createAgoraVoiceSession(config: AgoraSessionResponse): AgoraVoiceSession {
  const client: IAgoraRTCClient = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
  const publishedTracks = new Map<LiveCallAudioSource, ILocalAudioTrack>();
  let joined = false;

  async function join() {
    if (joined) {
      return;
    }

    await client.join(config.rtc.appId, config.rtc.channelName, config.rtc.token, config.rtc.uid);
    joined = true;
  }

  async function publishSource(source: LiveCallAudioSource, stream: MediaStream) {
    await join();

    const mediaStreamTrack = createSourceTrack(source, stream);
    if (!mediaStreamTrack) {
      return;
    }

    const previousTrack = publishedTracks.get(source);
    if (previousTrack) {
      await client.unpublish(previousTrack);
      previousTrack.close();
      publishedTracks.delete(source);
    }

    const track = AgoraRTC.createCustomAudioTrack({ mediaStreamTrack });
    await client.publish(track);
    publishedTracks.set(source, track);
  }

  async function leave() {
    for (const track of publishedTracks.values()) {
      try {
        await client.unpublish(track);
      } catch {
        // Ignore unpublish failures during shutdown.
      }
      try {
        track.close();
      } catch {
        // Ignore close failures during shutdown.
      }
    }

    publishedTracks.clear();

    if (!joined) {
      return;
    }

    joined = false;
    await client.leave();
  }

  return {
    join,
    publishSource,
    leave
  };
}
