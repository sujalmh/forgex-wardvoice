import { config } from "../../config";
import { chat } from "../opencode";
import type { ReasoningProvider } from "./types";

export const opencodeProvider: ReasoningProvider = {
  name: "opencode",
  complete: (req) =>
    chat({
      model: config.llmModel,
      sessionId: req.sessionId,
      json: req.json,
      messages: [{ role: "system", content: req.system }, ...req.messages],
    }),
};
