function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

const VOICE_PROVIDERS = ["heykhoala"] as const;
type ConfiguredVoiceProvider = (typeof VOICE_PROVIDERS)[number];

export function configuredVoiceProvider(): ConfiguredVoiceProvider {
  const value = optional("VOICE_PROVIDER", "heykhoala");
  if (!VOICE_PROVIDERS.includes(value as ConfiguredVoiceProvider)) {
    throw new Error(
      `Invalid VOICE_PROVIDER "${value}". Expected "heykhoala".`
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
    return required("LLM_MODEL");
  },
  get audioSttModel() {
    return process.env.AUDIO_STT_MODEL || required("LLM_MODEL");
  },
  get llmBaseUrl() {
    return required("LLM_BASE_URL");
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
    return (process.env.VISION_TEST_MODELS || process.env.IMAGE_OCR_MODEL || "")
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
  get voiceProvider() {
    return configuredVoiceProvider();
  },
  get heykhoalaBaseUrl() {
    return process.env.HEYKOALA_BASE_URL || "";
  },
  get heykhoalaApiKey() {
    return process.env.HEYKOALA_API_KEY || "";
  },
  get heykhoalaSttProvider() {
    return optional("HEYKOALA_STT_PROVIDER", "sarvam");
  },
  get heykhoalaSttModel() {
    return optional("HEYKOALA_STT_MODEL", "saaras:v3");
  },
  get heykhoalaSttLanguage() {
    return optional("HEYKOALA_STT_LANGUAGE", "en-IN");
  },
  get heykhoalaLlmProvider() {
    return optional("HEYKOALA_LLM_PROVIDER", "inference");
  },
  get heykhoalaLlmModel() {
    return optional("HEYKOALA_LLM_MODEL", "openai/gpt-5.4-mini");
  },
  get heykhoalaLlmTemperature() {
    return Number(optional("HEYKOALA_LLM_TEMPERATURE", "0.4"));
  },
  get heykhoalaTtsProvider() {
    return optional("HEYKOALA_TTS_PROVIDER", "inference");
  },
  get heykhoalaTtsModel() {
    return optional("HEYKOALA_TTS_MODEL", "cartesia/sonic-3");
  },
  get heykhoalaTtsVoice() {
    return optional("HEYKOALA_TTS_VOICE", "95d51f79-c397-46f9-b49a-23763d3eaa2d");
  },
  get heykhoalaTtsLanguage() {
    return optional("HEYKOALA_TTS_LANGUAGE", "en");
  },
  get heykhoalaVadConfig() {
    return {
      min_silence_duration: 0.55,
      activation_threshold: 0.65,
      min_speech_duration: 0.05,
      prefix_padding_duration: 0.5,
      min_endpointing_delay: 0.3,
      max_endpointing_delay: 1.5,
      min_interruption_duration: 0.8,
      min_interruption_words: 0,
      resume_false_interruption: true,
      false_interruption_timeout: 0.9,
    };
  },
  get heykhoalaNoiseCancellation() {
    return process.env.HEYKOALA_NOISE_CANCELLATION !== "false";
  },
  get heykhoalaNoiseCancellationProvider() {
    return optional("HEYKOALA_NOISE_CANCELLATION_PROVIDER", "krisp_viva");
  },
  get heykhoalaNoiseCancellationLevel() {
    return Number(optional("HEYKOALA_NOISE_CANCELLATION_LEVEL", "75"));
  },
  get appBaseUrl() {
    return process.env.APP_BASE_URL || "";
  },
};
