import React from 'react';
import { Bot, Info } from 'lucide-react';

/**
 * AiAnalysisCard - Truthful AI status display for Stage 1
 * Does not display fake confidence scores.
 */
export default function AiAnalysisCard({ aiData }) {
  // If real AI inference is performed in future phases, display real predictions
  if (aiData && aiData.confidence !== null && aiData.confidence !== undefined) {
    return (
      <div className="rounded-2xl border border-emerald-500/20 bg-slate-900/90 p-5 space-y-3 shadow-sm">
        <div className="flex items-center gap-2.5 text-emerald-400">
          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <Bot className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-white">AI Vision Analysis</h3>
        </div>
        <div className="space-y-1 text-xs text-slate-300">
          <p>
            Detected: <span className="text-emerald-400 font-semibold">{aiData.detectedIssue || aiData.category}</span>
          </p>
          <p className="text-slate-400">
            Confidence: <span className="font-mono text-white">{aiData.confidence}%</span>
          </p>
        </div>
      </div>
    );
  }

  // Honest Stage-1 status display
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-2.5 text-slate-400">
        <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
          <Bot className="w-5 h-5 text-slate-400" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-white">AI Vision Module</h3>
          <span className="text-[11px] text-amber-400 font-medium">Stage 1 Foundation Active</span>
        </div>
      </div>

      <div className="text-xs text-slate-400 leading-relaxed space-y-1.5">
        <p>
          AI-based image detection (YOLOv8) will be integrated in the next development phase.
        </p>
        <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
          <Info className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span>Python FastAPI microservice operational on port 8000.</span>
        </p>
      </div>
    </div>
  );
}
