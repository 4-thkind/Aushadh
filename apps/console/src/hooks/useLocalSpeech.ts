import { useEffect, useRef, useState } from 'react';

interface RecognitionInstance {
  processLocally: boolean;
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: () => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  onresult: (event: {
    results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
  }) => void;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionConstructor {
  new (): RecognitionInstance;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}
const getRecognition = () => {
  const browser = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
};

/** Never falls back to remote recognition. The user explicitly installs a local pack. */
export function useLocalSpeech(options: {
  language: string;
  onTranscript: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [localService, setLocalService] = useState(false);
  const recognition = useRef<RecognitionInstance | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const discard = useRef(false);
  const upload = useRef<AbortController | null>(null);
  const current = useRef(options);
  current.current = options;
  useEffect(
    () => () => {
      discard.current = true;
      recognition.current?.abort();
      if (recordingTimer.current) clearTimeout(recordingTimer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      microphone.current?.getTracks().forEach((track) => track.stop());
      upload.current?.abort();
    },
    [],
  );
  useEffect(() => setCanInstall(false), [options.language]);

  async function start() {
    if (processing) return;
    if (listening) {
      if (recorder.current?.state === 'recording') recorder.current.stop();
      else recognition.current?.stop();
      return;
    }
    setProcessing(true);
    try {
      const response = await fetch('/api/speech/status', { signal: AbortSignal.timeout(5000) });
      const status = await response.json();
      if (status.configured) {
        if (!status.ready) throw new Error('Local speech is starting. Please try again shortly.');
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
          throw new Error(
            'This browser cannot record audio. Open the local app in Chrome or Edge, or dictate with Flow into the field.',
          );
        }
        discard.current = false;
        microphone.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((mime) =>
          MediaRecorder.isTypeSupported(mime),
        );
        const instance = new MediaRecorder(
          microphone.current,
          type ? { mimeType: type } : undefined,
        );
        recorder.current = instance;
        const chunks: Blob[] = [];
        instance.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        instance.onerror = () => {
          discard.current = true;
          if (recordingTimer.current) clearTimeout(recordingTimer.current);
          microphone.current?.getTracks().forEach((track) => track.stop());
          setListening(false);
          setProcessing(false);
          current.current.onError(
            'The microphone recording failed. Your existing text is unchanged.',
          );
        };
        instance.onstop = async () => {
          if (recordingTimer.current) clearTimeout(recordingTimer.current);
          microphone.current?.getTracks().forEach((track) => track.stop());
          if (discard.current) return;
          setListening(false);
          setProcessing(true);
          upload.current = new AbortController();
          try {
            const audio = new Blob(chunks, {
              type: instance.mimeType || 'application/octet-stream',
            });
            const result = await fetch(
              '/api/speech/transcribe?language=' + encodeURIComponent(current.current.language),
              {
                method: 'POST',
                headers: { 'Content-Type': audio.type },
                body: audio,
                signal: upload.current.signal,
              },
            );
            const data = await result.json();
            if (!result.ok || typeof data.text !== 'string' || !data.text.trim())
              throw new Error(data.error || 'No speech was detected. Please try again.');
            current.current.onError('');
            current.current.onTranscript(data.text);
            current.current.onFinal(data.text);
          } catch (error) {
            if (!discard.current) current.current.onError((error as Error).message);
          } finally {
            if (!discard.current) setProcessing(false);
          }
        };
        instance.start(250);
        recordingTimer.current = setTimeout(() => {
          if (instance.state === 'recording') instance.stop();
        }, 30000);
        setLocalService(true);
        setListening(true);
        setProcessing(false);
        current.current.onError('');
        return;
      }
    } catch (error) {
      microphone.current?.getTracks().forEach((track) => track.stop());
      setProcessing(false);
      current.current.onError((error as Error).message);
      return;
    }
    setProcessing(false);
    const Constructor = getRecognition();
    if (!Constructor?.available) {
      current.current.onError(
        'This browser cannot verify on-device speech. Dictate with Flow into the field, or type. The app will not silently send audio to a cloud service.',
      );
      return;
    }
    try {
      const status = await Constructor.available({
        langs: [options.language],
        processLocally: true,
      });
      if (status !== 'available') {
        setCanInstall(status === 'downloadable' && !!Constructor.install);
        current.current.onError(
          status === 'downloadable'
            ? 'Set up the local speech pack using the button below the dictation field. This one-time download needs internet.'
            : `On-device ${options.language} speech is ${status}. Try the English local pack, Flow, or the keyboard.`,
        );
        return;
      }
      const instance = new Constructor();
      instance.processLocally = true;
      instance.lang = options.language;
      instance.interimResults = true;
      instance.continuous = false;
      instance.onstart = () => setListening(true);
      instance.onend = () => setListening(false);
      instance.onerror = (event) => {
        setListening(false);
        current.current.onError(`Microphone: ${event.error}. The typed input remains available.`);
      };
      instance.onresult = (event) => {
        const results = Array.from(event.results);
        const text = results.map((result) => result[0].transcript).join(' ');
        current.current.onTranscript(text);
        if (results.at(-1)?.isFinal) current.current.onFinal(text);
      };
      recognition.current = instance;
      instance.start();
    } catch (error) {
      current.current.onError((error as Error).message);
    }
  }

  async function install() {
    setInstalling(true);
    try {
      const installed = await getRecognition()?.install?.({
        langs: [options.language],
        processLocally: true,
      });
      if (!installed) throw new Error('The browser could not install this speech pack.');
      setCanInstall(false);
      current.current.onError('');
    } catch (error) {
      current.current.onError((error as Error).message);
    } finally {
      setInstalling(false);
    }
  }
  return { listening, processing, localService, canInstall, installing, start, install };
}
