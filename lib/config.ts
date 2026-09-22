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
  get sttApiKey() {
    return process.env.STT_API_KEY || process.env.LLM_API_KEY || required("LLM_API_KEY");
  },
  get llmModel() {
    return optional("LLM_MODEL", "mimo-v2.5");
  },
  get llmBaseUrl() {
    return process.env.LLM_BASE_URL || undefined;
  },
  get sttProvider() {
    return optional("STT_PROVIDER", "google");
  },
  get sttModel() {
    return optional("STT_MODEL", "medical_dictation");
  },
  get sttLanguage() {
    return optional("STT_LANGUAGE", "en-US");
  },
  get sttSampleRate() {
    return process.env.STT_SAMPLE_RATE ? Number(process.env.STT_SAMPLE_RATE) : undefined;
  },
  get sttBaseUrl() {
    return process.env.STT_BASE_URL || undefined;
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
  get gcsBucket() {
    return process.env.GCS_BUCKET || "";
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
