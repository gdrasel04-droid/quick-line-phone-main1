import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  Unlock,
  ShieldCheck,
  AlertCircle,
  Delete,
  Store,
  User,
  LogOut,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import {
  verifyPasscode,
  markPasscodeSessionUnlocked,
} from '../../services/passcodeService';
import { UserStaff, ShopBranch } from '../../types';

interface PasscodeLockScreenProps {
  activeUser: UserStaff;
  activeShop: ShopBranch;
  passcodeSalt: string;
  passcodeHash: string;
  scope: 'user' | 'shop';
  targetId: string;
  onUnlock: () => void;
  onSignOut: () => void;
}

export const PasscodeLockScreen: React.FC<PasscodeLockScreenProps> = ({
  activeUser,
  activeShop,
  passcodeSalt,
  passcodeHash,
  scope,
  targetId,
  onUnlock,
  onSignOut,
}) => {
  const [digits, setDigits] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [shake, setShake] = useState<boolean>(false);

  const handleDigitPress = (num: string) => {
    if (isChecking) return;
    if (digits.length < 4) {
      setErrorMsg(null);
      setDigits((prev) => prev + num);
    }
  };

  const handleBackspace = () => {
    if (isChecking) return;
    setErrorMsg(null);
    setDigits((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (isChecking) return;
    setErrorMsg(null);
    setDigits('');
  };

  const checkPin = useCallback(
    async (pinToVerify: string) => {
      setIsChecking(true);
      setErrorMsg(null);

      try {
        const isValid = await verifyPasscode(pinToVerify, passcodeSalt, passcodeHash);
        if (isValid) {
          markPasscodeSessionUnlocked(targetId);
          onUnlock();
        } else {
          setShake(true);
          setErrorMsg('Incorrect 4-digit passcode. Please try again.');
          setTimeout(() => {
            setShake(false);
            setDigits('');
            setIsChecking(false);
          }, 600);
        }
      } catch (err: any) {
        setErrorMsg('Error verifying passcode. Please retry.');
        setIsChecking(false);
        setDigits('');
      }
    },
    [passcodeSalt, passcodeHash, targetId, onUnlock]
  );

  // Auto-verify as soon as 4 digits are entered
  useEffect(() => {
    if (digits.length === 4) {
      checkPin(digits);
    }
  }, [digits, checkPin]);

  // Physical keyboard support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        handleClear();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [digits, isChecking]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in select-none">
      {/* Background ambient accents */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 max-w-sm w-full text-center relative z-10 flex flex-col items-center">
        {/* Top Brand & Lock Icon */}
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/25 mb-4">
          <Lock className="w-7 h-7" />
        </div>

        <h2 className="text-xl font-black text-white tracking-tight">
          QUICK BILL
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          {scope === 'user' ? 'User Passcode Security' : 'Shop App Passcode Security'}
        </p>

        {/* Shop & User Badges */}
        <div className="mt-4 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/80 flex items-center gap-2 max-w-full truncate text-[11px] text-slate-300">
          <Store className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span className="font-semibold truncate">{activeShop.name}</span>
          <span className="text-slate-500">•</span>
          <User className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          <span className="font-mono text-[10px] text-slate-400 truncate">
            {activeUser.name}
          </span>
        </div>

        {/* 4-PIN Dots Indicator */}
        <div
          className={`flex items-center justify-center gap-4 my-6 py-2 ${
            shake ? 'animate-bounce text-rose-500' : ''
          }`}
        >
          {[0, 1, 2, 3].map((idx) => {
            const isFilled = digits.length > idx;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full transition-all duration-200 border-2 ${
                  isFilled
                    ? errorMsg
                      ? 'bg-rose-500 border-rose-500 scale-110 shadow-sm shadow-rose-500/50'
                      : 'bg-blue-500 border-blue-500 scale-110 shadow-sm shadow-blue-500/50'
                    : 'bg-transparent border-slate-600'
                }`}
              />
            );
          })}
        </div>

        {/* Error message */}
        {errorMsg ? (
          <div className="mb-4 text-xs font-semibold text-rose-400 flex items-center gap-1.5 animate-in fade-in">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : (
          <div className="mb-4 text-xs text-slate-400 font-medium">
            Enter your 4-digit PIN to continue
          </div>
        )}

        {/* Numeric Keypad (3x4 grid) */}
        <div className="grid grid-cols-3 gap-3 w-full max-w-[280px]">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigitPress(num)}
              disabled={isChecking}
              className="h-13 rounded-2xl bg-slate-800/90 hover:bg-slate-700 active:scale-95 text-white font-bold text-xl shadow-xs border border-slate-700/60 transition-all cursor-pointer flex items-center justify-center disabled:opacity-50"
            >
              {num}
            </button>
          ))}

          {/* Bottom row: Clear, 0, Backspace */}
          <button
            type="button"
            onClick={handleClear}
            disabled={isChecking || digits.length === 0}
            className="h-13 rounded-2xl bg-slate-800/40 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-bold transition-all cursor-pointer flex items-center justify-center disabled:opacity-30"
            title="Clear all digits"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={() => handleDigitPress('0')}
            disabled={isChecking}
            className="h-13 rounded-2xl bg-slate-800/90 hover:bg-slate-700 active:scale-95 text-white font-bold text-xl shadow-xs border border-slate-700/60 transition-all cursor-pointer flex items-center justify-center disabled:opacity-50"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={isChecking || digits.length === 0}
            className="h-13 rounded-2xl bg-slate-800/40 hover:bg-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer flex items-center justify-center disabled:opacity-30"
            title="Backspace"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        {/* Informative Note & Sign Out / Forgot Option */}
        <div className="mt-6 pt-4 border-t border-slate-800 w-full flex flex-col items-center gap-2">
          <p className="text-[10px] text-slate-500 leading-relaxed text-center">
            Locked on window reopening. Normal browser refresh remains unlocked.
          </p>

          <button
            type="button"
            onClick={onSignOut}
            className="mt-1 text-xs text-slate-400 hover:text-rose-400 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer py-1 px-3 rounded-lg hover:bg-rose-500/10"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Forgot PIN? Sign Out &amp; Use Password</span>
          </button>
        </div>
      </div>
    </div>
  );
};
