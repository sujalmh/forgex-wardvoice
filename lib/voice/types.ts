export type VoiceMode = "intake" | "section" | "note";

export type VoiceProviderName = "heykhoala_mock" | "heykhoala";

export type VoiceStatus = "active" | "processing" | "analyzing" | "completed" | "failed";

export type TranscriptEntry = { role: "agent" | "clinician"; text: string; at: string };

export type VoiceNote = {
  id: string;
  kind: string;
  title: string;
  text: string;
  audioPath: string | null;
  imagePath: string | null;
  position: number;
  createdAt: string;
};

export type VoiceSummary = {
  reportId?: string;
  value?: string | null;
  currentValue?: string | null;
  noteId?: string;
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
  | {
      sessionId: string;
      provider: "heykhoala_mock";
      firstMessage: string;
      callId: string;
      roomName: string;
      agentName: string;
    }
  | {
      sessionId: string;
      provider: "heykhoala";
      token: string;
      roomName: string;
      agentName: string;
      livekitUrl: string;
    };

export type VoiceTurnResult = { reply: string; done: boolean };

export type VoiceEndResult = { status: VoiceStatus; report?: VoiceReport; value?: string | null; note?: VoiceNote };
