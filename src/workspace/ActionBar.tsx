import { useEffect, useRef, useState } from "react";

type Recognition = {
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
};

export function ActionBar({ onSearch, onHome }: { onHome?: () => void; onSearch: (value: string) => void }) {
  const session = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => () => {
    const active = session.current;
    session.current = null;
    active?.abort();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  function stop() {
    const active = session.current;
    session.current = null;
    setListening(false);
    setNotice("");
    active?.abort();
  }

  function toggleVoice() {
    if (session.current) return stop();
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) return setNotice("Voice search is unavailable here. Use Search actions to type.");
    setNotice("");
    try {
      const recognition = new Speech();
      session.current = recognition;
      recognition.onresult = event => {
        if (session.current !== recognition) return;
        const query = event.results[0][0].transcript.trim();
        stop();
        onSearch(query);
      };
      recognition.onerror = () => {
        if (session.current !== recognition) return;
        session.current = null;
        setListening(false);
        setNotice("Couldn’t hear you. Check microphone access or type your search.");
      };
      recognition.onend = () => {
        if (session.current !== recognition) return;
        session.current = null;
        setListening(false);
      };
      recognition.start();
      setListening(true);
    } catch {
      session.current = null;
      setNotice("Couldn’t start voice search. Use Search actions to type.");
    }
  }

  return (
    <div className="action-bar" role="group" aria-label="Action search">
      <span role="status">{listening ? "Listening… Click the mic to stop." : notice}</span>
      {onHome && <button className="action-home" aria-label="Back to dashboard" title="Back to dashboard" onClick={() => { stop(); onHome(); }}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z"/></svg>
      </button>}
      <button className="dashboard-command-button" onClick={() => { stop(); onSearch(""); }}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        Search actions <kbd>Ctrl/⌘ K</kbd>
      </button>
      <button className="voice-search" aria-label={listening ? "Stop listening" : "Voice search"} aria-pressed={listening} onClick={toggleVoice}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>
      </button>
    </div>
  );
}
