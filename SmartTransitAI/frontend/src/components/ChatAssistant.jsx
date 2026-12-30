import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, RotateCcw, Send, Sparkles, User } from 'lucide-react';
import { sendAssistantMessage } from '../services/api';

const QUICK_PROMPTS = [
  'Show nearby bus stops',
  'I want to go from Railway Station to Shendra',
  'What bus stops are available?',
];

const INITIAL_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  isPlaceholder: false,
  provider: 'SmartTransit AI',
  text: 'Hello! I am SmartTransit AI, your public transport assistant for Chhatrapati Sambhajinagar. Ask me about available bus stops or bus journeys.',
};

export default function ChatAssistant() {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const messagesEndRef = useRef(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (textToSend) => {
    const trimmed = (textToSend || '').trim();
    if (!trimmed) {
      setError('Please enter a message before sending.');
      return;
    }
    if (loading || inFlightRef.current) return;

    setError('');
    const userMsg = { id: `user-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    inFlightRef.current = true;

    try {
      const reply = await sendAssistantMessage(trimmed);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setError(
        err?.message || 'Unable to get a response right now. Please try again.'
      );
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    handleSend(input);
  };

  const handleReset = () => {
    if (loading) return;
    setMessages([INITIAL_MESSAGE]);
    setError('');
  };

  return (
    <section
      aria-label="Transit AI Assistant"
      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Transit Assistant
            </h2>
            <p className="text-xs text-slate-500">
              Chhatrapati Sambhajinagar Q&amp;A
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
            <Sparkles className="h-3 w-3" />
            Live AI
          </span>
          {messages.length > 1 && (
            <button
              type="button"
              disabled={loading}
              onClick={handleReset}
              title="Reset conversation"
              aria-label="Reset conversation"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex h-72 flex-col gap-3 overflow-y-auto p-4 sm:h-80">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-2.5 ${
              msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                msg.role === 'user'
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {msg.role === 'user' ? (
                <User className="h-3.5 w-3.5" />
              ) : (
                <Bot className="h-3.5 w-3.5" />
              )}
            </div>
            <div
              className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-sm ${
                msg.role === 'user'
                  ? 'bg-teal-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
            Waiting for SmartTransit AI...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick prompts */}
      <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-4 py-2.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => handleSend(prompt)}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-600 transition hover:bg-teal-50 hover:text-teal-700 disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="px-4 pb-2 text-xs font-medium text-red-600">
          {error}
        </p>
      )}

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-200 p-3"
      >
        <input
          type="text"
          value={input}
          disabled={loading}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError('');
          }}
          placeholder="Ask a transit question..."
          className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-teal-600 p-2.5 text-white transition hover:bg-teal-700 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </section>
  );
}
