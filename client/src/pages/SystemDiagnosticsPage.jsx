import React, { useState } from 'react';
import { Activity, Server, Cpu, CheckCircle2, AlertCircle, RefreshCw, Layers, ShieldCheck } from 'lucide-react';

export default function SystemDiagnosticsPage() {
  const [backendStatus, setBackendStatus] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [loadingBackend, setLoadingBackend] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);

  const checkBackendHealth = async () => {
    setLoadingBackend(true);
    try {
      const res = await fetch('http://localhost:5000/api/health');
      const data = await res.json();
      setBackendStatus(data);
    } catch (err) {
      setBackendStatus({ error: err.message, status: 'offline', note: 'Start backend with: cd server && npm run dev' });
    } finally {
      setLoadingBackend(false);
    }
  };

  const checkAiHealth = async () => {
    setLoadingAi(true);
    try {
      const res = await fetch('http://localhost:8000/health');
      const data = await res.json();
      setAiStatus(data);
    } catch (err) {
      setAiStatus({ error: err.message, status: 'offline', note: 'Start AI service with: cd ai-service && python main.py' });
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      
      {/* Header */}
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <Activity className="w-3.5 h-3.5" />
          <span>Architecture & Microservices Diagnostic Monitor</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          System Health & Service Probes
        </h1>
        <p className="text-xs text-slate-400 max-w-2xl">
          Test real-time connectivity across the decoupled 3-tier microservices of UrbanResolve AI.
        </p>
      </div>

      {/* Services Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Frontend Tier Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
              Frontend Client
            </span>
            <span className="flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Port 5173
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-white">React 18 + Vite</h3>
            <p className="text-xs text-slate-400 mt-1">Tailwind CSS UI with React Router</p>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-400 space-y-1">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Operational (Stage 1 Client Active)</span>
            </div>
            <div className="text-[10px] text-slate-500">
              Responsive UI for Stage 1
            </div>
          </div>
        </div>

        {/* Backend Tier Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Backend Service
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              Port 5000
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-white">Node.js + Express</h3>
            <p className="text-xs text-slate-400 mt-1">REST API Gateway & MongoDB Controller</p>
          </div>

          <button
            onClick={checkBackendHealth}
            disabled={loadingBackend}
            className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loadingBackend ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
            <span>Test /api/health Endpoint</span>
          </button>

          {backendStatus && (
            <pre className="text-[10px] font-mono text-slate-300 bg-slate-950 p-2.5 rounded-lg border border-slate-800 overflow-x-auto max-h-32">
              {JSON.stringify(backendStatus, null, 2)}
            </pre>
          )}
        </div>

        {/* AI Microservice Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-400">
              AI Microservice
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              Port 8000
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-white">Python FastAPI</h3>
            <p className="text-xs text-slate-400 mt-1">AI Microservice Foundation (YOLOv8 to be integrated)</p>
          </div>

          <button
            onClick={checkAiHealth}
            disabled={loadingAi}
            className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loadingAi ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
            <span>Test /health Endpoint</span>
          </button>

          {aiStatus && (
            <pre className="text-[10px] font-mono text-slate-300 bg-slate-950 p-2.5 rounded-lg border border-slate-800 overflow-x-auto max-h-32">
              {JSON.stringify(aiStatus, null, 2)}
            </pre>
          )}
        </div>

      </div>

      {/* Decoupling Compliance Card */}
      <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Project Rule #5 Compliance: Strict Separation of Concerns</span>
        </h4>
        <p className="text-xs text-slate-400 leading-relaxed">
          The three services (<code className="text-emerald-400">client</code>, <code className="text-emerald-400">server</code>, and <code className="text-emerald-400">ai-service</code>) remain strictly decoupled. The frontend client communicates over standard REST APIs, while backend and AI endpoints can be started or stopped independently without breaking frontend execution.
        </p>
      </div>

    </div>
  );
}
