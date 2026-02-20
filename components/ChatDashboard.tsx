"use client";
import { useState } from 'react';
import { Send, Database, Loader2 } from 'lucide-react';
import DynamicChart from './DynamicChart';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  chart?: any;
};

export default function ChatDashboard() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage, history: messages })
      });
      
      const data = await res.json();
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: data.response || data.error || "An error occurred.", 
        chart: data.chart 
      }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: "Failed to connect to the server." }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Header */}
      <header className="flex items-center p-4 bg-slate-900 text-white shadow-md">
        <Database className="mr-3 h-6 w-6" />
        <h1 className="text-xl font-semibold">INM Bank Data Quality Analyzer</h1>
      </header>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6 bg-slate-900">
        {messages.length === 0 && (
          <div className="text-center text-slate-500 mt-20">
            <h2 className="text-2xl font-semibold mb-2">Welcome to your Database Assistant</h2>
            <p>Ask me anything about your data quality, customer counts, or validation errors.</p>
          </div>
        )}
        
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div className={`max-w-[80%] p-4 rounded-xl shadow-sm ${msg.role === 'user' ? 'bg-cyan-600 text-white border border-slate-200 rounded-br-none' : 'bg-cyan-900 text-white border border-slate-200 rounded-bl-none'}`}>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
            {/* Render chart if assistant returned chart data */}
            {msg.role === 'assistant' && msg.chart && (
              <div className="w-full max-w-2xl mt-2 ">
                <DynamicChart chartData={msg.chart} />
              </div>
            )}
          </div>
        ))}
        {isLoading && (
          <div className="flex items-start">
            <div className="p-4 bg-cyan-900 border border-slate-200 rounded-xl rounded-bl-none shadow-sm flex items-center text-slate-300">
              <Loader2 className="animate-spin h-5 w-5 mr-2" /> Analyzing database...
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="p-4 bg-slate-900">
        <form onSubmit={sendMessage} className="flex gap-2 max-w-4xl mx-auto">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            // placeholder='e.g., "How many customers are inactive?" or "Show top 10 email domains in a pie chart"'
            className="flex-1 p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 text-slate-900"
            disabled={isLoading}
          />
          <button 
            type="submit" 
            disabled={isLoading || !input.trim()}
            className="bg-indigo-900 text-white p-3 rounded-lg hover:bg-indigo-950 transition-colors disabled:opacity-80 flex items-center justify-center"
          >
            <Send className="h-5 w-6" />
          </button>
        </form>
      </div>
    </div>
  );
}