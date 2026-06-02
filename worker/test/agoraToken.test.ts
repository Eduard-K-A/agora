import { describe, expect, it } from "vitest";
import { createAgoraSessionTokens, generateChannelName } from "../src/agoraToken";

describe("agoraToken", () => {
  it("generates a channel name with the rep prefix", () => {
    const channelName = generateChannelName("rep42");

    expect(channelName.startsWith("call-rep42-")).toBe(true);
  });

  it("builds rtc and rtm tokens from app credentials", () => {
    const tokens = createAgoraSessionTokens(
      {
        AGORA_APP_ID: "app-id",
        AGORA_APP_CERTIFICATE: "app-certificate"
      },
      { repId: "rep42", uid: 12345 }
    );

    expect(tokens.channelName.startsWith("call-rep42-")).toBe(true);
    expect(tokens.uid).toBe(12345);
    expect(tokens.rtc.appId).toBe("app-id");
    expect(tokens.rtc.channelName).toBe(tokens.channelName);
    expect(tokens.rtc.uid).toBe(12345);
    expect(tokens.rtc.token).not.toContain("TODO");
    expect(tokens.rtm.appId).toBe("app-id");
    expect(tokens.rtm.uid).toBe("12345");
    expect(tokens.rtm.token).not.toContain("TODO");
  });
});
