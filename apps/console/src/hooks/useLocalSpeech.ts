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
  const recognition = useRef<RecognitionInstance | null>(null);
  const current = useRef(options);
  current.current = options;
  useEffect(() => () => recognition.current?.abort(), []);
  useEffect(() => setCanInstall(false), [options.language]);

  async function start() {
    if (listening) return recognition.current?.stop();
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
  return { listening, canInstall, installing, start, install };
}
