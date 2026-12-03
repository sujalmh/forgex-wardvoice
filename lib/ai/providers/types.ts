export type ReasoningMessage = { role: "user" | "assistant"; content: string };

export type ReasoningRequest = {
  system: string;
  messages: ReasoningMessage[];
  sessionId: string;
  json?: boolean;
};

export type ReasoningProvider = {
  name: "opencode" | "bedrock";
  complete(req: ReasoningRequest): Promise<string>;
};
