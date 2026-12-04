import { startInterview } from "./interview";
import { patchVoiceSummary, setVoiceRoomName } from "./sessions";

// Local stand-in for the Hey Koala Web Call lifecycle. It uses the same
// session, turn, transcript and end contracts as the real adapter, but keeps
// the agent loop in-process so the hackathon demo works without credentials.
export async function startHeyKoalaMockRoom(input: { sessionId: string }) {
  const callId = `mock-${input.sessionId}`;
  await setVoiceRoomName(input.sessionId, callId);
  const firstMessage = await startInterview(input.sessionId);
  await patchVoiceSummary(input.sessionId, { callId });
  return {
    callId,
    roomName: callId,
    agentName: "WardVoice Mock",
    firstMessage,
  };
}
