import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Lock, Mail, User, GraduationCap, Cpu, ShieldCheck, KeyRound, AtSign } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { GlassCard, inputClass, btnPrimary } from '../components/ui/Primitives';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [college, setCollege] = useState('');
  const [branch, setBranch] = useState('Electronics & Communication Engineering');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else if (mode === 'register') {
        await register({
          username,
          password,
          fullName: fullName.trim() || undefined,
          email: email.trim() || undefined,
          college,
          branch,
        });
      } else if (mode === 'forgot') {
        const res = await api.post<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
          identifier,
        });
        setInfo(res.devResetToken ? `${res.message} Local reset token: ${res.devResetToken}` : res.message);
        if (res.devResetToken) {
          setResetToken(res.devResetToken);
          setMode('reset');
        }
      } else if (mode === 'reset') {
        const res = await api.post<{ message: string }>('/api/auth/reset-password', {
          token: resetToken,
          newPassword,
        });
        setInfo(res.message);
        setMode('login');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen nexus-backdrop flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Vision Panel */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-6 glass-panel rounded-3xl p-8 flex flex-col justify-between relative overflow-hidden"
        >
          <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-600 dark:text-cyan-300 text-xs font-mono uppercase tracking-wider">
              <Cpu className="w-3.5 h-3.5" />
              NEXUS 2027 Operating System
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mt-6 leading-tight">
              Your Personal Growth &amp; Innovation Operating System.
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-4 leading-relaxed">
              Sign in with your username and password, then configure your profile and email for automated 8:00 AM
              morning progress briefs and 8:00 PM evening daily work analysis.
            </p>
          </div>

          <div className="mt-8 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-mono uppercase tracking-widest text-cyan-600 dark:text-cyan-400">
                2027 Mission
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                Learn &rarr; Build &rarr; Connect &rarr; Innovate &rarr; Achieve
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Private database persistence with controlled public portfolio sharing.</span>
            </div>
          </div>
        </motion.div>

        {/* Right Auth Form */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="lg:col-span-6"
        >
          <GlassCard className="p-8 h-full flex flex-col justify-center rounded-3xl">
            <div className="flex items-center gap-2 mb-6 border-b border-slate-200 dark:border-slate-800 pb-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Create Account
              </button>
              {(mode === 'forgot' || mode === 'reset') && (
                <span className="px-3 py-1.5 rounded-lg text-sm font-medium bg-blue-500/15 text-blue-600 dark:text-blue-300">
                  Password Recovery
                </span>
              )}
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}
            {info && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 break-all">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Username *
                      </label>
                      <div className="relative">
                        <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          required
                          minLength={3}
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="e.g., dileep_2027"
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Full Name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g., Dileep Kumar"
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Email (Optional — can add later)
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="For 8 AM & 8 PM updates"
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        College / University
                      </label>
                      <div className="relative">
                        <GraduationCap className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          value={college}
                          onChange={(e) => setCollege(e.target.value)}
                          placeholder="Engineering College"
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {(mode === 'login' || mode === 'forgot') && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Username or Email
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Enter your username or email"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                </div>
              )}

              {(mode === 'login' || mode === 'register') && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                </div>
              )}

              {mode === 'reset' && (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Reset Token</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder="Paste reset token"
                        className={`${inputClass} pl-9 font-mono text-xs`}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">New Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              <button type="submit" disabled={loading} className={`${btnPrimary} w-full py-2.5`}>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In to Workspace'
                  : mode === 'register'
                  ? 'Create NEXUS 2027 Account'
                  : mode === 'forgot'
                  ? 'Generate Reset Token'
                  : 'Update Password'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              {mode === 'login' ? (
                <button type="button" onClick={() => setMode('forgot')} className="hover:text-cyan-500">
                  Forgot password?
                </button>
              ) : (
                <button type="button" onClick={() => setMode('login')} className="hover:text-cyan-500">
                  Back to Sign In
                </button>
              )}
              {mode === 'forgot' && (
                <button type="button" onClick={() => setMode('reset')} className="hover:text-cyan-500">
                  Have a token?
                </button>
              )}
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  );
}
