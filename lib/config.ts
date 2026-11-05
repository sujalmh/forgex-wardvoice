function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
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
};
