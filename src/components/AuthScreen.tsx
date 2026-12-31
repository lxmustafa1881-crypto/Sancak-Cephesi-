import { useState } from 'react';
import { apiLogin, apiRegister } from '../game/api.ts';
import type { UserProfile } from '../game/data.ts';
import { audio } from '../game/audio.ts';

const HERO_IMG = '/src/assets/images/hero_command_banner_1798649060448.jpg';

export function AuthScreen({
  onSuccess,
}: {
  onSuccess: (token: string, profile: UserProfile) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    audio.unlock();
    setLoading(true);
    setError('');
    try {
      const res =
        mode === 'login'
          ? await apiLogin(username, password)
          : await apiRegister(username, password);
      onSuccess(res.token, res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0c100d] px-4 py-10">
      <img
        src={HERO_IMG}
        alt="Komuta merkezi arka planı"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-[#0e130f]/80 to-[#0c100d]" />

      <div className="relative z-10 w-full max-w-md border border-[#344036] bg-[#121813]/92 p-7 backdrop-blur-sm sm:p-8">
        <div className="mb-5">
          <p className="font-mono text-xs tracking-[0.22em] text-amber-400 uppercase">
            Harekât Hesabı
          </p>
          <h1 className="font-display mt-2 text-4xl font-bold tracking-wide text-[#f4f6f1]">
            Sancak Cephesi
          </h1>
          <p className="mt-2 text-sm text-[#a6b4a1]">
            Rütbeni, paranı ve açılan birliklerini korumak için kullanıcı adı ve şifrenle giriş yap.
          </p>
        </div>

        {/* Segmented Auth Mode Toggle */}
        <div className="mb-5 grid grid-cols-2 gap-1 bg-[#0b0f0c] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-[#222c23] text-amber-300' : 'text-[#8f9f8b] hover:text-[#dbe3d8]'
            }`}
          >
            Giriş Yap
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'register' ? 'bg-[#222c23] text-amber-300' : 'text-[#8f9f8b] hover:text-[#dbe3d8]'
            }`}
          >
            Yeni Hesap
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-user" className="mb-1.5 block text-xs font-medium text-[#b5c2b0]">
              Kullanıcı Adı
            </label>
            <input
              id="auth-user"
              type="text"
              autoComplete="username"
              required
              minLength={3}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Örn: Yuzbasi_Kaan"
              className="w-full border border-[#303c32] bg-[#0b0f0c] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-amber-500"
            />
          </div>

          <div>
            <label htmlFor="auth-pass" className="mb-1.5 block text-xs font-medium text-[#b5c2b0]">
              Şifre
            </label>
            <input
              id="auth-pass"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={4}
              maxLength={64}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="En az 4 karakter"
              className="w-full border border-[#303c32] bg-[#0b0f0c] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-amber-500"
            />
          </div>

          {error && (
            <p className="border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-amber-600 py-3 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500 disabled:opacity-60"
          >
            {loading
              ? 'Doğrulanıyor...'
              : mode === 'login'
                ? 'Cepheye Giriş Yap'
                : 'Hesap Oluştur ve Başla'}
          </button>
        </form>

        <div className="mt-5 border-t border-[#263028] pt-4 text-xs text-[#899785]">
          <span>Yeni hesapta Teğmen Mehmet, Piyade, AntiTank, AntiUçak, MT-2, FVS, FVS-1 ve BZK-1 açık başlar.</span>
        </div>
      </div>
    </div>
  );
}
