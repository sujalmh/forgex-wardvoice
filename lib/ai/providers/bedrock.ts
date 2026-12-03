import {
  BedrockRuntimeClient,
  ConverseCommand,
  type GuardrailConfiguration,
} from "@aws-sdk/client-bedrock-runtime";
import { config } from "../../config";
import type { ReasoningProvider, ReasoningRequest } from "./types";

let client: BedrockRuntimeClient | null = null;

function bedrockClient(): BedrockRuntimeClient {
  if (client) return client;
  const explicit = config.awsAccessKeyId !== "" && config.awsSecretAccessKey !== "";
  client = new BedrockRuntimeClient({
    region: config.bedrockRegion,
    ...(explicit && !config.bedrockUseDefaultCredentials
      ? {
          credentials: {
            accessKeyId: config.awsAccessKeyId,
            secretAccessKey: config.awsSecretAccessKey,
            ...(config.awsSessionToken ? { sessionToken: config.awsSessionToken } : {}),
          },
        }
      : {}),
  });
  return client;
}

export const bedrockProvider: ReasoningProvider = {
  name: "bedrock",
  async complete(req: ReasoningRequest): Promise<string> {
    const guardrail: GuardrailConfiguration | undefined =
      config.bedrockGuardrailId && config.bedrockGuardrailVersion
        ? {
            guardrailIdentifier: config.bedrockGuardrailId,
            guardrailVersion: config.bedrockGuardrailVersion,
          }
        : undefined;
    const system =
      req.system +
      (req.json !== false ? "\nReturn only one JSON object with no prose or markdown fences." : "");
    const res = await bedrockClient().send(
      new ConverseCommand({
        modelId: config.bedrockModelId,
        system: [{ text: system }],
        messages: req.messages.map((m) => ({ role: m.role, content: [{ text: m.content }] })),
        inferenceConfig: {
          maxTokens: config.bedrockMaxTokens,
          temperature: config.bedrockTemperature,
        },
        ...(guardrail ? { guardrailConfig: guardrail } : {}),
      })
    );
    const text = (res.output?.message?.content ?? [])
      .map((block) => ("text" in block ? block.text ?? "" : ""))
      .join("");
    if (!text.trim()) throw new Error("Bedrock returned no message content");
    return text;
  },
};
