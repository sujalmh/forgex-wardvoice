import { configuredVoiceProvider } from "./lib/config";

export function register() {
  try {
    configuredVoiceProvider();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
