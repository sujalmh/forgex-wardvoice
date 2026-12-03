export type VoiceMode = "intake" | "section";

export type VoiceStatus = "active" | "processing" | "analyzing" | "completed" | "failed";

export type VoiceProviderName = "local" | "heykhoala";

export type TranscriptEntry = { role: "agent" | "clinician"; text: string; at: string };

export type VoiceSummary = {
  reportId?: string;
  value?: string | null;
  currentValue?: string | null;
  error?: string;
  callId?: string;
};

export type VoiceReport = {
  id: string;
  data: Record<string, string | null>;
  approvals: Record<string, boolean>;
  updatedAt: string;
};

export type VoiceSessionView = {
  id: string;
  caseId: string;
  provider: VoiceProviderName;
  mode: VoiceMode;
  sectionKey: string | null;
  status: VoiceStatus;
  transcript: TranscriptEntry[];
  summary: VoiceSummary;
  createdAt: string;
  endedAt: string | null;
};

export type VoiceStartResult =
  | { sessionId: string; provider: "local"; firstMessage: string }
  | { sessionId: string; provider: "heykhoala"; token: string; roomName: string; agentName: string; livekitUrl: string };

export type VoiceTurnResult = { reply: string; done: boolean };

export type VoiceEndResult = { status: VoiceStatus; report?: VoiceReport; value?: string | null };
