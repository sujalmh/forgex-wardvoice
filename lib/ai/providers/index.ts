import { config } from "../../config";
import { bedrockProvider } from "./bedrock";
import { opencodeProvider } from "./opencode";
import type { ReasoningProvider, ReasoningRequest } from "./types";

export function reasoningProviderName(): "bedrock" | "opencode" {
  const configured =
    config.bedrockModelId !== "" &&
    (config.bedrockUseDefaultCredentials ||
      (config.awsAccessKeyId !== "" && config.awsSecretAccessKey !== ""));
  return configured ? "bedrock" : "opencode";
}

export function reasoning(): ReasoningProvider {
  return reasoningProviderName() === "bedrock" ? bedrockProvider : opencodeProvider;
}

export async function complete(req: ReasoningRequest): Promise<string> {
  return reasoning().complete(req);
}
