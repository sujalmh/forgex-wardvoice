function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

const VOICE_PROVIDERS = ["heykhoala_mock", "heykhoala"] as const;
type ConfiguredVoiceProvider = (typeof VOICE_PROVIDERS)[number];

export function configuredVoiceProvider(): ConfiguredVoiceProvider {
  const value = optional("VOICE_PROVIDER", "heykhoala_mock");
  if (!VOICE_PROVIDERS.includes(value as ConfiguredVoiceProvider)) {
    throw new Error(
      `Invalid VOICE_PROVIDER "${value}". Expected "heykhoala_mock" or "heykhoala".`
    );
  }
  return value as ConfiguredVoiceProvider;
}

export const config = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get llmApiKey() {
    return required("LLM_API_KEY");
  },
  get llmModel() {
    return optional("LLM_MODEL", "deepseek-v4.1-flash");
  },
  get audioSttModel() {
    return optional("AUDIO_STT_MODEL", "mimo-v2.6-flash");
  },
  get llmBaseUrl() {
    return optional("LLM_BASE_URL", "https://opencode.ai/inference/go/openai/v1");
  },
  get imageOcrProvider() {
    return optional("IMAGE_OCR_PROVIDER", "");
  },
  get imageOcrModel() {
    return optional("IMAGE_OCR_MODEL", "");
  },
  get imageOcrApiKey() {
    return process.env.IMAGE_OCR_API_KEY || "";
  },
  get imageOcrBaseUrl() {
    return process.env.IMAGE_OCR_BASE_URL || undefined;
  },
  get visionTestModels() {
    return optional("VISION_TEST_MODELS", "deepseek-v4.1-flash,mimo-v2.6-flash")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get uploadDir() {
    return optional("UPLOAD_DIR", "./uploads");
  },
  get storageProvider() {
    return optional("STORAGE_PROVIDER", "local");
  },
  get r2Endpoint() {
    return optional("R2_ENDPOINT", "");
  },
  get r2Bucket() {
    return optional("R2_BUCKET", "");
  },
  get r2AccessKeyId() {
    return optional("R2_ACCESS_KEY_ID", "");
  },
  get r2SecretAccessKey() {
    return optional("R2_SECRET_ACCESS_KEY", "");
  },
  get hospitalName() {
    return optional("HOSPITAL_NAME", "General Hospital");
  },
  get bedrockRegion() {
    return optional("BEDROCK_REGION", "ap-south-1");
  },
  get bedrockModelId() {
    return process.env.BEDROCK_MODEL_ID || "";
  },
  get bedrockMaxTokens() {
    return Number(optional("BEDROCK_MAX_TOKENS", "4096"));
  },
  get bedrockTemperature() {
    return Number(optional("BEDROCK_TEMPERATURE", "0.2"));
  },
  get bedrockGuardrailId() {
    return process.env.BEDROCK_GUARDRAIL_ID || "";
  },
  get bedrockGuardrailVersion() {
    return process.env.BEDROCK_GUARDRAIL_VERSION || "";
  },
  get bedrockUseDefaultCredentials() {
    return process.env.BEDROCK_USE_DEFAULT_CREDENTIALS === "true";
  },
  get awsAccessKeyId() {
    return process.env.AWS_ACCESS_KEY_ID || "";
  },
  get awsSecretAccessKey() {
    return process.env.AWS_SECRET_ACCESS_KEY || "";
  },
  get awsSessionToken() {
    return process.env.AWS_SESSION_TOKEN || "";
  },
  get voiceProvider() {
    return configuredVoiceProvider();
  },
  get heykhoalaBaseUrl() {
    return process.env.HEYKOALA_BASE_URL || "";
  },
  get heykhoalaApiKey() {
    return process.env.HEYKOALA_API_KEY || "";
  },
  get heykhoalaLivekitUrl() {
    return process.env.HEYKOALA_LIVEKIT_URL || "";
  },
  get heykhoalaTemperature() {
    return Number(optional("HEYKOALA_TEMPERATURE", "0.3"));
  },
  get heykhoalaMaxCallDuration() {
    return Number(optional("HEYKOALA_MAX_CALL_DURATION", "480"));
  },
  get heykhoalaMaxSilenceSeconds() {
    return Number(optional("HEYKOALA_MAX_SILENCE_SECONDS", "60"));
  },
  get heykhoalaInactivityTimeout() {
    return Number(optional("HEYKOALA_INACTIVITY_TIMEOUT", "30"));
  },
  get heykhoalaInactivityMessage() {
    return optional("HEYKOALA_INACTIVITY_MESSAGE", "Are you still there?");
  },
  get heykhoalaLlmProvider() {
    return process.env.HEYKOALA_LLM_PROVIDER || "";
  },
  get heykhoalaLlmModel() {
    return process.env.HEYKOALA_LLM_MODEL || "";
  },
  get heykhoalaSttProvider() {
    return process.env.HEYKOALA_STT_PROVIDER || "";
  },
  get heykhoalaSttModel() {
    return process.env.HEYKOALA_STT_MODEL || "";
  },
  get heykhoalaTtsProvider() {
    return process.env.HEYKOALA_TTS_PROVIDER || "";
  },
  get heykhoalaTtsModel() {
    return process.env.HEYKOALA_TTS_MODEL || "";
  },
  get heykhoalaNoiseCancellation() {
    return process.env.HEYKOALA_NOISE_CANCELLATION === "true";
  },
  get heykhoalaNoiseCancellationProvider() {
    return optional("HEYKOALA_NOISE_CANCELLATION_PROVIDER", "krisp");
  },
  get heykhoalaNoiseCancellationLevel() {
    return Number(optional("HEYKOALA_NOISE_CANCELLATION_LEVEL", "100"));
  },
  get appBaseUrl() {
    return process.env.APP_BASE_URL || "";
  },
};
