export type VoiceMode = "intake" | "section" | "note";

export type VoiceProviderName = "heykhoala";

export type VoiceStatus = "active" | "processing" | "completed" | "failed";

export type TranscriptEntry = { role: "agent" | "clinician"; text: string; at: string; segmentId?: string };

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

export type VoiceAnalysis = {
  fields: Record<string, string | null>;
  missing: string[];
  questionable: { field: string; value: string | null; reason: string }[];
  accepted: string[];
  complete: boolean;
  next_question: string;
};

export type VoiceSummary = {
  reportId?: string;
  value?: string | null;
  currentValue?: string | null;
  noteId?: string;
  error?: string;
  analyzeToken?: string;
  analysis?: VoiceAnalysis;
  endRequested?: boolean;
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

export type VoiceStartResult = {
  sessionId: string;
  provider: "heykhoala";
  token: string;
  roomName: string;
  agentName: string;
  firstMessage: string;
};

export type VoiceEndResult = { status: VoiceStatus; report?: VoiceReport; value?: string | null; note?: VoiceNote };
