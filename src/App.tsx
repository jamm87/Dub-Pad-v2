import React, { useState, useEffect, useRef } from 'react';
import { Volume2, Power, RotateCw, Settings2, Activity } from 'lucide-react';
import { PRESETS, SoundPreset, Voice, initAudio, setMasterVolume, stopAllVoices } from './lib/audioEngine';

function Pad({ preset, numKey, isExternalActive, onInteraction }: { preset: SoundPreset, numKey: string, isExternalActive: boolean, onInteraction: () => void }) {
  const [isLatched, setIsLatched] = useState(false);
  const [modRateMult, setModRateMult] = useState(1);
  const [pitchMult, setPitchMult] = useState(1);
  const [voiceState, setVoiceState] = useState<Voice | null>(null);
  const voiceRef = useRef<Voice | null>(null);
  const isLatchedRef = useRef(isLatched);

  const setVoice = (v: Voice | null) => {
    voiceRef.current = v;
    setVoiceState(v);
  };

  useEffect(() => {
    isLatchedRef.current = isLatched;
  }, [isLatched]);

  // Update voice parameters live if playing
  useEffect(() => {
    if (voiceState) {
      voiceState.update(modRateMult, pitchMult);
    }
  }, [modRateMult, pitchMult, voiceState]);

  const handleTriggerDown = React.useCallback(() => {
    onInteraction();
    initAudio();
    if (isLatchedRef.current) {
      if (voiceRef.current) {
        voiceRef.current.stop();
        setVoice(null);
      } else {
        setVoice(new Voice(preset, modRateMult, pitchMult, () => setVoice(null)));
      }
    } else {
      if (!voiceRef.current) {
        setVoice(new Voice(preset, modRateMult, pitchMult, () => setVoice(null)));
      }
    }
  }, [preset, modRateMult, pitchMult, onInteraction]);

  const handleTriggerUp = React.useCallback(() => {
    if (!isLatchedRef.current && voiceRef.current) {
      voiceRef.current.stop();
      setVoice(null);
    }
  }, []);

  const prevExternal = useRef(false);
  useEffect(() => {
    if (isExternalActive !== prevExternal.current) {
      if (isExternalActive) {
        handleTriggerDown();
      } else {
        handleTriggerUp();
      }
      prevExternal.current = isExternalActive;
    }
  }, [isExternalActive, handleTriggerDown, handleTriggerUp]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    handleTriggerDown();
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.preventDefault();
    handleTriggerUp();
  };

  const isPlaying = voiceState !== null;

  return (
    <div className={`flex flex-col gap-4 p-4 rounded-xl border-t-2 ${isPlaying ? 'bg-zinc-800 border-amber-500 shadow-[0_-2px_15px_rgba(245,158,11,0.15)]' : 'bg-zinc-900 border-zinc-700'} transition-all duration-150`}>
      {/* Header */}
      <div className="flex justify-between items-center">
        <h3 className="text-zinc-200 font-bold tracking-widest text-sm flex items-center gap-2">
          <span className="bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded text-xs border border-zinc-700">{numKey}</span>
          {isPlaying && <Activity size={14} className="text-amber-500 animate-pulse" />}
          {preset.name}
        </h3>
        <button
          onClick={() => setIsLatched(!isLatched)}
          className={`text-xs px-2 py-1 rounded border font-mono font-bold transition-colors ${
            isLatched 
              ? 'bg-amber-500 text-zinc-950 border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.5)]' 
              : 'bg-zinc-800 text-zinc-500 border-zinc-700 hover:text-zinc-300'
          }`}
        >
          {isLatched ? 'HOLD ON' : 'HOLD OFF'}
        </button>
      </div>

      {/* Main Trigger Button */}
      <button
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative h-24 rounded-lg w-full flex items-center justify-center font-bold tracking-widest text-lg select-none touch-none transition-all ${
          isPlaying 
            ? 'bg-amber-500 text-zinc-950 shadow-[0_0_20px_rgba(245,158,11,0.4)] scale-[0.98]' 
            : 'bg-zinc-700 text-amber-500 shadow-md hover:bg-zinc-600'
        }`}
      >
        TRIGGER
      </button>

      {/* Controls */}
      <div className="flex flex-col gap-4 mt-2">
        {/* Mod Rate Slider */}
        <div className="flex flex-col gap-1 w-full relative">
          <div className="flex justify-between text-xs font-mono text-zinc-400 uppercase">
            <span className="flex items-center gap-1"><RotateCw size={12}/> Mod Rate</span>
            <span>{modRateMult.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.1" max="5.0" step="0.1"
            value={modRateMult}
            onChange={(e) => setModRateMult(parseFloat(e.target.value))}
            className="w-full h-2 bg-black rounded-lg appearance-none cursor-pointer accent-amber-500"
          />
        </div>

        {/* Pitch Slider */}
        <div className="flex flex-col gap-1 w-full relative">
          <div className="flex justify-between text-xs font-mono text-zinc-400 uppercase">
            <span className="flex items-center gap-1"><Settings2 size={12}/> Master Pitch</span>
            <span>{pitchMult.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.2" max="3.0" step="0.1"
            value={pitchMult}
            onChange={(e) => setPitchMult(parseFloat(e.target.value))}
            className="w-full h-2 bg-black rounded-lg appearance-none cursor-pointer accent-amber-500"
          />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [masterVol, setMasterVol] = useState(0.8);
  const [activeKeys, setActiveKeys] = useState<Set<string>>(new Set());
  const lastUsedKey = useRef<string>('1');
  const spaceKeyTriggered = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Force focus so the iframe can receive keyboard events immediately
    containerRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return; // Ignore hold repeats
      
      const key = e.key;
      const isNumberKey = ['1','2','3','4','5','6','7','8'].includes(key);
      const isSpace = e.code === 'Space';

      // Crucial: Initialize audio synchronously in the user gesture event
      if (isNumberKey || isSpace) {
        initAudio();
      }

      if (isNumberKey) {
         setActiveKeys(prev => {
            const next = new Set(prev);
            next.add(key);
            return next;
         });
         lastUsedKey.current = key;
      } else if (isSpace && !spaceKeyTriggered.current) {
         e.preventDefault(); // Prevent scrolling down
         spaceKeyTriggered.current = lastUsedKey.current;
         setActiveKeys(prev => {
            const next = new Set(prev);
            if (spaceKeyTriggered.current) {
              next.add(spaceKeyTriggered.current);
            }
            return next;
         });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key;
      const isNumberKey = ['1','2','3','4','5','6','7','8'].includes(key);
      const isSpace = e.code === 'Space';

      if (isNumberKey) {
         setActiveKeys(prev => {
            const next = new Set(prev);
            next.delete(key);
            return next;
         });
      } else if (isSpace && spaceKeyTriggered.current) {
         e.preventDefault();
         const keyToRemove = spaceKeyTriggered.current;
         spaceKeyTriggered.current = null;
         setActiveKeys(prev => {
            const next = new Set(prev);
            next.delete(keyToRemove);
            return next;
         });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(() => {
    setMasterVolume(masterVol);
  }, [masterVol]);

  const handlePanic = () => {
    stopAllVoices();
  };

  return (
    <div 
      ref={containerRef}
      tabIndex={0}
      className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8 font-sans select-none focus:outline-none"
    >
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Top Control Panel */}
        <div className="flex flex-col md:flex-row justify-between items-center p-6 bg-zinc-900 border border-zinc-800 rounded-2xl gap-6 shadow-xl">
          <div className="flex flex-col">
            <h1 className="text-3xl font-black tracking-tighter text-amber-500">
              DUB<span className="text-white opacity-90">SYNDICATE</span>
            </h1>
            <p className="text-zinc-400 text-sm font-mono tracking-widest uppercase">Analog Siren Modulator</p>
          </div>

          <div className="flex items-center gap-8 w-full md:w-auto">
            <div className="flex flex-col gap-2 flex-grow md:w-48">
              <div className="flex justify-between text-xs font-mono text-zinc-400">
                <span className="flex items-center gap-1"><Volume2 size={14}/> Output</span>
                <span>{Math.round(masterVol * 100)}%</span>
              </div>
              <input
                type="range"
                min="0" max="1" step="0.01"
                value={masterVol}
                onChange={(e) => setMasterVol(parseFloat(e.target.value))}
                className="w-full h-3 bg-black rounded-lg appearance-none cursor-pointer accent-white"
              />
            </div>

            <button
              onClick={handlePanic}
              className="flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-6 rounded-xl transition-colors shadow-[0_0_15px_rgba(220,38,38,0.3)] active:scale-95 whitespace-nowrap"
            >
              <Power size={18} strokeWidth={3} />
              PANIC
            </button>
          </div>
        </div>

        {/* Global info */}
        <div className="text-center md:text-left text-zinc-500 text-sm">
          <p>Conecta a una unidad de delay externa. Presiona TRIGGER (o teclas 1-8) para audio momentáneo. Usa SPACE para repetir el último sonido, o selecciona HOLD ON para bucles infinitos listos para modulación.</p>
        </div>

        {/* Pads Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {PRESETS.map((preset, idx) => {
            const numKey = (idx + 1).toString();
            return (
              <Pad 
                key={preset.id} 
                preset={preset} 
                numKey={numKey}
                isExternalActive={activeKeys.has(numKey)}
                onInteraction={() => { lastUsedKey.current = numKey; }}
              />
            );
          })}
        </div>
        
      </div>
    </div>
  );
}
