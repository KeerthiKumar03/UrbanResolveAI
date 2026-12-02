import React from 'react';
import { Link } from 'react-router-dom';
import { 
  Upload,
  MapPin, 
  CheckCircle2, 
  ArrowRight, 
  Search, 
  PlusCircle,
  Hammer,
  Trash2,
  Droplets,
  Lightbulb,
  Construction,
  Trees
} from 'lucide-react';

export default function LandingPage() {
  const commonProblems = [
    {
      id: 'pothole',
      name: 'Potholes',
      emoji: '🕳️',
      icon: Hammer,
      desc: 'Craters, road cracks, and deep asphalt holes',
      color: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      id: 'garbage',
      name: 'Garbage',
      emoji: '🗑️',
      icon: Trash2,
      desc: 'Overflowing dumpsters, litter piles, and roadside waste',
      color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      id: 'streetlight',
      name: 'Broken Streetlights',
      emoji: '💡',
      icon: Lightbulb,
      desc: 'Dark streets, unlit lamps, and flickering bulbs',
      color: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
    },
    {
      id: 'water_leak',
      name: 'Water Leakage',
      emoji: '💧',
      icon: Droplets,
      desc: 'Burst pipelines, drinking water leaks, and open drains',
      color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
    },
    {
      id: 'drainage',
      name: 'Damaged Roads',
      emoji: '🚧',
      icon: Construction,
      desc: 'Broken pavement, open utility trenches, and damaged curbs',
      color: 'bg-orange-500/10 text-orange-400 border-orange-500/20'
    },
    {
      id: 'tree_hazard',
      name: 'Other Civic Problems',
      emoji: '🌳',
      icon: Trees,
      desc: 'Fallen branches, park maintenance, and general hazards',
      color: 'bg-teal-500/10 text-teal-400 border-teal-500/20'
    }
  ];

  const steps = [
    {
      number: '1',
      title: 'Upload a Photo',
      desc: 'Upload an existing photo of the problem from your device.',
      icon: Upload,
      color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
    },
    {
      number: '2',
      title: 'Tell Us Where',
      desc: 'Share your location with one tap or type your street name.',
      icon: MapPin,
      color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
    },
    {
      number: '3',
      title: 'We Take It Forward',
      desc: 'We identify the issue and send it to the appropriate municipal team.',
      icon: CheckCircle2,
      color: 'bg-teal-500/10 text-teal-400 border-teal-500/30'
    }
  ];

  return (
    <div className="space-y-16 sm:space-y-24 pb-20">
      
      {/* Hero Section */}
      <section className="relative pt-12 sm:pt-20 px-4 sm:px-6 lg:px-8 text-center max-w-4xl mx-auto space-y-6">
        
        {/* Simple Friendly Badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>UrbanResolve AI • City Problem Reporting</span>
        </div>

        {/* Main Heading */}
        <h1 className="text-4xl sm:text-6xl font-extrabold text-white tracking-tight leading-tight">
          Report a Problem in Your City
        </h1>

        {/* Supporting Text */}
        <p className="text-base sm:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed">
          See a pothole, garbage pile, broken streetlight or water leakage?
          Upload a photo and tell us where it is. We'll help send it to the right department.
        </p>

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <Link
            to="/report"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-4 rounded-2xl font-bold text-base bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30 transition-all hover:scale-[1.02]"
          >
            <Upload className="w-5 h-5" />
            <span>Report a Problem</span>
            <ArrowRight className="w-5 h-5" />
          </Link>

          <Link
            to="/track"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl font-semibold text-base bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 transition-all"
          >
            <Search className="w-5 h-5 text-emerald-400" />
            <span>Track My Complaint</span>
          </Link>
        </div>

      </section>

      {/* What Can You Report Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            What can you report?
          </h2>
          <p className="text-sm text-slate-400">
            Choose a problem category below to start your report quickly
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {commonProblems.map((prob) => {
            const Icon = prob.icon;
            return (
              <Link
                key={prob.id}
                to={`/report?cat=${prob.id}`}
                className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-900 transition-all group flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-3xl">{prob.emoji}</span>
                    <div className={`p-2.5 rounded-xl border ${prob.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition-colors">
                      {prob.name}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {prob.desc}
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-400 group-hover:translate-x-1 transition-transform">
                  <span>Report this problem</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Simple How It Works Section */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            How it works
          </h2>
          <p className="text-sm text-slate-400">
            Three simple steps to report any civic issue in your neighborhood
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.number}
                className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col items-center text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-400 font-extrabold text-lg">
                  {step.number}
                </div>
                <div className={`p-3 rounded-2xl border ${step.color}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-white">{step.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-xs mx-auto">
                    {step.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Reassuring Citizen Banner */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="p-8 sm:p-10 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-slate-800 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Ready to help improve your neighborhood?
          </h2>
          <p className="text-sm text-slate-300 max-w-lg mx-auto">
            Reporting takes less than a minute. You'll get a tracking code to check resolution progress anytime.
          </p>
          <div className="pt-2">
            <Link
              to="/report"
              className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/30 transition-all"
            >
              <PlusCircle className="w-5 h-5" />
              <span>Report a Problem Now</span>
            </Link>
          </div>
        </div>
      </section>

    </div>
  );
}
