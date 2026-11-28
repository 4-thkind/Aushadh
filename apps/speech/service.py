"""Local, ephemeral audio transcription. No remote ASR or transcript substitution."""
import io
import logging
import os
import threading
from contextlib import asynccontextmanager

import av
from fastapi import FastAPI, HTTPException, Request
from faster_whisper import WhisperModel
from starlette.concurrency import run_in_threadpool

MODEL_NAME = os.environ.get("WHISPER_MODEL", "base.en")
MAX_BYTES = 8 * 1024 * 1024
MAX_SECONDS = 35
model = None
lock = threading.Lock()

@asynccontextmanager
async def lifespan(_app):
    global model
    model = await run_in_threadpool(
        lambda: WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", cpu_threads=4,
                             download_root=os.environ.get("MODEL_CACHE", "/models"))
    )
    yield
    model = None

app = FastAPI(lifespan=lifespan)

@app.get("/health")
def health():
    return {"ready": model is not None, "model": MODEL_NAME}

def recognize(data, language):
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Local speech is busy. Please try again shortly.")
    try:
        if model is None:
            raise HTTPException(503, "Local speech is still starting.")
        try:
            with av.open(io.BytesIO(data)) as container:
                if not container.streams.audio:
                    raise ValueError("No audio track")
                if container.duration and container.duration / av.time_base > MAX_SECONDS:
                    raise HTTPException(413, "Record no more than 30 seconds at a time.")
                decoded_seconds = 0
                for frame in container.decode(audio=0):
                    decoded_seconds += frame.samples / frame.sample_rate
                    if decoded_seconds > MAX_SECONDS:
                        raise HTTPException(413, "Record no more than 30 seconds at a time.")
            segments, info = model.transcribe(
                io.BytesIO(data), language=language, beam_size=5, temperature=0,
                vad_filter=True, condition_on_previous_text=False,
                initial_prompt="Pharmacy dictation. Paracetamol, Amoxyclav, metformin. Batch, expiry, milligrams, tablets, strips. Spoken commands: day close, recall, undo.",
            )
            if info.duration > MAX_SECONDS:
                raise HTTPException(413, "Record no more than 30 seconds at a time.")
            text = " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.65).strip()
        except HTTPException:
            raise
        except Exception as error:
            logging.getLogger(__name__).exception("Local audio transcription failed")
            raise HTTPException(422, "The audio could not be decoded. Record a new short clip.") from error
        if not text:
            raise HTTPException(422, "No speech was detected. Please try speaking again.")
        return {"text": text, "language": info.language, "model": MODEL_NAME, "durationSeconds": round(info.duration, 3)}
    finally:
        lock.release()

@app.post("/transcribe")
async def transcribe(request: Request, language: str = "en"):
    if language not in {"en", "hi"}:
        raise HTTPException(400, "Choose English or Hindi.")
    if language != "en" and MODEL_NAME.endswith(".en"):
        raise HTTPException(422, "This local model supports English. Use Flow for Hindi dictation, or configure a multilingual Whisper model.")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "Audio exceeds the 8 MB limit.")
    if len(data) < 100:
        raise HTTPException(400, "Recorded microphone audio is required.")
    return await run_in_threadpool(recognize, bytes(data), language)
