import { useState } from 'react';
import { Maximize2, Minimize2, Monitor, UserCog, Volume2, VolumeX, X } from 'lucide-react';
import type { PlayerSettings, UserProfile } from '../game/data.ts';
import { apiChangePassword, apiUpdateUsername } from '../game/api.ts';

interface SettingsModalProps {
  token: string;
  profile: UserProfile;
  settings: PlayerSettings;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onChangeSettings: (next: PlayerSettings) => void;
  onProfileUpdated: (newToken: string | null, profile: UserProfile) => void;
  onClose: () => void;
}

export function SettingsModal({
  token,
  profile,
  settings,
  isFullscreen = false,
  onToggleFullscreen,
  onChangeSettings,
  onProfileUpdated,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'audio' | 'graphics' | 'account'>('audio');

  // Account forms
  const [newUsername, setNewUsername] = useState(profile.username);
  const [userMsg, setUserMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingPass, setSavingPass] = useState(false);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setUserMsg(null);
    try {
      const res = await apiUpdateUsername(token, newUsername.trim());
      onProfileUpdated(res.token, res.profile);
      setUserMsg({ ok: true, text: 'Kullanıcı adı güncellendi ve oturumun yenilendi.' });
    } catch (err) {
      setUserMsg({ ok: false, text: err instanceof Error ? err.message : 'Güncellenemedi.' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    setPassMsg(null);
    try {
      const message = await apiChangePassword(token, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg({ ok: true, text: message });
    } catch (err) {
      setPassMsg({ ok: false, text: err instanceof Error ? err.message : 'Değiştirilemedi.' });
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col border border-[#344036] bg-[#141a15] text-[#eef1ec]">
        <div className="flex items-center justify-between border-b border-[#273129] px-6 py-4">
          <h2 className="font-display text-2xl font-bold tracking-wide">Ayarlar</h2>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center border border-[#2f3a31] text-[#b8c4b4] hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-[#273129]">
          <button
            onClick={() => setTab('audio')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium whitespace-nowrap ${
              tab === 'audio' ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300' : 'text-[#95a491]'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            Sesler
          </button>
          <button
            onClick={() => setTab('graphics')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium whitespace-nowrap ${
              tab === 'graphics' ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300' : 'text-[#95a491]'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Grafik & FPS
          </button>
          <button
            onClick={() => setTab('account')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium whitespace-nowrap ${
              tab === 'account' ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300' : 'text-[#95a491]'
            }`}
          >
            <UserCog className="h-3.5 w-3.5" />
            Hesap
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {tab === 'audio' && (
            <>
              <div className="flex items-center justify-between border border-[#2b352c] bg-[#101511] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  {settings.muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
                  <span className="text-sm">Tüm Sesleri Kapat</span>
                </div>
                <button
                  onClick={() => onChangeSettings({ ...settings, muted: !settings.muted })}
                  className={`px-3 py-1.5 text-xs font-semibold ${
                    settings.muted ? 'bg-red-700 text-white' : 'bg-[#263127] text-[#dce5d9]'
                  }`}
                >
                  {settings.muted ? 'Kapalı' : 'Açık'}
                </button>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#bcc7b8]">Arka Plan Müziği</span>
                  <span className="font-mono tabular-nums text-amber-400">%{settings.musicVolume}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.musicVolume}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, musicVolume: Number(e.target.value) })
                  }
                  className="w-full accent-amber-500"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#bcc7b8]">Silah, Tank ve Patlama Sesleri</span>
                  <span className="font-mono tabular-nums text-amber-400">%{settings.sfxVolume}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.sfxVolume}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, sfxVolume: Number(e.target.value) })
                  }
                  className="w-full accent-amber-500"
                />
              </div>
            </>
          )}

          {tab === 'graphics' && (
            <>
              <div>
                <div className="mb-2 text-xs text-[#bcc7b8]">Grafik Kalitesi</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'dusuk', label: 'Düşük', desc: 'Akıcı performans' },
                      { id: 'orta', label: 'Orta', desc: 'Dengeli görünüm' },
                      { id: 'yuksek', label: 'Yüksek', desc: 'Tam gölge & detay' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      onClick={() => onChangeSettings({ ...settings, graphicsQuality: g.id })}
                      className={`border p-3 text-left transition-colors ${
                        settings.graphicsQuality === g.id
                          ? 'border-amber-400 bg-[#222c21] text-white'
                          : 'border-[#2b352c] bg-[#101511] text-[#a5b2a0] hover:border-[#4b5b4d]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{g.label}</div>
                      <div className="mt-0.5 text-[10px] opacity-80">{g.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs text-[#bcc7b8]">Hedef Kare Hızı (FPS)</div>
                <div className="grid grid-cols-3 gap-2">
                  {([60, 90, 120] as const).map((fps) => (
                    <button
                      key={fps}
                      onClick={() => onChangeSettings({ ...settings, targetFps: fps })}
                      className={`border py-3 text-center font-mono text-sm font-bold transition-colors ${
                        settings.targetFps === fps
                          ? 'border-amber-400 bg-[#222c21] text-amber-300'
                          : 'border-[#2b352c] bg-[#101511] text-[#a5b2a0] hover:border-[#4b5b4d]'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[#8d9d89]">
                  Ayarların bu cihazda otomatik olarak kaydedilir. Gerçek FPS, ekranının yenileme hızına bağlıdır.
                </p>
              </div>

              {onToggleFullscreen && (
                <div className="flex items-center justify-between border border-[#2b352c] bg-[#101511] px-4 py-3">
                  <div>
                    <div className="text-sm font-medium text-[#eef1ec]">Tam Ekran Görünüm</div>
                    <div className="text-[11px] text-[#8d9d89]">Tarayıcı ve sistem çubuklarını gizle</div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleFullscreen}
                    className="flex items-center gap-1.5 bg-amber-600 px-3 py-1.5 text-xs font-bold text-[#111510] hover:bg-amber-500 whitespace-nowrap"
                  >
                    {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    <span>{isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran Aç'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'account' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveUsername} className="space-y-3 border-b border-[#273129] pb-5">
                <h3 className="text-sm font-semibold text-[#f0f3ee]">Kullanıcı Adı Değiştir</h3>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  minLength={3}
                  maxLength={20}
                  required
                  className="w-full border border-[#313d33] bg-[#0f1410] px-3 py-2 text-sm text-[#eef1ec] outline-none focus:border-amber-500"
                />
                {userMsg && (
                  <p className={`text-xs ${userMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                    {userMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={savingUser}
                  className="bg-amber-600 px-4 py-2 text-xs font-semibold text-[#111510] hover:bg-amber-500 disabled:opacity-60"
                >
                  {savingUser ? 'Kaydediliyor...' : 'Kullanıcı Adını Güncelle'}
                </button>
              </form>

              <form onSubmit={handleChangePassword} className="space-y-3">
                <h3 className="text-sm font-semibold text-[#f0f3ee]">Şifre Değiştir</h3>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Mevcut şifren"
                  required
                  className="w-full border border-[#313d33] bg-[#0f1410] px-3 py-2 text-sm text-[#eef1ec] outline-none focus:border-amber-500"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Yeni şifren (en az 4 karakter)"
                  minLength={4}
                  required
                  className="w-full border border-[#313d33] bg-[#0f1410] px-3 py-2 text-sm text-[#eef1ec] outline-none focus:border-amber-500"
                />
                {passMsg && (
                  <p className={`text-xs ${passMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                    {passMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={savingPass}
                  className="bg-amber-600 px-4 py-2 text-xs font-semibold text-[#111510] hover:bg-amber-500 disabled:opacity-60"
                >
                  {savingPass ? 'Güncelleniyor...' : 'Şifreyi Güncelle'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
