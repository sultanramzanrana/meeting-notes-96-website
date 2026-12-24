// Meeting Notes 96 — on-device transcription (Whisper) next step.
// Audio never leaves the device. No bot joins any call; recording and
// transcription both need everyone's consent first. The free Whisper
// model downloads only when the user taps transcribe, then the browser
// caches it. If the model cannot load, the app says so plainly and
// live writing / paste transcript still work.

export const WHISPER_MODEL = "Xenova/whisper-base";
export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 2 * 60 * 60;
export const CHUNK_SECONDS = 30;

export function validateAudioFile(file) {
  if (!file) return { ok: false, reason: "Choose an audio file first." };
  if (file.size === 0) return { ok: false, reason: "That audio file is empty." };
  if (file.size > MAX_AUDIO_BYTES) return { ok: false, reason: "Audio file is too large for on-device transcription (max 100 MB)." };
  const type = file.type || "";
  const name = (file.name || "").toLowerCase();
  const known = type.startsWith("audio/") || type.startsWith("video/") ||
    /\.(mp3|wav|m4a|ogg|opus|webm|mp4|flac)$/.test(name);
  if (!known) return { ok: false, reason: "That does not look like an audio file." };
  return { ok: true };
}

export function planChunks(durationSeconds) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return [];
  const chunks = [];
  for (let start = 0; start < durationSeconds; start += CHUNK_SECONDS) {
    chunks.push({ start, end: Math.min(start + CHUNK_SECONDS, durationSeconds) });
  }
  return chunks;
}

export function consentGate(consented) {
  return consented
    ? { ok: true }
    : { ok: false, reason: "Recording needs everyone's consent first. Tick the consent box only after everyone agrees." };
}

export function whisperLanguage(uiLanguage) {
  if (uiLanguage === "ur-PK") return "urdu";
  return "english";
}

let pipelinePromise = null;
export async function loadWhisper(onProgress) {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const mod = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2");
      mod.env.allowLocalModels = false;
      return mod.pipeline("automatic-speech-recognition", WHISPER_MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: onProgress,
      });
    })();
    pipelinePromise.catch(() => { pipelinePromise = null; });
  }
  return pipelinePromise;
}

async function decodeTo16kMono(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error("This browser cannot decode audio on device.");
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const channel = buffer.getChannelData(0);
    if (buffer.numberOfChannels === 1) return { samples: channel, duration: buffer.duration };
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < buffer.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
    }
    return { samples: mono, duration: buffer.duration };
  } finally {
    ctx.close();
  }
}

export async function transcribeOnDevice(file, uiLanguage, onStatus) {
  const check = validateAudioFile(file);
  if (!check.ok) throw new Error(check.reason);
  onStatus?.("Loading free on-device Whisper model (first time downloads, then cached)...");
  const transcriber = await loadWhisper((p) => {
    if (p?.status === "progress" && p.file) {
      onStatus?.(`Downloading model: ${p.file} ${Math.round(p.progress || 0)}%`);
    }
  });
  onStatus?.("Decoding audio on this device...");
  const { samples, duration } = await decodeTo16kMono(file);
  if (duration > MAX_AUDIO_SECONDS) throw new Error("Audio is longer than 2 hours. Split it into shorter parts for on-device transcription.");
  const chunks = planChunks(duration);
  onStatus?.(`Transcribing ${chunks.length} part(s) on this device. Audio does not leave the device.`);
  const result = await transcriber(samples, {
    language: whisperLanguage(uiLanguage),
    task: "transcribe",
    chunk_length_s: CHUNK_SECONDS,
    stride_length_s: 5,
  });
  const text = (result?.text || "").trim();
  if (!text) throw new Error("No speech was recognised in that audio.");
  return { text, durationSeconds: duration, chunks: chunks.length };
}
